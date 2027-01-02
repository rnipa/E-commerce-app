import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ClipboardCheck,
  Download,
  FileDown,
  FileScan,
  Folder,
  History,
  Pencil,
  Printer,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { exportCsv } from '../lib/exportUtils';
import { todayDhakaIso } from '../lib/creditInterest';
import { daysUntil, formatBDT, formatDateDhaka, t } from '../lib/i18n';
import { INITIAL_CATEGORIES } from '../lib/seedData';
import type {
  Batch,
  BusinessSettings,
  Language,
  Product,
  ProductInternal,
  StockMovement,
} from '../lib/types';

interface StockManagementTabProps {
  lang: Language;
  settings: BusinessSettings;
  products: Product[];
  productInternals: ProductInternal[];
  batches: Batch[];
  stockMovements: StockMovement[];
  onAdjustStock: (product: Product, newStock: number, reason: string) => Promise<void>;
  onRefreshStock: () => Promise<void>;
  onOpenInvoiceScanner?: () => void;
  onStatus: (msg: string) => void;
}

type SearchMode = 'all' | 'barcode' | 'sku' | 'name';
type TreeMode = 'category' | 'generic';
type PrintMode = 'stock' | 'count' | null;

export function StockManagementTab({
  lang,
  settings,
  products,
  productInternals,
  batches,
  stockMovements,
  onAdjustStock,
  onRefreshStock,
  onOpenInvoiceScanner,
  onStatus,
}: StockManagementTabProps) {
  const [treeMode, setTreeMode] = useState<TreeMode>('category');
  const [selectedNode, setSelectedNode] = useState<string>('__all__');
  const [searchMode, setSearchMode] = useState<SearchMode>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Quick toggle switches matching reference layout
  const [showNegative, setShowNegative] = useState(false);
  const [showLow, setShowLow] = useState(false);
  const [showNonZero, setShowNonZero] = useState(false);
  const [showZero, setShowZero] = useState(false);

  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickMode, setQuickMode] = useState<'set' | 'delta'>('set');
  const [quickValue, setQuickValue] = useState('');
  const [quickReason, setQuickReason] = useState('Physical stock count');
  const [quickBusy, setQuickBusy] = useState(false);
  const [printMode, setPrintMode] = useState<PrintMode>(null);

  const costMap = useMemo(() => {
    const map = new Map<string, number>();
    productInternals.forEach((pi) => map.set(pi.productId, pi.purchasePrice));
    return map;
  }, [productInternals]);

  const expiringMap = useMemo(() => {
    const map = new Map<string, 'expired' | 'soon'>();
    for (const b of batches) {
      if (b.availableQty <= 0) continue;
      const d = daysUntil(b.expiryDate);
      if (d < 0) map.set(b.productId, 'expired');
      else if (d <= 30 && map.get(b.productId) !== 'expired') map.set(b.productId, 'soon');
    }
    return map;
  }, [batches]);

  // Left tree nodes with live counts
  const treeNodes = useMemo(() => {
    const counts = new Map<string, number>();
    if (treeMode === 'category') {
      products.forEach((p) => {
        counts.set(p.category, (counts.get(p.category) || 0) + 1);
      });
      const catNames = new Map(INITIAL_CATEGORIES.map((c) => [c.slug, lang === 'bn' ? c.bnName : c.name]));
      return Array.from(counts.entries())
        .map(([key, count]) => ({ key, label: catNames.get(key) || key, count }))
        .sort((a, b) => a.label.localeCompare(b.label));
    }
    products.forEach((p) => {
      const g = p.generic?.trim() || 'Unspecified';
      counts.set(g, (counts.get(g) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([key, count]) => ({ key, label: key, count }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [products, treeMode, lang]);

  // Global status counts for the top-right red/blue/green counters
  const stockCounts = useMemo(() => {
    let negativeOrZero = 0;
    let low = 0;
    let inStock = 0;
    for (const p of products) {
      if (p.availableStock <= 0) negativeOrZero += 1;
      else if (p.availableStock <= p.reorderLevel) low += 1;
      else inStock += 1;
    }
    return { negativeOrZero, low, inStock };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const anyToggle = showNegative || showLow || showNonZero || showZero;
    return products
      .filter((p) => {
        if (selectedNode !== '__all__') {
          if (treeMode === 'category' && p.category !== selectedNode) return false;
          if (treeMode === 'generic' && (p.generic?.trim() || 'Unspecified') !== selectedNode) return false;
        }
        if (anyToggle) {
          const matchesNeg = showNegative && p.availableStock < 0;
          const matchesLow = showLow && p.availableStock > 0 && p.availableStock <= p.reorderLevel;
          const matchesNonZero = showNonZero && p.availableStock > 0;
          const matchesZero = showZero && p.availableStock === 0;
          if (!matchesNeg && !matchesLow && !matchesNonZero && !matchesZero) return false;
        }
        if (q) {
          if (searchMode === 'barcode') return p.barcode.toLowerCase().includes(q);
          if (searchMode === 'sku') return p.sku.toLowerCase().includes(q);
          if (searchMode === 'name') {
            return p.name.toLowerCase().includes(q) || p.bnName.toLowerCase().includes(q);
          }
          return (
            p.name.toLowerCase().includes(q) ||
            p.bnName.toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q) ||
            p.barcode.toLowerCase().includes(q) ||
            p.generic.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [products, selectedNode, treeMode, showNegative, showLow, showNonZero, showZero, searchMode, searchQuery]);

  const selectedProduct = useMemo(() => {
    if (!selectedProductId) return filteredProducts[0] || null;
    return filteredProducts.find((p) => p.id === selectedProductId) || filteredProducts[0] || null;
  }, [filteredProducts, selectedProductId]);

  const valuation = useMemo(() => {
    let totalQty = 0;
    let totalCost = 0;
    let totalSale = 0;
    for (const p of filteredProducts) {
      const qty = Math.max(0, p.availableStock);
      const unitCost = costMap.get(p.id) ?? 0;
      const unitSale = p.discountPrice && p.discountPrice < p.sellingPrice ? p.discountPrice : p.sellingPrice;
      totalQty += p.availableStock;
      totalCost += qty * unitCost;
      totalSale += qty * unitSale;
    }
    const potentialProfit = totalSale - totalCost;
    const marginPct = totalSale > 0 ? Math.round((potentialProfit / totalSale) * 100) : 0;
    return {
      totalQty,
      totalCost: Number(totalCost.toFixed(2)),
      totalSale: Number(totalSale.toFixed(2)),
      potentialProfit: Number(potentialProfit.toFixed(2)),
      marginPct,
    };
  }, [filteredProducts, costMap]);

  const productHistory = useMemo(() => {
    if (!selectedProduct) return [];
    return stockMovements
      .filter((m) => m.productId === selectedProduct.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [stockMovements, selectedProduct]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshStock();
      onStatus(t(lang, 'স্টক ডেটা রিফ্রেশ করা হয়েছে।', 'Stock data refreshed.'));
    } finally {
      setRefreshing(false);
    }
  };

  const openQuickInventory = (p: Product) => {
    setSelectedProductId(p.id);
    setQuickMode('set');
    setQuickValue(String(p.availableStock));
    setQuickReason('Physical stock count');
    setQuickOpen(true);
  };

  const handleQuickSave = async () => {
    if (!selectedProduct) return;
    const val = Number(quickValue);
    if (!Number.isFinite(val)) return;
    const targetStock =
      quickMode === 'set' ? Math.max(0, Math.round(val)) : Math.max(0, Math.round(selectedProduct.availableStock + val));
    setQuickBusy(true);
    try {
      await onAdjustStock(selectedProduct, targetStock, quickReason.trim() || 'Quick inventory adjustment');
      setQuickOpen(false);
      onStatus(
        t(
          lang,
          `${selectedProduct.bnName || selectedProduct.name}-এর স্টক ${selectedProduct.availableStock} → ${targetStock} আপডেট হয়েছে।`,
          `Adjusted ${selectedProduct.name} stock: ${selectedProduct.availableStock} → ${targetStock}.`
        )
      );
    } finally {
      setQuickBusy(false);
    }
  };

  const triggerPrint = (mode: 'stock' | 'count') => {
    setPrintMode(mode);
    window.setTimeout(() => {
      window.print();
    }, 150);
  };

  const handleExportCsv = () => {
    exportCsv(
      `stock-report-${todayDhakaIso()}.csv`,
      filteredProducts.map((p) => {
        const unitCost = costMap.get(p.id) ?? 0;
        const unitSale = p.discountPrice && p.discountPrice < p.sellingPrice ? p.discountPrice : p.sellingPrice;
        const costVal = Number((Math.max(0, p.availableStock) * unitCost).toFixed(2));
        const saleVal = Number((Math.max(0, p.availableStock) * unitSale).toFixed(2));
        return {
          sku: p.sku,
          barcode: p.barcode,
          name: p.name,
          bnName: p.bnName,
          generic: p.generic,
          category: p.category,
          quantity: p.availableStock,
          reserved: p.reservedStock,
          unit: p.dosageForm,
          reorderLevel: p.reorderLevel,
          unitCost,
          costValue: costVal,
          salePrice: unitSale,
          saleValue: saleVal,
          estProfit: Number((saleVal - costVal).toFixed(2)),
        };
      })
    );
  };

  const shopName = lang === 'bn' ? settings.businessNameBn || settings.businessName : settings.businessName;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1F1A]">
            {t(lang, 'স্টক ম্যানেজমেন্ট', 'Stock Management')}
          </h1>
          <p className="text-xs text-[#4C635A]">
            {t(
              lang,
              'ক্যাটাগরি বা জেনেরিক অনুযায়ী স্টক, মোট ক্রয়মূল্য ও বিক্রয়মূল্য দেখুন এবং দ্রুত স্টক সমন্বয় করুন।',
              'Browse inventory by category or generic, monitor cost & sale valuation, audit movements, and run quick stock counts.'
            )}
          </p>
        </div>
      </div>

      {/* Top Aronium-inspired Action Toolbar */}
      <div className="bg-white border border-[#D8E3DE] rounded-xl p-2.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={refreshing}
          onClick={handleRefresh}
          className="inline-flex flex-col items-center justify-center min-w-[68px] px-2.5 py-1.5 text-[11px] font-medium text-[#273D35] hover:bg-[#EEF7F3] hover:text-[#0B6E52] rounded-lg"
        >
          <RefreshCw className={`w-4 h-4 mb-0.5 ${refreshing ? 'animate-spin' : ''}`} />
          {t(lang, 'রিফ্রেশ', 'Refresh')}
        </button>

        <button
          type="button"
          disabled={!selectedProduct}
          onClick={() => selectedProduct && setHistoryOpen(true)}
          className="inline-flex flex-col items-center justify-center min-w-[78px] px-2.5 py-1.5 text-[11px] font-medium text-[#273D35] hover:bg-[#EEF7F3] hover:text-[#0B6E52] rounded-lg disabled:opacity-35"
        >
          <History className="w-4 h-4 mb-0.5" />
          {t(lang, 'স্টক হিস্ট্রি', 'Stock history')}
        </button>

        <div className="h-7 w-px bg-[#D8E3DE] mx-1" />

        <button
          type="button"
          onClick={() => triggerPrint('stock')}
          className="inline-flex flex-col items-center justify-center min-w-[64px] px-2.5 py-1.5 text-[11px] font-medium text-[#273D35] hover:bg-[#EEF7F3] hover:text-[#0B6E52] rounded-lg"
        >
          <Printer className="w-4 h-4 mb-0.5" />
          {t(lang, 'প্রিন্ট', 'Print')}
        </button>

        <button
          type="button"
          onClick={() => triggerPrint('stock')}
          className="inline-flex flex-col items-center justify-center min-w-[72px] px-2.5 py-1.5 text-[11px] font-medium text-[#273D35] hover:bg-[#EEF7F3] hover:text-[#0B6E52] rounded-lg"
        >
          <FileDown className="w-4 h-4 mb-0.5" />
          {t(lang, 'PDF সেভ', 'Save PDF')}
        </button>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex flex-col items-center justify-center min-w-[72px] px-2.5 py-1.5 text-[11px] font-medium text-[#273D35] hover:bg-[#EEF7F3] hover:text-[#0B6E52] rounded-lg"
        >
          <Download className="w-4 h-4 mb-0.5" />
          {t(lang, 'Excel / CSV', 'Excel / CSV')}
        </button>

        <button
          type="button"
          onClick={() => triggerPrint('count')}
          className="inline-flex flex-col items-center justify-center min-w-[96px] px-2.5 py-1.5 text-[11px] font-medium text-[#273D35] hover:bg-[#EEF7F3] hover:text-[#0B6E52] rounded-lg"
        >
          <ClipboardCheck className="w-4 h-4 mb-0.5" />
          {t(lang, 'কাউন্ট রিপোর্ট', 'Count report')}
        </button>

        <button
          type="button"
          disabled={!selectedProduct}
          onClick={() => selectedProduct && openQuickInventory(selectedProduct)}
          className="inline-flex flex-col items-center justify-center min-w-[88px] px-2.5 py-1.5 text-[11px] font-semibold text-[#0B6E52] bg-[#EEF7F3] hover:bg-[#DCF2E9] rounded-lg disabled:opacity-35"
        >
          <Pencil className="w-4 h-4 mb-0.5" />
          {t(lang, 'কুইক স্টক', 'Quick inventory')}
        </button>

        {onOpenInvoiceScanner && (
          <button
            type="button"
            onClick={onOpenInvoiceScanner}
            className="inline-flex flex-col items-center justify-center min-w-[96px] px-3 py-1.5 text-[11px] font-semibold text-white bg-[#0B6E52] hover:bg-[#095942] rounded-lg shadow-sm"
          >
            <FileScan className="w-4 h-4 mb-0.5" />
            {t(lang, 'ইনভয়েস স্ক্যান', 'Scan invoice')}
          </button>
        )}

        {/* Live Status Counter Squares (matching reference) */}
        <div className="ml-auto flex items-center gap-1.5 text-[11px] font-bold tabular-nums pr-1">
          <button
            type="button"
            onClick={() => {
              setShowZero(true);
              setShowNegative(true);
              setShowLow(false);
              setShowNonZero(false);
            }}
            title={t(lang, 'স্টক শেষ / শূন্য', 'Out of stock / Zero')}
            className="px-2 py-1 rounded bg-[#B91C1C] text-white min-w-[34px] text-center"
          >
            {stockCounts.negativeOrZero}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowLow(true);
              setShowZero(false);
              setShowNegative(false);
              setShowNonZero(false);
            }}
            title={t(lang, 'কম স্টক (রিঅর্ডার)', 'Low stock')}
            className="px-2 py-1 rounded bg-[#C47A12] text-white min-w-[34px] text-center"
          >
            {stockCounts.low}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowNonZero(true);
              setShowLow(false);
              setShowZero(false);
              setShowNegative(false);
            }}
            title={t(lang, 'স্টকে আছে', 'In stock')}
            className="px-2 py-1 rounded bg-[#0B6E52] text-white min-w-[34px] text-center"
          >
            {stockCounts.inStock}
          </button>
        </div>
      </div>

      {/* Main Split: Left Tree + Right Filters & Stock Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Folder Tree: Categories / Generics */}
        <aside className="lg:col-span-3 bg-white border border-[#D8E3DE] rounded-xl overflow-hidden">
          <div className="p-2 bg-[#F4F7F5] border-b border-[#D8E3DE] flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setTreeMode('category');
                setSelectedNode('__all__');
              }}
              className={`flex-1 py-1 text-[11px] font-semibold rounded-md ${
                treeMode === 'category' ? 'bg-[#0B6E52] text-white' : 'text-[#4C635A] hover:bg-white'
              }`}
            >
              {t(lang, 'বিভাগ', 'Categories')}
            </button>
            <button
              type="button"
              onClick={() => {
                setTreeMode('generic');
                setSelectedNode('__all__');
              }}
              className={`flex-1 py-1 text-[11px] font-semibold rounded-md ${
                treeMode === 'generic' ? 'bg-[#0B6E52] text-white' : 'text-[#4C635A] hover:bg-white'
              }`}
            >
              {t(lang, 'জেনেরিক', 'Generics')}
            </button>
          </div>
          <div className="max-h-[470px] overflow-y-auto divide-y divide-[#F1F5F3] text-xs">
            <button
              type="button"
              onClick={() => setSelectedNode('__all__')}
              className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors ${
                selectedNode === '__all__' ? 'bg-[#EEF7F3] text-[#0B6E52] font-semibold' : 'text-[#273D35] hover:bg-[#FAFCFB]'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Folder className="w-3.5 h-3.5 shrink-0" />
                {t(lang, 'সকল পণ্য', 'All Products')}
              </span>
              <span className="tabular-nums text-[11px] opacity-80">{products.length}</span>
            </button>
            {treeNodes.map((n) => (
              <button
                key={n.key}
                type="button"
                onClick={() => setSelectedNode(n.key)}
                className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors ${
                  selectedNode === n.key ? 'bg-[#EEF7F3] text-[#0B6E52] font-semibold' : 'text-[#273D35] hover:bg-[#FAFCFB]'
                }`}
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Folder className="w-3.5 h-3.5 shrink-0 opacity-75" />
                  <span className="truncate">{n.label}</span>
                </span>
                <span className="tabular-nums text-[11px] opacity-80">{n.count}</span>
              </button>
            ))}
          </div>
        </aside>

        {/* Right Panel: Filter Switches + Search + Table + Valuation Totals */}
        <div className="lg:col-span-9 space-y-3">
          {/* Switches + Search Bar */}
          <div className="bg-white border border-[#D8E3DE] rounded-xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#273D35]">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input type="checkbox" checked={showNegative} onChange={(e) => setShowNegative(e.target.checked)} />
                  {t(lang, 'নেগেটিভ', 'Negative qty')}
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input type="checkbox" checked={showLow} onChange={(e) => setShowLow(e.target.checked)} />
                  {t(lang, 'কম স্টক', 'Low stock')}
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input type="checkbox" checked={showNonZero} onChange={(e) => setShowNonZero(e.target.checked)} />
                  {t(lang, 'স্টকে আছে (>০)', 'Non-zero qty')}
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input type="checkbox" checked={showZero} onChange={(e) => setShowZero(e.target.checked)} />
                  {t(lang, 'শূন্য স্টক (=০)', 'Zero qty')}
                </label>
                {(showNegative || showLow || showNonZero || showZero) && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNegative(false);
                      setShowLow(false);
                      setShowNonZero(false);
                      setShowZero(false);
                    }}
                    className="text-[11px] text-[#0B6E52] underline"
                  >
                    {t(lang, 'রিসেট', 'Reset')}
                  </button>
                )}
              </div>
              <span className="font-semibold text-[#0F1F1A] tabular-nums">
                {t(lang, 'পণ্য সংখ্যা:', 'Products count:')} {filteredProducts.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex border border-[#D8E3DE] rounded-lg overflow-hidden text-[11px]">
                {([
                  { id: 'all', label: t(lang, 'সকল', 'All') },
                  { id: 'barcode', label: t(lang, 'বারকোড', 'Barcode') },
                  { id: 'sku', label: 'SKU' },
                  { id: 'name', label: t(lang, 'নাম', 'Name') },
                ] as { id: SearchMode; label: string }[]).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSearchMode(m.id)}
                    className={`px-2.5 py-1.5 font-medium ${
                      searchMode === m.id ? 'bg-[#0B6E52] text-white' : 'bg-[#F4F7F5] text-[#4C635A] hover:bg-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-[#6E857C] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t(lang, 'পণ্যের নাম, SKU, বারকোড বা জেনেরিক খুঁজুন...', 'Search product name, SKU, barcode, or generic...')}
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#D8E3DE] rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Stock Grid */}
          <div className="bg-white border border-[#D8E3DE] rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F4F7F5] text-left text-[#4C635A] border-b border-[#D8E3DE] sticky top-0 z-10">
                  <tr>
                    <th className="py-2.5 px-3 w-6" />
                    <th className="py-2.5 px-3">SKU</th>
                    <th className="py-2.5 px-3">{t(lang, 'পণ্যের নাম', 'Name')}</th>
                    <th className="py-2.5 px-3 text-right">{t(lang, 'পরিমাণ', 'Qty')}</th>
                    <th className="py-2.5 px-3">{t(lang, 'একক', 'Unit')}</th>
                    <th className="py-2.5 px-3 text-right">{t(lang, 'কেনা দাম', 'Unit Cost')}</th>
                    <th className="py-2.5 px-3 text-right">{t(lang, 'মোট ক্রয়মূল্য', 'Cost Value')}</th>
                    <th className="py-2.5 px-3 text-right">{t(lang, 'বিক্রয় মূল্য', 'Sale Price')}</th>
                    <th className="py-2.5 px-3 text-right">{t(lang, 'মোট বিক্রয়মূল্য', 'Sale Value')}</th>
                    <th className="py-2.5 px-3 text-right">{t(lang, 'আপডেট', 'Edit')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
                  {filteredProducts.map((p) => {
                    const isSelected = selectedProduct?.id === p.id;
                    const unitCost = costMap.get(p.id) ?? 0;
                    const unitSale = p.discountPrice && p.discountPrice < p.sellingPrice ? p.discountPrice : p.sellingPrice;
                    const costValue = Math.max(0, p.availableStock) * unitCost;
                    const saleValue = Math.max(0, p.availableStock) * unitSale;
                    const expState = expiringMap.get(p.id);
                    const dotColor =
                      p.availableStock <= 0
                        ? 'bg-[#B91C1C]'
                        : p.availableStock <= p.reorderLevel
                          ? 'bg-[#C47A12]'
                          : 'bg-[#0B6E52]';
                    return (
                      <tr
                        key={p.id}
                        onClick={() => setSelectedProductId(p.id)}
                        onDoubleClick={() => openQuickInventory(p)}
                        className={`cursor-pointer transition-colors ${isSelected ? 'bg-[#EEF7F3]' : 'hover:bg-[#FAFCFB]'}`}
                      >
                        <td className="py-2 px-3">
                          <span className={`block w-2 h-2 rounded-full ${dotColor}`} />
                        </td>
                        <td className="py-2 px-3 font-mono text-[#4C635A] whitespace-nowrap">{p.sku}</td>
                        <td className="py-2 px-3">
                          <p className="font-medium text-[#0F1F1A] truncate max-w-[230px]">
                            {lang === 'bn' ? p.bnName || p.name : p.name}
                          </p>
                          <p className="text-[10px] text-[#6E857C] truncate max-w-[230px]">
                            {p.generic}
                            {expState === 'expired' && (
                              <span className="text-[#B91C1C] font-semibold"> · {t(lang, 'মেয়াদোত্তীর্ণ ব্যাচ', 'Expired batch')}</span>
                            )}
                            {expState === 'soon' && (
                              <span className="text-[#9A5B00] font-semibold"> · {t(lang, 'শীঘ্রই মেয়াদ শেষ', 'Expiring soon')}</span>
                            )}
                          </p>
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-bold ${
                            p.availableStock <= 0
                              ? 'text-[#B91C1C]'
                              : p.availableStock <= p.reorderLevel
                                ? 'text-[#9A5B00]'
                                : 'text-[#0F1F1A]'
                          }`}
                        >
                          {p.availableStock}
                        </td>
                        <td className="py-2 px-3 text-[#4C635A] whitespace-nowrap">{p.dosageForm}</td>
                        <td className="py-2 px-3 text-right">{formatBDT(unitCost)}</td>
                        <td className="py-2 px-3 text-right">{formatBDT(costValue)}</td>
                        <td className="py-2 px-3 text-right">{formatBDT(unitSale)}</td>
                        <td className="py-2 px-3 text-right font-semibold text-[#0F1F1A]">{formatBDT(saleValue)}</td>
                        <td className="py-2 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => openQuickInventory(p)}
                            className="px-2 py-1 text-[11px] font-medium text-[#0B6E52] bg-[#EEF7F3] hover:bg-[#DCF2E9] rounded"
                          >
                            {t(lang, 'স্টক', 'Adjust')}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredProducts.length === 0 && (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-xs text-[#6E857C]">
                        {t(lang, 'এই ফিল্টারে কোনো পণ্য পাওয়া যায়নি।', 'No products match this stock filter.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Bottom Valuation Summary (matching reference bottom-right Cost vs Sale Totals) */}
            <div className="px-4 py-3 bg-[#FAFCFB] border-t border-[#D8E3DE] flex flex-wrap items-center justify-between gap-4 text-xs tabular-nums">
              <div className="text-[#4C635A]">
                {t(lang, 'মোট পরিমাণ:', 'Total Qty:')} <strong className="text-[#0F1F1A]">{valuation.totalQty}</strong>
                {selectedProduct && (
                  <span className="ml-4 text-[#0B6E52]">
                    {t(lang, 'সিলেক্টেড:', 'Selected:')} <strong>{lang === 'bn' ? selectedProduct.bnName || selectedProduct.name : selectedProduct.name}</strong>
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-6">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[#6E857C]">{t(lang, 'মোট ক্রয়মূল্য (Cost)', 'Cost Price Total')}</p>
                  <p className="text-base font-bold text-[#0F1F1A]">{formatBDT(valuation.totalCost)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[#6E857C]">{t(lang, 'মোট বিক্রয়মূল্য (Sale)', 'Sale Price Total')}</p>
                  <p className="text-base font-bold text-[#0B6E52]">{formatBDT(valuation.totalSale)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[#6E857C]">{t(lang, 'সম্ভাব্য লাভ', 'Est. Profit')}</p>
                  <p className={`text-base font-bold ${valuation.potentialProfit < 0 ? 'text-[#B91C1C]' : 'text-[#0B6E52]'}`}>
                    {formatBDT(valuation.potentialProfit)} ({valuation.marginPct}%)
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Inventory Adjustment Modal */}
      {quickOpen && selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#D8E3DE] rounded-2xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-[#0F1F1A]">{t(lang, 'কুইক স্টক অ্যাডজাস্ট', 'Quick Inventory Adjustment')}</h3>
                <p className="text-xs text-[#4C635A]">{lang === 'bn' ? selectedProduct.bnName || selectedProduct.name : selectedProduct.name}</p>
              </div>
              <button type="button" onClick={() => setQuickOpen(false)} className="p-1 rounded hover:bg-[#F4F7F5]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-[#F4F7F5] rounded-lg flex justify-between text-xs tabular-nums">
              <span className="text-[#4C635A]">{t(lang, 'বর্তমান স্টক:', 'Current Stock:')}</span>
              <strong className="text-[#0F1F1A]">{selectedProduct.availableStock} {selectedProduct.dosageForm}</strong>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setQuickMode('set');
                  setQuickValue(String(selectedProduct.availableStock));
                }}
                className={`py-1.5 font-semibold rounded-lg border ${
                  quickMode === 'set' ? 'bg-[#0B6E52] text-white border-[#0B6E52]' : 'bg-white border-[#D8E3DE]'
                }`}
              >
                {t(lang, 'নতুন সংখ্যা বসান', 'Set Exact Qty')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuickMode('delta');
                  setQuickValue('0');
                }}
                className={`py-1.5 font-semibold rounded-lg border ${
                  quickMode === 'delta' ? 'bg-[#0B6E52] text-white border-[#0B6E52]' : 'bg-white border-[#D8E3DE]'
                }`}
              >
                {t(lang, 'যোগ / বিয়োগ (+/-)', 'Add / Subtract')}
              </button>
            </div>

            <div className="space-y-2.5">
              <input
                type="number"
                value={quickValue}
                onChange={(e) => setQuickValue(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg tabular-nums font-bold"
                autoFocus
              />
              <input
                value={quickReason}
                onChange={(e) => setQuickReason(e.target.value)}
                placeholder={t(lang, 'কারণ (যেমন: ফিজিক্যাল কাউন্ট, ক্ষতি)', 'Reason (e.g. physical count, damaged)')}
                className="w-full px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={quickBusy}
                onClick={handleQuickSave}
                className="flex-1 py-2 text-xs font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942] disabled:opacity-50"
              >
                {quickBusy ? '...' : t(lang, 'স্টক সেভ করুন', 'Save Adjustment')}
              </button>
              <button type="button" onClick={() => setQuickOpen(false)} className="px-4 py-2 text-xs border border-[#D8E3DE] rounded-lg">
                {t(lang, 'বাতিল', 'Cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stock History Modal for Selected Product */}
      {historyOpen && selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#D8E3DE] rounded-2xl max-w-2xl w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-[#0F1F1A]">
                  {t(lang, 'স্টক হিস্ট্রি', 'Stock History')} — {lang === 'bn' ? selectedProduct.bnName || selectedProduct.name : selectedProduct.name}
                </h3>
                <p className="text-xs text-[#4C635A] font-mono">{selectedProduct.sku} · {t(lang, 'বর্তমান স্টক:', 'Current:')} {selectedProduct.availableStock}</p>
              </div>
              <button type="button" onClick={() => setHistoryOpen(false)} className="p-1 rounded hover:bg-[#F4F7F5]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[55vh] overflow-y-auto border border-[#D8E3DE] rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-[#F4F7F5] text-left text-[#4C635A] border-b border-[#D8E3DE] sticky top-0">
                  <tr>
                    <th className="py-2 px-3">{t(lang, 'তারিখ', 'Date')}</th>
                    <th className="py-2 px-3">{t(lang, 'ধরন', 'Type')}</th>
                    <th className="py-2 px-3">{t(lang, 'রেফারেন্স / ব্যাচ', 'Ref / Batch')}</th>
                    <th className="py-2 px-3 text-right">{t(lang, 'পরিবর্তন', 'Change')}</th>
                    <th className="py-2 px-3 text-right">{t(lang, 'অবশিষ্ট', 'Balance')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
                  {productHistory.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2 px-3">{formatDateDhaka(m.createdAt)}</td>
                      <td className="py-2 px-3 uppercase font-medium">{m.type.replace('_', ' ')}</td>
                      <td className="py-2 px-3 text-[#4C635A]">{m.referenceId || '-'} {m.batchNumber ? `(${m.batchNumber})` : ''}</td>
                      <td className={`py-2 px-3 text-right font-bold ${m.qtyChange >= 0 ? 'text-[#0B6E52]' : 'text-[#B91C1C]'}`}>
                        {m.qtyChange >= 0 ? `+${m.qtyChange}` : m.qtyChange}
                      </td>
                      <td className="py-2 px-3 text-right font-semibold">{m.balanceAfter}</td>
                    </tr>
                  ))}
                  {productHistory.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[#6E857C]">
                        {t(lang, 'এই পণ্যের কোনো স্টক মুভমেন্ট এখনো রেকর্ড হয়নি।', 'No stock movements logged for this product yet.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={() => setHistoryOpen(false)} className="px-4 py-1.5 text-xs border border-[#D8E3DE] rounded-lg">
                {t(lang, 'বন্ধ করুন', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* A4 Print / Save-as-PDF / Inventory Count Report Portal */}
      {printMode &&
        createPortal(
          <div className="hidden print:block p-6 bg-white text-black font-sans">
            <div className="flex justify-between items-start border-b border-black pb-3 mb-4">
              <div>
                <h1 className="text-lg font-bold">{shopName}</h1>
                <p className="text-xs">
                  {printMode === 'count'
                    ? t(lang, 'ফিজিক্যাল ইনভেন্টরি কাউন্ট শিট', 'Inventory Count Report')
                    : t(lang, 'স্টক ও মূল্যায়ন রিপোর্ট', 'Stock Valuation Report')}
                </p>
              </div>
              <div className="text-right text-xs">
                <p>{formatDateDhaka(new Date())}</p>
                <p>{t(lang, 'মোট পণ্য:', 'Products:')} {filteredProducts.length}</p>
              </div>
            </div>

            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="border-b border-black text-left">
                  <th className="py-1.5">SKU</th>
                  <th className="py-1.5">{t(lang, 'পণ্য', 'Product')}</th>
                  <th className="py-1.5 text-right">{t(lang, 'সিস্টেম স্টক', 'System Qty')}</th>
                  {printMode === 'count' ? (
                    <>
                      <th className="py-1.5 text-right">{t(lang, 'গণনাকৃত স্টক', 'Counted Qty')}</th>
                      <th className="py-1.5 text-right">{t(lang, 'পার্থক্য', 'Variance')}</th>
                    </>
                  ) : (
                    <>
                      <th className="py-1.5 text-right">{t(lang, 'কেনা দাম', 'Unit Cost')}</th>
                      <th className="py-1.5 text-right">{t(lang, 'মোট ক্রয়', 'Cost Value')}</th>
                      <th className="py-1.5 text-right">{t(lang, 'মোট বিক্রয়', 'Sale Value')}</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((p) => {
                  const unitCost = costMap.get(p.id) ?? 0;
                  const unitSale = p.discountPrice && p.discountPrice < p.sellingPrice ? p.discountPrice : p.sellingPrice;
                  return (
                    <tr key={p.id} className="border-b border-neutral-300">
                      <td className="py-1 font-mono">{p.sku}</td>
                      <td className="py-1">{lang === 'bn' ? p.bnName || p.name : p.name}</td>
                      <td className="py-1 text-right">{p.availableStock}</td>
                      {printMode === 'count' ? (
                        <>
                          <td className="py-1 text-right">_______</td>
                          <td className="py-1 text-right">_______</td>
                        </>
                      ) : (
                        <>
                          <td className="py-1 text-right">{formatBDT(unitCost)}</td>
                          <td className="py-1 text-right">{formatBDT(Math.max(0, p.availableStock) * unitCost)}</td>
                          <td className="py-1 text-right">{formatBDT(Math.max(0, p.availableStock) * unitSale)}</td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {printMode === 'stock' && (
              <div className="mt-4 pt-3 border-t border-black flex justify-end gap-8 text-xs font-bold">
                <span>{t(lang, 'মোট ক্রয়মূল্য:', 'Total Cost:')} {formatBDT(valuation.totalCost)}</span>
                <span>{t(lang, 'মোট বিক্রয়মূল্য:', 'Total Sale:')} {formatBDT(valuation.totalSale)}</span>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
