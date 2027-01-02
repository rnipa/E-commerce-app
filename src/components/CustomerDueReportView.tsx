import { useMemo, useState } from 'react';
import {
  Download,
  FileText,
  History,
  MessageSquare,
  Printer,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import { CUSTOMER_RATING_META } from '../lib/creditInterest';
import { exportCsv } from '../lib/exportUtils';
import { formatBDT, t } from '../lib/i18n';
import {
  buildCustomerTemplateVars,
  renderMessageTemplate,
  resolveMessageTemplate,
} from '../lib/messageTemplates';
import type {
  BusinessSettings,
  Customer,
  CustomerLedgerEntry,
  Language,
} from '../lib/types';
import { ManualMessageActions } from './ManualMessageActions';

interface CustomerDueReportViewProps {
  lang: Language;
  settings: BusinessSettings;
  customers: Customer[];
  customerLedger: CustomerLedgerEntry[];
  onSelectCustomerProfile: (customer: Customer) => void;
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

export function CustomerDueReportView({
  lang,
  settings,
  customers,
  customerLedger,
  onSelectCustomerProfile,
  onSendMessage,
  onStatus,
}: CustomerDueReportViewProps) {
  const [subTab, setSubTab] = useState<'summary' | 'payments'>('summary');
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [onlyWithDue, setOnlyWithDue] = useState(false);
  const [activeMsgRowId, setActiveMsgRowId] = useState<string | null>(null);
  const [msgLang, setMsgLang] = useState<Language>(lang);

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );

  // Build per-customer due + payment summary combining live customer balances & ledger entries
  const customerSummaries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers
      .map((c) => {
        const entries = customerLedger.filter(
          (e) => e.customerId === c.id && (!monthFilter || e.date.startsWith(monthFilter))
        );
        const totalPayments = entries
          .filter((e) => e.type === 'payment')
          .reduce((s, e) => s + (e.credit || 0), 0);
        const totalWaivedLedger = entries
          .filter((e) => e.type === 'waiver')
          .reduce((s, e) => s + (e.credit || 0), 0);
        const totalDebits = entries
          .filter((e) => e.debit > 0)
          .reduce((s, e) => s + e.debit, 0);
        const paymentEntries = entries
          .filter((e) => e.type === 'payment')
          .sort((a, b) => b.date.localeCompare(a.date));
        const lastPayment = paymentEntries[0] || null;
        return {
          customer: c,
          totalDebits,
          totalPayments,
          paymentCount: paymentEntries.length,
          totalInterest: c.totalInterestCharged || 0,
          totalWaived: Math.max(c.interestWaivedAmount || 0, totalWaivedLedger),
          lastPaymentDate: lastPayment?.date || c.lastPaymentDate || '',
          lastPaymentAmount: lastPayment?.credit || 0,
        };
      })
      .filter((row) => {
        if (onlyWithDue && row.customer.dueBalance <= 0) return false;
        if (!q) return true;
        return (
          row.customer.name.toLowerCase().includes(q) ||
          row.customer.phone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.customer.dueBalance - a.customer.dueBalance);
  }, [customers, customerLedger, search, monthFilter, onlyWithDue]);

  // All payment history entries across customers
  const paymentRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customerLedger
      .filter((e) => e.type === 'payment')
      .filter((e) => (!monthFilter ? true : e.date.startsWith(monthFilter)))
      .map((e) => {
        const cust = customerMap.get(e.customerId);
        const paid = Number(e.credit || 0);
        const remaining = Number(e.runningBalance ?? 0);
        const prevBalance = Number((remaining + paid).toFixed(2));
        return {
          entry: e,
          customer: cust || null,
          customerName: cust?.name || t(lang, 'অজানা গ্রাহক', 'Customer'),
          customerPhone: cust?.phone || '',
          paid,
          prevBalance,
          remaining,
        };
      })
      .filter((row) => {
        if (!q) return true;
        return (
          row.customerName.toLowerCase().includes(q) ||
          row.customerPhone.toLowerCase().includes(q) ||
          row.entry.reference.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.entry.date.localeCompare(a.entry.date) || b.entry.id.localeCompare(a.entry.id));
  }, [customerLedger, customerMap, search, monthFilter, lang]);

  // Grand Totals
  const totals = useMemo(() => {
    const totalCurrentDue = customers.reduce((s, c) => s + (c.dueBalance || 0), 0);
    const debtorsCount = customers.filter((c) => c.dueBalance > 0).length;
    const totalCollected = paymentRows.reduce((s, r) => s + r.paid, 0);
    const totalInterest = customers.reduce((s, c) => s + (c.totalInterestCharged || 0), 0);
    const totalWaived = customers.reduce((s, c) => s + (c.interestWaivedAmount || 0), 0);
    return {
      totalCurrentDue,
      debtorsCount,
      totalCollected,
      paymentCount: paymentRows.length,
      totalInterest,
      totalWaived,
    };
  }, [customers, paymentRows]);

  const buildMsgBodies = (
    customer: Customer | null,
    template: 'due_reminder' | 'payment_confirmation',
    extras?: { paidAmount?: number; prevBalance?: number; dueBalanceOverride?: number; dateOverride?: string }
  ) => {
    const vars = buildCustomerTemplateVars(settings, customer, msgLang, extras);
    return {
      sms: renderMessageTemplate(resolveMessageTemplate(settings, template, msgLang, 'sms'), vars),
      wa: renderMessageTemplate(resolveMessageTemplate(settings, template, msgLang, 'whatsapp'), vars),
    };
  };

  return (
    <div className="space-y-5">
      {/* Grand Totals KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
          <p className="text-xs text-[#4C635A]">
            {t(lang, 'সর্বমোট বর্তমান বাকি', 'Total Current Due')}
          </p>
          <p className="text-2xl font-bold text-[#B91C1C] mt-1">{formatBDT(totals.totalCurrentDue)}</p>
          <p className="text-[11px] text-[#6E857C] mt-0.5">
            {t(lang, `${totals.debtorsCount} জন গ্রাহকের কাছে বাকি`, `${totals.debtorsCount} customer(s) owe`)}
          </p>
        </div>

        <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
          <p className="text-xs text-[#4C635A]">
            {t(lang, 'মোট পরিশোধ আদায়', 'Total Payments Collected')}
          </p>
          <p className="text-2xl font-bold text-[#0B6E52] mt-1">{formatBDT(totals.totalCollected)}</p>
          <p className="text-[11px] text-[#6E857C] mt-0.5">
            {t(lang, `${totals.paymentCount}টি পরিশোধ রেকর্ড`, `${totals.paymentCount} payment entries`)}
          </p>
        </div>

        <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
          <p className="text-xs text-[#4C635A]">
            {t(lang, 'মোট চার্জকৃত ইন্টারেস্ট', 'Total Interest Charged')}
          </p>
          <p className="text-2xl font-bold text-[#9A5B00] mt-1">{formatBDT(totals.totalInterest)}</p>
          <p className="text-[11px] text-[#6E857C] mt-0.5">
            {t(lang, `মুকুব: ${formatBDT(totals.totalWaived)}`, `Waived: ${formatBDT(totals.totalWaived)}`)}
          </p>
        </div>

        <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
          <p className="text-xs text-[#4C635A]">
            {t(lang, 'মোট তালিকাভুক্ত গ্রাহক', 'Total Credit Profiles')}
          </p>
          <p className="text-2xl font-bold text-[#0F1F1A] mt-1">{customers.length}</p>
          <p className="text-[11px] text-[#6E857C] mt-0.5">
            {monthFilter
              ? t(lang, `মাস ফিল্টার: ${monthFilter}`, `Month: ${monthFilter}`)
              : t(lang, 'সর্বমোট হিসাব', 'All-time ledger')}
          </p>
        </div>
      </div>

      {/* Filter & View Switcher Bar */}
      <div className="bg-white border border-[#D8E3DE] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSubTab('summary');
              setActiveMsgRowId(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              subTab === 'summary'
                ? 'bg-[#0B6E52] text-white border-[#0B6E52]'
                : 'bg-white text-[#0F1F1A] border-[#D8E3DE] hover:bg-[#F4F7F5]'
            }`}
          >
            <FileText className="w-4 h-4" />
            {t(lang, 'মোট বাকির রিপোর্ট (গ্রাহকভিত্তিক)', 'Customer Due Report')}
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('payments');
              setActiveMsgRowId(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              subTab === 'payments'
                ? 'bg-[#0B6E52] text-white border-[#0B6E52]'
                : 'bg-white text-[#0F1F1A] border-[#D8E3DE] hover:bg-[#F4F7F5]'
            }`}
          >
            <History className="w-4 h-4" />
            {t(lang, `পরিশোধের হিস্ট্রি (${paymentRows.length})`, `Payment History (${paymentRows.length})`)}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6E857C] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'নাম / ফোন / রসিদ...', 'Name / phone / ref...')}
              className="pl-8 pr-3 py-1.5 text-xs border border-[#D8E3DE] rounded-lg w-44"
            />
          </div>
          <input
            type="month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-[#D8E3DE] rounded-lg"
            title={t(lang, 'নির্দিষ্ট মাসের হিস্ট্রি দেখুন', 'Filter by month')}
          />
          {monthFilter && (
            <button
              type="button"
              onClick={() => setMonthFilter('')}
              className="text-[11px] font-semibold text-[#B91C1C] hover:underline"
            >
              {t(lang, 'সব তারিখ', 'All dates')}
            </button>
          )}
          {subTab === 'summary' && (
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#273D35] cursor-pointer px-2">
              <input
                type="checkbox"
                checked={onlyWithDue}
                onChange={(e) => setOnlyWithDue(e.target.checked)}
              />
              {t(lang, 'শুধু বাকি আছে', 'With due only')}
            </label>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[#D8E3DE] rounded-lg hover:bg-[#F4F7F5]"
          >
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
          <button
            type="button"
            onClick={() => {
              if (subTab === 'summary') {
                exportCsv(
                  `customer-due-report-${monthFilter || 'all'}.csv`,
                  customerSummaries.map((r) => ({
                    name: r.customer.name,
                    phone: r.customer.phone,
                    rating: r.customer.rating || 'good',
                    totalDueTaken: r.totalDebits,
                    totalPaid: r.totalPayments,
                    paymentCount: r.paymentCount,
                    lastPaymentDate: r.lastPaymentDate,
                    lastPaymentAmount: r.lastPaymentAmount,
                    interestCharged: r.totalInterest,
                    interestWaived: r.totalWaived,
                    currentDueBalance: r.customer.dueBalance,
                  }))
                );
              } else {
                exportCsv(
                  `due-payment-history-${monthFilter || 'all'}.csv`,
                  paymentRows.map((r) => ({
                    date: r.entry.date,
                    reference: r.entry.reference,
                    customerName: r.customerName,
                    customerPhone: r.customerPhone,
                    previousBalance: r.prevBalance,
                    paidAmount: r.paid,
                    remainingBalance: r.remaining,
                    note: r.entry.note || '',
                  }))
                );
              }
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </div>
      </div>

      {/* Sub-tab 1: Per-Customer Full Due Summary Report */}
      {subTab === 'summary' && (
        <div className="bg-white border border-[#D8E3DE] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-[#F4F7F5] text-left text-xs text-[#4C635A] border-b border-[#D8E3DE]">
                <tr>
                  <th className="py-3 px-4">{t(lang, 'গ্রাহক', 'Customer')}</th>
                  <th className="py-3 px-3 text-right">{t(lang, 'মোট বাকি/চার্জ', 'Total Debits')}</th>
                  <th className="py-3 px-3 text-right">{t(lang, 'মোট পরিশোধ', 'Total Paid')}</th>
                  <th className="py-3 px-3">{t(lang, 'শেষ পরিশোধ', 'Last Payment')}</th>
                  <th className="py-3 px-4 text-right">{t(lang, 'বর্তমান বাকি', 'Current Due')}</th>
                  <th className="py-3 px-4 text-right no-print">{t(lang, 'অ্যাকশন', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
                {customerSummaries.map((row) => {
                  const rMeta = CUSTOMER_RATING_META[row.customer.rating || 'good'];
                  const rowKey = `sum-${row.customer.id}`;
                  const isOpen = activeMsgRowId === rowKey;
                  const bodies = isOpen ? buildMsgBodies(row.customer, 'due_reminder') : null;
                  return (
                    <tr key={row.customer.id} className="hover:bg-[#FAFCFB]">
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[#0F1F1A]">{row.customer.name}</span>
                          <span className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${rMeta.badgeClass}`}>
                            {t(lang, rMeta.labelBn, rMeta.labelEn)}
                          </span>
                        </div>
                        <p className="text-xs text-[#6E857C] font-mono">{row.customer.phone}</p>
                        {isOpen && bodies && (
                          <div className="mt-3 p-3 bg-[#F7FBF9] border border-[#CBE0D7] rounded-xl space-y-2 no-print">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-[#064030]">
                                {t(lang, 'বকেয়া মেসেজ পাঠান', 'Send Due Reminder')}
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setMsgLang((l) => (l === 'bn' ? 'en' : 'bn'))}
                                  className="px-2 py-0.5 text-[10px] font-semibold bg-white border border-[#C9D6D0] rounded"
                                >
                                  {msgLang === 'bn' ? 'EN' : 'বাংলা'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setActiveMsgRowId(null)}
                                  className="text-[#6E857C] hover:text-[#0F1F1A]"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                            <p className="text-[11px] bg-white p-2 rounded border border-[#D8E3DE] text-[#273D35] whitespace-pre-line">
                              {bodies.sms}
                            </p>
                            <ManualMessageActions
                              lang={lang}
                              phone={row.customer.phone}
                              message={bodies.sms}
                              smsMessage={bodies.sms}
                              whatsappMessage={bodies.wa}
                              compact
                              showHint={false}
                              onAction={(channel, method, sentBody) => {
                                if (method === 'copy') return;
                                onSendMessage({
                                  channel,
                                  recipientPhone: row.customer.phone,
                                  recipientName: row.customer.name,
                                  template: 'due_reminder',
                                  body: sentBody,
                                  hasConsent:
                                    channel === 'whatsapp'
                                      ? row.customer.whatsappConsent
                                      : row.customer.smsConsent,
                                }).catch(() => null);
                                if (method === 'google_messages_web') {
                                  onStatus(
                                    t(
                                      lang,
                                      'মেসেজ কপি হয়েছে! Google Messages Web-এ পেস্ট করে পাঠান।',
                                      'Message copied! Paste in Google Messages Web.'
                                    )
                                  );
                                }
                              }}
                            />
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right text-[#4C635A]">
                        {formatBDT(row.totalDebits)}
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-[#0B6E52]">
                        {formatBDT(row.totalPayments)}
                        {row.paymentCount > 0 && (
                          <span className="block text-[10px] font-normal text-[#6E857C]">
                            ({row.paymentCount}x)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-[#4C635A]">
                        {row.lastPaymentDate ? (
                          <>
                            <span>{row.lastPaymentDate}</span>
                            {row.lastPaymentAmount > 0 && (
                              <span className="block text-[11px] font-semibold text-[#0B6E52]">
                                {formatBDT(row.lastPaymentAmount)}
                              </span>
                            )}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className={`py-3 px-4 text-right font-bold ${row.customer.dueBalance > 0 ? 'text-[#B91C1C]' : 'text-[#0B6E52]'}`}>
                        {formatBDT(row.customer.dueBalance)}
                      </td>
                      <td className="py-3 px-4 text-right no-print">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectCustomerProfile(row.customer)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0B6E52] bg-[#EEF7F3] rounded-md hover:bg-[#DCF0E7]"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            {t(lang, 'হিসাব', 'Ledger')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveMsgRowId(isOpen ? null : rowKey)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#064030] border border-[#C9D6D0] rounded-md hover:bg-[#F4F7F5]"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            {t(lang, 'মেসেজ', 'Msg')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {customerSummaries.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-[#6E857C]">
                      {t(lang, 'কোনো গ্রাহক পাওয়া যায়নি।', 'No matching customers found.')}
                    </td>
                  </tr>
                )}
              </tbody>
              {customerSummaries.length > 0 && (
                <tfoot className="bg-[#F4F7F5] border-t-2 border-[#C9D6D0] font-bold text-xs sm:text-sm tabular-nums">
                  <tr>
                    <td className="py-3 px-4">{t(lang, `মোট (${customerSummaries.length} জন)`, `Total (${customerSummaries.length})`)}</td>
                    <td className="py-3 px-3 text-right">
                      {formatBDT(customerSummaries.reduce((s, r) => s + r.totalDebits, 0))}
                    </td>
                    <td className="py-3 px-3 text-right text-[#0B6E52]">
                      {formatBDT(customerSummaries.reduce((s, r) => s + r.totalPayments, 0))}
                    </td>
                    <td className="py-3 px-3">—</td>
                    <td className="py-3 px-4 text-right text-[#B91C1C]">
                      {formatBDT(customerSummaries.reduce((s, r) => s + r.customer.dueBalance, 0))}
                    </td>
                    <td className="py-3 px-4 no-print" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab 2: Complete Due Payment Collection History */}
      {subTab === 'payments' && (
        <div className="bg-white border border-[#D8E3DE] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-[#F4F7F5] text-left text-xs text-[#4C635A] border-b border-[#D8E3DE]">
                <tr>
                  <th className="py-3 px-4">{t(lang, 'তারিখ ও রসিদ', 'Date & Ref')}</th>
                  <th className="py-3 px-3">{t(lang, 'গ্রাহক', 'Customer')}</th>
                  <th className="py-3 px-3 text-right">{t(lang, 'পূর্বের বাকি', 'Prev Due')}</th>
                  <th className="py-3 px-3 text-right">{t(lang, 'পরিশোধ', 'Paid')}</th>
                  <th className="py-3 px-4 text-right">{t(lang, 'পরবর্তী ব্যালেন্স', 'Remaining')}</th>
                  <th className="py-3 px-4 text-right no-print">{t(lang, 'রসিদ মেসেজ', 'Notify')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
                {paymentRows.map((row) => {
                  const rowKey = `pay-${row.entry.id}`;
                  const isOpen = activeMsgRowId === rowKey;
                  const bodies = isOpen
                    ? buildMsgBodies(row.customer, 'payment_confirmation', {
                        paidAmount: row.paid,
                        prevBalance: row.prevBalance,
                        dueBalanceOverride: row.remaining,
                        dateOverride: row.entry.date,
                      })
                    : null;
                  return (
                    <tr key={row.entry.id} className="hover:bg-[#FAFCFB]">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0F1F1A]">{row.entry.date}</p>
                        <p className="text-[11px] font-mono text-[#6E857C]">{row.entry.reference}</p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-medium text-[#0F1F1A]">{row.customerName}</p>
                        {row.customerPhone && (
                          <p className="text-[11px] font-mono text-[#6E857C]">{row.customerPhone}</p>
                        )}
                        {row.entry.note && (
                          <p className="text-[10px] text-[#5B7269] mt-0.5">{row.entry.note}</p>
                        )}
                        {isOpen && bodies && row.customerPhone && (
                          <div className="mt-3 p-3 bg-[#EEF7F3] border border-[#C6E3D7] rounded-xl space-y-2 no-print">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-[#064030]">
                                {t(lang, 'জমার রসিদ মেসেজ (পরিশোধ + অবশিষ্ট ব্যালেন্স)', 'Payment Receipt Message')}
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setMsgLang((l) => (l === 'bn' ? 'en' : 'bn'))}
                                  className="px-2 py-0.5 text-[10px] font-semibold bg-white border border-[#C9D6D0] rounded"
                                >
                                  {msgLang === 'bn' ? 'EN' : 'বাংলা'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setActiveMsgRowId(null)}
                                  className="text-[#6E857C] hover:text-[#0F1F1A]"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                            <p className="text-[11px] bg-white p-2 rounded border border-[#D8E3DE] text-[#273D35] whitespace-pre-line">
                              {bodies.sms}
                            </p>
                            <ManualMessageActions
                              lang={lang}
                              phone={row.customerPhone}
                              message={bodies.sms}
                              smsMessage={bodies.sms}
                              whatsappMessage={bodies.wa}
                              compact
                              showHint={false}
                              onAction={(channel, method, sentBody) => {
                                if (method === 'copy') return;
                                onSendMessage({
                                  channel,
                                  recipientPhone: row.customerPhone,
                                  recipientName: row.customerName,
                                  template: 'payment_confirmation',
                                  body: sentBody,
                                  hasConsent: row.customer
                                    ? channel === 'whatsapp'
                                      ? row.customer.whatsappConsent
                                      : row.customer.smsConsent
                                    : true,
                                }).catch(() => null);
                              }}
                            />
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right text-[#4C635A]">{formatBDT(row.prevBalance)}</td>
                      <td className="py-3 px-3 text-right font-bold text-[#0B6E52]">
                        +{formatBDT(row.paid)}
                      </td>
                      <td className={`py-3 px-4 text-right font-bold ${row.remaining > 0 ? 'text-[#B91C1C]' : 'text-[#0B6E52]'}`}>
                        {formatBDT(row.remaining)}
                      </td>
                      <td className="py-3 px-4 text-right no-print">
                        <div className="inline-flex items-center gap-1.5">
                          {row.customerPhone && (
                            <button
                              type="button"
                              onClick={() => setActiveMsgRowId(isOpen ? null : rowKey)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#0B6E52] rounded-md hover:bg-[#095942]"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              {t(lang, 'মেসেজ দিন', 'Send Receipt')}
                            </button>
                          )}
                          {row.customer && (
                            <button
                              type="button"
                              onClick={() => onSelectCustomerProfile(row.customer!)}
                              className="px-2 py-1 text-xs font-semibold text-[#064030] border border-[#D8E3DE] rounded-md hover:bg-[#F4F7F5]"
                            >
                              {t(lang, 'প্রোফাইল', 'Profile')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {paymentRows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-[#6E857C]">
                      {t(lang, 'এখনো কোনো বকেয়া পরিশোধের হিস্ট্রি নেই।', 'No due payment history recorded yet.')}
                    </td>
                  </tr>
                )}
              </tbody>
              {paymentRows.length > 0 && (
                <tfoot className="bg-[#F4F7F5] border-t-2 border-[#C9D6D0] font-bold text-xs sm:text-sm tabular-nums">
                  <tr>
                    <td colSpan={3} className="py-3 px-4">
                      {t(lang, `মোট আদায় (${paymentRows.length}টি লেনদেন)`, `Total Collected (${paymentRows.length} entries)`)}
                    </td>
                    <td className="py-3 px-3 text-right text-[#0B6E52]">
                      {formatBDT(totals.totalCollected)}
                    </td>
                    <td colSpan={2} className="py-3 px-4" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
