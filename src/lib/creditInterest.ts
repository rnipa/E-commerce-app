import type { Customer, CustomerLedgerEntry, CustomerRating, JournalEntry } from './types';

export const INTEREST_MIN_BALANCE = 500;
export const INTEREST_CYCLE_DAYS = 30;

export const CUSTOMER_RATING_META: Record<
  CustomerRating,
  {
    labelBn: string;
    labelEn: string;
    suggestedInterest: number;
    badgeClass: string;
    activeClass: string;
  }
> = {
  good: {
    labelBn: 'ভালো',
    labelEn: 'Good',
    suggestedInterest: 0,
    badgeClass: 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]',
    activeClass: 'bg-[#15803D] text-white border-[#15803D]',
  },
  average: {
    labelBn: 'মাঝারি',
    labelEn: 'Average',
    suggestedInterest: 2,
    badgeClass: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
    activeClass: 'bg-[#B45309] text-white border-[#B45309]',
  },
  bad: {
    labelBn: 'খারাপ',
    labelEn: 'Poor',
    suggestedInterest: 5,
    badgeClass: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]',
    activeClass: 'bg-[#B91C1C] text-white border-[#B91C1C]',
  },
};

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

/**
 * Exact business rule:
 * - No interest if balance <= ৳500 or customer's personal rate === 0%.
 * - Customer gets a full 30-day grace period from their reference date
 *   (lastInterestAppliedAt OR dueOver500Since — which resets to the payment date
 *    whenever the customer makes ANY payment!).
 * - Starting on Day 31 (daysElapsed > 30), 1 monthly cycle becomes due.
 */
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
      daysUntilNext: INTEREST_CYCLE_DAYS + 1,
      nextChargeDate: null,
      estimatedNextInterest: 0,
      totalPendingInterest: 0,
    };
  }

  const daysElapsed = Math.max(0, diffDaysIso(referenceDate, todayIso));
  // Day 0..30 = 0 cycles due; Day 31..60 = 1 cycle due; Day 61..90 = 2 cycles due
  const cyclesDue =
    ratePercent > 0 && daysElapsed > INTEREST_CYCLE_DAYS
      ? Math.floor((daysElapsed - 1) / INTEREST_CYCLE_DAYS)
      : 0;
  const nextTriggerDay = (cyclesDue + 1) * INTEREST_CYCLE_DAYS + 1;
  const daysUntilNext = cyclesDue > 0 ? 0 : Math.max(0, nextTriggerDay - daysElapsed);
  const nextChargeDate = addDaysIso(referenceDate, nextTriggerDay);

  // Compound calculation across any elapsed 30-day overdue cycles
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
 * Finds every credit customer whose dueBalance > 500, personal interestRatePercent > 0,
 * and more than 30 days have passed (Day 31+) since their last payment/over-500/interest date.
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
      // Applied on Day 31, Day 61, etc.
      lastAppliedDate = addDaysIso(status.referenceDate, c * INTEREST_CYCLE_DAYS + 1);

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
        note: `অটো মাসিক ইন্টারেস্ট (${status.ratePercent}% · ৩১তম দিন থেকে)`,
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
