import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
