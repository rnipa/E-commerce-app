import { useMemo } from 'react';
import QRCode from 'qrcode';
import { formatBDT, formatDateDhaka } from '../lib/i18n';
import { isSafeMediaUrl } from '../lib/mediaUtils';
import type { BusinessSettings, Language, Order, ReceiptConfig } from '../lib/types';

export const LOCAL_RECEIPT_CONFIG_KEY = 'rp_receipt_config_local_v1';

export const DEFAULT_RECEIPT_CONFIG: ReceiptConfig = {
  showLogo: true,
  showAddress: true,
  showPhone: true,
  showCustomer: true,
  showBatch: true,
  showDiscount: true,
  showTaxNote: true,
  licenseLine: 'Licensed Retail Pharmacy · Bangladesh',
  headerNote: 'Original & FEFO-Verified Healthcare',
  headerNoteBn: 'আসল ও মেয়াদ-যাচাইকৃত স্বাস্থ্যপণ্য',
  footerNote: 'Thank you for choosing us. Get well soon!',
  footerNoteBn: 'আমাদের সাথে থাকার জন্য ধন্যবাদ! সুস্থ থাকুন।',
  fontSize: 'normal',
  paperWidthMm: 58,
  printableWidthMm: 48,
  marginLeftMm: 2,
  marginRightMm: 2,
  marginTopMm: 2,
  marginBottomMm: 6,
  showQr: true,
  qrMode: 'store_url',
  qrCustomValue: '',
  qrLabel: 'Scan to order online',
  qrLabelBn: 'স্ক্যান করে অনলাইনে অর্ডার করুন',
  qrSizeMm: 24,
  autoPrintOnSale: true,
  printerNameNote: 'Dedicated 58mm Thermal Printer',
};

export function readLocalReceiptConfig(): Partial<ReceiptConfig> {
  try {
    const raw = localStorage.getItem(LOCAL_RECEIPT_CONFIG_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<ReceiptConfig>) : {};
  } catch {
    return {};
  }
}

export function writeLocalReceiptConfig(config: ReceiptConfig): void {
  try {
    localStorage.setItem(LOCAL_RECEIPT_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota issues
  }
}

export function getEffectiveReceiptConfig(
  settings: BusinessSettings,
  override?: Partial<ReceiptConfig>
): ReceiptConfig {
  return {
    ...DEFAULT_RECEIPT_CONFIG,
    ...(settings.receiptConfig || {}),
    ...readLocalReceiptConfig(),
    ...(override || {}),
  };
}

function resolveQrPayload(order: Order, cfg: ReceiptConfig): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  if (cfg.qrMode === 'custom' && cfg.qrCustomValue?.trim()) {
    return cfg.qrCustomValue.trim();
  }
  if (cfg.qrMode === 'order_verify') {
    const ref = encodeURIComponent(order.orderNumber || '');
    return origin ? `${origin}/?track=${ref}` : `INV:${order.orderNumber} TOTAL:${order.grandTotal}`;
  }
  return origin || cfg.qrCustomValue?.trim() || 'RUBAIYA PHARMACY';
}

function InlineThermalQrSvg({ value, sizeMm }: { value: string; sizeMm: number }) {
  const matrix = useMemo(() => {
    try {
      const qr = QRCode.create(value || 'RUBAIYA PHARMACY', {
        errorCorrectionLevel: 'M',
      });
      return qr.modules;
    } catch {
      return null;
    }
  }, [value]);

  if (!matrix) return null;

  const size = matrix.size;
  const data = matrix.data;
  const rects: string[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (data[y * size + x]) {
        rects.push(`M${x},${y}h1v1h-1z`);
      }
    }
  }
  const safeSizeMm = Math.min(36, Math.max(14, sizeMm || 24));

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`-1 -1 ${size + 2} ${size + 2}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="Receipt QR Code"
      style={{
        width: `${safeSizeMm}mm`,
        height: `${safeSizeMm}mm`,
        display: 'block',
        margin: '0 auto',
        backgroundColor: '#FFFFFF',
      }}
    >
      <rect x={-1} y={-1} width={size + 2} height={size + 2} fill="#FFFFFF" />
      <path d={rects.join('')} fill="#000000" />
    </svg>
  );
}

interface ThermalReceipt58Props {
  settings: BusinessSettings;
  order: Order;
  lang: Language;
  config?: ReceiptConfig;
  className?: string;
}

export function ThermalReceipt58({ settings, order, lang, config, className = '' }: ThermalReceipt58Props) {
  const cfg = getEffectiveReceiptConfig(settings, config);
  const fontClass =
    cfg.fontSize === 'compact'
      ? 'receipt-preview-compact'
      : cfg.fontSize === 'large'
        ? 'receipt-preview-large'
        : 'receipt-preview-normal';

  const brandName = lang === 'bn' ? settings.businessNameBn || settings.businessName : settings.businessName;
  const address = lang === 'bn' ? settings.addressBn || settings.address : settings.address;
  const headerNote = lang === 'bn' ? cfg.headerNoteBn || cfg.headerNote : cfg.headerNote;
  const footerNote = lang === 'bn' ? cfg.footerNoteBn || cfg.footerNote : cfg.footerNote;
  const qrLabel = lang === 'bn' ? cfg.qrLabelBn || cfg.qrLabel : cfg.qrLabel;
  const showLogo = cfg.showLogo && isSafeMediaUrl(settings.logoUrl);

  const printableWidth = Math.min(56, Math.max(38, cfg.printableWidthMm ?? 48));
  const marginTop = Math.min(15, Math.max(0, cfg.marginTopMm ?? 2));
  const marginRight = Math.min(12, Math.max(0, cfg.marginRightMm ?? 2));
  const marginBottom = Math.min(24, Math.max(0, cfg.marginBottomMm ?? 6));
  const marginLeft = Math.min(12, Math.max(0, cfg.marginLeftMm ?? 2));
  const qrPayload = resolveQrPayload(order, cfg);

  return (
    <div
      className={`font-mono text-black bg-white mx-auto box-border ${fontClass} ${className}`}
      style={{
        width: `${printableWidth}mm`,
        maxWidth: '100%',
        padding: `${marginTop}mm ${marginRight}mm ${marginBottom}mm ${marginLeft}mm`,
      }}
    >
      <div className="text-center border-b border-dashed border-black pb-2 mb-2 space-y-0.5">
        {showLogo && (
          <img
            src={settings.logoUrl}
            alt={brandName}
            referrerPolicy="no-referrer"
            className="h-9 w-auto max-w-[34mm] object-contain mx-auto mb-1 grayscale contrast-125"
          />
        )}
        <p className="font-bold text-[1.15em] tracking-tight leading-tight break-words">{brandName}</p>
        {headerNote && <p className="text-[0.88em] break-words">{headerNote}</p>}
        {cfg.licenseLine && <p className="text-[0.8em] opacity-85 break-words">{cfg.licenseLine}</p>}
        {cfg.showAddress && address && <p className="text-[0.82em] leading-snug break-words">{address}</p>}
        {cfg.showPhone && settings.phone && <p className="text-[0.86em]">{settings.phone}</p>}
      </div>

      <div className="space-y-0.5 mb-2 text-[0.9em]">
        <div className="flex justify-between gap-1.5">
          <span>{lang === 'bn' ? 'রসিদ:' : 'Inv:'}</span>
          <span className="font-semibold truncate">{order.orderNumber}</span>
        </div>
        <div className="flex justify-between gap-1.5">
          <span>{lang === 'bn' ? 'তারিখ:' : 'Date:'}</span>
          <span className="text-right">{formatDateDhaka(order.createdAt)}</span>
        </div>
        {cfg.showCustomer && (
          <div className="flex justify-between gap-1.5">
            <span>{lang === 'bn' ? 'গ্রাহক:' : 'Cust:'}</span>
            <span className="truncate">{order.customerName}</span>
          </div>
        )}
      </div>

      <div className="border-t border-b border-dashed border-black py-1.5 my-1.5 space-y-1">
        <div className="flex justify-between font-bold text-[0.86em] border-b border-dotted border-black/50 pb-0.5">
          <span>{lang === 'bn' ? 'পণ্য' : 'Item'}</span>
          <span>{lang === 'bn' ? 'টাকা' : 'Amt'}</span>
        </div>
        {order.items.map((it) => (
          <div key={`${it.productId}-${it.batchNumber || ''}`} className="space-y-0.5">
            <div className="flex justify-between gap-1">
              <span className="break-words flex-1">
                {lang === 'bn' ? it.bnName || it.name : it.name}
              </span>
              <span className="shrink-0 tabular-nums">{formatBDT(it.lineTotal)}</span>
            </div>
            <div className="flex justify-between text-[0.8em] opacity-80">
              <span>
                {it.qty} × {formatBDT(it.unitPrice)}
                {cfg.showBatch && it.batchNumber ? ` · ${it.batchNumber}` : ''}
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-0.5 tabular-nums">
        <div className="flex justify-between">
          <span>{lang === 'bn' ? 'সাবটোটাল:' : 'Subtotal:'}</span>
          <span>{formatBDT(order.subtotal)}</span>
        </div>
        {cfg.showDiscount && order.couponDiscount > 0 && (
          <div className="flex justify-between">
            <span>{lang === 'bn' ? 'ছাড়:' : 'Discount:'}</span>
            <span>-{formatBDT(order.couponDiscount)}</span>
          </div>
        )}
        {order.deliveryCharge > 0 && (
          <div className="flex justify-between">
            <span>{lang === 'bn' ? 'ডেলিভারি:' : 'Delivery:'}</span>
            <span>{formatBDT(order.deliveryCharge)}</span>
          </div>
        )}
        <div className="flex justify-between font-bold text-[1.12em] border-t border-dashed border-black pt-1 mt-1">
          <span>{lang === 'bn' ? 'সর্বমোট:' : 'TOTAL:'}</span>
          <span>{formatBDT(order.grandTotal)}</span>
        </div>
        <div className="flex justify-between text-[0.84em] pt-0.5">
          <span>{lang === 'bn' ? 'পেমেন্ট:' : 'Payment:'}</span>
          <span className="font-semibold">
            {order.paymentMethod === 'cash'
              ? lang === 'bn' ? 'নগদ (Cash)' : 'CASH'
              : order.paymentMethod === 'online'
                ? lang === 'bn' ? 'অনলাইন' : 'ONLINE'
                : order.paymentMethod === 'qr'
                  ? lang === 'bn' ? 'QR পেমেন্ট' : 'QR PAY'
                  : order.paymentMethod === 'card'
                    ? lang === 'bn' ? 'কার্ড' : 'CARD'
                    : order.paymentMethod === 'cod' || order.paymentMethod === 'store_pickup'
                      ? lang === 'bn' ? 'বাকি / ক্যাশ' : 'DUE / PICKUP'
                      : order.paymentMethod.toUpperCase()}
          </span>
        </div>
        {order.paymentRef && (
          <div className="flex justify-between text-[0.78em] opacity-85">
            <span>{lang === 'bn' ? 'রেফ/TrxID:' : 'Ref:'}</span>
            <span className="truncate max-w-[26mm]">{order.paymentRef}</span>
          </div>
        )}
        {typeof order.paidAmount === 'number' && order.paidAmount > 0 && order.paymentStatus === 'paid' && (
          <div className="flex justify-between text-[0.82em] opacity-85">
            <span>{lang === 'bn' ? 'গ্রহণ:' : 'Received:'}</span>
            <span>{formatBDT(order.paidAmount)}</span>
          </div>
        )}
        {typeof order.changeAmount === 'number' && order.changeAmount > 0 && (
          <div className="flex justify-between text-[0.82em] font-semibold">
            <span>{lang === 'bn' ? 'ফেরত:' : 'Change:'}</span>
            <span>{formatBDT(order.changeAmount)}</span>
          </div>
        )}
      </div>

      {cfg.showTaxNote && (
        <p className="text-center text-[0.76em] mt-2 opacity-75">
          {lang === 'bn' ? 'সকল মূল্য BDT (৳) এককে।' : 'All amounts in BDT (৳).'}
        </p>
      )}

      {footerNote && (
        <p className="text-center text-[0.88em] font-medium mt-2 pt-1.5 border-t border-dashed border-black break-words">
          {footerNote}
        </p>
      )}

      {cfg.showQr && qrPayload && (
        <div className="mt-2 pt-2 border-t border-dashed border-black text-center space-y-1">
          <InlineThermalQrSvg value={qrPayload} sizeMm={cfg.qrSizeMm ?? 24} />
          {qrLabel && (
            <p className="text-[0.74em] leading-tight font-medium break-words">
              {qrLabel}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
