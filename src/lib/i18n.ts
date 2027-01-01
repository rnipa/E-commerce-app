import type { Language } from './types';

export function formatBDT(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `৳${safe.toLocaleString('en-BD', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateDhaka(dateInput?: string | Date): string {
  if (!dateInput) return '-';
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return String(dateInput);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(d);
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  return `${day}-${month}-${year}`;
}

export function daysUntil(isoDate: string): number {
  const target = new Date(`${isoDate}T00:00:00+06:00`).getTime();
  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
  const today = new Date(`${todayStr}T00:00:00+06:00`).getTime();
  return Math.floor((target - today) / (1000 * 60 * 60 * 24));
}

export function t(lang: Language, bn: string, en: string): string {
  return lang === 'bn' ? bn : en;
}

export const BANGLADESH_DIVISIONS: Record<string, string[]> = {
  Dhaka: ['Dhaka', 'Gazipur', 'Narayanganj', 'Tangail', 'Narsingdi', 'Manikganj', 'Munshiganj'],
  Chattogram: ['Chattogram', 'Coxs Bazar', 'Cumilla', 'Feni', 'Noakhali', 'Brahmanbaria'],
  Rajshahi: ['Rajshahi', 'Bogura', 'Pabna', 'Sirajganj', 'Natore', 'Naogaon'],
  Khulna: ['Khulna', 'Jashore', 'Satkhira', 'Kushtia', 'Jhenaidah', 'Bagerhat'],
  Sylhet: ['Sylhet', 'Moulvibazar', 'Habiganj', 'Sunamganj'],
  Barishal: ['Barishal', 'Bhola', 'Patuakhali', 'Pirojpur'],
  Rangpur: ['Rangpur', 'Dinajpur', 'Kurigram', 'Gaibandha', 'Nilphamari'],
  Mymensingh: ['Mymensingh', 'Jamalpur', 'Netrokona', 'Sherpur'],
};

export const UI_COPY = {
  navShop: { bn: 'দোকান', en: 'Shop' },
  navCategories: { bn: 'বিভাগ', en: 'Categories' },
  navOffers: { bn: 'অফার', en: 'Offers' },
  navTrack: { bn: 'অর্ডার ট্র্যাক', en: 'Track Order' },
  navAccount: { bn: 'অ্যাকাউন্ট', en: 'Account' },
  cart: { bn: 'কার্ট', en: 'Cart' },
  addToCart: { bn: 'কার্টে যোগ করুন', en: 'Add to Cart' },
  outOfStock: { bn: 'স্টক নেই', en: 'Out of Stock' },
  rxRequired: { bn: 'প্রেসক্রিপশন প্রয়োজন', en: 'Prescription Required' },
  inStock: { bn: 'স্টকে আছে', en: 'In Stock' },
  checkout: { bn: 'চেকআউট করুন', en: 'Checkout' },
  signInGoogle: { bn: 'Google দিয়ে সাইন ইন', en: 'Sign in with Google' },
  signOut: { bn: 'সাইন আউট', en: 'Sign out' },
};
