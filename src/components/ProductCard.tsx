import { useState } from 'react';
import { Check, Package, Play, Share2 } from 'lucide-react';
import { formatBDT, t, UI_COPY } from '../lib/i18n';
import { isSafeMediaUrl, parseSafeVideoUrl, shareProductOnline } from '../lib/mediaUtils';
import type { Language, Product } from '../lib/types';

interface ProductCardProps {
  product: Product;
  lang: Language;
  onSelect: (product: Product) => void;
  onAddToCart: (product: Product) => void;
}

export function ProductCard({ product, lang, onSelect, onAddToCart }: ProductCardProps) {
  const [imgError, setImgError] = useState(false);
  const [copied, setCopied] = useState(false);

  const hasDiscount = Boolean(product.discountPrice && product.discountPrice < product.sellingPrice);
  const discountPct = hasDiscount
    ? Math.round(((product.sellingPrice - (product.discountPrice as number)) / product.sellingPrice) * 100)
    : 0;
  const effectivePrice = hasDiscount ? (product.discountPrice as number) : product.sellingPrice;
  const sellable = Math.max(0, product.availableStock - product.reservedStock);
  const title = lang === 'bn' ? product.bnName || product.name : product.name;
  const hasImage = isSafeMediaUrl(product.imageUrl) && !imgError;
  const hasVideo = Boolean(parseSafeVideoUrl(product.videoUrl));

  const handleShare = async () => {
    try {
      const outcome = await shareProductOnline({
        title,
        priceLabel: formatBDT(effectivePrice),
        productId: product.id,
      });
      if (outcome === 'copied') {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      setCopied(false);
    }
  };

  return (
    <article className="group bg-white border border-[#D8E3DE] rounded-xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0B6E52]/50">
      <div className="relative aspect-[4/3] w-full bg-[#EEF3F0] overflow-hidden">
        <button
          type="button"
          onClick={() => onSelect(product)}
          className="w-full h-full block text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6E52]"
        >
          {hasImage ? (
            <img
              src={product.imageUrl}
              alt={title}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-[#EEF7F3] text-[#0B6E52] p-4">
              <Package className="w-8 h-8 mb-2 opacity-70" />
              <span className="text-xs font-medium text-center line-clamp-2">{title}</span>
            </div>
          )}
        </button>

        {hasDiscount && discountPct > 0 && (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-[#B91C1C] text-white text-[11px] font-bold tracking-tight tabular-nums">
            -{discountPct}%
          </span>
        )}

        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
          {hasVideo && (
            <button
              type="button"
              aria-label={t(lang, 'ভিডিও দেখুন', 'Watch video')}
              onClick={() => onSelect(product)}
              className="p-2 rounded-lg bg-white/95 text-[#064030] hover:bg-[#064030] hover:text-white transition-colors border border-[#D8E3DE]"
            >
              <Play className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            aria-label={t(lang, 'পণ্য শেয়ার করুন', 'Share product')}
            onClick={handleShare}
            className="p-2 rounded-lg bg-white/95 text-[#273D35] hover:bg-[#0B6E52] hover:text-white transition-colors border border-[#D8E3DE]"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#0B6E52] group-hover:text-white" /> : <Share2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      <div className="p-4 flex flex-col flex-1 gap-2">
        <div className="text-xs text-[#4C635A] flex items-center gap-1.5 truncate">
          <span className="truncate">{product.brand}</span>
          <span aria-hidden="true">·</span>
          <span className="shrink-0">{product.packSize}</span>
        </div>

        <button
          type="button"
          onClick={() => onSelect(product)}
          className="text-left font-semibold text-[15px] leading-snug text-[#0F1F1A] hover:text-[#0B6E52] transition-colors line-clamp-2"
        >
          {title}
        </button>

        <div className="text-xs text-[#6E857C] flex items-center gap-1.5">
          <span>
            {sellable > 0
              ? t(lang, UI_COPY.inStock.bn, UI_COPY.inStock.en)
              : t(lang, UI_COPY.outOfStock.bn, UI_COPY.outOfStock.en)}
          </span>
          {product.rxRequired && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#9A5B00] font-medium">{t(lang, 'প্রেসক্রিপশন', 'Rx Review')}</span>
            </>
          )}
          {hasVideo && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#0B6E52] font-medium">{t(lang, 'ভিডিও আছে', 'Video')}</span>
            </>
          )}
        </div>

        <div className="mt-auto pt-3 border-t border-[#EDF2F0] flex items-center justify-between gap-2">
          <div className="min-w-0 tabular-nums">
            <div className="flex items-baseline gap-2">
              <span className="text-base font-bold text-[#0F1F1A]">{formatBDT(effectivePrice)}</span>
              {hasDiscount && (
                <span className="text-xs text-[#6E857C] line-through">{formatBDT(product.sellingPrice)}</span>
              )}
            </div>
            {hasDiscount && (
              <p className="text-[11px] font-medium text-[#B91C1C]">
                {t(lang, `সাশ্রয় ${formatBDT(product.sellingPrice - effectivePrice)}`, `Save ${formatBDT(product.sellingPrice - effectivePrice)}`)}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={sellable <= 0}
            onClick={() => onAddToCart(product)}
            className="px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors disabled:bg-[#EDF2F0] disabled:text-[#6E857C] disabled:cursor-not-allowed bg-[#EEF7F3] text-[#0B6E52] hover:bg-[#0B6E52] hover:text-white"
          >
            {sellable > 0 ? t(lang, 'যোগ করুন', 'Add') : t(lang, 'শেষ', 'Out')}
          </button>
        </div>
      </div>
    </article>
  );
}
