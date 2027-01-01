import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Package, Search, Trash2, X } from 'lucide-react';
import { formatBDT, t, UI_COPY } from '../lib/i18n';
import { isSafeMediaUrl } from '../lib/mediaUtils';
import { INITIAL_CATEGORIES } from '../lib/seedData';
import type { Language, Product } from '../lib/types';

interface SmartSearchModalProps {
  open: boolean;
  lang: Language;
  products: Product[];
  initialQuery?: string;
  onClose: () => void;
  onSelectProduct: (product: Product) => void;
  onViewAllResults: (query: string) => void;
}

const HISTORY_KEY = 'rp_search_history_v1';
const MAX_HISTORY = 8;

function loadHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string').slice(0, MAX_HISTORY) : [];
  } catch {
    return [];
  }
}

export function SmartSearchModal({
  open,
  lang,
  products,
  initialQuery = '',
  onClose,
  onSelectProduct,
  onViewAllResults,
}: SmartSearchModalProps) {
  const [query, setQuery] = useState(initialQuery);
  const [history, setHistory] = useState<string[]>(() => loadHistory());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery(initialQuery);
      setHistory(loadHistory());
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open, initialQuery]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const categoryLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    INITIAL_CATEGORIES.forEach((c) => {
      map.set(c.slug, lang === 'bn' ? c.bnName : c.name);
      map.set(c.slug.toLowerCase(), `${c.name} ${c.bnName}`.toLowerCase());
    });
    return map;
  }, [lang]);

  const saveSearchTerm = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    const next = [clean, ...history.filter((h) => h.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_HISTORY);
    setHistory(next);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const removeHistoryItem = (term: string) => {
    const next = history.filter((h) => h !== term);
    setHistory(next);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  };

  const clearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {
      // Ignore
    }
  };

  const results = useMemo(() => {
    const online = products.filter((p) => p.onlineVisible);
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return online
      .filter((p) => {
        const catObj = INITIAL_CATEGORIES.find((c) => c.slug === p.category);
        const catText = `${p.category} ${catObj?.name || ''} ${catObj?.bnName || ''}`.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.bnName.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.generic.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          catText.includes(q)
        );
      })
      .slice(0, 16);
  }, [products, query]);

  if (!open) return null;

  const submitAll = (raw?: string) => {
    const term = (raw ?? query).trim();
    if (term) saveSearchTerm(term);
    onViewAllResults(term);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-[#064030]/45 backdrop-blur-xs p-0 sm:p-4 sm:pt-12 no-print">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t(lang, 'স্মার্ট পণ্য অনুসন্ধান', 'Smart product search')}
        className="relative w-full h-full sm:h-auto sm:max-h-[82vh] sm:max-w-2xl bg-white sm:rounded-2xl border border-[#D8E3DE] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Search Input Header */}
        <div className="p-3 sm:p-4 border-b border-[#D8E3DE] flex items-center gap-2 bg-[#F8FAF9]">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#0B6E52] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submitAll();
                }
              }}
              placeholder={t(
                lang,
                'ওষুধ (বাংলা/English), ব্র্যান্ড বা ক্যাটাগরি খুঁজুন...',
                'Search Bangla/English name, brand, generic or category...'
              )}
              className="w-full h-11 pl-10 pr-10 text-sm bg-white border border-[#C6D5CE] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0B6E52] focus:border-[#0B6E52]"
            />
            {query && (
              <button
                type="button"
                aria-label={t(lang, 'মুছুন', 'Clear search')}
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-[#6E857C] hover:text-[#0F1F1A]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(lang, 'বন্ধ করুন', 'Close search')}
            className="min-h-[44px] px-3 text-sm font-semibold text-[#4C635A] hover:text-[#0F1F1A] rounded-xl hover:bg-[#EDF2F0] shrink-0"
          >
            {t(lang, 'বন্ধ', 'Close')}
          </button>
        </div>

        {/* Scrollable Suggestions / History Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-5">
          {!query.trim() && (
            <>
              {history.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-[#4C635A]">
                      {t(lang, 'সাম্প্রতিক অনুসন্ধান', 'Recent searches')}
                    </h3>
                    <button
                      type="button"
                      onClick={clearHistory}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#6E857C] hover:text-[#B91C1C]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {t(lang, 'সব মুছুন', 'Clear all')}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {history.map((term) => (
                      <div
                        key={term}
                        className="inline-flex items-center bg-[#F4F7F5] border border-[#D8E3DE] rounded-lg overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setQuery(term);
                            saveSearchTerm(term);
                          }}
                          className="inline-flex items-center gap-1.5 pl-3 pr-2 py-2 text-xs font-medium text-[#0F1F1A] hover:bg-[#EEF7F3] min-h-[36px]"
                        >
                          <Clock className="w-3.5 h-3.5 text-[#6E857C]" />
                          <span>{term}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${term}`}
                          onClick={() => removeHistoryItem(term)}
                          className="px-2 py-2 text-[#6E857C] hover:text-[#B91C1C]"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-[#4C635A]">
                  {t(lang, 'জনপ্রিয় ক্যাটাগরি', 'Browse categories')}
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {INITIAL_CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        const label = lang === 'bn' ? c.bnName : c.name;
                        setQuery(label);
                        saveSearchTerm(label);
                      }}
                      className="min-h-[44px] px-3 py-2 text-left text-xs font-medium bg-white border border-[#D8E3DE] rounded-xl hover:border-[#0B6E52] hover:bg-[#F7FBF9] transition-colors truncate"
                    >
                      {lang === 'bn' ? c.bnName : c.name}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {query.trim() && results.length === 0 && (
            <div className="py-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#EEF7F3] text-[#0B6E52] flex items-center justify-center mx-auto">
                <Search className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-[#0F1F1A]">
                {t(lang, `"${query}" এর জন্য কোনো পণ্য পাওয়া যায়নি`, `No products found for "${query}"`)}
              </p>
              <p className="text-xs text-[#6E857C] max-w-xs mx-auto">
                {t(
                  lang,
                  'বানান যাচাই করুন অথবা বাংলা/ইংরেজি নাম, ব্র্যান্ড বা জেনেরিক নাম দিয়ে খুঁজুন।',
                  'Try a different spelling, Bangla or English name, brand, or generic name.'
                )}
              </p>
            </div>
          )}

          {query.trim() && results.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#6E857C] pb-1">
                <span>
                  {t(lang, `${results.length}টি তাৎক্ষণিক ফলাফল`, `${results.length} instant suggestions`)}
                </span>
                <button
                  type="button"
                  onClick={() => submitAll()}
                  className="font-semibold text-[#0B6E52] hover:underline"
                >
                  {t(lang, 'সব ফলাফল দেখুন', 'View all results')}
                </button>
              </div>
              <div className="divide-y divide-[#EDF2F0] border border-[#D8E3DE] rounded-xl overflow-hidden bg-white">
                {results.map((p) => {
                  const hasDiscount = Boolean(p.discountPrice && p.discountPrice < p.sellingPrice);
                  const effectivePrice = hasDiscount ? (p.discountPrice as number) : p.sellingPrice;
                  const sellable = Math.max(0, p.availableStock - p.reservedStock);
                  const title = lang === 'bn' ? p.bnName || p.name : p.name;
                  const categoryLabel = categoryLabelMap.get(p.category) || p.category;
                  const hasImg = isSafeMediaUrl(p.imageUrl);

                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        saveSearchTerm(query);
                        onSelectProduct(p);
                        onClose();
                      }}
                      className="w-full p-3 flex items-center gap-3 text-left hover:bg-[#F7FBF9] active:bg-[#EEF7F3] transition-colors min-h-[64px]"
                    >
                      <div className="w-12 h-12 rounded-lg bg-[#EEF3F0] border border-[#D8E3DE] overflow-hidden shrink-0 flex items-center justify-center">
                        {hasImg ? (
                          <img
                            src={p.imageUrl}
                            alt={title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Package className="w-5 h-5 text-[#0B6E52] opacity-75" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[#0F1F1A] truncate">{title}</p>
                        <p className="text-[11px] text-[#6E857C] truncate mt-0.5">
                          {p.brand}
                          <span aria-hidden="true"> · </span>
                          {categoryLabel}
                          <span aria-hidden="true"> · </span>
                          <span className={sellable > 0 ? 'text-[#0B6E52] font-medium' : 'text-[#B91C1C] font-medium'}>
                            {sellable > 0
                              ? t(lang, UI_COPY.inStock.bn, UI_COPY.inStock.en)
                              : t(lang, UI_COPY.outOfStock.bn, UI_COPY.outOfStock.en)}
                          </span>
                        </p>
                      </div>

                      <div className="text-right shrink-0 tabular-nums">
                        <p className="text-sm font-bold text-[#064030]">{formatBDT(effectivePrice)}</p>
                        {hasDiscount && (
                          <p className="text-[11px] text-[#6E857C] line-through">{formatBDT(p.sellingPrice)}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
