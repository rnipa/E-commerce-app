import { useState } from 'react';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import { formatBDT, t } from '../lib/i18n';
import type { CartItem, Coupon, Language } from '../lib/types';

interface CartDrawerProps {
  open: boolean;
  lang: Language;
  items: CartItem[];
  coupons: Coupon[];
  appliedCoupon: Coupon | null;
  onApplyCoupon: (coupon: Coupon | null) => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onRemove: (productId: string) => void;
  onClose: () => void;
  onCheckout: () => void;
}

export function CartDrawer({
  open,
  lang,
  items,
  coupons,
  appliedCoupon,
  onApplyCoupon,
  onUpdateQty,
  onRemove,
  onClose,
  onCheckout,
}: CartDrawerProps) {
  const [couponInput, setCouponInput] = useState('');
  const [couponError, setCouponError] = useState('');

  if (!open) return null;

  const subtotal = items.reduce((sum, item) => {
    const unit = item.product.discountPrice && item.product.discountPrice < item.product.sellingPrice
      ? item.product.discountPrice
      : item.product.sellingPrice;
    return sum + unit * item.qty;
  }, 0);

  let couponDiscount = 0;
  if (appliedCoupon && subtotal >= appliedCoupon.minOrder) {
    if (appliedCoupon.type === 'percent') {
      couponDiscount = Math.min((subtotal * appliedCoupon.value) / 100, appliedCoupon.maxDiscount || Infinity);
    } else if (appliedCoupon.type === 'fixed') {
      couponDiscount = Math.min(appliedCoupon.value, subtotal);
    }
  }

  const handleApplyCoupon = () => {
    setCouponError('');
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    const found = coupons.find((c) => c.code.toUpperCase() === code && c.active);
    if (!found) {
      setCouponError(t(lang, 'কুপন কোডটি সঠিক নয় বা মেয়াদ শেষ।', 'Invalid or inactive coupon code.'));
      return;
    }
    if (subtotal < found.minOrder) {
      setCouponError(
        t(
          lang,
          `এই কুপনের জন্য ন্যূনতম ${formatBDT(found.minOrder)} অর্ডার প্রয়োজন।`,
          `Minimum order of ${formatBDT(found.minOrder)} required.`
        )
      );
      return;
    }
    onApplyCoupon(found);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print">
      <div className="absolute inset-0 bg-[#13221D]/40" onClick={onClose} />
      <aside className="relative w-full max-w-md bg-white h-full flex flex-col border-l border-[#DCE5E1]">
        <div className="px-6 py-4 border-b border-[#DCE5E1] flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[#13221D]">
            {t(lang, 'শপিং কার্ট', 'Shopping Cart')} ({items.reduce((s, i) => s + i.qty, 0)})
          </h2>
          <button
            type="button"
            aria-label="Close cart"
            onClick={onClose}
            className="p-2 text-[#4F635B] hover:text-[#13221D] rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-[#EDF2F0]">
          {items.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-sm text-[#4F635B]">{t(lang, 'আপনার কার্ট বর্তমানে খালি।', 'Your cart is currently empty.')}</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-4 px-4 py-2 text-sm font-medium text-[#0B6B4F] bg-[#EBF5F1] rounded-lg hover:bg-[#DFF1EA]"
              >
                {t(lang, 'পণ্য দেখুন', 'Continue Shopping')}
              </button>
            </div>
          ) : (
            items.map((item) => {
              const sellable = Math.max(0, item.product.availableStock - item.product.reservedStock);
              const unit = item.product.discountPrice && item.product.discountPrice < item.product.sellingPrice
                ? item.product.discountPrice
                : item.product.sellingPrice;
              const title = lang === 'bn' ? item.product.bnName || item.product.name : item.product.name;
              return (
                <div key={item.product.id} className="py-4 flex gap-4">
                  <div className="w-20 h-16 rounded-lg overflow-hidden bg-[#F1F5F3] shrink-0">
                    <img
                      src={item.product.imageUrl}
                      alt={title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[#13221D] truncate">{title}</p>
                    <p className="text-xs text-[#72857E] mt-0.5 tabular-nums">
                      {formatBDT(unit)} · {item.product.packSize}
                    </p>
                    {item.qty >= sellable && (
                      <p className="text-xs text-[#9A5B00] mt-1">
                        {t(lang, `সর্বোচ্চ বিক্রয়যোগ্য স্টক: ${sellable}`, `Max sellable stock: ${sellable}`)}
                      </p>
                    )}
                    <div className="mt-2.5 flex items-center justify-between">
                      <div className="inline-flex items-center border border-[#DCE5E1] rounded-lg">
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={() => onUpdateQty(item.product.id, -1)}
                          className="p-1.5 text-[#4F635B] hover:text-[#13221D]"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-3 text-sm font-medium tabular-nums">{item.qty}</span>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          disabled={item.qty >= sellable}
                          onClick={() => onUpdateQty(item.product.id, 1)}
                          className="p-1.5 text-[#4F635B] hover:text-[#13221D] disabled:opacity-40"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-semibold tabular-nums">{formatBDT(unit * item.qty)}</span>
                        <button
                          type="button"
                          aria-label="Remove item"
                          onClick={() => onRemove(item.product.id)}
                          className="text-[#72857E] hover:text-[#B91C1C]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {items.length > 0 && (
          <div className="p-6 border-t border-[#DCE5E1] bg-[#F7F9F8] space-y-4">
            <div className="flex gap-2">
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                placeholder={t(lang, 'কুপন কোড (যেমন WELCOME5)', 'Coupon code (e.g. WELCOME5)')}
                className="flex-1 px-3 py-2 text-sm bg-white border border-[#DCE5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B6B4F]"
              />
              <button
                type="button"
                onClick={handleApplyCoupon}
                className="px-4 py-2 text-sm font-medium text-[#0B6B4F] bg-white border border-[#0B6B4F] rounded-lg hover:bg-[#EBF5F1] whitespace-nowrap"
              >
                {t(lang, 'প্রয়োগ', 'Apply')}
              </button>
            </div>
            {couponError && <p className="text-xs text-[#B91C1C]">{couponError}</p>}
            {appliedCoupon && (
              <div className="flex items-center justify-between text-xs text-[#0B6B4F]">
                <span>
                  {t(lang, 'কুপন প্রয়োগ করা হয়েছে:', 'Coupon applied:')} {appliedCoupon.code}
                </span>
                <button type="button" onClick={() => onApplyCoupon(null)} className="underline">
                  {t(lang, 'সরান', 'Remove')}
                </button>
              </div>
            )}

            <div className="space-y-1.5 text-sm tabular-nums">
              <div className="flex justify-between text-[#4F635B]">
                <span>{t(lang, 'সাবটোটাল', 'Subtotal')}</span>
                <span>{formatBDT(subtotal)}</span>
              </div>
              {couponDiscount > 0 && (
                <div className="flex justify-between text-[#0B6B4F]">
                  <span>{t(lang, 'কুপন ছাড়', 'Coupon Discount')}</span>
                  <span>-{formatBDT(couponDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between font-semibold text-base text-[#13221D] pt-2 border-t border-[#DCE5E1]">
                <span>{t(lang, 'আনুমানিক মোট', 'Estimated Total')}</span>
                <span>{formatBDT(Math.max(0, subtotal - couponDiscount))}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onCheckout}
              className="w-full py-3 text-sm font-semibold text-white bg-[#0B6B4F] rounded-lg hover:bg-[#08543E] transition-colors"
            >
              {t(lang, 'চেকআউটে যান', 'Proceed to Checkout')}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
