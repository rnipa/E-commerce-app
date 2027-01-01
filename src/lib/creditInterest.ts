import type { Customer, CustomerLedgerEntry, JournalEntry } from './types';

export const INTEREST_MIN_BALANCE = 500;
export const INTEREST_CYCLE_DAYS = 30;

export function todayDhakaIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const fromMs = new Date(`${fromIso.slice(0, 10)}T00:00:00+06:00`).getTime();
  const toMs = new Date(`${toIso.slice(0, 10)}T00:00:00+06:00`).getTime();
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return 0;
  return Math.floor((toMs - fromMs) / 86400000);
}

export function addDaysIso(isoDate: string, days: number): string {
  const baseMs = new Date(`${isoDate.slice(0, 10)}T00:00:00+06:00`).getTime();
  if (Number.isNaN(baseMs)) return todayDhakaIso();
  const next = new Date(baseMs + days * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(next);
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

export interface CustomerInterestStatus {
  ratePercent: number;
  isAboveThreshold: boolean;
  referenceDate: string | null;
  daysElapsed: number;
  cyclesDue: number;
  daysUntilNext: number;
  nextChargeDate: string | null;
  estimatedNextInterest: number;
  totalPendingInterest: number;
}

export function getCustomerInterestStatus(
  customer: Customer,
  todayIso: string = todayDhakaIso()
): CustomerInterestStatus {
  const ratePercent = Math.max(0, Number(customer.interestRatePercent) || 0);
  const isAboveThreshold = customer.dueBalance > INTEREST_MIN_BALANCE;
  const referenceDate = isAboveThreshold
    ? (customer.lastInterestAppliedAt || customer.dueOver500Since || null)
    : null;

  if (!isAboveThreshold || !referenceDate) {
    return {
      ratePercent,
      isAboveThreshold,
      referenceDate,
      daysElapsed: 0,
      cyclesDue: 0,
      daysUntilNext: INTEREST_CYCLE_DAYS,
      nextChargeDate: null,
      estimatedNextInterest: 0,
      totalPendingInterest: 0,
    };
  }

  const daysElapsed = Math.max(0, diffDaysIso(referenceDate, todayIso));
  const cyclesDue = ratePercent > 0 ? Math.floor(daysElapsed / INTEREST_CYCLE_DAYS) : 0;
  const remainder = daysElapsed % INTEREST_CYCLE_DAYS;
  const daysUntilNext = cyclesDue > 0 ? 0 : Math.max(0, INTEREST_CYCLE_DAYS - remainder);
  const nextChargeDate = addDaysIso(referenceDate, (cyclesDue + 1) * INTEREST_CYCLE_DAYS);

  // Compound calculation across any elapsed 30-day cycles
  let bal = customer.dueBalance;
  let totalPendingInterest = 0;
  if (ratePercent > 0) {
    for (let i = 0; i < cyclesDue; i++) {
      const charge = round2((bal * ratePercent) / 100);
      totalPendingInterest = round2(totalPendingInterest + charge);
      bal = round2(bal + charge);
    }
  }
  const estimatedNextInterest = ratePercent > 0 ? round2((bal * ratePercent) / 100) : 0;

  return {
    ratePercent,
    isAboveThreshold,
    referenceDate,
    daysElapsed,
    cyclesDue,
    daysUntilNext,
    nextChargeDate,
    estimatedNextInterest,
    totalPendingInterest,
  };
}

export interface InterestRunPlan {
  updatedCustomers: Customer[];
  newLedgerEntries: CustomerLedgerEntry[];
  newJournals: JournalEntry[];
  totalInterestAdded: number;
  chargedCustomerCount: number;
}

/**
 * Pure calculator that finds every credit customer whose dueBalance > 500,
 * interestRatePercent > 0, and at least 30 days have passed since their
 * lastInterestAppliedAt (or dueOver500Since).
 */
export function computeOverdueInterestBatch(
  customers: Customer[],
  todayIso: string = todayDhakaIso()
): InterestRunPlan {
  const updatedCustomers: Customer[] = [];
  const newLedgerEntries: CustomerLedgerEntry[] = [];
  const newJournals: JournalEntry[] = [];
  let totalInterestAdded = 0;
  let chargedCustomerCount = 0;
  const ts = Date.now();

  for (const cust of customers) {
    const status = getCustomerInterestStatus(cust, todayIso);
    if (!status.isAboveThreshold || status.ratePercent <= 0 || status.cyclesDue <= 0 || !status.referenceDate) {
      continue;
    }

    let runningBalance = cust.dueBalance;
    let totalForCust = 0;
    let lastAppliedDate = status.referenceDate;

    for (let c = 1; c <= status.cyclesDue; c++) {
      const interestAmt = round2((runningBalance * status.ratePercent) / 100);
      if (interestAmt <= 0) continue;
      runningBalance = round2(runningBalance + interestAmt);
      totalForCust = round2(totalForCust + interestAmt);
      lastAppliedDate = addDaysIso(status.referenceDate, c * INTEREST_CYCLE_DAYS);

      const entryId = `led-int-${cust.id}-${ts}-${c}`;
      newLedgerEntries.push({
        id: entryId,
        customerId: cust.id,
        ...(cust.uid ? { customerUid: cust.uid } : {}),
        date: lastAppliedDate,
        type: 'interest',
        reference: `INT-${lastAppliedDate.replace(/-/g, '')}`,
        debit: interestAmt,
        credit: 0,
        runningBalance,
        note: `অটো মাসিক ইন্টারেস্ট (${status.ratePercent}% · ১ মাস মেয়াদোত্তীর্ণ)`,
      });
    }

    if (totalForCust <= 0) continue;

    updatedCustomers.push({
      ...cust,
      dueBalance: runningBalance,
      dueOver500Since: cust.dueOver500Since || status.referenceDate,
      lastInterestAppliedAt: lastAppliedDate,
      totalInterestCharged: round2((cust.totalInterestCharged || 0) + totalForCust),
    });

    newJournals.push({
      id: `je-int-${cust.id}-${ts}`,
      entryNumber: `JE-INT-${String(ts).slice(-5)}`,
      date: todayIso,
      description: `Auto Monthly Interest (${status.ratePercent}%) — ${cust.name}`,
      channel: 'general',
      referenceId: cust.id,
      lines: [
        { accountCode: '1020', accountName: 'Accounts Receivable (Customer Due)', debit: totalForCust, credit: 0 },
        { accountCode: '4050', accountName: 'Interest Income (Overdue Credit)', debit: 0, credit: totalForCust },
      ],
      totalDebit: totalForCust,
      totalCredit: totalForCust,
      status: 'posted',
    });

    totalInterestAdded = round2(totalInterestAdded + totalForCust);
    chargedCustomerCount += 1;
  }

  return {
    updatedCustomers,
    newLedgerEntries,
    newJournals,
    totalInterestAdded,
    chargedCustomerCount,
  };
}
