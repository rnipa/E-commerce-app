import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { z } from 'zod';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProduction = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT || 3000);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Track webhook idempotency keys in memory for duplicate protection
const processedWebhookKeys = new Set<string>();

type ConnectionStatus = 'not_connected' | 'sandbox' | 'live';

interface IntegrationState {
  id: string;
  label: string;
  category: 'payment' | 'courier' | 'sms' | 'whatsapp';
  status: ConnectionStatus;
  mode: 'sandbox' | 'live';
  configured: boolean;
  note: string;
}

function getIntegrationStatuses(): IntegrationState[] {
  const mode: 'sandbox' | 'live' = process.env.PAYMENT_GATEWAY_MODE === 'live' ? 'live' : 'sandbox';
  const sslConfigured = Boolean(process.env.SSLCOMMERZ_STORE_ID && process.env.SSLCOMMERZ_STORE_PASSWD);
  const aamarConfigured = Boolean(process.env.AAMARPAY_STORE_ID && process.env.AAMARPAY_SIGNATURE_KEY);
  const shurjoConfigured = Boolean(process.env.SHURJOPAY_USERNAME && process.env.SHURJOPAY_PASSWORD);
  const pathaoConfigured = Boolean(process.env.PATHAO_CLIENT_ID && process.env.PATHAO_CLIENT_SECRET);
  const steadfastConfigured = Boolean(process.env.STEADFAST_API_KEY && process.env.STEADFAST_SECRET_KEY);
  const redxConfigured = Boolean(process.env.REDX_API_TOKEN);
  const smsConfigured = Boolean(process.env.SMS_API_KEY && process.env.SMS_SENDER_ID);
  const waConfigured = Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);

  return [
    {
      id: 'sslcommerz',
      label: 'SSLCOMMERZ',
      category: 'payment',
      status: sslConfigured ? mode : 'not_connected',
      mode,
      configured: sslConfigured,
      note: sslConfigured ? 'Server credentials detected.' : 'Add SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWD on the server.',
    },
    {
      id: 'aamarpay',
      label: 'aamarPay',
      category: 'payment',
      status: aamarConfigured ? mode : 'not_connected',
      mode,
      configured: aamarConfigured,
      note: aamarConfigured ? 'Server credentials detected.' : 'Add AAMARPAY_STORE_ID and AAMARPAY_SIGNATURE_KEY on the server.',
    },
    {
      id: 'surjopay',
      label: 'shurjoPay',
      category: 'payment',
      status: shurjoConfigured ? mode : 'not_connected',
      mode,
      configured: shurjoConfigured,
      note: shurjoConfigured ? 'Server credentials detected.' : 'Add SHURJOPAY_USERNAME and SHURJOPAY_PASSWORD on the server.',
    },
    {
      id: 'pathao',
      label: 'Pathao Courier',
      category: 'courier',
      status: pathaoConfigured ? 'live' : 'not_connected',
      mode: 'live',
      configured: pathaoConfigured,
      note: pathaoConfigured ? 'API credentials detected.' : 'Not connected. Manual tracking updates are active.',
    },
    {
      id: 'steadfast',
      label: 'Steadfast Courier',
      category: 'courier',
      status: steadfastConfigured ? 'live' : 'not_connected',
      mode: 'live',
      configured: steadfastConfigured,
      note: steadfastConfigured ? 'API credentials detected.' : 'Not connected. Manual tracking updates are active.',
    },
    {
      id: 'redx',
      label: 'RedX',
      category: 'courier',
      status: redxConfigured ? 'live' : 'not_connected',
      mode: 'live',
      configured: redxConfigured,
      note: redxConfigured ? 'API credentials detected.' : 'Not connected. Manual tracking updates are active.',
    },
    {
      id: 'sms_gateway',
      label: process.env.SMS_PROVIDER_NAME || 'SMS Gateway',
      category: 'sms',
      status: smsConfigured ? 'live' : 'not_connected',
      mode: 'live',
      configured: smsConfigured,
      note: smsConfigured ? 'SMS gateway configured.' : 'Not connected. Configure SMS_API_KEY and SMS_SENDER_ID.',
    },
    {
      id: 'whatsapp_business',
      label: 'WhatsApp Business Platform',
      category: 'whatsapp',
      status: waConfigured ? 'live' : 'not_connected',
      mode: 'live',
      configured: waConfigured,
      note: waConfigured ? 'Official WhatsApp Cloud API configured.' : 'Not connected. Configure WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID.',
    },
  ];
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'rubaiya-pharmacy-api', timezone: 'Asia/Dhaka' });
});

// Public integration availability (no secrets returned!)
app.get('/api/config/integrations', (_req: Request, res: Response) => {
  const integrations = getIntegrationStatuses();
  res.json({
    integrations,
    onlineGatewayConnected: integrations.some((i) => i.category === 'payment' && i.configured),
    callbackUrls: {
      success: '/api/payments/callback/success',
      fail: '/api/payments/callback/fail',
      cancel: '/api/payments/callback/cancel',
      webhook: '/api/payments/webhook/{provider}',
    },
  });
});

// Server-side payment initiation adapter (never fakes a successful transaction)
const initiatePaymentSchema = z.object({
  provider: z.enum(['sslcommerz', 'aamarpay', 'surjopay']),
  orderNumber: z.string().min(3).max(40),
  amount: z.number().positive().max(10_000_000),
  currency: z.literal('BDT'),
  customerName: z.string().min(1).max(120),
  customerPhone: z.string().min(6).max(40),
});

app.post('/api/payments/initiate', (req: Request, res: Response) => {
  const parsed = initiatePaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment initiation request.', details: parsed.error.flatten() });
    return;
  }

  const integration = getIntegrationStatuses().find((i) => i.id === parsed.data.provider);
  if (!integration || !integration.configured) {
    res.status(503).json({
      status: 'not_connected',
      provider: parsed.data.provider,
      message: `${parsed.data.provider.toUpperCase()} credentials are not configured on the server. Please use Cash on Delivery or Store Pickup.`,
    });
    return;
  }

  // Server generates a unique idempotent transaction reference
  const txRef = `RP-${parsed.data.provider.toUpperCase().slice(0, 3)}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  res.json({
    status: 'pending_gateway_redirect',
    provider: parsed.data.provider,
    mode: integration.mode,
    orderNumber: parsed.data.orderNumber,
    transactionRef: txRef,
    amount: parsed.data.amount,
    currency: 'BDT',
    message: 'Gateway session prepared. Complete verification via server webhook before marking order paid.',
  });
});

// Webhook endpoint with HMAC-SHA256 signature verification & idempotency guard
app.post('/api/payments/webhook/:provider', (req: Request, res: Response) => {
  const provider = String(req.params.provider || '').toLowerCase();
  if (!['sslcommerz', 'aamarpay', 'surjopay'].includes(provider)) {
    res.status(400).json({ error: 'Unsupported payment provider.' });
    return;
  }

  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) {
    res.status(503).json({ status: 'not_connected', message: 'PAYMENT_WEBHOOK_SECRET is not configured on the server.' });
    return;
  }

  const signature = String(req.headers['x-webhook-signature'] || '');
  const expected = crypto
    .createHmac('sha256', secret)
    .update(JSON.stringify(req.body ?? {}))
    .digest('hex');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }

  const idempotencyKey = String(req.body?.transactionRef || req.headers['x-idempotency-key'] || '');
  if (!idempotencyKey) {
    res.status(400).json({ error: 'Missing transaction reference for idempotency check.' });
    return;
  }
  if (processedWebhookKeys.has(idempotencyKey)) {
    res.json({ status: 'duplicate_ignored', transactionRef: idempotencyKey });
    return;
  }
  processedWebhookKeys.add(idempotencyKey);

  res.json({ status: 'verified', provider, transactionRef: idempotencyKey });
});

// Courier booking adapter
const courierBookSchema = z.object({
  provider: z.enum(['pathao', 'steadfast', 'redx']),
  orderNumber: z.string().min(3).max(40),
  recipientName: z.string().min(1).max(120),
  recipientPhone: z.string().min(6).max(40),
  address: z.string().min(5).max(300),
  codAmount: z.number().min(0),
});

app.post('/api/couriers/book', (req: Request, res: Response) => {
  const parsed = courierBookSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid courier booking payload.' });
    return;
  }
  const integration = getIntegrationStatuses().find((i) => i.id === parsed.data.provider);
  if (!integration || !integration.configured) {
    res.status(503).json({
      status: 'not_connected',
      provider: parsed.data.provider,
      message: `${integration?.label || parsed.data.provider} API credentials are not configured. Record a manual tracking ID instead.`,
    });
    return;
  }
  res.json({
    status: 'booking_pending_api',
    provider: parsed.data.provider,
    orderNumber: parsed.data.orderNumber,
  });
});

// Messaging adapter (SMS / Official WhatsApp Business Platform)
const messageSchema = z.object({
  channel: z.enum(['sms', 'whatsapp']),
  recipientPhone: z.string().min(6).max(40),
  template: z.string().min(1).max(80),
  body: z.string().min(1).max(1000),
  hasConsent: z.boolean(),
});

app.post('/api/messaging/send', (req: Request, res: Response) => {
  const parsed = messageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid message payload.' });
    return;
  }
  if (parsed.data.template === 'promotion' && !parsed.data.hasConsent) {
    res.status(403).json({ error: 'Promotional messages require recorded customer consent.' });
    return;
  }

  const integrationId = parsed.data.channel === 'sms' ? 'sms_gateway' : 'whatsapp_business';
  const integration = getIntegrationStatuses().find((i) => i.id === integrationId);
  if (!integration || !integration.configured) {
    res.status(503).json({
      status: 'not_connected',
      channel: parsed.data.channel,
      message: `${integration?.label || parsed.data.channel} is not connected. Message logged locally without claiming delivery.`,
    });
    return;
  }

  res.json({
    status: 'queued_for_provider',
    channel: parsed.data.channel,
    message: 'Provider credentials configured; awaiting carrier delivery receipt.',
  });
});

// Native Android version check endpoint
app.get('/api/android/app-version', (_req: Request, res: Response) => {
  res.json({
    appName: 'RUBAIYA PHARMACY',
    packageName: 'bd.com.rubaiyapharmacy.app',
    latestVersion: '1.0.0',
    minSupportedVersion: '1.0.0',
    forceUpdate: false,
    releaseNotesBn: 'প্রাথমিক সংস্করণ: অনলাইন ওষুধ অর্ডার, কার্ট, চেকআউট ও অর্ডার ট্র্যাকিং।',
    releaseNotesEn: 'Initial release: online medicine ordering, cart, checkout, and order tracking.',
    workflowFile: '.github/workflows/build-android-apk.yml',
  });
});

// Windows 58mm Thermal Print Agent specification
app.get('/api/pos/print-agent-spec', (_req: Request, res: Response) => {
  res.json({
    paperWidthMm: 58,
    charactersPerLine: 32,
    encoding: 'UTF-8 / ESC/POS',
    supportedLanguages: ['bn', 'en'],
    transport: ['USB Virtual COM / Windows Spooler', 'Browser @media print 58mm CSS'],
    endpointExample: 'http://127.0.0.1:9100/print-receipt',
  });
});

// Server-side Reverse Geocoding proxy (avoids browser CORS issues with Geocoding REST API)
const reverseGeoSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  lang: z.enum(['bn', 'en']).optional().default('bn'),
});

interface AddressComponentLike {
  longText?: string;
  shortText?: string;
  long_name?: string;
  types?: string[];
}

function extractAddressFields(components: AddressComponentLike[] | undefined) {
  const list = Array.isArray(components) ? components : [];
  const pick = (types: string[]) => {
    const match = list.find((c) => Array.isArray(c.types) && types.some((t) => c.types!.includes(t)));
    return (match?.longText || match?.long_name || '').trim();
  };
  const division = pick(['administrative_area_level_1']).replace(/\s+Division$/i, '').trim();
  const district = pick(['administrative_area_level_2']).replace(/\s+District$/i, '').trim();
  const upazila =
    pick(['administrative_area_level_3', 'sublocality_level_1', 'locality']) || '';
  const area =
    pick(['sublocality_level_2', 'neighborhood', 'sublocality', 'route']) || '';
  return { division, district, upazila, area };
}

app.get('/api/geo/reverse', async (req: Request, res: Response) => {
  const parsed = reverseGeoSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid latitude or longitude.' });
    return;
  }
  const { lat, lng, lang } = parsed.data;
  const mapsUrl = `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
  const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';

  if (!apiKey) {
    res.json({
      lat,
      lng,
      mapsUrl,
      formattedAddress: '',
      division: '',
      district: '',
      upazila: '',
      area: '',
      source: 'coordinates_only',
    });
    return;
  }

  try {
    // Primary: Geocoding API v4 REST endpoint
    const v4Url = new URL('https://geocode.googleapis.com/v4/geocode/location');
    v4Url.searchParams.set('location.latitude', String(lat));
    v4Url.searchParams.set('location.longitude', String(lng));
    v4Url.searchParams.set('languageCode', lang);
    v4Url.searchParams.set('regionCode', 'BD');

    const v4Res = await fetch(v4Url.toString(), {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents',
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      },
    });

    if (v4Res.status === 429) {
      res.status(429).json({
        error: 'quota_exceeded',
        status: 'RESOURCE_EXHAUSTED',
        lat,
        lng,
        mapsUrl,
      });
      return;
    }

    if (v4Res.ok) {
      const data = (await v4Res.json()) as {
        error?: { status?: string };
        results?: { placeId?: string; formattedAddress?: string; addressComponents?: AddressComponentLike[] }[];
      };
      if (data?.error?.status === 'RESOURCE_EXHAUSTED') {
        res.status(429).json({ error: 'quota_exceeded', status: 'RESOURCE_EXHAUSTED', lat, lng, mapsUrl });
        return;
      }
      const first = data?.results?.[0];
      if (first) {
        const fields = extractAddressFields(first.addressComponents);
        res.json({
          lat,
          lng,
          mapsUrl,
          placeId: first.placeId || '',
          formattedAddress: first.formattedAddress || '',
          ...fields,
          source: 'geocoding_v4',
        });
        return;
      }
    }

    // Fallback: standard Geocoding JSON endpoint (in case project enables standard Geocoding API SKU)
    const stdUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    stdUrl.searchParams.set('latlng', `${lat},${lng}`);
    stdUrl.searchParams.set('language', lang);
    stdUrl.searchParams.set('region', 'BD');
    stdUrl.searchParams.set('key', apiKey);

    const stdRes = await fetch(stdUrl.toString());
    if (stdRes.status === 429) {
      res.status(429).json({ error: 'quota_exceeded', status: 'RESOURCE_EXHAUSTED', lat, lng, mapsUrl });
      return;
    }
    if (stdRes.ok) {
      const stdData = (await stdRes.json()) as {
        status?: string;
        results?: { place_id?: string; formatted_address?: string; address_components?: AddressComponentLike[] }[];
      };
      if (stdData.status === 'OVER_QUERY_LIMIT') {
        res.status(429).json({ error: 'quota_exceeded', status: 'RESOURCE_EXHAUSTED', lat, lng, mapsUrl });
        return;
      }
      const first = stdData?.results?.[0];
      if (first) {
        const fields = extractAddressFields(first.address_components);
        res.json({
          lat,
          lng,
          mapsUrl,
          placeId: first.place_id || '',
          formattedAddress: first.formatted_address || '',
          ...fields,
          source: 'geocoding_json',
        });
        return;
      }
    }

    res.json({
      lat,
      lng,
      mapsUrl,
      formattedAddress: '',
      division: '',
      district: '',
      upazila: '',
      area: '',
      source: 'coordinates_only',
    });
  } catch {
    res.json({
      lat,
      lng,
      mapsUrl,
      formattedAddress: '',
      division: '',
      district: '',
      upazila: '',
      area: '',
      source: 'coordinates_only',
    });
  }
});

// Server-side Supplier Invoice Photo Extraction via Gemini Interactions API
const invoiceExtractSchema = z.object({
  imageBase64: z.string().min(100).max(6_500_000),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).default('image/jpeg'),
  lang: z.enum(['bn', 'en']).optional().default('bn'),
});

const invoiceExtractRateLimit = new Map<string, { count: number; resetAt: number }>();

function checkInvoiceRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const maxRequests = 20;
  const current = invoiceExtractRateLimit.get(ip);
  if (!current || now > current.resetAt) {
    invoiceExtractRateLimit.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= maxRequests) return false;
  current.count += 1;
  return true;
}

const INVOICE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    supplierName: { type: 'string', description: 'Supplier, pharmaceutical company, or distributor name printed on invoice.' },
    supplierPhone: { type: 'string', description: 'Supplier phone number if visible, else empty string.' },
    invoiceNumber: { type: 'string', description: 'Invoice, challan, or memo number if visible, else empty string.' },
    invoiceDate: { type: 'string', description: 'Invoice date in YYYY-MM-DD format if visible, else empty string.' },
    totalAmount: { type: 'number', description: 'Grand total invoice amount in BDT if printed, else 0.' },
    paidAmount: { type: 'number', description: 'Paid amount in BDT if explicitly printed, else 0.' },
    items: {
      type: 'array',
      description: 'Each medicine or product line item on the invoice.',
      items: {
        type: 'object',
        properties: {
          productName: { type: 'string', description: 'Medicine brand or product name (keep dosage form/strength clear).' },
          generic: { type: 'string', description: 'Generic name if printed, else empty string.' },
          strength: { type: 'string', description: 'Strength like 500mg, 20mg, 100ml if visible, else empty string.' },
          dosageForm: { type: 'string', description: 'Form like Tablet, Capsule, Syrup, Injection, Cream, Drop, or empty string.' },
          packSize: { type: 'string', description: 'Pack size like 10x10, 100ml, 1x10 if visible, else empty string.' },
          manufacturer: { type: 'string', description: 'Manufacturer/company if visible, else empty string.' },
          batchNumber: { type: 'string', description: 'Batch/lot number if visible, else empty string.' },
          expiryDate: { type: 'string', description: 'Expiry date in YYYY-MM-DD format (if only MM/YY or MM/YYYY is printed, use last day of that month), else empty string.' },
          qty: { type: 'number', description: 'Total purchased quantity (include bonus/free qty ONLY in totalQty if clearly separate, put billed qty here as positive number).' },
          unitCost: { type: 'number', description: 'Per-unit net purchase/cost price (TP/Trade Price after discount if shown, or line total divided by qty) in BDT.' },
          lineTotal: { type: 'number', description: 'Total amount for this line in BDT if visible, else 0.' },
          mrp: { type: 'number', description: 'Unit MRP or selling price in BDT if printed, else 0.' },
        },
        required: ['productName', 'qty', 'unitCost'],
      },
    },
    notes: { type: 'string', description: 'Short note if anything on the invoice is blurry, handwritten, or needs manual review.' },
  },
  required: ['supplierName', 'invoiceNumber', 'invoiceDate', 'totalAmount', 'items'],
} as const;

let cachedGeminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!cachedGeminiClient) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedGeminiClient;
}

function normalizeIsoDateLike(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const mmyy = s.match(/^(\d{1,2})[/-](\d{2,4})$/);
  if (mmyy) {
    const month = Math.min(12, Math.max(1, Number(mmyy[1])));
    const yearNum = Number(mmyy[2]);
    const year = yearNum < 100 ? 2000 + yearNum : yearNum;
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  }
  return '';
}

app.post('/api/invoice/extract', express.json({ limit: '8mb' }), async (req: Request, res: Response) => {
  const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
    .split(',')[0]
    .trim();
  if (!checkInvoiceRateLimit(clientIp)) {
    res.status(429).json({
      error: 'rate_limited',
      message: 'Too many invoice scans in a short time. Please wait a few minutes and try again.',
    });
    return;
  }

  const parsed = invoiceExtractSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'invalid_request',
      message: 'Please upload a valid JPG, PNG, or WebP invoice photo under 5 MB.',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'api_key_missing',
      message: 'GEMINI_API_KEY is not configured on the server. Please configure it in Settings > Secrets.',
    });
    return;
  }

  const cleanedBase64 = parsed.data.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  if (!cleanedBase64 || cleanedBase64.length < 100) {
    res.status(400).json({
      error: 'invalid_image',
      message: 'Image data is empty or corrupted.',
    });
    return;
  }

  const systemInstruction = [
    'You are an accurate pharmacy invoice OCR assistant for a pharmacy in Bangladesh (currency BDT / ৳).',
    'Extract supplier details, invoice number, invoice date, totals, and every product line item accurately from the uploaded supplier invoice, challan, or distributor memo photo.',
    'Rules:',
    '- Handle English, Bengali, and mixed English/Bengali invoices (convert Bengali digits ০১২৩৪৫৬৭৮৯ to Western digits 0123456789 in numbers and dates).',
    '- For qty, read the purchased quantity (boxes/strips/pcs as billed). If a free/bonus column exists, add a brief mention in notes rather than guessing silently.',
    '- For unitCost, use the net per-unit purchase/trade price (TP) after line discount if shown; otherwise calculate lineTotal / qty when both are clear.',
    '- For expiryDate, format as YYYY-MM-DD. If only MM/YY or MM/YYYY is visible, use the last calendar day of that month.',
    '- Never invent products or prices that are not visible on the invoice. Leave unclear optional strings empty and mention unclear rows in notes.',
    '- Output strictly valid JSON matching the requested schema.',
  ].join('\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: [
        {
          type: 'image',
          mime_type: parsed.data.mimeType,
          data: cleanedBase64,
        },
        {
          type: 'text',
          text: 'Extract all supplier invoice details and line items (product name, strength, dosage form, batch, expiry date, quantity, unit cost price, line total, and MRP if shown) as structured JSON.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: INVOICE_RESPONSE_SCHEMA,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim() || '';
    if (!rawText) {
      res.status(502).json({
        error: 'empty_response',
        message: 'Could not read any invoice text from this photo. Try taking a clearer, well-lit image.',
      });
      return;
    }

    let rawJson: Record<string, unknown>;
    try {
      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      rawJson = JSON.parse(cleaned) as Record<string, unknown>;
    } catch {
      res.status(502).json({
        error: 'parse_error',
        message: 'The invoice photo could not be parsed cleanly. Please try a sharper photo.',
      });
      return;
    }

    const rawItems = Array.isArray(rawJson.items) ? rawJson.items : [];
    const items = rawItems
      .slice(0, 120)
      .map((entry) => {
        const it = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
        const qty = Math.max(0, Number(it.qty) || 0);
        const lineTotal = Math.max(0, Number(it.lineTotal) || 0);
        let unitCost = Math.max(0, Number(it.unitCost) || 0);
        if (unitCost === 0 && qty > 0 && lineTotal > 0) {
          unitCost = Number((lineTotal / qty).toFixed(2));
        }
        return {
          productName: String(it.productName ?? '').trim().slice(0, 180),
          generic: String(it.generic ?? '').trim().slice(0, 140),
          strength: String(it.strength ?? '').trim().slice(0, 60),
          dosageForm: String(it.dosageForm ?? '').trim().slice(0, 60),
          packSize: String(it.packSize ?? '').trim().slice(0, 60),
          manufacturer: String(it.manufacturer ?? '').trim().slice(0, 120),
          batchNumber: String(it.batchNumber ?? '').trim().slice(0, 80),
          expiryDate: normalizeIsoDateLike(it.expiryDate),
          qty: Number(qty.toFixed(2)),
          unitCost: Number(unitCost.toFixed(2)),
          lineTotal: Number((lineTotal || qty * unitCost).toFixed(2)),
          mrp: Number(Math.max(0, Number(it.mrp) || 0).toFixed(2)),
        };
      })
      .filter((it) => it.productName.length > 0);

    res.json({
      supplierName: String(rawJson.supplierName ?? '').trim().slice(0, 160),
      supplierPhone: String(rawJson.supplierPhone ?? '').trim().slice(0, 40),
      invoiceNumber: String(rawJson.invoiceNumber ?? '').trim().slice(0, 80),
      invoiceDate: normalizeIsoDateLike(rawJson.invoiceDate),
      totalAmount: Number(Math.max(0, Number(rawJson.totalAmount) || 0).toFixed(2)),
      paidAmount: Number(Math.max(0, Number(rawJson.paidAmount) || 0).toFixed(2)),
      notes: String(rawJson.notes ?? '').trim().slice(0, 400),
      items,
    });
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    const status = Number(e?.status) || 500;
    const msg = String(e?.message || 'Invoice extraction failed.');
    if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg)) {
      res.status(429).json({
        error: 'quota_exceeded',
        message: 'Gemini API quota exceeded. Please try again later or check your billing key in Settings > Secrets.',
      });
      return;
    }
    if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
      res.status(403).json({
        error: 'api_key_invalid',
        message: 'API key was rejected. Please check GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }
    console.error('Invoice extraction error:', msg);
    res.status(502).json({
      error: 'extraction_failed',
      message: 'Could not extract invoice data right now. Please try again with a clearer image.',
    });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RUBAIYA PHARMACY server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
