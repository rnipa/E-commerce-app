import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  Download,
  Printer,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import { exportCsv } from '../lib/exportUtils';
import { formatBDT, formatDateDhaka, t } from '../lib/i18n';
import type {
  CashClosing,
  CashMovement,
  CustomerLedgerEntry,
  Expense,
  Language,
  Order,
  Purchase,
} from '../lib/types';

const BDT_NOTES = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1] as const;

interface CashMatchingTabProps {
  lang: Language;
  userEmail?: string | null;
  orders: Order[];
  customerLedger: CustomerLedgerEntry[];
  purchases: Purchase[];
  expenses: Expense[];
  cashMovements: CashMovement[];
  cashClosings: CashClosing[];
  onSaveCashMovement: (m: CashMovement) => Promise<void>;
  onDeleteCashMovement: (id: string) => Promise<void>;
  onSaveCashClosing: (c: CashClosing) => Promise<void>;
  onStatus: (msg: string) => void;
}

export function CashMatchingTab({
  lang,
  userEmail,
  orders,
  customerLedger,
  purchases,
  expenses,
  cashMovements,
  cashClosings,
  onSaveCashMovement,
  onDeleteCashMovement,
  onSaveCashClosing,
  onStatus,
}: CashMatchingTabProps) {
  const todayDhaka = useMemo(
    () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()),
    []
  );
  const [selectedDate, setSelectedDate] = useState(todayDhaka);

  // Suggest opening cash from the most recent closing strictly before selectedDate
  const prevClosing = useMemo(
    () =>
      [...cashClosings]
        .filter((c) => c.date < selectedDate)
        .sort((a, b) => b.date.localeCompare(a.date))[0] || null,
    [cashClosings, selectedDate]
  );

  const existingClosing = useMemo(
    () => cashClosings.find((c) => c.date === selectedDate) || null,
    [cashClosings, selectedDate]
  );

  const [openingInput, setOpeningInput] = useState<string>(() =>
    existingClosing ? String(existingClosing.openingCash) : prevClosing ? String(prevClosing.actualCash) : '0'
  );
  const [actualInput, setActualInput] = useState<string>(() =>
    existingClosing ? String(existingClosing.actualCash) : ''
  );
  const [closingNote, setClosingNote] = useState('');

  // BDT Note Counter state
  const [showNoteCounter, setShowNoteCounter] = useState(true);
  const [noteCounts, setNoteCounts] = useState<Record<number, string>>({});

  // Party Cash In/Out form
  const [mvDir, setMvDir] = useState<'in' | 'out'>('in');
  const [mvParty, setMvParty] = useState('');
  const [mvReason, setMvReason] = useState('');
  const [mvAmount, setMvAmount] = useState('');
  const [mvNote, setMvNote] = useState('');
  const [confirmDeleteMvId, setConfirmDeleteMvId] = useState<string | null>(null);
  const [showAllMovements, setShowAllMovements] = useState(false);

  const toDhakaDate = (iso: string) => {
    try {
      if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date(iso));
    } catch {
      return iso.slice(0, 10);
    }
  };

  const daySummary = useMemo(() => {
    const validOrders = orders.filter(
      (o) =>
        o.status !== 'Cancelled' &&
        o.status !== 'Returned' &&
        o.paymentStatus === 'paid' &&
        toDhakaDate(o.createdAt) === selectedDate
    );

    const cashSales = validOrders
      .filter((o) => o.paymentMethod === 'cash')
      .reduce((s, o) => s + o.grandTotal, 0);
    const onlineSales = validOrders
      .filter((o) => o.paymentMethod === 'online' || o.paymentMethod === 'gateway')
      .reduce((s, o) => s + o.grandTotal, 0);
    const qrSales = validOrders
      .filter((o) => o.paymentMethod === 'qr')
      .reduce((s, o) => s + o.grandTotal, 0);
    const cardSales = validOrders
      .filter((o) => o.paymentMethod === 'card')
      .reduce((s, o) => s + o.grandTotal, 0);

    const dueCollected = customerLedger
      .filter((e) => e.type === 'payment' && e.date.slice(0, 10) === selectedDate)
      .reduce((s, e) => s + e.credit, 0);

    const supplierPaid = purchases
      .filter((p) => p.type === 'invoice' && !p.returned && p.date.slice(0, 10) === selectedDate)
      .reduce((s, p) => s + p.paidAmount, 0);

    const expensesPaid = expenses
      .filter((e) => e.date.slice(0, 10) === selectedDate)
      .reduce((s, e) => s + e.amount, 0);

    const dayMovements = cashMovements.filter((m) => m.date === selectedDate);
    const manualCashIn = dayMovements
      .filter((m) => m.direction === 'in')
      .reduce((s, m) => s + m.amount, 0);
    const manualCashOut = dayMovements
      .filter((m) => m.direction === 'out')
      .reduce((s, m) => s + m.amount, 0);

    return {
      orderCount: validOrders.length,
      cashSales: Number(cashSales.toFixed(2)),
      onlineSales: Number(onlineSales.toFixed(2)),
      qrSales: Number(qrSales.toFixed(2)),
      cardSales: Number(cardSales.toFixed(2)),
      nonCashTotal: Number((onlineSales + qrSales + cardSales).toFixed(2)),
      dueCollected: Number(dueCollected.toFixed(2)),
      supplierPaid: Number(supplierPaid.toFixed(2)),
      expensesPaid: Number(expensesPaid.toFixed(2)),
      manualCashIn: Number(manualCashIn.toFixed(2)),
      manualCashOut: Number(manualCashOut.toFixed(2)),
      dayMovements,
    };
  }, [orders, customerLedger, purchases, expenses, cashMovements, selectedDate]);

  const openingCash = Math.max(0, Number(openingInput) || 0);
  const expectedCash = Number(
    (
      openingCash +
      daySummary.cashSales +
      daySummary.dueCollected +
      daySummary.manualCashIn -
      daySummary.supplierPaid -
      daySummary.expensesPaid -
      daySummary.manualCashOut
    ).toFixed(2)
  );

  const noteTotal = useMemo(
    () => BDT_NOTES.reduce((sum, n) => sum + n * Math.max(0, parseInt(noteCounts[n] || '0', 10) || 0), 0),
    [noteCounts]
  );

  const hasActual = actualInput.trim() !== '';
  const actualCash = hasActual ? Math.max(0, Number(actualInput) || 0) : 0;
  const difference = Number((actualCash - expectedCash).toFixed(2));
  const matchStatus: 'matched' | 'over' | 'short' =
    Math.abs(difference) < 0.01 ? 'matched' : difference > 0 ? 'over' : 'short';

  const handleDateChange = (nextDate: string) => {
    setSelectedDate(nextDate);
    const saved = cashClosings.find((c) => c.date === nextDate);
    if (saved) {
      setOpeningInput(String(saved.openingCash));
      setActualInput(String(saved.actualCash));
      setClosingNote(saved.note || '');
    } else {
      const prev = [...cashClosings]
        .filter((c) => c.date < nextDate)
        .sort((a, b) => b.date.localeCompare(a.date))[0];
      setOpeningInput(prev ? String(prev.actualCash) : '0');
      setActualInput('');
      setClosingNote('');
    }
  };

  const displayedMovements = useMemo(
    () =>
      (showAllMovements ? [...cashMovements] : [...daySummary.dayMovements]).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      ),
    [showAllMovements, cashMovements, daySummary.dayMovements]
  );

  const handleAddMovement = async () => {
    const amt = Number(mvAmount) || 0;
    if (!mvParty.trim() || amt <= 0) {
      onStatus(t(lang, 'কার কাছ থেকে/কাকে দিলেন তার নাম ও সঠিক টাকা দিন।', 'Enter party name and a positive amount.'));
      return;
    }
    const entry: CashMovement = {
      id: `cmv-${Date.now()}`,
      date: selectedDate,
      direction: mvDir,
      counterparty: mvParty.trim(),
      reason: mvReason.trim() || (mvDir === 'in' ? 'Cash Received' : 'Cash Paid'),
      amount: amt,
      ...(mvNote.trim() ? { note: mvNote.trim() } : {}),
      createdAt: new Date().toISOString(),
    };
    await onSaveCashMovement(entry);
    setMvParty('');
    setMvReason('');
    setMvAmount('');
    setMvNote('');
    onStatus(
      mvDir === 'in'
        ? t(lang, `${entry.counterparty} থেকে ${formatBDT(amt)} গ্রহণ রেকর্ড হয়েছে।`, `Recorded cash in from ${entry.counterparty} (${formatBDT(amt)}).`)
        : t(lang, `${entry.counterparty}-কে ${formatBDT(amt)} প্রদান রেকর্ড হয়েছে।`, `Recorded cash out to ${entry.counterparty} (${formatBDT(amt)}).`)
    );
  };

  const handleSaveClosing = async () => {
    if (!hasActual) {
      onStatus(t(lang, 'বাস্তবে গোনা ক্যাশের পরিমাণ দিন (বা নোট গণনা থেকে বসান)।', 'Enter the actual counted cash amount before saving.'));
      return;
    }
    const closing: CashClosing = {
      id: `cls-${selectedDate}`,
      date: selectedDate,
      openingCash,
      cashSales: daySummary.cashSales,
      onlineSales: daySummary.onlineSales,
      qrSales: daySummary.qrSales,
      cardSales: daySummary.cardSales,
      dueCollected: daySummary.dueCollected,
      supplierPaid: daySummary.supplierPaid,
      expensesPaid: daySummary.expensesPaid,
      manualCashIn: daySummary.manualCashIn,
      manualCashOut: daySummary.manualCashOut,
      expectedCash,
      actualCash,
      difference,
      status: matchStatus,
      ...(closingNote.trim() ? { note: closingNote.trim() } : {}),
      closedBy: userEmail || 'admin',
      closedAt: new Date().toISOString(),
    };
    await onSaveCashClosing(closing);
    onStatus(
      matchStatus === 'matched'
        ? t(lang, `${selectedDate} তারিখের ক্যাশ পুরোপুরি মিলে গেছে ও সেভ হয়েছে!`, `Cash closing for ${selectedDate} matched and saved!`)
        : t(lang, `${selectedDate} তারিখের ক্যাশ ম্যাচিং সেভ হয়েছে (পার্থক্য: ${formatBDT(difference)})।`, `Cash closing saved for ${selectedDate} (Variance: ${formatBDT(difference)}).`)
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1F1A]">
            {t(lang, 'ক্যাশ ম্যাচিং ও দিন শেষের হিসাব', 'Cash Matching & Daily Reconciliation')}
          </h1>
          <p className="text-sm text-[#4C635A]">
            {t(
              lang,
              'বিক্রি, বাকি আদায়, সাপ্লায়ার পেমেন্ট, খরচ এবং কার কাছ থেকে কত নিলেন/দিলেন সব মিলিয়ে দিন শেষে ক্যাশ চেক করুন।',
              'Reconcile opening cash, sales, due collections, supplier payments, expenses, and manual cash handovers.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => handleDateChange(e.target.value)}
            className="px-3 py-2 text-xs font-medium border border-[#D8E3DE] rounded-lg bg-white"
          />
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#D8E3DE] rounded-lg hover:bg-[#F4F7F5]"
          >
            <Printer className="w-4 h-4" /> Print
          </button>
          <button
            type="button"
            onClick={() =>
              exportCsv(`cash-matching-${selectedDate}.csv`, [
                {
                  date: selectedDate,
                  openingCash,
                  cashSales: daySummary.cashSales,
                  onlineSales: daySummary.onlineSales,
                  qrSales: daySummary.qrSales,
                  cardSales: daySummary.cardSales,
                  dueCollected: daySummary.dueCollected,
                  manualCashIn: daySummary.manualCashIn,
                  supplierPaid: daySummary.supplierPaid,
                  expensesPaid: daySummary.expensesPaid,
                  manualCashOut: daySummary.manualCashOut,
                  expectedCash,
                  actualCash: hasActual ? actualCash : 0,
                  difference: hasActual ? difference : 0,
                  status: hasActual ? matchStatus : 'pending',
                },
              ])
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0B6E52] rounded-lg"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
          <p className="text-xs text-[#4C635A]">{t(lang, 'দিনের শুরুর ক্যাশ', 'Opening Cash')}</p>
          <input
            type="number"
            min={0}
            value={openingInput}
            onChange={(e) => setOpeningInput(e.target.value)}
            className="mt-1.5 w-full px-3 py-1.5 text-lg font-bold text-[#0F1F1A] border border-[#D8E3DE] rounded-lg bg-[#F4F7F5]"
          />
          {prevClosing && (
            <button
              type="button"
              onClick={() => setOpeningInput(String(prevClosing.actualCash))}
              className="text-[11px] text-[#0B6E52] underline mt-1"
            >
              {t(lang, `আগের ক্লোজিং (${formatBDT(prevClosing.actualCash)}) নিন`, `Use prev closing (${formatBDT(prevClosing.actualCash)})`)}
            </button>
          )}
        </div>

        <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
          <p className="text-xs text-[#4C635A]">{t(lang, 'ক্যাশে থাকার কথা (Expected)', 'Expected Closing Cash')}</p>
          <p className="text-2xl font-bold text-[#064030] mt-2">{formatBDT(expectedCash)}</p>
          <p className="text-[11px] text-[#6E857C] mt-1">
            {daySummary.orderCount} {t(lang, 'টি বিল', 'paid orders')} ({selectedDate})
          </p>
        </div>

        <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
          <p className="text-xs text-[#4C635A]">{t(lang, 'বাস্তবে গোনা ক্যাশ (Actual)', 'Actual Counted Cash')}</p>
          <input
            type="number"
            min={0}
            placeholder="0"
            value={actualInput}
            onChange={(e) => setActualInput(e.target.value)}
            className="mt-1.5 w-full px-3 py-1.5 text-lg font-bold text-[#0B6E52] border border-[#0B6E52]/50 rounded-lg bg-[#EEF7F3]"
          />
          {noteTotal > 0 && (
            <button
              type="button"
              onClick={() => setActualInput(String(noteTotal))}
              className="text-[11px] text-[#0B6E52] underline mt-1"
            >
              {t(lang, `নোট গণনা (${formatBDT(noteTotal)}) বসান`, `Use note count (${formatBDT(noteTotal)})`)}
            </button>
          )}
        </div>

        <div
          className={`border rounded-xl p-4 ${
            !hasActual
              ? 'bg-white border-[#D8E3DE]'
              : matchStatus === 'matched'
                ? 'bg-[#EEF7F3] border-[#86EFAC]'
                : matchStatus === 'over'
                  ? 'bg-[#EFF6FF] border-[#93C5FD]'
                  : 'bg-[#FEF2F2] border-[#FECACA]'
          }`}
        >
          <p className="text-xs text-[#4C635A]">{t(lang, 'ম্যাচিং ফলাফল (Variance)', 'Matching Status')}</p>
          {hasActual ? (
            <>
              <div className="flex items-center gap-1.5 mt-2">
                {matchStatus === 'matched' ? (
                  <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0" />
                ) : (
                  <AlertTriangle className={`w-5 h-5 shrink-0 ${matchStatus === 'over' ? 'text-[#1D4ED8]' : 'text-[#B91C1C]'}`} />
                )}
                <span
                  className={`text-xl font-bold ${
                    matchStatus === 'matched'
                      ? 'text-[#15803D]'
                      : matchStatus === 'over'
                        ? 'text-[#1D4ED8]'
                        : 'text-[#B91C1C]'
                  }`}
                >
                  {difference > 0 ? `+${formatBDT(difference)}` : difference < 0 ? `-${formatBDT(Math.abs(difference))}` : formatBDT(0)}
                </span>
              </div>
              <p className="text-xs font-medium mt-1 text-[#273D35]">
                {matchStatus === 'matched'
                  ? t(lang, 'হিসাব পুরোপুরি মিলে গেছে', 'Drawer Matched Perfectly')
                  : matchStatus === 'over'
                    ? t(lang, 'ক্যাশে টাকা বেশি আছে', 'Cash Over / Surplus')
                    : t(lang, 'ক্যাশে টাকা কম আছে', 'Cash Short / Shortage')}
              </p>
            </>
          ) : (
            <p className="text-sm text-[#6E857C] mt-3">
              {t(lang, 'বাস্তব ক্যাশ লিখুন', 'Enter counted cash')}
            </p>
          )}
        </div>
      </div>

      {/* Main Reconciliation Breakdown + Note Counter */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-4">
          <h2 className="font-semibold text-[#0F1F1A]">
            {t(lang, 'ক্যাশ ইন ও আউট বিশ্লেষণ', 'Daily Cash Flow Breakdown')}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm tabular-nums">
            <div className="p-4 rounded-xl bg-[#EEF7F3] space-y-2">
              <p className="text-xs font-bold text-[#0B6E52] uppercase tracking-wide">
                {t(lang, 'নগদ জমা (+)', 'Cash In (+)')}
              </p>
              <div className="flex justify-between">
                <span className="text-[#273D35]">{t(lang, 'দিনের শুরুর ক্যাশ', 'Opening Cash')}</span>
                <span className="font-semibold">{formatBDT(openingCash)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#273D35]">{t(lang, 'নগদ বিক্রি (POS)', 'Cash Sales')}</span>
                <span className="font-semibold">{formatBDT(daySummary.cashSales)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#273D35]">{t(lang, 'বাকি টাকা আদায়', 'Due Collected')}</span>
                <span className="font-semibold">{formatBDT(daySummary.dueCollected)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#273D35]">{t(lang, 'অন্যান্য নগদ গ্রহণ', 'Manual Cash In')}</span>
                <span className="font-semibold">{formatBDT(daySummary.manualCashIn)}</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#FEF2F2] space-y-2">
              <p className="text-xs font-bold text-[#B91C1C] uppercase tracking-wide">
                {t(lang, 'নগদ খরচ / প্রদান (-)', 'Cash Out (-)')}
              </p>
              <div className="flex justify-between">
                <span className="text-[#273D35]">{t(lang, 'সাপ্লায়ার পেমেন্ট', 'Supplier Paid')}</span>
                <span className="font-semibold">{formatBDT(daySummary.supplierPaid)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#273D35]">{t(lang, 'দোকানের খরচ', 'Operating Expenses')}</span>
                <span className="font-semibold">{formatBDT(daySummary.expensesPaid)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#273D35]">{t(lang, 'অন্যান্য নগদ প্রদান', 'Manual Cash Out')}</span>
                <span className="font-semibold">{formatBDT(daySummary.manualCashOut)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#FECACA] font-bold">
                <span>{t(lang, 'মোট প্রদান', 'Total Out')}</span>
                <span>{formatBDT(daySummary.supplierPaid + daySummary.expensesPaid + daySummary.manualCashOut)}</span>
              </div>
            </div>
          </div>

          {/* Non-cash payments reference */}
          <div className="p-3.5 rounded-xl bg-[#F4F7F5] border border-[#D8E3DE] space-y-2 text-xs tabular-nums">
            <div className="flex justify-between items-center">
              <span className="font-semibold text-[#273D35]">
                {t(lang, 'ডিজিটাল / ব্যাংক বিক্রি (ক্যাশ বাক্সের বাইরে)', 'Non-Cash Payments (Online / QR / Card)')}
              </span>
              <span className="font-bold text-[#0F1F1A]">{formatBDT(daySummary.nonCashTotal)}</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-white rounded-lg p-2 border border-[#EDF2F0]">
                <span className="text-[#6E857C] block">{t(lang, 'অনলাইন', 'Online')}</span>
                <span className="font-bold">{formatBDT(daySummary.onlineSales)}</span>
              </div>
              <div className="bg-white rounded-lg p-2 border border-[#EDF2F0]">
                <span className="text-[#6E857C] block">{t(lang, 'QR', 'QR Pay')}</span>
                <span className="font-bold">{formatBDT(daySummary.qrSales)}</span>
              </div>
              <div className="bg-white rounded-lg p-2 border border-[#EDF2F0]">
                <span className="text-[#6E857C] block">{t(lang, 'কার্ড', 'Card')}</span>
                <span className="font-bold">{formatBDT(daySummary.cardSales)}</span>
              </div>
            </div>
          </div>

          {/* Save Daily Closing */}
          <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-[#EDF2F0]">
            <input
              value={closingNote}
              onChange={(e) => setClosingNote(e.target.value)}
              placeholder={t(lang, 'মন্তব্য (যেমন: অমুক কারণবশত কম/বেশি)', 'Closing note (optional)')}
              className="flex-1 px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
            />
            <button
              type="button"
              onClick={handleSaveClosing}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942] whitespace-nowrap"
            >
              {existingClosing
                ? t(lang, 'ক্লোজিং আপডেট করুন', 'Update Daily Closing')
                : t(lang, 'আজকের হিসাব ক্লোজ ও সেভ করুন', 'Save Daily Closing')}
            </button>
          </div>
        </div>

        {/* BDT Note Counter */}
        <div className="lg:col-span-5 bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-[#0F1F1A] inline-flex items-center gap-2 text-sm">
              <Calculator className="w-4 h-4 text-[#0B6E52]" />
              {t(lang, 'বাংলাদেশি নোট গণনা ক্যালকুলেটর', 'BDT Note Counter')}
            </h2>
            <button
              type="button"
              onClick={() => setShowNoteCounter((v) => !v)}
              className="text-xs text-[#0B6E52] underline"
            >
              {showNoteCounter ? t(lang, 'লুকান', 'Hide') : t(lang, 'দেখান', 'Show')}
            </button>
          </div>

          {showNoteCounter && (
            <>
              <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                {BDT_NOTES.map((note) => {
                  const qty = Math.max(0, parseInt(noteCounts[note] || '0', 10) || 0);
                  return (
                    <div key={note} className="flex items-center justify-between gap-1.5 p-2 rounded-lg bg-[#F4F7F5] border border-[#EDF2F0]">
                      <span className="font-bold text-[#0F1F1A] w-12">৳{note}</span>
                      <input
                        type="number"
                        min={0}
                        placeholder="0"
                        value={noteCounts[note] || ''}
                        onChange={(e) => setNoteCounts((prev) => ({ ...prev, [note]: e.target.value }))}
                        className="w-14 px-1.5 py-1 text-center bg-white border border-[#D8E3DE] rounded text-xs font-semibold"
                      />
                      <span className="text-[#4C635A] text-right flex-1 font-medium">
                        {qty > 0 ? formatBDT(note * qty) : '৳0'}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EDF2F0] tabular-nums">
                <div>
                  <span className="text-xs text-[#4C635A] block">{t(lang, 'মোট গণনাকৃত টাকা', 'Total Counted')}</span>
                  <span className="text-lg font-bold text-[#0B6E52]">{formatBDT(noteTotal)}</span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setNoteCounts({})}
                    className="px-3 py-1.5 text-xs border border-[#D8E3DE] rounded-lg hover:bg-[#F4F7F5]"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setActualInput(String(noteTotal))}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
                  >
                    {t(lang, 'মোট টাকা বসান', 'Apply Total')}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Party Cash Handover Entry (কার সাথে টাকা নিলাম বা দিলাম) */}
      <div className="bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-[#0F1F1A]">
              {t(lang, 'কার সাথে টাকা নিলাম বা দিলাম (হাতে নগদ লেনদেন)', 'Manual Cash Handover Log (In / Out)')}
            </h2>
            <p className="text-xs text-[#6E857C]">
              {t(lang, 'মালিক, স্টাফ, ডেলিভারি বয় বা অন্য কারো সাথে নগদ লেনদেন এখানে লিখুন।', 'Track cash taken from or given to owners, staff, delivery riders, or other parties.')}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setShowAllMovements((v) => !v)}
              className="px-3 py-1.5 border border-[#D8E3DE] rounded-lg hover:bg-[#F4F7F5]"
            >
              {showAllMovements
                ? t(lang, `শুধু ${selectedDate} দেখান`, `Show ${selectedDate} only`)
                : t(lang, 'সব তারিখের লেনদেন দেখান', 'Show all dates')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="flex rounded-lg border border-[#D8E3DE] overflow-hidden text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMvDir('in')}
              className={`flex-1 py-2 inline-flex items-center justify-center gap-1 ${mvDir === 'in' ? 'bg-[#0B6E52] text-white' : 'bg-white text-[#4C635A]'}`}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" /> {t(lang, 'নিয়েছি', 'Cash In')}
            </button>
            <button
              type="button"
              onClick={() => setMvDir('out')}
              className={`flex-1 py-2 inline-flex items-center justify-center gap-1 ${mvDir === 'out' ? 'bg-[#B91C1C] text-white' : 'bg-white text-[#4C635A]'}`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" /> {t(lang, 'দিয়েছি', 'Cash Out')}
            </button>
          </div>
          <input
            value={mvParty}
            onChange={(e) => setMvParty(e.target.value)}
            placeholder={t(lang, 'কার কাছ থেকে / কাকে *', 'Person / Party name *')}
            className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
          />
          <input
            value={mvReason}
            onChange={(e) => setMvReason(e.target.value)}
            placeholder={t(lang, 'কারণ (যেমন: অগ্রিম/জমা)', 'Reason (e.g. Advance/Deposit)')}
            className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
          />
          <input
            type="number"
            min={0}
            value={mvAmount}
            onChange={(e) => setMvAmount(e.target.value)}
            placeholder={t(lang, 'টাকার পরিমাণ (৳) *', 'Amount (৳) *')}
            className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
          />
          <input
            value={mvNote}
            onChange={(e) => setMvNote(e.target.value)}
            placeholder={t(lang, 'নোট (ঐচ্ছিক)', 'Note (optional)')}
            className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
          />
          <button
            type="button"
            onClick={handleAddMovement}
            className={`px-4 py-2 text-sm font-semibold text-white rounded-lg ${mvDir === 'in' ? 'bg-[#0B6E52] hover:bg-[#095942]' : 'bg-[#B91C1C] hover:bg-[#991B1B]'}`}
          >
            {t(lang, 'সেভ করুন', 'Save Entry')}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#F4F7F5] text-left text-xs text-[#4C635A] border-b border-[#D8E3DE]">
              <tr>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Party / Person</th>
                <th className="py-2.5 px-3">Reason</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
              {displayedMovements.map((m) => (
                <tr key={m.id}>
                  <td className="py-2.5 px-3 text-xs">{m.date}</td>
                  <td className="py-2.5 px-3">
                    <span className={`text-xs font-semibold ${m.direction === 'in' ? 'text-[#0B6E52]' : 'text-[#B91C1C]'}`}>
                      {m.direction === 'in' ? t(lang, 'নগদ নিয়েছি (In)', 'Cash In') : t(lang, 'নগদ দিয়েছি (Out)', 'Cash Out')}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-medium">{m.counterparty}</td>
                  <td className="py-2.5 px-3 text-xs text-[#4C635A]">
                    {m.reason}{m.note ? ` · ${m.note}` : ''}
                  </td>
                  <td className={`py-2.5 px-3 text-right font-bold ${m.direction === 'in' ? 'text-[#0B6E52]' : 'text-[#B91C1C]'}`}>
                    {m.direction === 'in' ? `+${formatBDT(m.amount)}` : `-${formatBDT(m.amount)}`}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {confirmDeleteMvId === m.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteCashMovement(m.id);
                            setConfirmDeleteMvId(null);
                            onStatus(t(lang, 'এন্ট্রিটি মুছে ফেলা হয়েছে।', 'Cash handover entry deleted.'));
                          }}
                          className="px-2 py-0.5 text-xs font-semibold text-white bg-[#B91C1C] rounded"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteMvId(null)}
                          className="px-2 py-0.5 text-xs border border-[#D8E3DE] rounded"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteMvId(m.id)}
                        className="p-1 text-[#B91C1C] hover:bg-[#FEF2F2] rounded"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {displayedMovements.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-xs text-[#6E857C]">
                    {t(lang, 'এই তারিখে কোনো নগদ লেনদেন এন্ট্রি নেই।', 'No manual cash handovers recorded for this date.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Saved Daily Cash Closing History */}
      <div className="bg-white border border-[#D8E3DE] rounded-xl overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-[#EDF2F0] flex items-center justify-between gap-2">
          <h2 className="font-semibold text-sm">{t(lang, 'পূর্ববর্তী ক্যাশ ক্লোজিং ইতিহাস', 'Saved Daily Closing History')}</h2>
          {cashClosings.length > 0 && (
            <button
              type="button"
              onClick={() =>
                exportCsv(
                  'cash-closings-history.csv',
                  cashClosings.map((c) => ({
                    date: c.date,
                    openingCash: c.openingCash,
                    cashSales: c.cashSales,
                    onlineSales: c.onlineSales,
                    qrSales: c.qrSales,
                    cardSales: c.cardSales,
                    dueCollected: c.dueCollected,
                    supplierPaid: c.supplierPaid,
                    expensesPaid: c.expensesPaid,
                    expectedCash: c.expectedCash,
                    actualCash: c.actualCash,
                    difference: c.difference,
                    status: c.status,
                    note: c.note || '',
                  }))
                )
              }
              className="text-xs text-[#0B6E52] underline"
            >
              Export History CSV
            </button>
          )}
        </div>
        <table className="w-full text-sm">
          <thead className="bg-[#F4F7F5] text-left text-xs text-[#4C635A] border-b border-[#D8E3DE]">
            <tr>
              <th className="py-2.5 px-4">Date</th>
              <th className="py-2.5 px-4 text-right">Opening</th>
              <th className="py-2.5 px-4 text-right">Cash Sales</th>
              <th className="py-2.5 px-4 text-right">Digital</th>
              <th className="py-2.5 px-4 text-right">Expected</th>
              <th className="py-2.5 px-4 text-right">Actual</th>
              <th className="py-2.5 px-4 text-right">Variance</th>
              <th className="py-2.5 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
            {[...cashClosings].sort((a, b) => b.date.localeCompare(a.date)).map((c) => (
              <tr key={c.id} className="hover:bg-[#FAFCFB] cursor-pointer" onClick={() => handleDateChange(c.date)}>
                <td className="py-2.5 px-4 text-xs font-medium">{c.date}</td>
                <td className="py-2.5 px-4 text-right">{formatBDT(c.openingCash)}</td>
                <td className="py-2.5 px-4 text-right">{formatBDT(c.cashSales)}</td>
                <td className="py-2.5 px-4 text-right">{formatBDT(c.onlineSales + c.qrSales + c.cardSales)}</td>
                <td className="py-2.5 px-4 text-right font-medium">{formatBDT(c.expectedCash)}</td>
                <td className="py-2.5 px-4 text-right font-semibold">{formatBDT(c.actualCash)}</td>
                <td className={`py-2.5 px-4 text-right font-semibold ${c.status === 'matched' ? 'text-[#15803D]' : c.status === 'over' ? 'text-[#1D4ED8]' : 'text-[#B91C1C]'}`}>
                  {c.difference > 0 ? `+${formatBDT(c.difference)}` : c.difference < 0 ? `-${formatBDT(Math.abs(c.difference))}` : formatBDT(0)}
                </td>
                <td className="py-2.5 px-4 text-xs">
                  {c.status === 'matched'
                    ? t(lang, 'মিলে গেছে', 'Matched')
                    : c.status === 'over'
                      ? t(lang, 'বেশি', 'Over')
                      : t(lang, 'কম', 'Short')}
                  {c.closedAt ? ` · ${formatDateDhaka(c.closedAt)}` : ''}
                </td>
              </tr>
            ))}
            {cashClosings.length === 0 && (
              <tr>
                <td colSpan={8} className="py-8 text-center text-xs text-[#6E857C]">
                  {t(lang, 'এখনো কোনো দিনের ক্যাশ ক্লোজিং সেভ করা হয়নি।', 'No daily cash closings saved yet.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
