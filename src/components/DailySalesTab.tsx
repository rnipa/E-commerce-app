import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Download,
  FileDown,
  Mail,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { exportCsv, printThermal58mm } from '../lib/exportUtils';
import { addDaysIso, todayDhakaIso } from '../lib/creditInterest';
import { formatBDT, formatDateDhaka, t } from '../lib/i18n';
import {
  buildOrderTemplateVars,
  estimateSmsSegments,
  renderMessageTemplate,
  resolveMessageTemplate,
  type MessageChannelKind,
} from '../lib/messageTemplates';
import type { BusinessSettings, Customer, Language, Order, Product, ProductInternal } from '../lib/types';
import { ManualMessageActions } from './ManualMessageActions';
import { ThermalReceipt58, getEffectiveReceiptConfig } from './ThermalReceipt58';

interface DailySalesTabProps {
  lang: Language;
  settings: BusinessSettings;
  orders: Order[];
  products: Product[];
  productInternals: ProductInternal[];
  customers: Customer[];
  onDeleteOrder: (order: Order, restoreStock: boolean) => Promise<void>;
  onRefundOrder: (order: Order, reason: string) => Promise<void>;
  onRefreshSales: () => Promise<void>;
  onSendMessage: (msg: {
    channel: 'sms' | 'whatsapp';
    recipientPhone: string;
    recipientName: string;
    template: string;
    body: string;
    hasConsent: boolean;
  }) => Promise<void>;
  onStatus: (msg: string) => void;
}

function toDhakaDateKey(isoTimestamp: string): string {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return isoTimestamp.slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(d);
}

function toDhakaTime(isoTimestamp: string): string {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

function paymentLabel(method: Order['paymentMethod'], lang: Language): string {
  switch (method) {
    case 'cash':
      return t(lang, 'নগদ', 'Cash');
    case 'online':
      return t(lang, 'অনলাইন', 'Online');
    case 'qr':
      return 'QR';
    case 'card':
      return t(lang, 'কার্ড', 'Card');
    case 'cod':
      return t(lang, 'COD / বাকি', 'COD / Due');
    default:
      return method.toUpperCase();
  }
}

export function DailySalesTab({
  lang,
  settings,
  orders,
  products,
  productInternals,
  customers,
  onDeleteOrder,
  onRefundOrder,
  onRefreshSales,
  onSendMessage,
  onStatus,
}: DailySalesTabProps) {
  const today = useMemo(() => todayDhakaIso(), []);
  const yesterday = useMemo(() => addDaysIso(today, -1), [today]);
  const last7 = useMemo(() => addDaysIso(today, -6), [today]);
  const monthStart = `${today.slice(0, 7)}-01`;

  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [showAllDates, setShowAllDates] = useState(false);
  const [channelFilter, setChannelFilter] = useState<'all' | 'pos' | 'web' | 'android'>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'cash' | 'online' | 'qr' | 'card' | 'cod'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Action dialogs / inline confirms
  const [receiptModalOrder, setReceiptModalOrder] = useState<Order | null>(null);
  const [invoicePrintOrder, setInvoicePrintOrder] = useState<Order | null>(null);
  const [customerModalOrder, setCustomerModalOrder] = useState<Order | null>(null);
  const [sendModalOrder, setSendModalOrder] = useState<Order | null>(null);
  const [sendModalChannel, setSendModalChannel] = useState<MessageChannelKind>('sms');
  const [sendModalLang, setSendModalLang] = useState<Language>(lang);
  const [sendModalSmsCustom, setSendModalSmsCustom] = useState<string | null>(null);
  const [sendModalWaCustom, setSendModalWaCustom] = useState<string | null>(null);
  const [sendModalPhone, setSendModalPhone] = useState('');
  const [confirmRefundOpen, setConfirmRefundOpen] = useState(false);
  const [refundReason, setRefundReason] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [restoreStockOnDelete, setRestoreStockOnDelete] = useState(true);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const costMap = useMemo(() => {
    const map = new Map<string, number>();
    productInternals.forEach((pi) => map.set(pi.productId, pi.purchasePrice));
    return map;
  }, [productInternals]);

  const productSkuMap = useMemo(() => {
    const map = new Map<string, string>();
    products.forEach((p) => map.set(p.id, p.sku));
    return map;
  }, [products]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...orders]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .filter((o) => {
        if (!showAllDates) {
          const dk = toDhakaDateKey(o.createdAt);
          if (fromDate && dk < fromDate) return false;
          if (toDate && dk > toDate) return false;
        }
        if (channelFilter !== 'all' && o.channel !== channelFilter) return false;
        if (paymentFilter !== 'all' && o.paymentMethod !== paymentFilter) return false;
        if (q) {
          const hay = `${o.orderNumber} ${o.customerName} ${o.customerPhone} ${o.paymentRef || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [orders, fromDate, toDate, showAllDates, channelFilter, paymentFilter, searchQuery]);

  // Keep selectedOrder pointing at a valid visible row
  const selectedOrder = useMemo(() => {
    if (!selectedOrderId) return filteredOrders[0] || null;
    return filteredOrders.find((o) => o.id === selectedOrderId) || filteredOrders[0] || null;
  }, [filteredOrders, selectedOrderId]);

  useEffect(() => {
    setConfirmDeleteOpen(false);
    setConfirmRefundOpen(false);
  }, [selectedOrder?.id]);

  const summary = useMemo(() => {
    let total = 0;
    let totalDiscount = 0;
    let cash = 0;
    let digital = 0;
    let credit = 0;
    let refunded = 0;
    let estCost = 0;

    for (const o of filteredOrders) {
      totalDiscount += o.couponDiscount || 0;
      if (o.status === 'Returned' || o.paymentStatus === 'refunded') {
        refunded += o.grandTotal;
        continue;
      }
      total += o.grandTotal;
      if (o.paymentStatus === 'pending' && (o.paymentMethod === 'cod' || o.channel === 'pos')) {
        credit += o.grandTotal;
      } else if (o.paymentMethod === 'cash') {
        cash += o.grandTotal;
      } else {
        digital += o.grandTotal;
      }
      for (const it of o.items) {
        estCost += (costMap.get(it.productId) ?? 0) * it.qty;
      }
    }

    return {
      count: filteredOrders.length,
      total: Number(total.toFixed(2)),
      totalDiscount: Number(totalDiscount.toFixed(2)),
      cash: Number(cash.toFixed(2)),
      digital: Number(digital.toFixed(2)),
      credit: Number(credit.toFixed(2)),
      refunded: Number(refunded.toFixed(2)),
      estProfit: Number((total - estCost).toFixed(2)),
    };
  }, [filteredOrders, costMap]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshSales();
      onStatus(t(lang, 'সেলস হিস্ট্রি আপডেট করা হয়েছে।', 'Sales history refreshed.'));
    } finally {
      setRefreshing(false);
    }
  };

  const handlePrintA4 = (order: Order) => {
    setReceiptModalOrder(null);
    setInvoicePrintOrder(order);
    window.setTimeout(() => {
      window.print();
    }, 150);
  };

  const handleConfirmDelete = async () => {
    if (!selectedOrder) return;
    setDeleteBusy(true);
    try {
      const num = selectedOrder.orderNumber;
      await onDeleteOrder(selectedOrder, restoreStockOnDelete);
      setConfirmDeleteOpen(false);
      setSelectedOrderId(null);
      onStatus(
        restoreStockOnDelete
          ? t(lang, `বিক্রি ${num} ডিলিট ও স্টক ফেরত দেওয়া হয়েছে।`, `Sale ${num} deleted and stock restored.`)
          : t(lang, `বিক্রি ${num} ডিলিট করা হয়েছে।`, `Sale ${num} deleted.`)
      );
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleConfirmRefund = async () => {
    if (!selectedOrder) return;
    setRefundBusy(true);
    try {
      const num = selectedOrder.orderNumber;
      await onRefundOrder(selectedOrder, refundReason);
      setConfirmRefundOpen(false);
      setRefundReason('');
      onStatus(t(lang, `বিক্রি ${num} রিফান্ড সম্পন্ন ও স্টক ফেরত দেওয়া হয়েছে।`, `Sale ${num} refunded and stock restored.`));
    } finally {
      setRefundBusy(false);
    }
  };

  const shopName = lang === 'bn' ? settings.businessNameBn || settings.businessName : settings.businessName;

  const buildOrderShareText = (o: Order) => {
    const itemsList = o.items
      .map((it) => `${lang === 'bn' ? it.bnName || it.name : it.name} x${it.qty} = ${formatBDT(it.lineTotal)}`)
      .join('\n');
    return lang === 'bn'
      ? `${shopName}\nরসিদ নং: ${o.orderNumber}\nতারিখ: ${formatDateDhaka(o.createdAt)}\nগ্রাহক: ${o.customerName}\n\n${itemsList}\n\nমোট: ${formatBDT(o.grandTotal)}\nধন্যবাদ!`
      : `${shopName}\nInvoice: ${o.orderNumber}\nDate: ${formatDateDhaka(o.createdAt)}\nCustomer: ${o.customerName}\n\n${itemsList}\n\nTotal: ${formatBDT(o.grandTotal)}\nThank you!`;
  };

  const canRefund = Boolean(
    selectedOrder && selectedOrder.status !== 'Returned' && selectedOrder.paymentStatus !== 'refunded'
  );

  const matchedCustomer = customerModalOrder
    ? customers.find(
        (c) =>
          (customerModalOrder.customerPhone && c.phone === customerModalOrder.customerPhone) ||
          c.name === customerModalOrder.customerName
      )
    : undefined;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1F1A]">
            {t(lang, 'ডেইলি সেলস হিস্ট্রি', 'Sales History')}
          </h1>
          <p className="text-xs text-[#4C635A]">
            {t(
              lang,
              'উপরের তালিকা থেকে যেকোনো ইনভয়েস সিলেক্ট করলে নিচে তার পণ্যের বিস্তারিত এবং উপরের বারে অ্যাকশনগুলো চালু হবে।',
              'Select any document to inspect its items below and use the toolbar actions (Print, PDF, Receipt, Send, Refund, Delete).'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            exportCsv(
              `sales-history-${showAllDates ? 'all' : `${fromDate}_to_${toDate}`}.csv`,
              filteredOrders.map((o) => ({
                date: formatDateDhaka(o.createdAt),
                time: toDhakaTime(o.createdAt),
                invoice: o.orderNumber,
                channel: o.channel,
                customer: o.customerName,
                phone: o.customerPhone,
                items: o.items.reduce((s, it) => s + it.qty, 0),
                subtotal: o.subtotal,
                discount: o.couponDiscount,
                grandTotal: o.grandTotal,
                paymentMethod: o.paymentMethod,
                paymentStatus: o.paymentStatus,
                status: o.status,
              }))
            )
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
        >
          <Download className="w-3.5 h-3.5" /> Export CSV
        </button>
      </div>

      {/* Aronium-inspired Action Toolbar */}
      <div className="bg-white border border-[#D8E3DE] rounded-xl p-3 space-y-3">
        {/* Row 1: Search, Channel, Date Range */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-44">
            <Search className="w-3.5 h-3.5 text-[#6E857C] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(lang, 'ইনভয়েস / গ্রাহক...', 'Document number...')}
              className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-[#D8E3DE] rounded-lg"
            />
          </div>

          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value as 'all' | 'pos' | 'web' | 'android')}
            className="px-2.5 py-1.5 text-xs border border-[#D8E3DE] rounded-lg bg-white"
          >
            <option value="all">{t(lang, 'সকল চ্যানেল', 'All Channels')}</option>
            <option value="pos">POS</option>
            <option value="web">Web</option>
            <option value="android">Android</option>
          </select>

          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value as 'all' | 'cash' | 'online' | 'qr' | 'card' | 'cod')}
            className="px-2.5 py-1.5 text-xs border border-[#D8E3DE] rounded-lg bg-white"
          >
            <option value="all">{t(lang, 'সকল পেমেন্ট', 'All Payments')}</option>
            <option value="cash">{t(lang, 'নগদ', 'Cash')}</option>
            <option value="online">{t(lang, 'অনলাইন', 'Online')}</option>
            <option value="qr">QR</option>
            <option value="card">{t(lang, 'কার্ড', 'Card')}</option>
            <option value="cod">{t(lang, 'COD / বাকি', 'COD / Due')}</option>
          </select>

          {/* Date Range Picker */}
          <div className="inline-flex items-center gap-1 px-2 py-1 border border-[#D8E3DE] rounded-lg bg-[#F4F7F5]">
            <Calendar className="w-3.5 h-3.5 text-[#4C635A]" />
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setShowAllDates(false);
                setFromDate(e.target.value);
                if (e.target.value > toDate) setToDate(e.target.value);
              }}
              className="text-xs bg-transparent focus:outline-none"
            />
            <span className="text-xs text-[#6E857C]">–</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setShowAllDates(false);
                setToDate(e.target.value);
                if (e.target.value < fromDate) setFromDate(e.target.value);
              }}
              className="text-xs bg-transparent focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {[
              { label: t(lang, 'আজ', 'Today'), from: today, to: today, all: false },
              { label: t(lang, 'গতকাল', 'Yesterday'), from: yesterday, to: yesterday, all: false },
              { label: t(lang, '৭ দিন', '7 Days'), from: last7, to: today, all: false },
              { label: t(lang, 'এই মাস', 'Month'), from: monthStart, to: today, all: false },
              { label: t(lang, 'সকল', 'All'), from: fromDate, to: toDate, all: true },
            ].map((p) => {
              const active = p.all ? showAllDates : !showAllDates && fromDate === p.from && toDate === p.to;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setShowAllDates(p.all);
                    if (!p.all) {
                      setFromDate(p.from);
                      setToDate(p.to);
                    }
                  }}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border ${
                    active ? 'bg-[#0B6E52] text-white border-[#0B6E52]' : 'bg-white text-[#273D35] border-[#D8E3DE] hover:bg-[#F4F7F5]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 2: Document Action Icon Bar */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-[#EDF2F0]">
          <button
            type="button"
            disabled={refreshing}
            onClick={handleRefresh}
            className="inline-flex flex-col items-center justify-center min-w-[66px] px-2.5 py-1.5 text-[11px] font-medium text-[#273D35] hover:bg-[#EEF7F3] hover:text-[#0B6E52] rounded-lg transition-colors"
          >
            <RefreshCw className={`w-4 h-4 mb-0.5 ${refreshing ? 'animate-spin' : ''}`} />
            {t(lang, 'রিফ্রেশ', 'Refresh')}
          </button>

          <div className="h-7 w-px bg-[#D8E3DE] mx-1" />

          <button
            type="button"
            disabled={!selectedOrder}
            onClick={() => selectedOrder && setCustomerModalOrder(selectedOrder)}
            className="inline-flex flex-col items-center justify-center min-w-[66px] px-2.5 py-1.5 text-[11px] font-medium text-[#273D35] hover:bg-[#EEF7F3] hover:text-[#0B6E52] rounded-lg disabled:opacity-35"
          >
            <User className="w-4 h-4 mb-0.5" />
            {t(lang, 'গ্রাহক', 'Customer')}
          </button>

          <button
            type="button"
            disabled={!selectedOrder}
            onClick={() => selectedOrder && handlePrintA4(selectedOrder)}
            className="inline-flex flex-col items-center justify-center min-w-[66px] px-2.5 py-1.5 text-[11px] font-medium text-[#273D35] hover:bg-[#EEF7F3] hover:text-[#0B6E52] rounded-lg disabled:opacity-35"
          >
            <Printer className="w-4 h-4 mb-0.5" />
            {t(lang, 'প্রিন্ট', 'Print')}
          </button>

          <button
            type="button"
            disabled={!selectedOrder}
            onClick={() => selectedOrder && handlePrintA4(selectedOrder)}
            className="inline-flex flex-col items-center justify-center min-w-[70px] px-2.5 py-1.5 text-[11px] font-medium text-[#273D35] hover:bg-[#EEF7F3] hover:text-[#0B6E52] rounded-lg disabled:opacity-35"
          >
            <FileDown className="w-4 h-4 mb-0.5" />
            {t(lang, 'PDF সেভ', 'Save PDF')}
          </button>

          <button
            type="button"
            disabled={!selectedOrder}
            onClick={() => {
              if (!selectedOrder) return;
              setInvoicePrintOrder(null);
              setReceiptModalOrder(selectedOrder);
            }}
            className="inline-flex flex-col items-center justify-center min-w-[66px] px-2.5 py-1.5 text-[11px] font-medium text-[#273D35] hover:bg-[#EEF7F3] hover:text-[#0B6E52] rounded-lg disabled:opacity-35"
          >
            <Receipt className="w-4 h-4 mb-0.5" />
            {t(lang, 'রশিদ', 'Receipt')}
          </button>

          <button
            type="button"
            disabled={!selectedOrder}
            onClick={() => selectedOrder && setSendModalOrder(selectedOrder)}
            className="inline-flex flex-col items-center justify-center min-w-[68px] px-2.5 py-1.5 text-[11px] font-medium text-[#273D35] hover:bg-[#EEF7F3] hover:text-[#0B6E52] rounded-lg disabled:opacity-35"
          >
            <Mail className="w-4 h-4 mb-0.5" />
            {t(lang, 'পাঠান', 'Send')}
          </button>

          <button
            type="button"
            disabled={!canRefund}
            onClick={() => {
              setConfirmDeleteOpen(false);
              setConfirmRefundOpen((v) => !v);
            }}
            className="inline-flex flex-col items-center justify-center min-w-[66px] px-2.5 py-1.5 text-[11px] font-medium text-[#9A5B00] hover:bg-[#FEF8EC] rounded-lg disabled:opacity-35"
          >
            <RotateCcw className="w-4 h-4 mb-0.5" />
            {t(lang, 'রিফান্ড', 'Refund')}
          </button>

          <button
            type="button"
            disabled={!selectedOrder}
            onClick={() => {
              setConfirmRefundOpen(false);
              setConfirmDeleteOpen((v) => !v);
            }}
            className="inline-flex flex-col items-center justify-center min-w-[66px] px-2.5 py-1.5 text-[11px] font-medium text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg disabled:opacity-35"
          >
            <Trash2 className="w-4 h-4 mb-0.5" />
            {t(lang, 'ডিলিট', 'Delete')}
          </button>

          {selectedOrder && (
            <span className="ml-auto text-xs text-[#4C635A] font-mono tabular-nums hidden sm:inline">
              {selectedOrder.orderNumber} · <strong>{formatBDT(selectedOrder.grandTotal)}</strong>
            </span>
          )}
        </div>

        {/* Inline Refund Confirmation Bar */}
        {confirmRefundOpen && selectedOrder && (
          <div className="p-3 bg-[#FEF8EC] border border-[#F3DCAB] rounded-lg flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-[#7A4900] space-y-0.5">
              <p className="font-bold">
                {t(lang, `রিফান্ড নিশ্চিত করুন: ${selectedOrder.orderNumber} (${formatBDT(selectedOrder.grandTotal)})`, `Confirm refund for ${selectedOrder.orderNumber} (${formatBDT(selectedOrder.grandTotal)})`)}
              </p>
              <p>{t(lang, 'পণ্যের স্টক অটো ফেরত যোগ হবে ও হিসাব সমন্বয় করা হবে।', 'Product stock will be restored and a return/reversal journal entry posted.')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder={t(lang, 'রিফান্ডের কারণ (ঐচ্ছিক)', 'Reason (optional)')}
                className="px-2.5 py-1.5 text-xs bg-white border border-[#E5C687] rounded-lg w-48"
              />
              <button
                type="button"
                disabled={refundBusy}
                onClick={handleConfirmRefund}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#9A5B00] rounded-lg hover:bg-[#7A4900] disabled:opacity-50"
              >
                {refundBusy ? '...' : t(lang, 'রিফান্ড সম্পন্ন করুন', 'Confirm Refund')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmRefundOpen(false)}
                className="px-3 py-1.5 text-xs bg-white border border-[#D8E3DE] rounded-lg"
              >
                {t(lang, 'বাতিল', 'Cancel')}
              </button>
            </div>
          </div>
        )}

        {/* Inline Delete Confirmation Bar */}
        {confirmDeleteOpen && selectedOrder && (
          <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-lg flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-[#991B1B] space-y-1">
              <p className="font-bold">
                {t(lang, `বিক্রি ডিলিট করুন: ${selectedOrder.orderNumber} (${formatBDT(selectedOrder.grandTotal)})`, `Delete sale ${selectedOrder.orderNumber} (${formatBDT(selectedOrder.grandTotal)})?`)}
              </p>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={restoreStockOnDelete}
                  onChange={(e) => setRestoreStockOnDelete(e.target.checked)}
                />
                {t(lang, 'পণ্যের স্টক অটো ফেরত যোগ করুন', 'Automatically restore product stock')}
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={deleteBusy}
                onClick={handleConfirmDelete}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] rounded-lg hover:bg-[#991B1B] disabled:opacity-50"
              >
                {deleteBusy ? '...' : t(lang, 'নিশ্চিত ডিলিট', 'Confirm Delete')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-3 py-1.5 text-xs bg-white border border-[#D8E3DE] rounded-lg"
              >
                {t(lang, 'বাতিল', 'Cancel')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Master Table: Documents */}
      <div className="bg-white border border-[#D8E3DE] rounded-xl overflow-hidden">
        <div className="px-4 py-2 bg-[#F4F7F5] border-b border-[#D8E3DE] flex items-center justify-between">
          <h2 className="text-xs font-bold text-[#0F1F1A] uppercase tracking-wider">
            {t(lang, 'বিক্রয় তালিকা (Documents)', 'Documents')}
          </h2>
          <span className="text-[11px] text-[#4C635A] tabular-nums">
            {showAllDates ? t(lang, 'সকল তারিখ', 'All dates') : `${fromDate} → ${toDate}`}
          </span>
        </div>
        <div className="overflow-x-auto max-h-[300px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#FAFCFB] text-left text-[#4C635A] border-b border-[#D8E3DE] sticky top-0 z-10">
              <tr>
                <th className="py-2 px-3">#</th>
                <th className="py-2 px-3">{t(lang, 'চ্যানেল', 'Type')}</th>
                <th className="py-2 px-3">{t(lang, 'রসিদ নং', 'Number')}</th>
                <th className="py-2 px-3">{t(lang, 'গ্রাহক', 'Customer')}</th>
                <th className="py-2 px-3">{t(lang, 'তারিখ', 'Date')}</th>
                <th className="py-2 px-3">{t(lang, 'সময়', 'Time')}</th>
                <th className="py-2 px-3">{t(lang, 'পেমেন্ট', 'Payment')}</th>
                <th className="py-2 px-3 text-right">{t(lang, 'ছাড়', 'Discount')}</th>
                <th className="py-2 px-3 text-right">{t(lang, 'মোট', 'Total')}</th>
                <th className="py-2 px-3 text-right">{t(lang, 'অবস্থা', 'Status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
              {filteredOrders.map((o, idx) => {
                const isSelected = selectedOrder?.id === o.id;
                const isRefunded = o.status === 'Returned' || o.paymentStatus === 'refunded';
                return (
                  <tr
                    key={o.id}
                    onClick={() => setSelectedOrderId(o.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#EEF7F3] font-medium' : 'hover:bg-[#FAFCFB]'
                    } ${isRefunded ? 'text-[#9A5B00]' : ''}`}
                  >
                    <td className="py-2 px-3 text-[#6E857C]">{idx + 1}</td>
                    <td className="py-2 px-3 uppercase font-semibold">{o.channel}</td>
                    <td className="py-2 px-3 font-mono font-semibold text-[#0F1F1A] whitespace-nowrap">{o.orderNumber}</td>
                    <td className="py-2 px-3 whitespace-nowrap">{o.customerName}</td>
                    <td className="py-2 px-3 whitespace-nowrap">{formatDateDhaka(o.createdAt)}</td>
                    <td className="py-2 px-3 whitespace-nowrap text-[#6E857C]">{toDhakaTime(o.createdAt)}</td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      {paymentLabel(o.paymentMethod, lang)}
                      {o.paymentRef ? ` · ${o.paymentRef}` : ''}
                    </td>
                    <td className="py-2 px-3 text-right">{o.couponDiscount > 0 ? formatBDT(o.couponDiscount) : '-'}</td>
                    <td className="py-2 px-3 text-right font-bold text-[#0F1F1A]">{formatBDT(o.grandTotal)}</td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <span
                        className={
                          isRefunded
                            ? 'text-[#B91C1C] font-semibold'
                            : o.paymentStatus === 'paid'
                              ? 'text-[#0B6E52] font-semibold'
                              : 'text-[#9A5B00] font-semibold'
                        }
                      >
                        {isRefunded ? t(lang, 'রিফান্ড', 'Refunded') : o.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-xs text-[#6E857C]">
                    {t(lang, 'এই ফিল্টারে কোনো বিক্রির রেকর্ড পাওয়া যায়নি।', 'No sales documents found for the selected filter.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail Table: Document Items */}
      <div className="bg-white border border-[#D8E3DE] rounded-xl overflow-hidden">
        <div className="px-4 py-2 bg-[#F4F7F5] border-b border-[#D8E3DE] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold text-[#0F1F1A] uppercase tracking-wider">
            {t(lang, 'ইনভয়েসের পণ্যের তালিকা (Document Items)', 'Document Items')}
            {selectedOrder ? ` — ${selectedOrder.orderNumber}` : ''}
          </h2>
          {selectedOrder && (
            <span className="text-[11px] text-[#4C635A] tabular-nums">
              {selectedOrder.customerName} ({selectedOrder.customerPhone})
            </span>
          )}
        </div>
        <div className="overflow-x-auto min-h-[120px] max-h-[240px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#FAFCFB] text-left text-[#4C635A] border-b border-[#D8E3DE] sticky top-0">
              <tr>
                <th className="py-2 px-3">#</th>
                <th className="py-2 px-3">SKU</th>
                <th className="py-2 px-3">{t(lang, 'পণ্যের নাম', 'Name')}</th>
                <th className="py-2 px-3">{t(lang, 'ব্যাচ', 'Batch')}</th>
                <th className="py-2 px-3 text-right">{t(lang, 'পরিমাণ', 'Qty')}</th>
                <th className="py-2 px-3 text-right">{t(lang, 'একক দাম', 'Unit Price')}</th>
                <th className="py-2 px-3 text-right">{t(lang, 'মোট', 'Total')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
              {selectedOrder?.items.map((it, idx) => (
                <tr key={`${selectedOrder.id}-${it.productId}-${idx}`}>
                  <td className="py-2 px-3 text-[#6E857C]">{idx + 1}</td>
                  <td className="py-2 px-3 font-mono text-[#4C635A]">{productSkuMap.get(it.productId) || '-'}</td>
                  <td className="py-2 px-3 font-medium text-[#0F1F1A]">{lang === 'bn' ? it.bnName || it.name : it.name}</td>
                  <td className="py-2 px-3 font-mono text-[#6E857C]">{it.batchNumber || '-'}</td>
                  <td className="py-2 px-3 text-right">{it.qty}</td>
                  <td className="py-2 px-3 text-right">{formatBDT(it.unitPrice)}</td>
                  <td className="py-2 px-3 text-right font-semibold text-[#0F1F1A]">{formatBDT(it.lineTotal)}</td>
                </tr>
              ))}
              {!selectedOrder && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-[#6E857C]">
                    {t(lang, 'পণ্যের বিস্তারিত দেখতে উপরের তালিকা থেকে একটি ইনভয়েস সিলেক্ট করুন।', 'Select a document above to inspect its line items.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {selectedOrder && (
          <div className="px-4 py-2 bg-[#FAFCFB] border-t border-[#EDF2F0] flex flex-wrap justify-end gap-5 text-xs tabular-nums">
            <span>{t(lang, 'সাবটোটাল:', 'Subtotal:')} <strong>{formatBDT(selectedOrder.subtotal)}</strong></span>
            {selectedOrder.couponDiscount > 0 && (
              <span className="text-[#9A5B00]">{t(lang, 'ছাড়:', 'Discount:')} <strong>-{formatBDT(selectedOrder.couponDiscount)}</strong></span>
            )}
            {selectedOrder.deliveryCharge > 0 && (
              <span>{t(lang, 'ডেলিভারি:', 'Delivery:')} <strong>{formatBDT(selectedOrder.deliveryCharge)}</strong></span>
            )}
            <span className="text-[#0B6E52]">{t(lang, 'সর্বমোট:', 'Grand Total:')} <strong className="text-sm">{formatBDT(selectedOrder.grandTotal)}</strong></span>
            {typeof selectedOrder.paidAmount === 'number' && selectedOrder.paidAmount > 0 && (
              <span>{t(lang, 'গ্রহণ:', 'Paid:')} <strong>{formatBDT(selectedOrder.paidAmount)}</strong></span>
            )}
            {typeof selectedOrder.changeAmount === 'number' && selectedOrder.changeAmount > 0 && (
              <span>{t(lang, 'ফেরত:', 'Change:')} <strong>{formatBDT(selectedOrder.changeAmount)}</strong></span>
            )}
          </div>
        )}
      </div>

      {/* Aronium-style Bottom Status Summary Bar */}
      <div className="bg-white border border-[#D8E3DE] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-4 text-xs tabular-nums">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <span>{t(lang, 'মোট ইনভয়েস:', 'Documents count:')} <strong className="text-[#0F1F1A]">{summary.count}</strong></span>
          <span>{t(lang, 'মোট বিক্রি:', 'Total amount:')} <strong className="text-[#0B6E52] text-sm">{formatBDT(summary.total)}</strong></span>
          <span>{t(lang, 'নগদ:', 'Cash:')} <strong>{formatBDT(summary.cash)}</strong></span>
          <span>{t(lang, 'ডিজিটাল:', 'Digital:')} <strong>{formatBDT(summary.digital)}</strong></span>
          <span>{t(lang, 'বাকি:', 'Due:')} <strong className="text-[#9A5B00]">{formatBDT(summary.credit)}</strong></span>
          {summary.refunded > 0 && (
            <span>{t(lang, 'রিফান্ড:', 'Refunded:')} <strong className="text-[#B91C1C]">{formatBDT(summary.refunded)}</strong></span>
          )}
          <span>{t(lang, 'আনুমানিক লাভ:', 'Est. Profit:')} <strong className={summary.estProfit < 0 ? 'text-[#B91C1C]' : 'text-[#0B6E52]'}>{formatBDT(summary.estProfit)}</strong></span>
        </div>
        <span className="text-[#6E857C]">
          {t(lang, 'মোট ছাড়:', 'Total discount:')} {formatBDT(summary.totalDiscount)}
        </span>
      </div>

      {/* Customer Info Modal */}
      {customerModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#D8E3DE] rounded-2xl max-w-sm w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#0F1F1A]">{t(lang, 'গ্রাহকের তথ্য', 'Customer Details')}</h3>
              <button type="button" onClick={() => setCustomerModalOrder(null)} className="p-1 rounded hover:bg-[#F4F7F5]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5 text-sm">
              <p className="font-semibold text-[#0F1F1A]">{customerModalOrder.customerName}</p>
              <p className="text-xs text-[#4C635A]">{customerModalOrder.customerPhone}</p>
              {customerModalOrder.customerEmail && <p className="text-xs text-[#4C635A]">{customerModalOrder.customerEmail}</p>}
              {matchedCustomer && (
                <div className="mt-2 p-3 bg-[#F4F7F5] rounded-lg grid grid-cols-2 gap-2 text-xs tabular-nums">
                  <div>
                    <p className="text-[#6E857C]">{t(lang, 'বর্তমান বাকি', 'Due Balance')}</p>
                    <p className={`font-bold ${matchedCustomer.dueBalance > 0 ? 'text-[#B91C1C]' : 'text-[#0B6E52]'}`}>{formatBDT(matchedCustomer.dueBalance)}</p>
                  </div>
                  <div>
                    <p className="text-[#6E857C]">{t(lang, 'মোট ক্রয়', 'Total Purchases')}</p>
                    <p className="font-bold text-[#0F1F1A]">{formatBDT(matchedCustomer.totalPurchases)}</p>
                  </div>
                </div>
              )}
            </div>
            <div className="flex justify-end pt-2">
              <button type="button" onClick={() => setCustomerModalOrder(null)} className="px-4 py-1.5 text-xs border border-[#D8E3DE] rounded-lg">
                {t(lang, 'বন্ধ করুন', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Send Receipt Modal (WhatsApp / Google Messages / SMS / Email) */}
      {sendModalOrder && (() => {
        const orderVars = buildOrderTemplateVars(settings, sendModalOrder, sendModalLang);
        const defaultSms = renderMessageTemplate(
          resolveMessageTemplate(settings, 'pos_receipt', sendModalLang, 'sms'),
          orderVars
        );
        const defaultWa = renderMessageTemplate(
          resolveMessageTemplate(settings, 'pos_receipt', sendModalLang, 'whatsapp'),
          orderVars
        );
        const smsText = sendModalSmsCustom !== null ? sendModalSmsCustom : defaultSms;
        const waText = sendModalWaCustom !== null ? sendModalWaCustom : defaultWa;
        const activeText = sendModalChannel === 'sms' ? smsText : waText;
        const smsStats = estimateSmsSegments(smsText);
        const activePhone = sendModalPhone || sendModalOrder.customerPhone || '';
        const mailHref = sendModalOrder.customerEmail
          ? `mailto:${encodeURIComponent(sendModalOrder.customerEmail)}?subject=${encodeURIComponent(`${shopName} - ${sendModalOrder.orderNumber}`)}&body=${encodeURIComponent(waText)}`
          : null;
        return (
          <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
            <div className="bg-white border border-[#D8E3DE] rounded-2xl max-w-md w-full p-5 space-y-3 max-h-[92vh] overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-sm text-[#0F1F1A]">
                  {t(lang, 'রশিদ পাঠান', 'Send Receipt')} — {sendModalOrder.orderNumber}
                </h3>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSendModalLang((l) => (l === 'bn' ? 'en' : 'bn'));
                      setSendModalSmsCustom(null);
                      setSendModalWaCustom(null);
                    }}
                    className="px-2 py-0.5 text-[11px] font-semibold bg-[#F4F7F5] border border-[#D8E3DE] rounded"
                  >
                    {sendModalLang === 'bn' ? 'EN' : 'বাংলা'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSendModalOrder(null);
                      setSendModalSmsCustom(null);
                      setSendModalWaCustom(null);
                      setSendModalPhone('');
                    }}
                    className="p-1 rounded hover:bg-[#F4F7F5]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <input
                value={activePhone}
                onChange={(e) => setSendModalPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg font-mono"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setSendModalChannel('sms')}
                  className={`py-1.5 px-2.5 text-[11px] font-bold rounded-lg border ${
                    sendModalChannel === 'sms'
                      ? 'bg-[#EEF7F3] text-[#0B6E52] border-[#0B6E52]'
                      : 'bg-white text-[#4C635A] border-[#D8E3DE]'
                  }`}
                >
                  {t(lang, `SMS ছোট (${smsStats.segments} SMS)`, `SMS Short (${smsStats.segments})`)}
                </button>
                <button
                  type="button"
                  onClick={() => setSendModalChannel('whatsapp')}
                  className={`py-1.5 px-2.5 text-[11px] font-bold rounded-lg border ${
                    sendModalChannel === 'whatsapp'
                      ? 'bg-[#DCFCE7] text-[#166534] border-[#15803D]'
                      : 'bg-white text-[#4C635A] border-[#D8E3DE]'
                  }`}
                >
                  {t(lang, 'WhatsApp বিস্তারিত', 'WhatsApp Full')}
                </button>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#5B7269]">
                  <span className="font-semibold">
                    {sendModalChannel === 'sms'
                      ? t(lang, `সংক্ষিপ্ত SMS (${smsStats.chars} অক্ষর)`, `Short SMS (${smsStats.chars} chars)`)
                      : t(lang, 'WhatsApp বিস্তারিত রশিদ', 'Full WhatsApp receipt')}
                  </span>
                  {(sendModalSmsCustom !== null || sendModalWaCustom !== null) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSendModalSmsCustom(null);
                        setSendModalWaCustom(null);
                      }}
                      className="inline-flex items-center gap-1 text-[#0B6E52] font-semibold hover:underline"
                    >
                      <RotateCcw className="w-3 h-3" /> {t(lang, 'রিসেট', 'Reset')}
                    </button>
                  )}
                </div>
                <textarea
                  rows={sendModalChannel === 'sms' ? 3 : 7}
                  value={activeText}
                  onChange={(e) => {
                    if (sendModalChannel === 'sms') setSendModalSmsCustom(e.target.value);
                    else setSendModalWaCustom(e.target.value);
                  }}
                  className="w-full text-xs bg-[#F9FBFA] border border-[#D8E3DE] rounded-lg p-3 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0B6E52]/25 focus:border-[#0B6E52]"
                />
              </div>
              <ManualMessageActions
                lang={lang}
                phone={activePhone}
                message={activeText}
                smsMessage={smsText}
                whatsappMessage={waText}
                compact
                onAction={(channel, method, sentBody) => {
                  if (method === 'copy') return;
                  onSendMessage({
                    channel,
                    recipientPhone: activePhone.trim(),
                    recipientName: sendModalOrder.customerName,
                    template: 'pos_receipt',
                    body: sentBody,
                    hasConsent: true,
                  }).catch(() => null);
                  if (method === 'google_messages_web') {
                    onStatus(
                      t(
                        lang,
                        'সংক্ষিপ্ত SMS কপি হয়েছে! Google Messages Web-এ পেস্ট করে Send করুন।',
                        'Short SMS copied! Paste in Google Messages Web and click Send.'
                      )
                    );
                  }
                }}
              />
              {mailHref && (
                <a
                  href={mailHref}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 text-xs font-semibold text-[#273D35] bg-white border border-[#D8E3DE] rounded-lg hover:bg-[#F4F7F5]"
                >
                  <Mail className="w-4 h-4" /> Send Email
                </a>
              )}
            </div>
          </div>
        );
      })()}

      {/* 58mm Thermal Receipt Preview Modal */}
      {receiptModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#D8E3DE] max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-[#0F1F1A] text-sm">{receiptModalOrder.orderNumber}</h3>
              <button type="button" onClick={() => setReceiptModalOrder(null)} className="p-1 rounded-lg hover:bg-[#F4F7F5]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-[#EEF2F0] rounded-lg py-4 px-3 flex justify-center max-h-[60vh] overflow-y-auto">
              <ThermalReceipt58
                settings={settings}
                order={receiptModalOrder}
                lang={lang}
                className="border border-dashed border-[#A6B8B0] shadow-sm"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.setTimeout(() => printThermal58mm(getEffectiveReceiptConfig(settings)), 100)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
              >
                <Printer className="w-4 h-4" /> {t(lang, '৫৮মিমি প্রিন্ট', 'Print 58mm')}
              </button>
              <button
                type="button"
                onClick={() => setReceiptModalOrder(null)}
                className="px-4 py-2 text-xs border border-[#D8E3DE] rounded-lg"
              >
                {t(lang, 'বন্ধ করুন', 'Close')}
              </button>
            </div>
          </div>
          {createPortal(
            <div className="hidden thermal-receipt-58">
              <ThermalReceipt58
                settings={settings}
                order={receiptModalOrder}
                lang={lang}
                config={getEffectiveReceiptConfig(settings)}
              />
            </div>,
            document.body
          )}
        </div>
      )}

      {/* A4 Print / Save-as-PDF Portal Target (only rendered for A4 print, not thermal 58mm) */}
      {invoicePrintOrder &&
        createPortal(
          <div className="hidden print:block p-8 bg-white text-black font-sans">
            <div className="flex justify-between items-start border-b border-black pb-4 mb-4">
              <div>
                <h1 className="text-xl font-bold">{shopName}</h1>
                <p className="text-xs">{lang === 'bn' ? settings.addressBn : settings.address}</p>
                <p className="text-xs">{settings.phone}</p>
              </div>
              <div className="text-right text-xs">
                <p className="font-bold text-sm">{invoicePrintOrder.orderNumber}</p>
                <p>{formatDateDhaka(invoicePrintOrder.createdAt)} · {toDhakaTime(invoicePrintOrder.createdAt)}</p>
                <p className="uppercase">{invoicePrintOrder.channel} · {paymentLabel(invoicePrintOrder.paymentMethod, lang)}</p>
              </div>
            </div>
            <p className="text-xs mb-4">
              <strong>{t(lang, 'গ্রাহক:', 'Customer:')}</strong> {invoicePrintOrder.customerName} ({invoicePrintOrder.customerPhone})
            </p>
            <table className="w-full text-xs border-collapse mb-4">
              <thead>
                <tr className="border-b border-black text-left">
                  <th className="py-1.5">#</th>
                  <th className="py-1.5">{t(lang, 'পণ্য', 'Item')}</th>
                  <th className="py-1.5 text-right">{t(lang, 'পরিমাণ', 'Qty')}</th>
                  <th className="py-1.5 text-right">{t(lang, 'দাম', 'Price')}</th>
                  <th className="py-1.5 text-right">{t(lang, 'মোট', 'Total')}</th>
                </tr>
              </thead>
              <tbody>
                {invoicePrintOrder.items.map((it, idx) => (
                  <tr key={idx} className="border-b border-neutral-300">
                    <td className="py-1.5">{idx + 1}</td>
                    <td className="py-1.5">{lang === 'bn' ? it.bnName || it.name : it.name}</td>
                    <td className="py-1.5 text-right">{it.qty}</td>
                    <td className="py-1.5 text-right">{formatBDT(it.unitPrice)}</td>
                    <td className="py-1.5 text-right">{formatBDT(it.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-end text-xs">
              <div className="w-56 space-y-1">
                <div className="flex justify-between"><span>Subtotal</span><span>{formatBDT(invoicePrintOrder.subtotal)}</span></div>
                {invoicePrintOrder.couponDiscount > 0 && (
                  <div className="flex justify-between"><span>Discount</span><span>-{formatBDT(invoicePrintOrder.couponDiscount)}</span></div>
                )}
                {invoicePrintOrder.deliveryCharge > 0 && (
                  <div className="flex justify-between"><span>Delivery</span><span>{formatBDT(invoicePrintOrder.deliveryCharge)}</span></div>
                )}
                <div className="flex justify-between font-bold text-sm border-t border-black pt-1">
                  <span>Total</span><span>{formatBDT(invoicePrintOrder.grandTotal)}</span>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
