import type { Product, Supplier } from './types';

export interface ExtractedInvoiceItem {
  productName: string;
  generic: string;
  strength: string;
  dosageForm: string;
  packSize: string;
  manufacturer: string;
  batchNumber: string;
  expiryDate: string;
  qty: number;
  unitCost: number;
  lineTotal: number;
  mrp: number;
}

export interface ExtractedInvoiceData {
  supplierName: string;
  supplierPhone: string;
  invoiceNumber: string;
  invoiceDate: string;
  totalAmount: number;
  paidAmount: number;
  notes: string;
  items: ExtractedInvoiceItem[];
}

export interface BatchPurchaseItemInput {
  existingProductId?: string;
  newProduct?: {
    name: string;
    bnName?: string;
    generic?: string;
    strength?: string;
    dosageForm?: string;
    packSize?: string;
    manufacturer?: string;
    category?: string;
    sellingPrice: number;
  };
  batchNumber: string;
  expiryDate: string;
  qty: number;
  unitCost: number;
  newSellingPrice?: number;
}

export interface BatchPurchasePayload {
  supplierId?: string;
  newSupplier?: {
    name: string;
    phone: string;
    email?: string;
    address?: string;
  };
  invoiceNumber: string;
  date: string;
  paidAmount: number;
  items: BatchPurchaseItemInput[];
}

export interface BatchPurchaseResult {
  itemCount: number;
  createdProducts: number;
  createdSupplier: boolean;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  invoiceNumber: string;
}

function normalizeTokenText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(raw: string): string[] {
  return normalizeTokenText(raw)
    .split(' ')
    .filter((tok) => tok.length >= 2);
}

/**
 * Finds the best matching supplier using normalized substring and token overlap.
 */
export function matchSupplierByName(name: string, suppliers: Supplier[]): Supplier | null {
  const q = normalizeTokenText(name);
  if (!q || suppliers.length === 0) return null;

  let best: { supplier: Supplier; score: number } | null = null;
  const qTokens = tokenize(q);

  for (const sup of suppliers) {
    const target = normalizeTokenText(sup.name);
    if (!target) continue;
    let score = 0;
    if (target === q) {
      score = 100;
    } else if (target.includes(q) || q.includes(target)) {
      score = 72;
    } else if (qTokens.length > 0) {
      const tTokens = new Set(tokenize(target));
      let overlap = 0;
      for (const tok of qTokens) {
        if (tTokens.has(tok)) overlap += 1;
      }
      if (overlap > 0) {
        score = Math.round((overlap / Math.max(qTokens.length, tTokens.size)) * 65);
      }
    }
    if (score >= 40 && (!best || score > best.score)) {
      best = { supplier: sup, score };
    }
  }
  return best?.supplier || null;
}

/**
 * Finds the best matching pharmacy product for an extracted invoice line.
 * Scores exact name/strength/generic/SKU/brand matches conservatively so wrong
 * medicines are not silently linked without owner awareness.
 */
export function matchProductForInvoiceLine(
  line: Pick<ExtractedInvoiceItem, 'productName' | 'generic' | 'strength' | 'dosageForm'>,
  products: Product[]
): { product: Product | null; confidence: 'high' | 'medium' | 'none' } {
  const qName = normalizeTokenText(line.productName);
  const qCombined = normalizeTokenText(`${line.productName} ${line.strength}`);
  const qStrength = normalizeTokenText(line.strength).replace(/\s+/g, '');
  const qGeneric = normalizeTokenText(line.generic);

  if (!qName || products.length === 0) return { product: null, confidence: 'none' };

  const qTokens = tokenize(qCombined);
  let best: { product: Product; score: number } | null = null;

  for (const prod of products) {
    const pName = normalizeTokenText(prod.name);
    const pBn = normalizeTokenText(prod.bnName || '');
    const pBrand = normalizeTokenText(prod.brand || '');
    const pGeneric = normalizeTokenText(prod.generic || '');
    const pStrength = normalizeTokenText(prod.strength || '').replace(/\s+/g, '');
    const pFull = normalizeTokenText(`${prod.name} ${prod.strength} ${prod.dosageForm}`);
    const pTokens = new Set(tokenize(`${pName} ${pBn} ${pBrand} ${pGeneric} ${prod.strength}`));

    let score = 0;

    if (pName === qName || (pBn && pBn === qName)) {
      score += 80;
    } else if (pFull === qCombined && qCombined.length > 0) {
      score += 82;
    } else if (
      pName.length >= 4 &&
      (qName.includes(pName) || pName.includes(qName))
    ) {
      score += 55;
    } else if (pBrand.length >= 4 && (qName.includes(pBrand) || pBrand.includes(qName))) {
      score += 45;
    } else if (qTokens.length > 0) {
      let overlap = 0;
      for (const tok of qTokens) {
        if (pTokens.has(tok)) overlap += 1;
      }
      if (overlap > 0) {
        score += Math.round((overlap / qTokens.length) * 52);
      }
    }

    // Strength bonus or conflict penalty (critical for pharmacy safety: 500mg vs 250mg!)
    if (qStrength && pStrength) {
      if (qStrength === pStrength) {
        score += 18;
      } else {
        score -= 22;
      }
    }

    // Generic bonus
    if (qGeneric && pGeneric && (pGeneric.includes(qGeneric) || qGeneric.includes(pGeneric))) {
      score += 12;
    }

    if (score >= 45 && (!best || score > best.score)) {
      best = { product: prod, score };
    }
  }

  if (!best) return { product: null, confidence: 'none' };
  return {
    product: best.product,
    confidence: best.score >= 72 ? 'high' : 'medium',
  };
}

/**
 * Compresses an invoice image while keeping small printed numbers readable for OCR.
 */
export function compressInvoiceImageForOcr(file: File): Promise<{
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
}> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (JPG, PNG, or WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read the selected photo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas compression unavailable in this browser.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        let dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        if (dataUrl.length > 3_500_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        }
        const base64 = dataUrl.split(',')[1] || '';
        resolve({ dataUrl, base64, mimeType: 'image/jpeg' });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Computes a default expiry date (+18 months) when an invoice omits an expiry date.
 */
export function defaultExpiryIso(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + 18);
  return d.toISOString().slice(0, 10);
}
