import { formatBDT, formatDateDhaka } from '../lib/i18n';
import { isSafeMediaUrl } from '../lib/mediaUtils';
import type { BusinessSettings, Language, Order, ReceiptConfig } from '../lib/types';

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
};

interface ThermalReceipt58Props {
  settings: BusinessSettings;
  order: Order;
  lang: Language;
  config?: ReceiptConfig;
  className?: string;
}

export function ThermalReceipt58({ settings, order, lang, config, className = '' }: ThermalReceipt58Props) {
  const cfg = { ...DEFAULT_RECEIPT_CONFIG, ...(settings.receiptConfig || {}), ...(config || {}) };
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
  const showLogo = cfg.showLogo && isSafeMediaUrl(settings.logoUrl);

  return (
    <div
      className={`font-mono text-black bg-white mx-auto ${fontClass} ${className}`}
      style={{ width: '58mm', maxWidth: '100%', padding: '3mm' }}
    >
      <div className="text-center border-b border-dashed border-black pb-2 mb-2 space-y-0.5">
        {showLogo && (
          <img
            src={settings.logoUrl}
            alt={brandName}
            referrerPolicy="no-referrer"
            className="h-9 w-auto max-w-[36mm] object-contain mx-auto mb-1 grayscale contrast-125"
          />
        )}
        <p className="font-bold text-[1.18em] tracking-tight leading-tight">{brandName}</p>
        {headerNote && <p className="text-[0.9em]">{headerNote}</p>}
        {cfg.licenseLine && <p className="text-[0.82em] opacity-85">{cfg.licenseLine}</p>}
        {cfg.showAddress && address && <p className="text-[0.85em] leading-snug">{address}</p>}
        {cfg.showPhone && settings.phone && <p className="text-[0.88em]">{settings.phone}</p>}
      </div>

      <div className="space-y-0.5 mb-2 text-[0.92em]">
        <div className="flex justify-between gap-2">
          <span>{lang === 'bn' ? 'রসিদ:' : 'Inv:'}</span>
          <span className="font-semibold">{order.orderNumber}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>{lang === 'bn' ? 'তারিখ:' : 'Date:'}</span>
          <span>{formatDateDhaka(order.createdAt)}</span>
        </div>
        {cfg.showCustomer && (
          <div className="flex justify-between gap-2">
            <span>{lang === 'bn' ? 'গ্রাহক:' : 'Cust:'}</span>
            <span className="truncate">{order.customerName}</span>
          </div>
        )}
      </div>

      <div className="border-t border-b border-dashed border-black py-1.5 my-1.5 space-y-1">
        <div className="flex justify-between font-bold text-[0.88em] border-b border-dotted border-black/50 pb-0.5">
          <span>{lang === 'bn' ? 'পণ্য' : 'Item'}</span>
          <span>{lang === 'bn' ? 'টাকা' : 'Amt'}</span>
        </div>
        {order.items.map((it) => (
          <div key={`${it.productId}-${it.batchNumber || ''}`} className="space-y-0.5">
            <div className="flex justify-between gap-1.5">
              <span className="break-words flex-1">
                {lang === 'bn' ? it.bnName || it.name : it.name}
              </span>
              <span className="shrink-0 tabular-nums">{formatBDT(it.lineTotal)}</span>
            </div>
            <div className="flex justify-between text-[0.82em] opacity-80">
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
        <div className="flex justify-between font-bold text-[1.15em] border-t border-dashed border-black pt-1 mt-1">
          <span>{lang === 'bn' ? 'সর্বমোট:' : 'TOTAL:'}</span>
          <span>{formatBDT(order.grandTotal)}</span>
        </div>
        <div className="flex justify-between text-[0.85em] pt-0.5">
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
                    : order.paymentMethod === 'cod'
                      ? lang === 'bn' ? 'ক্যাশ অন ডেলিভারি / বাকি' : 'COD / DUE'
                      : order.paymentMethod.toUpperCase()}
          </span>
        </div>
        {order.paymentRef && (
          <div className="flex justify-between text-[0.8em] opacity-85">
            <span>{lang === 'bn' ? 'রেফ/TrxID:' : 'Ref:'}</span>
            <span className="truncate max-w-[30mm]">{order.paymentRef}</span>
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
        <p className="text-center text-[0.78em] mt-2 opacity-75">
          {lang === 'bn' ? 'সকল মূল্য BDT (৳) এককে।' : 'All amounts in BDT (৳).'}
        </p>
      )}

      {footerNote && (
        <p className="text-center text-[0.9em] font-medium mt-2 pt-1.5 border-t border-dashed border-black">
          {footerNote}
        </p>
      )}
    </div>
  );
}
