import { useMemo, useState } from 'react';
import {
  Check,
  Database,
  Flame,
  ImagePlus,
  LayoutGrid,
  MapPin,
  Percent,
  Printer,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Store,
  Truck,
  Type,
} from 'lucide-react';
import { formatBDT, t } from '../lib/i18n';
import { isSafeMediaUrl } from '../lib/mediaUtils';
import type {
  AuditLog,
  BusinessSettings,
  CustomLabelPair,
  Language,
  PolicyOverride,
  Product,
  StoreLayoutConfig,
  TrustStripItem,
} from '../lib/types';

type SettingsSection = 'identity' | 'banners' | 'sections' | 'rename' | 'operations' | 'backup';

const THEME_PRESETS = [
  { label: 'Pharmacy Green', value: '#0B6E52' },
  { label: 'Deep Emerald', value: '#064030' },
  { label: 'Medical Teal', value: '#0F766E' },
  { label: 'Royal Blue', value: '#1D4ED8' },
  { label: 'Slate Navy', value: '#1E293B' },
  { label: 'Burgundy Care', value: '#881337' },
];

const DEFAULT_TRUST_ITEMS: TrustStripItem[] = [
  {
    title: 'FEFO Batch & Expiry Control',
    titleBn: 'FEFO ব্যাচ ও মেয়াদ যাচাই',
    subtitle: 'Expired batches are strictly blocked from sale.',
    subtitleBn: 'মেয়াদোত্তীর্ণ ব্যাচ স্বয়ংক্রিয়ভাবে বিক্রয় থেকে ব্লক করা হয়।',
  },
  {
    title: 'Home Delivery & Store Pickup',
    titleBn: 'হোম ডেলিভারি ও স্টোর পিকআপ',
    subtitle: 'Zone-based delivery across Bangladesh with COD.',
    subtitleBn: 'সারা বাংলাদেশে নির্ধারিত জোনে ডেলিভারি ও ক্যাশ অন ডেলিভারি।',
  },
  {
    title: 'Real-time Synchronized Stock',
    titleBn: 'সিঙ্ক্রোনাইজড স্টক',
    subtitle: 'Website, Android app, and POS share one central inventory.',
    subtitleBn: 'ওয়েবসাইট, অ্যান্ড্রয়েড অ্যাপ ও POS একই ইনভেন্টরি ব্যবহার করে।',
  },
];

const POLICY_KEYS: { key: string; defaultTitleBn: string; defaultTitleEn: string }[] = [
  { key: 'about', defaultTitleBn: 'আমাদের সম্পর্কে', defaultTitleEn: 'About Us' },
  { key: 'delivery', defaultTitleBn: 'ডেলিভারি নীতিমালা', defaultTitleEn: 'Delivery Policy' },
  { key: 'return', defaultTitleBn: 'রিটার্ন ও রিফান্ড নীতিমালা', defaultTitleEn: 'Return & Refund Policy' },
  { key: 'privacy', defaultTitleBn: 'গোপনীয়তা নীতি', defaultTitleEn: 'Privacy Policy' },
  { key: 'terms', defaultTitleBn: 'শর্তাবলী', defaultTitleEn: 'Terms & Conditions' },
  { key: 'rx', defaultTitleBn: 'প্রেসক্রিপশন সংক্রান্ত তথ্য', defaultTitleEn: 'Prescription Information' },
];

const STORE_NAV_KEYS: {
  key: keyof NonNullable<StoreLayoutConfig['navLabels']>;
  defaultBn: string;
  defaultEn: string;
}[] = [
  { key: 'shop', defaultBn: 'দোকান', defaultEn: 'Shop' },
  { key: 'categories', defaultBn: 'ক্যাটাগরি', defaultEn: 'Categories' },
  { key: 'offers', defaultBn: 'অফার', defaultEn: 'Offers' },
  { key: 'track', defaultBn: 'অর্ডার ট্র্যাক', defaultEn: 'Track Order' },
  { key: 'account', defaultBn: 'অ্যাকাউন্ট', defaultEn: 'Account' },
  { key: 'cart', defaultBn: 'কার্ট', defaultEn: 'Cart' },
];

const ADMIN_NAV_DEFAULTS: { id: string; bn: string; en: string }[] = [
  { id: 'dashboard', bn: 'ড্যাশবোর্ড', en: 'Dashboard' },
  { id: 'cash-matching', bn: 'ক্যাশ ম্যাচিং', en: 'Cash Matching' },
  { id: 'daily-sales', bn: 'ডেইলি সেলস হিস্ট্রি', en: 'Daily Sales History' },
  { id: 'stock', bn: 'স্টক ম্যানেজমেন্ট', en: 'Stock' },
  { id: 'products', bn: 'পণ্য ও মিডিয়া', en: 'Products' },
  { id: 'batches', bn: 'ব্যাচ ও মেয়াদ', en: 'Batches & Expiry' },
  { id: 'suppliers', bn: 'সাপ্লায়ার ও ক্রয়', en: 'Suppliers' },
  { id: 'orders', bn: 'অনলাইন অর্ডার', en: 'Online Orders' },
  { id: 'customers', bn: 'গ্রাহক ও লেজার', en: 'Customers & Due' },
  { id: 'promotions', bn: 'কুপন ও ডেলিভারি', en: 'Promos & Zones' },
  { id: 'receipts', bn: 'রশিদ ডিজাইন (58mm)', en: 'Receipt Designer' },
  { id: 'integrations', bn: 'পেমেন্ট ও কুরিয়ার', en: 'Gateways & Couriers' },
  { id: 'messaging', bn: 'SMS ও WhatsApp', en: 'Messaging' },
  { id: 'accounting', bn: 'ডাবল-এন্ট্রি হিসাব', en: 'Accounting' },
  { id: 'reports', bn: 'রিপোর্ট ও CSV', en: 'Reports' },
  { id: 'settings', bn: 'লোগো, ব্যানার ও সেটিংস', en: 'Branding & Settings' },
];

interface ProductPickerProps {
  lang: Language;
  products: Product[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  onlyDiscountedHint?: boolean;
}

function ProductChecklistPicker({
  lang,
  products,
  selectedIds,
  onChange,
  onlyDiscountedHint,
}: ProductPickerProps) {
  const [query, setQuery] = useState('');
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const onlineList = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products
      .filter((p) => (showSelectedOnly ? selectedSet.has(p.id) : true))
      .filter((p) =>
        !q
          ? true
          : p.name.toLowerCase().includes(q) ||
            (p.bnName || '').toLowerCase().includes(q) ||
            (p.brand || '').toLowerCase().includes(q) ||
            (p.sku || '').toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [products, query, showSelectedOnly, selectedSet]);

  const toggle = (id: string) => {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  return (
    <div className="rounded-lg border border-[#D8E3DE] bg-[#F8FAF9] p-3 space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-[#6E857C] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(lang, 'পণ্য খুঁজুন (নাম/ব্র্যান্ড/SKU)...', 'Search products to include...')}
            className="w-full h-8 pl-8 pr-3 text-xs border border-[#C9D6D0] rounded-lg bg-white"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowSelectedOnly((v) => !v)}
          className={`h-8 px-2.5 text-[11px] font-semibold rounded-lg border whitespace-nowrap ${
            showSelectedOnly
              ? 'bg-[#064030] text-white border-[#064030]'
              : 'bg-white text-[#273D35] border-[#C9D6D0]'
          }`}
        >
          {t(lang, `বাছাইকৃত (${selectedIds.length})`, `Selected (${selectedIds.length})`)}
        </button>
        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="h-8 px-2.5 text-[11px] font-medium text-[#B91C1C] hover:underline"
          >
            {t(lang, 'সব সরান', 'Clear all')}
          </button>
        )}
      </div>
      {onlyDiscountedHint && (
        <p className="text-[11px] text-[#4C635A]">
          {t(
            lang,
            'টিপস: প্রোডাক্টে ডিসকাউন্ট মূল্য থাকলে লাল -% ব্যাজসহ সুন্দর দেখাবে।',
            'Tip: Products with a discount price automatically display a red -% badge.'
          )}
        </p>
      )}
      <div className="max-h-56 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
        {onlineList.map((p) => {
          const checked = selectedSet.has(p.id);
          const hasDisc = Boolean(p.discountPrice && p.discountPrice < p.sellingPrice);
          return (
            <label
              key={p.id}
              className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer text-xs transition-colors ${
                checked
                  ? 'bg-[#EEF7F3] border-[#0B6E52] text-[#064030]'
                  : 'bg-white border-[#E5ECE9] hover:border-[#B7C9C1]'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(p.id)}
                className="accent-[#0B6E52] shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="font-medium truncate">
                  {lang === 'bn' ? p.bnName || p.name : p.name}
                </p>
                <p className="text-[10px] text-[#6E857C] truncate tabular-nums">
                  {hasDisc ? (
                    <>
                      <span className="font-bold text-[#B91C1C]">{formatBDT(p.discountPrice as number)}</span>{' '}
                      <span className="line-through">{formatBDT(p.sellingPrice)}</span>
                    </>
                  ) : (
                    formatBDT(p.sellingPrice)
                  )}
                  {' · '}
                  {t(lang, 'স্টক', 'Stock')}: {Math.max(0, p.availableStock - p.reservedStock)}
                  {!p.onlineVisible && ` · ${t(lang, 'অফলাইন', 'Hidden')}`}
                </p>
              </div>
              {checked && <Check className="w-3.5 h-3.5 text-[#0B6E52] shrink-0" />}
            </label>
          );
        })}
        {onlineList.length === 0 && (
          <p className="text-xs text-[#6E857C] col-span-full py-3 text-center">
            {t(lang, 'কোনো পণ্য পাওয়া যায়নি।', 'No matching products found.')}
          </p>
        )}
      </div>
    </div>
  );
}

interface SettingsCenterTabProps {
  lang: Language;
  draftSettings: BusinessSettings;
  setDraftSettings: React.Dispatch<React.SetStateAction<BusinessSettings>>;
  products: Product[];
  auditLogs: AuditLog[];
  onUploadImage: (file: File | undefined, onDone: (dataUrl: string) => void, maxDim?: number) => void;
  onSaveAll: () => Promise<void>;
  onDownloadBackup: () => void;
  onOpenPrinterSetup: () => void;
}

export function SettingsCenterTab({
  lang,
  draftSettings,
  setDraftSettings,
  products,
  auditLogs,
  onUploadImage,
  onSaveAll,
  onDownloadBackup,
  onOpenPrinterSetup,
}: SettingsCenterTabProps) {
  const [section, setSection] = useState<SettingsSection>('identity');
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [expiryInput, setExpiryInput] = useState<string>(() =>
    (draftSettings.expiryAlertDays || [10, 20, 30]).join(', ')
  );
  const [activePolicyKey, setActivePolicyKey] = useState<string>('about');

  const layout: StoreLayoutConfig = draftSettings.layoutConfig || {};
  const trustItems: TrustStripItem[] =
    draftSettings.trustItems && draftSettings.trustItems.length === 3
      ? draftSettings.trustItems
      : DEFAULT_TRUST_ITEMS;

  const updateLayout = (patch: Partial<StoreLayoutConfig>) => {
    setDraftSettings((prev) => ({
      ...prev,
      layoutConfig: { ...(prev.layoutConfig || {}), ...patch },
    }));
  };

  const updateNavLabel = (
    key: keyof NonNullable<StoreLayoutConfig['navLabels']>,
    field: keyof CustomLabelPair,
    val: string
  ) => {
    setDraftSettings((prev) => ({
      ...prev,
      layoutConfig: {
        ...(prev.layoutConfig || {}),
        navLabels: {
          ...(prev.layoutConfig?.navLabels || {}),
          [key]: { ...(prev.layoutConfig?.navLabels?.[key] || {}), [field]: val },
        },
      },
    }));
  };

  const updateAdminMenuLabel = (id: string, field: keyof CustomLabelPair, val: string) => {
    setDraftSettings((prev) => ({
      ...prev,
      adminMenuLabels: {
        ...(prev.adminMenuLabels || {}),
        [id]: { ...(prev.adminMenuLabels?.[id] || {}), [field]: val },
      },
    }));
  };

  const updateTrustItem = (idx: number, patch: Partial<TrustStripItem>) => {
    setDraftSettings((prev) => {
      const base =
        prev.trustItems && prev.trustItems.length === 3
          ? [...prev.trustItems]
          : DEFAULT_TRUST_ITEMS.map((item) => ({ ...item }));
      base[idx] = { ...base[idx], ...patch };
      return { ...prev, trustItems: base };
    });
  };

  const updatePolicy = (key: string, patch: Partial<PolicyOverride>) => {
    setDraftSettings((prev) => ({
      ...prev,
      customPolicies: {
        ...(prev.customPolicies || {}),
        [key]: { ...(prev.customPolicies?.[key] || {}), ...patch },
      },
    }));
  };

  const handleSaveClick = async () => {
    setSaving(true);
    try {
      const parsedDays = expiryInput
        .split(',')
        .map((x) => Number(x.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (parsedDays.length > 0) {
        setDraftSettings((prev) => ({ ...prev, expiryAlertDays: parsedDays }));
      }
      await onSaveAll();
      setSavedToast(true);
      window.setTimeout(() => setSavedToast(false), 2200);
    } finally {
      setSaving(false);
    }
  };

  const subTabs: { id: SettingsSection; label: string; icon: typeof Store }[] = [
    { id: 'identity', label: t(lang, 'পরিচয় ও ঠিকানা', 'Identity & Address'), icon: MapPin },
    { id: 'banners', label: t(lang, 'ব্যানার ও হেডার', 'Banners & Hero'), icon: Sparkles },
    { id: 'sections', label: t(lang, 'ফ্ল্যাশ সেল ও পণ্য', 'Flash Sale & Products'), icon: Flame },
    { id: 'rename', label: t(lang, 'লে-আউট ও রিনেম', 'Layout & Rename'), icon: Type },
    { id: 'operations', label: t(lang, 'ডেলিভারি, COD ও নীতি', 'Delivery, COD & Policy'), icon: Truck },
    { id: 'backup', label: t(lang, 'ব্যাকআপ ও লগ', 'Backup & Logs'), icon: Database },
  ];

  const activePolicyMeta = POLICY_KEYS.find((p) => p.key === activePolicyKey) || POLICY_KEYS[0];
  const activePolicyVal = draftSettings.customPolicies?.[activePolicyKey] || {};

  return (
    <div className="space-y-5">
      {/* Header + Sticky Save Bar */}
      <div className="sticky top-0 z-20 -mx-2 px-2 py-2.5 bg-[#F4F7F5]/95 backdrop-blur-sm border-b border-[#D8E3DE] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0F1F1A]">
            {t(lang, 'সম্পূর্ণ সাইট ও লে-আউট সেটিংস', 'Full Site & Layout Settings')}
          </h1>
          <p className="text-xs text-[#4C635A]">
            {t(
              lang,
              'ঠিকানা, লোগো, ব্যানার, ফ্ল্যাশ সেল, ডিসকাউন্ট পণ্য, মেনু রিনেম ও নীতিমালা — সবকিছু এখান থেকেই নিয়ন্ত্রণ করুন।',
              'Control address, logo, banners, flash sale, discount products, menu renaming, and policies in one place.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenPrinterSetup}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#064030] bg-white border border-[#B7D7C8] rounded-lg hover:bg-[#EEF7F3]"
          >
            <Printer className="w-3.5 h-3.5" />
            {t(lang, '৫৮মিমি প্রিন্টার ও অ্যাপ', '58mm Printer & App')}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveClick}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942] disabled:opacity-60"
          >
            {savedToast ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {saving
              ? t(lang, 'সেভ হচ্ছে...', 'Saving...')
              : savedToast
              ? t(lang, 'সেভ হয়েছে!', 'Saved!')
              : t(lang, 'সব সেটিংস সেভ করুন', 'Save All Settings')}
          </button>
        </div>
      </div>

      {/* Organized Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {subTabs.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                active
                  ? 'bg-[#064030] text-white border-[#064030]'
                  : 'bg-white text-[#273D35] border-[#D8E3DE] hover:border-[#0B6E52]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* 1. IDENTITY & ADDRESS */}
      {section === 'identity' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-5">
            <h2 className="font-bold text-[#0F1F1A] flex items-center gap-2">
              <Store className="w-4 h-4 text-[#0B6E52]" />
              {t(lang, 'দোকানের লোগো, নাম ও পরিচয়', 'Shop Logo, Name & Branding')}
            </h2>

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
              <div className="w-20 h-20 rounded-xl border border-[#D8E3DE] bg-[#F4F7F5] overflow-hidden flex items-center justify-center shrink-0">
                {isSafeMediaUrl(draftSettings.logoUrl) ? (
                  <img
                    src={draftSettings.logoUrl}
                    alt="Logo"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-xs text-[#6E857C]">No Logo</span>
                )}
              </div>
              <div className="flex-1 w-full space-y-2">
                <div className="flex gap-2">
                  <input
                    value={draftSettings.logoUrl || ''}
                    onChange={(e) => setDraftSettings({ ...draftSettings, logoUrl: e.target.value })}
                    placeholder="https://... logo URL"
                    className="flex-1 px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                  />
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#EEF7F3] text-[#0B6E52] rounded-lg hover:bg-[#DCF2E9] shrink-0">
                    <ImagePlus className="w-4 h-4" /> Upload
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        onUploadImage(
                          e.target.files?.[0],
                          (url) => setDraftSettings((s) => ({ ...s, logoUrl: url })),
                          320
                        )
                      }
                    />
                  </label>
                </div>
                <p className="text-xs text-[#6E857C]">
                  {t(
                    lang,
                    'লোগোটি হেডার, ফুটার, অ্যাডমিন সাইডবার ও ৫৮মিমি রসিদে দেখা যাবে।',
                    'Shown in header, footer, admin sidebar, and 58mm receipts.'
                  )}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#4C635A] mb-1">
                  {t(lang, 'দোকানের নাম (বাংলা)', 'Business Name (BN)')}
                </label>
                <input
                  value={draftSettings.businessNameBn}
                  onChange={(e) => setDraftSettings({ ...draftSettings, businessNameBn: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4C635A] mb-1">
                  Business Name (EN)
                </label>
                <input
                  value={draftSettings.businessName}
                  onChange={(e) => setDraftSettings({ ...draftSettings, businessName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4C635A] mb-1">
                  {t(lang, 'ট্যাগলাইন / স্লোগান (বাংলা)', 'Tagline (BN)')}
                </label>
                <input
                  value={draftSettings.taglineBn}
                  onChange={(e) => setDraftSettings({ ...draftSettings, taglineBn: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4C635A] mb-1">
                  Tagline (EN)
                </label>
                <input
                  value={draftSettings.tagline}
                  onChange={(e) => setDraftSettings({ ...draftSettings, tagline: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* FULL ADDRESS & CONTACT */}
          <div className="bg-white border-2 border-[#0B6E52]/30 rounded-xl p-6 space-y-4">
            <h2 className="font-bold text-[#064030] flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#0B6E52]" />
              {t(lang, 'দোকানের ঠিকানা ও যোগাযোগ (রসিদ ও ফুটারে দেখাবে)', 'Shop Address & Contact Info')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#4C635A] mb-1">
                  {t(lang, 'সম্পূর্ণ ঠিকানা (বাংলা)', 'Full Address (BN)')}
                </label>
                <textarea
                  rows={2}
                  value={draftSettings.addressBn}
                  onChange={(e) => setDraftSettings({ ...draftSettings, addressBn: e.target.value })}
                  placeholder="বাড়ি/দোকান নম্বর, রোড, এলাকা, জেলা"
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4C635A] mb-1">
                  Full Address (EN)
                </label>
                <textarea
                  rows={2}
                  value={draftSettings.address}
                  onChange={(e) => setDraftSettings({ ...draftSettings, address: e.target.value })}
                  placeholder="House/Shop, Road, Area, District, Bangladesh"
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4C635A] mb-1">
                  {t(lang, 'মোবাইল / ফোন নম্বর', 'Phone Number')}
                </label>
                <input
                  value={draftSettings.phone}
                  onChange={(e) => setDraftSettings({ ...draftSettings, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4C635A] mb-1">
                  {t(lang, 'হোয়াটসঅ্যাপ নম্বর (ঐচ্ছিক)', 'WhatsApp Number (optional)')}
                </label>
                <input
                  value={draftSettings.whatsappNumber || ''}
                  onChange={(e) => setDraftSettings({ ...draftSettings, whatsappNumber: e.target.value })}
                  placeholder="+8801XXXXXXXXX"
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4C635A] mb-1">Email</label>
                <input
                  value={draftSettings.email}
                  onChange={(e) => setDraftSettings({ ...draftSettings, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4C635A] mb-1">
                  {t(lang, 'ফেসবুক পেজ লিংক (ঐচ্ছিক)', 'Facebook Page URL (optional)')}
                </label>
                <input
                  value={draftSettings.facebookUrl || ''}
                  onChange={(e) => setDraftSettings({ ...draftSettings, facebookUrl: e.target.value })}
                  placeholder="https://facebook.com/..."
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Theme Color, Language & Footer Copyright */}
          <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-4">
            <h2 className="font-bold text-[#0F1F1A]">
              {t(lang, 'থিম কালার, ডিফল্ট ভাষা ও কপিরাইট', 'Theme Color, Default Language & Copyright')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#4C635A]">
                  {t(lang, 'প্রাইমারি ব্র্যান্ড কালার', 'Primary Brand Color')}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="color"
                    value={draftSettings.primaryColor || '#0B6E52'}
                    onChange={(e) => setDraftSettings({ ...draftSettings, primaryColor: e.target.value })}
                    className="h-9 w-12 rounded border border-[#D8E3DE] cursor-pointer"
                  />
                  <input
                    value={draftSettings.primaryColor || '#0B6E52'}
                    onChange={(e) => setDraftSettings({ ...draftSettings, primaryColor: e.target.value })}
                    className="w-28 h-9 px-2.5 text-xs font-mono border border-[#D8E3DE] rounded-lg"
                  />
                  {THEME_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      title={preset.label}
                      onClick={() => setDraftSettings({ ...draftSettings, primaryColor: preset.value })}
                      className="w-7 h-7 rounded-full border-2 transition-transform hover:scale-110"
                      style={{
                        backgroundColor: preset.value,
                        borderColor:
                          draftSettings.primaryColor === preset.value ? '#0F1F1A' : 'transparent',
                      }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4C635A] mb-1">
                  {t(lang, 'ডিফল্ট ভাষা', 'Default Language')}
                </label>
                <select
                  value={draftSettings.defaultLanguage}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, defaultLanguage: e.target.value as Language })
                  }
                  className="w-full h-9 px-3 text-sm border border-[#D8E3DE] rounded-lg bg-white"
                >
                  <option value="bn">বাংলা (Bengali)</option>
                  <option value="en">English</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4C635A] mb-1">
                  {t(lang, 'ফুটার কপিরাইট লেখা (বাংলা)', 'Footer Copyright (BN)')}
                </label>
                <input
                  value={draftSettings.copyrightTextBn || ''}
                  onChange={(e) => setDraftSettings({ ...draftSettings, copyrightTextBn: e.target.value })}
                  placeholder="সর্বস্বত্ব সংরক্ষিত।"
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4C635A] mb-1">
                  Footer Copyright (EN)
                </label>
                <input
                  value={draftSettings.copyrightText || ''}
                  onChange={(e) => setDraftSettings({ ...draftSettings, copyrightText: e.target.value })}
                  placeholder="All rights reserved."
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. BANNERS, ANNOUNCEMENT & HERO */}
      {section === 'banners' && (
        <div className="space-y-5">
          {/* Announcement Bar */}
          <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-[#0F1F1A]">
                {t(lang, 'সবার উপরের নোটিশ / অ্যানাউন্সমেন্ট বার', 'Top Announcement Bar')}
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#064030]">
                <input
                  type="checkbox"
                  checked={draftSettings.announcementEnabled !== false}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, announcementEnabled: e.target.checked })
                  }
                  className="accent-[#0B6E52]"
                />
                {t(lang, 'দেখান', 'Show')}
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#4C635A] mb-1">
                  {t(lang, 'নোটিশ লেখা (বাংলা)', 'Announcement (BN)')}
                </label>
                <input
                  value={draftSettings.announcementBn}
                  onChange={(e) => setDraftSettings({ ...draftSettings, announcementBn: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-[#4C635A] mb-1">Announcement (EN)</label>
                <input
                  value={draftSettings.announcement}
                  onChange={(e) => setDraftSettings({ ...draftSettings, announcement: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Hero Banner */}
          <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-[#0F1F1A]">
                {t(lang, 'হোম পেজের মেইন ব্যানার (Hero Banner)', 'Main Homepage Hero Banner')}
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#064030]">
                <input
                  type="checkbox"
                  checked={layout.showHeroSection !== false}
                  onChange={(e) => updateLayout({ showHeroSection: e.target.checked })}
                  className="accent-[#0B6E52]"
                />
                {t(lang, 'দেখান', 'Show')}
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                value={draftSettings.heroBadgeBn || ''}
                onChange={(e) => setDraftSettings({ ...draftSettings, heroBadgeBn: e.target.value })}
                placeholder="উপরের ছোট লেখা (বাংলা) যেমন: ঢাকা, বাংলাদেশ · অনুমোদিত ফার্মেসি"
                className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={draftSettings.heroBadge || ''}
                onChange={(e) => setDraftSettings({ ...draftSettings, heroBadge: e.target.value })}
                placeholder="Hero small badge (EN)"
                className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={draftSettings.heroTitleBn}
                onChange={(e) => setDraftSettings({ ...draftSettings, heroTitleBn: e.target.value })}
                placeholder="হিরো শিরোনাম (বাংলা)"
                className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={draftSettings.heroTitle}
                onChange={(e) => setDraftSettings({ ...draftSettings, heroTitle: e.target.value })}
                placeholder="Hero Title (EN)"
                className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
              />
              <textarea
                rows={2}
                value={draftSettings.heroSubtitleBn}
                onChange={(e) => setDraftSettings({ ...draftSettings, heroSubtitleBn: e.target.value })}
                placeholder="হিরো বিবরণ (বাংলা)"
                className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
              />
              <textarea
                rows={2}
                value={draftSettings.heroSubtitle}
                onChange={(e) => setDraftSettings({ ...draftSettings, heroSubtitle: e.target.value })}
                placeholder="Hero Subtitle (EN)"
                className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={draftSettings.heroCtaLabelBn || ''}
                onChange={(e) => setDraftSettings({ ...draftSettings, heroCtaLabelBn: e.target.value })}
                placeholder="বাটনের লেখা (বাংলা) যেমন: সব পণ্য দেখুন"
                className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={draftSettings.heroCtaLabel || ''}
                onChange={(e) => setDraftSettings({ ...draftSettings, heroCtaLabel: e.target.value })}
                placeholder="CTA Button Label (EN) e.g. Browse Shop"
                className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center pt-1">
              {isSafeMediaUrl(draftSettings.heroImageUrl) && (
                <img
                  src={draftSettings.heroImageUrl}
                  alt="Hero preview"
                  className="w-28 h-16 rounded-lg object-cover border border-[#D8E3DE] shrink-0"
                />
              )}
              <div className="flex gap-2 flex-1 w-full">
                <input
                  value={draftSettings.heroImageUrl || ''}
                  onChange={(e) => setDraftSettings({ ...draftSettings, heroImageUrl: e.target.value })}
                  placeholder={t(lang, 'মেইন ব্যানার ছবির লিংক (ফাঁকা থাকলে ডিফল্ট)', 'Hero image URL (blank = default)')}
                  className="flex-1 px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#EEF7F3] text-[#0B6E52] rounded-lg shrink-0">
                  <ImagePlus className="w-4 h-4" /> Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      onUploadImage(
                        e.target.files?.[0],
                        (url) => setDraftSettings((s) => ({ ...s, heroImageUrl: url })),
                        1024
                      )
                    }
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Mini Promo Banner */}
          <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-[#0F1F1A]">
                {t(lang, 'অ্যাপ / প্রোমো মিনি-ব্যানার', 'Promo / App Mini-Banner')}
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#064030]">
                <input
                  type="checkbox"
                  checked={Boolean(draftSettings.miniBannerEnabled)}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, miniBannerEnabled: e.target.checked })
                  }
                  className="accent-[#0B6E52]"
                />
                {t(lang, 'হোমে দেখান', 'Show on Home')}
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                value={draftSettings.miniBannerTitleBn || ''}
                onChange={(e) => setDraftSettings({ ...draftSettings, miniBannerTitleBn: e.target.value })}
                placeholder="ব্যানার শিরোনাম (বাংলা)"
                className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={draftSettings.miniBannerTitle || ''}
                onChange={(e) => setDraftSettings({ ...draftSettings, miniBannerTitle: e.target.value })}
                placeholder="Banner Title (EN)"
                className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={draftSettings.miniBannerSubtitleBn || ''}
                onChange={(e) =>
                  setDraftSettings({ ...draftSettings, miniBannerSubtitleBn: e.target.value })
                }
                placeholder="ব্যানার বিবরণ (বাংলা)"
                className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={draftSettings.miniBannerSubtitle || ''}
                onChange={(e) =>
                  setDraftSettings({ ...draftSettings, miniBannerSubtitle: e.target.value })
                }
                placeholder="Banner Subtitle (EN)"
                className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={draftSettings.miniBannerCtaBn || ''}
                onChange={(e) => setDraftSettings({ ...draftSettings, miniBannerCtaBn: e.target.value })}
                placeholder="বাটনের লেখা (বাংলা)"
                className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={draftSettings.miniBannerCta || ''}
                onChange={(e) => setDraftSettings({ ...draftSettings, miniBannerCta: e.target.value })}
                placeholder="Button Label (EN)"
                className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
              />
              <select
                value={draftSettings.miniBannerAction || 'android'}
                onChange={(e) =>
                  setDraftSettings({
                    ...draftSettings,
                    miniBannerAction: e.target.value as BusinessSettings['miniBannerAction'],
                  })
                }
                className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg bg-white"
              >
                <option value="android">{t(lang, 'বাটন কাজ: অ্যাপ পেজ খুলবে', 'Action: Open Android App Page')}</option>
                <option value="shop">{t(lang, 'বাটন কাজ: সব পণ্য পেজ', 'Action: Open Shop Page')}</option>
                <option value="offers">{t(lang, 'বাটন কাজ: অফার ও কুপন পেজ', 'Action: Open Offers Page')}</option>
                <option value="track">{t(lang, 'বাটন কাজ: অর্ডার ট্র্যাক পেজ', 'Action: Open Track Order Page')}</option>
                <option value="custom_url">{t(lang, 'বাটন কাজ: কাস্টম লিংক', 'Action: Custom URL')}</option>
              </select>
              {draftSettings.miniBannerAction === 'custom_url' && (
                <input
                  value={draftSettings.miniBannerUrl || ''}
                  onChange={(e) => setDraftSettings({ ...draftSettings, miniBannerUrl: e.target.value })}
                  placeholder="https://..."
                  className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              )}
            </div>
            <div className="flex gap-2">
              <input
                value={draftSettings.miniBannerImageUrl || ''}
                onChange={(e) => setDraftSettings({ ...draftSettings, miniBannerImageUrl: e.target.value })}
                placeholder="Mini-banner image URL"
                className="flex-1 px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
              />
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#EEF7F3] text-[#0B6E52] rounded-lg shrink-0">
                <ImagePlus className="w-4 h-4" /> Upload
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    onUploadImage(
                      e.target.files?.[0],
                      (url) => setDraftSettings((s) => ({ ...s, miniBannerImageUrl: url })),
                      480
                    )
                  }
                />
              </label>
            </div>
          </div>

          {/* 3-Column Trust Strip */}
          <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-[#0F1F1A]">
                {t(lang, 'হোমের ৩টি বিশ্বাসযোগ্যতা কার্ড (Trust Strip)', 'Homepage 3 Trust Feature Cards')}
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#064030]">
                <input
                  type="checkbox"
                  checked={layout.showTrustStrip !== false}
                  onChange={(e) => updateLayout({ showTrustStrip: e.target.checked })}
                  className="accent-[#0B6E52]"
                />
                {t(lang, 'দেখান', 'Show')}
              </label>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {trustItems.map((item, idx) => (
                <div key={idx} className="rounded-lg border border-[#E5ECE9] bg-[#F8FAF9] p-3 space-y-2 text-xs">
                  <p className="font-bold text-[#064030]">#{idx + 1}</p>
                  <input
                    value={item.titleBn}
                    onChange={(e) => updateTrustItem(idx, { titleBn: e.target.value })}
                    placeholder="শিরোনাম (বাংলা)"
                    className="w-full px-2.5 py-1.5 bg-white border border-[#D8E3DE] rounded"
                  />
                  <input
                    value={item.title}
                    onChange={(e) => updateTrustItem(idx, { title: e.target.value })}
                    placeholder="Title (EN)"
                    className="w-full px-2.5 py-1.5 bg-white border border-[#D8E3DE] rounded"
                  />
                  <input
                    value={item.subtitleBn}
                    onChange={(e) => updateTrustItem(idx, { subtitleBn: e.target.value })}
                    placeholder="বিবরণ (বাংলা)"
                    className="w-full px-2.5 py-1.5 bg-white border border-[#D8E3DE] rounded"
                  />
                  <input
                    value={item.subtitle}
                    onChange={(e) => updateTrustItem(idx, { subtitle: e.target.value })}
                    placeholder="Subtitle (EN)"
                    className="w-full px-2.5 py-1.5 bg-white border border-[#D8E3DE] rounded"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3. FLASH SALE, DISCOUNT & FEATURED PRODUCT SECTIONS */}
      {section === 'sections' && (
        <div className="space-y-5">
          {/* Quick Homepage Section Switches */}
          <div className="bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-3">
            <h2 className="font-bold text-[#0F1F1A] flex items-center gap-2">
              <LayoutGrid className="w-4 h-4 text-[#0B6E52]" />
              {t(lang, 'হোম পেজে কোন কোন সেকশন দেখাবে', 'Homepage Section Visibility')}
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 text-xs">
              {[
                { key: 'showHeroSection', label: t(lang, 'মেইন হিরো ব্যানার', 'Hero Banner'), def: true },
                { key: 'showTrustStrip', label: t(lang, '৩টি ট্রাস্ট কার্ড', 'Trust Strip'), def: true },
                { key: 'showCategoriesStrip', label: t(lang, 'ক্যাটাগরি স্ট্রিপ', 'Category Strip'), def: true },
                { key: 'showFlashSaleSection', label: t(lang, 'ফ্ল্যাশ সেল', 'Flash Sale'), def: false },
                { key: 'showDiscountSection', label: t(lang, 'ডিসকাউন্ট পণ্য', 'Discount Products'), def: true },
                { key: 'showFeaturedSection', label: t(lang, 'জনপ্রিয় পণ্য', 'Featured Products'), def: true },
                { key: 'showRecentlyViewedSection', label: t(lang, 'সম্প্রতি দেখা পণ্য', 'Recently Viewed'), def: true },
                { key: 'showFooterPlatforms', label: t(lang, 'ফুটারে ERP/POS লিংক', 'Footer Platform Links'), def: true },
              ].map((opt) => {
                const current = layout[opt.key as keyof StoreLayoutConfig];
                const checked = typeof current === 'boolean' ? current : opt.def;
                return (
                  <label
                    key={opt.key}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border cursor-pointer font-medium ${
                      checked
                        ? 'bg-[#EEF7F3] border-[#0B6E52] text-[#064030]'
                        : 'bg-[#F8FAF9] border-[#E5ECE9] text-[#4C635A]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => updateLayout({ [opt.key]: e.target.checked })}
                      className="accent-[#0B6E52]"
                    />
                    {opt.label}
                  </label>
                );
              })}
            </div>
          </div>

          {/* FLASH SALE */}
          <div className="bg-white border-2 border-[#C47A12]/35 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flame className="w-5 h-5 text-[#C47A12]" />
                <h2 className="font-bold text-[#0F1F1A]">
                  {t(lang, 'ফ্ল্যাশ সেল সেকশন (Flash Sale)', 'Flash Sale Section')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => updateLayout({ showFlashSaleSection: !layout.showFlashSaleSection })}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
                  layout.showFlashSaleSection
                    ? 'bg-[#C47A12] text-white'
                    : 'bg-[#E5EEE9] text-[#4C635A]'
                }`}
              >
                {layout.showFlashSaleSection ? t(lang, 'চালু (ON)', 'ON') : t(lang, 'বন্ধ (OFF)', 'OFF')}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <input
                value={layout.flashSaleTitleBn || ''}
                onChange={(e) => updateLayout({ flashSaleTitleBn: e.target.value })}
                placeholder="শিরোনাম (বাংলা) যেমন: ফ্ল্যাশ সেল"
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={layout.flashSaleTitle || ''}
                onChange={(e) => updateLayout({ flashSaleTitle: e.target.value })}
                placeholder="Title (EN) e.g. Flash Sale"
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <input
                type="datetime-local"
                value={layout.flashSaleEndAt || ''}
                onChange={(e) => updateLayout({ flashSaleEndAt: e.target.value })}
                title={t(lang, 'ফ্ল্যাশ সেল শেষ হওয়ার সময় (কাউন্টডাউন)', 'Countdown end date & time')}
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <input
                type="number"
                min={1}
                max={24}
                value={layout.flashSaleLimit ?? 6}
                onChange={(e) => updateLayout({ flashSaleLimit: Number(e.target.value) || 6 })}
                placeholder="Max items"
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={layout.flashSaleSubtitleBn || ''}
                onChange={(e) => updateLayout({ flashSaleSubtitleBn: e.target.value })}
                placeholder="সাবটাইটেল (বাংলা) যেমন: সীমিত সময়ের বিশেষ ছাড়"
                className="md:col-span-2 px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={layout.flashSaleSubtitle || ''}
                onChange={(e) => updateLayout({ flashSaleSubtitle: e.target.value })}
                placeholder="Subtitle (EN) e.g. Limited-time special offers"
                className="md:col-span-2 px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
            </div>

            <ProductChecklistPicker
              lang={lang}
              products={products}
              selectedIds={layout.flashSaleProductIds || []}
              onChange={(ids) => updateLayout({ flashSaleProductIds: ids })}
              onlyDiscountedHint
            />
          </div>

          {/* DISCOUNT PRODUCTS */}
          <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Percent className="w-4 h-4 text-[#B91C1C]" />
                <h2 className="font-bold text-[#0F1F1A]">
                  {t(lang, 'ডিসকাউন্ট প্রোডাক্ট সেকশন', 'Discount Products Section')}
                </h2>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#064030]">
                <input
                  type="checkbox"
                  checked={layout.showDiscountSection !== false}
                  onChange={(e) => updateLayout({ showDiscountSection: e.target.checked })}
                  className="accent-[#0B6E52]"
                />
                {t(lang, 'হোমে দেখান', 'Show on Home')}
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <input
                value={layout.discountTitleBn || ''}
                onChange={(e) => updateLayout({ discountTitleBn: e.target.value })}
                placeholder="শিরোনাম (বাংলা) যেমন: ডিসকাউন্ট অফার"
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={layout.discountTitle || ''}
                onChange={(e) => updateLayout({ discountTitle: e.target.value })}
                placeholder="Title (EN) e.g. Discounted Deals"
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <select
                value={layout.discountMode || 'auto'}
                onChange={(e) =>
                  updateLayout({ discountMode: e.target.value as 'auto' | 'manual' })
                }
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg bg-white"
              >
                <option value="auto">
                  {t(lang, 'অটো: ছাড় দেওয়া সব পণ্য', 'Auto: All Discounted Products')}
                </option>
                <option value="manual">
                  {t(lang, 'ম্যানুয়াল: আমি বেছে দেব', 'Manual: Pick Exact Products')}
                </option>
              </select>
              <input
                type="number"
                min={1}
                max={24}
                value={layout.discountLimit ?? 6}
                onChange={(e) => updateLayout({ discountLimit: Number(e.target.value) || 6 })}
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={layout.discountSubtitleBn || ''}
                onChange={(e) => updateLayout({ discountSubtitleBn: e.target.value })}
                placeholder="সাবটাইটেল (বাংলা)"
                className="md:col-span-2 px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={layout.discountSubtitle || ''}
                onChange={(e) => updateLayout({ discountSubtitle: e.target.value })}
                placeholder="Subtitle (EN)"
                className="md:col-span-2 px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
            </div>

            {layout.discountMode === 'manual' && (
              <ProductChecklistPicker
                lang={lang}
                products={products}
                selectedIds={layout.discountProductIds || []}
                onChange={(ids) => updateLayout({ discountProductIds: ids })}
                onlyDiscountedHint
              />
            )}
          </div>

          {/* FEATURED PRODUCTS */}
          <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-[#0F1F1A]">
                {t(lang, 'জনপ্রিয় / ফিচার্ড প্রোডাক্ট সেকশন', 'Featured Essentials Section')}
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#064030]">
                <input
                  type="checkbox"
                  checked={layout.showFeaturedSection !== false}
                  onChange={(e) => updateLayout({ showFeaturedSection: e.target.checked })}
                  className="accent-[#0B6E52]"
                />
                {t(lang, 'হোমে দেখান', 'Show on Home')}
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <input
                value={layout.featuredTitleBn || ''}
                onChange={(e) => updateLayout({ featuredTitleBn: e.target.value })}
                placeholder="শিরোনাম (বাংলা) যেমন: জনপ্রিয় স্বাস্থ্যপণ্য"
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={layout.featuredTitle || ''}
                onChange={(e) => updateLayout({ featuredTitle: e.target.value })}
                placeholder="Title (EN) e.g. Featured Essentials"
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <select
                value={layout.featuredMode || 'featured_first'}
                onChange={(e) =>
                  updateLayout({
                    featuredMode: e.target.value as 'featured_first' | 'manual' | 'newest',
                  })
                }
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg bg-white"
              >
                <option value="featured_first">
                  {t(lang, 'ফিচার্ড আগে দেখাও', 'Featured First')}
                </option>
                <option value="manual">
                  {t(lang, 'ম্যানুয়াল: আমি বেছে দেব', 'Manual: Pick Exact Products')}
                </option>
                <option value="newest">{t(lang, 'নতুন পণ্য আগে', 'Newest First')}</option>
              </select>
              <input
                type="number"
                min={1}
                max={24}
                value={layout.featuredLimit ?? 6}
                onChange={(e) => updateLayout({ featuredLimit: Number(e.target.value) || 6 })}
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={layout.featuredSubtitleBn || ''}
                onChange={(e) => updateLayout({ featuredSubtitleBn: e.target.value })}
                placeholder="সাবটাইটেল (বাংলা)"
                className="md:col-span-2 px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={layout.featuredSubtitle || ''}
                onChange={(e) => updateLayout({ featuredSubtitle: e.target.value })}
                placeholder="Subtitle (EN)"
                className="md:col-span-2 px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
            </div>

            {layout.featuredMode === 'manual' && (
              <ProductChecklistPicker
                lang={lang}
                products={products}
                selectedIds={layout.featuredProductIds || []}
                onChange={(ids) => updateLayout({ featuredProductIds: ids })}
              />
            )}
          </div>
        </div>
      )}

      {/* 4. RENAME STOREFRONT & ADMIN MENUS */}
      {section === 'rename' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-[#0F1F1A]">
                {t(lang, 'স্টোরফ্রন্ট মেনু রিনেম করুন', 'Rename Storefront Navigation')}
              </h2>
              <button
                type="button"
                onClick={() => updateLayout({ navLabels: {} })}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B6E52] hover:underline"
              >
                <RotateCcw className="w-3.5 h-3.5" /> {t(lang, 'ডিফল্টে ফিরুন', 'Reset')}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {STORE_NAV_KEYS.map((nav) => (
                <div key={nav.key} className="p-3 rounded-lg border border-[#E5ECE9] bg-[#F8FAF9] grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-[#6E857C] mb-1">
                      {nav.defaultBn} (বাংলা)
                    </label>
                    <input
                      value={layout.navLabels?.[nav.key]?.bn || ''}
                      onChange={(e) => updateNavLabel(nav.key, 'bn', e.target.value)}
                      placeholder={nav.defaultBn}
                      className="w-full px-2.5 py-1.5 bg-white border border-[#D8E3DE] rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#6E857C] mb-1">
                      {nav.defaultEn} (EN)
                    </label>
                    <input
                      value={layout.navLabels?.[nav.key]?.en || ''}
                      onChange={(e) => updateNavLabel(nav.key, 'en', e.target.value)}
                      placeholder={nav.defaultEn}
                      className="w-full px-2.5 py-1.5 bg-white border border-[#D8E3DE] rounded"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-2 border-t border-[#EDF2F0]">
              <input
                value={layout.categoriesTitleBn || ''}
                onChange={(e) => updateLayout({ categoriesTitleBn: e.target.value })}
                placeholder="ক্যাটাগরি স্ট্রিপ শিরোনাম (বাংলা)"
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={layout.categoriesTitle || ''}
                onChange={(e) => updateLayout({ categoriesTitle: e.target.value })}
                placeholder="Category Strip Title (EN)"
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={layout.recentTitleBn || ''}
                onChange={(e) => updateLayout({ recentTitleBn: e.target.value })}
                placeholder="সম্প্রতি দেখা শিরোনাম (বাংলা)"
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
              <input
                value={layout.recentTitle || ''}
                onChange={(e) => updateLayout({ recentTitle: e.target.value })}
                placeholder="Recently Viewed Title (EN)"
                className="px-3 py-2 border border-[#D8E3DE] rounded-lg"
              />
            </div>
          </div>

          {/* Admin Sidebar Rename */}
          <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-[#0F1F1A]">
                  {t(lang, 'অ্যাডমিন প্যানেলের সাইডবার মেনু রিনেম', 'Rename Admin Panel Sidebar Items')}
                </h2>
                <p className="text-xs text-[#4C635A]">
                  {t(
                    lang,
                    'যেকোনো ট্যাবের নাম নিজের মতো পরিবর্তন করুন (ফাঁকা রাখলে ডিফল্ট নাম থাকবে)।',
                    'Customize any admin sidebar tab label. Leave blank to keep default.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDraftSettings((prev) => ({ ...prev, adminMenuLabels: {} }))}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B6E52] hover:underline shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" /> {t(lang, 'ডিফল্ট', 'Reset')}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
              {ADMIN_NAV_DEFAULTS.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-lg border border-[#E5ECE9] bg-[#F8FAF9] grid grid-cols-2 gap-2"
                >
                  <input
                    value={draftSettings.adminMenuLabels?.[item.id]?.bn || ''}
                    onChange={(e) => updateAdminMenuLabel(item.id, 'bn', e.target.value)}
                    placeholder={item.bn}
                    aria-label={`${item.id} Bangla`}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#D8E3DE] rounded"
                  />
                  <input
                    value={draftSettings.adminMenuLabels?.[item.id]?.en || ''}
                    onChange={(e) => updateAdminMenuLabel(item.id, 'en', e.target.value)}
                    placeholder={item.en}
                    aria-label={`${item.id} English`}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#D8E3DE] rounded"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 5. DELIVERY, COD, PICKUP, ALERTS & POLICIES */}
      {section === 'operations' && (
        <div className="space-y-5">
          {/* Store Pickup & COD */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#0F1F1A]">
                  {t(lang, 'স্টোর পিকআপ সেটিংস', 'Store Pickup Settings')}
                </h2>
                <label className="inline-flex items-center gap-2 font-semibold text-[#064030]">
                  <input
                    type="checkbox"
                    checked={draftSettings.storePickupEnabled}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, storePickupEnabled: e.target.checked })
                    }
                    className="accent-[#0B6E52]"
                  />
                  {t(lang, 'চালু', 'Enabled')}
                </label>
              </div>
              <div>
                <label className="block text-[#4C635A] mb-1">
                  {t(lang, 'পিকআপ ঠিকানা', 'Pickup Address')}
                </label>
                <input
                  value={draftSettings.storePickupAddress}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, storePickupAddress: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#4C635A] mb-1">
                  {t(lang, 'খোলা থাকার সময়সূচি', 'Pickup Schedule')}
                </label>
                <input
                  value={draftSettings.storePickupSchedule}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, storePickupSchedule: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#4C635A] mb-1">
                  {t(lang, 'পিকআপ নির্দেশনা', 'Pickup Instructions')}
                </label>
                <textarea
                  rows={2}
                  value={draftSettings.storePickupInstructions}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, storePickupInstructions: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
            </div>

            <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#0F1F1A]">
                  {t(lang, 'ক্যাশ অন ডেলিভারি (COD) ও অ্যালার্ট', 'Cash on Delivery (COD) & Alerts')}
                </h2>
                <label className="inline-flex items-center gap-2 font-semibold text-[#064030]">
                  <input
                    type="checkbox"
                    checked={draftSettings.codEnabled}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, codEnabled: e.target.checked })
                    }
                    className="accent-[#0B6E52]"
                  />
                  {t(lang, 'COD চালু', 'COD Enabled')}
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[#4C635A] mb-1">Min (৳)</label>
                  <input
                    type="number"
                    value={draftSettings.codMinAmount}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, codMinAmount: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2.5 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[#4C635A] mb-1">Max (৳)</label>
                  <input
                    type="number"
                    value={draftSettings.codMaxAmount}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, codMaxAmount: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2.5 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[#4C635A] mb-1">Extra Fee (৳)</label>
                  <input
                    type="number"
                    value={draftSettings.codExtraCharge}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        codExtraCharge: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full px-2.5 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[#4C635A] mb-1">
                  {t(lang, 'মেয়াদ সতর্কবার্তা দিন (কমা দিয়ে)', 'Expiry Alert Days (comma-separated)')}
                </label>
                <input
                  value={expiryInput}
                  onChange={(e) => setExpiryInput(e.target.value)}
                  onBlur={() => {
                    const parsed = expiryInput
                      .split(',')
                      .map((x) => Number(x.trim()))
                      .filter((n) => Number.isFinite(n) && n > 0);
                    if (parsed.length > 0) {
                      setDraftSettings((prev) => ({ ...prev, expiryAlertDays: parsed }));
                    }
                  }}
                  placeholder="10, 20, 30"
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#4C635A] mb-1">
                  {t(lang, 'অ্যাপ ভার্সন নোট', 'Latest App Version')}
                </label>
                <input
                  value={draftSettings.latestAppVersion}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, latestAppVersion: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Policies Editor */}
          <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-4">
            <h2 className="font-bold text-[#0F1F1A]">
              {t(lang, 'তথ্য ও নীতিমালা পেজ এডিটর (About / Delivery / Return / Privacy)', 'Policy Pages Editor')}
            </h2>
            <div className="flex flex-wrap gap-2">
              {POLICY_KEYS.map((pk) => (
                <button
                  key={pk.key}
                  type="button"
                  onClick={() => setActivePolicyKey(pk.key)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                    activePolicyKey === pk.key
                      ? 'bg-[#0B6E52] text-white border-[#0B6E52]'
                      : 'bg-[#F8FAF9] text-[#273D35] border-[#D8E3DE]'
                  }`}
                >
                  {lang === 'bn' ? pk.defaultTitleBn : pk.defaultTitleEn}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[#4C635A] mb-1">শিরোনাম (বাংলা)</label>
                <input
                  value={activePolicyVal.titleBn || ''}
                  onChange={(e) => updatePolicy(activePolicyKey, { titleBn: e.target.value })}
                  placeholder={activePolicyMeta.defaultTitleBn}
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#4C635A] mb-1">Title (EN)</label>
                <input
                  value={activePolicyVal.titleEn || ''}
                  onChange={(e) => updatePolicy(activePolicyKey, { titleEn: e.target.value })}
                  placeholder={activePolicyMeta.defaultTitleEn}
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#4C635A] mb-1">বিস্তারিত লেখা (বাংলা)</label>
                <textarea
                  rows={4}
                  value={activePolicyVal.bodyBn || ''}
                  onChange={(e) => updatePolicy(activePolicyKey, { bodyBn: e.target.value })}
                  placeholder={t(lang, 'ফাঁকা রাখলে ডিফল্ট নীতিমালা দেখাবে।', 'Leave blank to use default text.')}
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#4C635A] mb-1">Body Text (EN)</label>
                <textarea
                  rows={4}
                  value={activePolicyVal.bodyEn || ''}
                  onChange={(e) => updatePolicy(activePolicyKey, { bodyEn: e.target.value })}
                  placeholder="Leave blank to use default text."
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. BACKUP & AUDIT LOGS */}
      {section === 'backup' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-bold text-[#0F1F1A]">
                {t(lang, 'সম্পূর্ণ ডেটা ব্যাকআপ (JSON)', 'Full JSON Data Backup')}
              </h2>
              <p className="text-xs text-[#4C635A] mt-0.5">
                {t(
                  lang,
                  'সেটিংস, পণ্য, ব্যাচ, সাপ্লায়ার, অর্ডার, গ্রাহক ও হিসাবের একটি কপি ডাউনলোড করে রাখুন।',
                  'Download a snapshot of settings, products, batches, suppliers, orders, customers, and accounting.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={onDownloadBackup}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#064030] rounded-lg hover:bg-[#095942]"
            >
              {t(lang, 'JSON ব্যাকআপ ডাউনলোড', 'Download JSON Backup')}
            </button>
          </div>

          <div className="bg-white border border-[#D8E3DE] rounded-xl p-5">
            <h2 className="font-semibold mb-3">{t(lang, 'সাম্প্রতিক অডিট লগ', 'Recent Audit Logs')}</h2>
            <div className="divide-y divide-[#EDF2F0] text-xs">
              {auditLogs.slice(0, 30).map((log) => (
                <div key={log.id} className="py-2 flex flex-wrap justify-between gap-2">
                  <span>
                    {log.action} · {log.entity} · {log.details}
                  </span>
                  <span className="text-[#6E857C]">{log.actorEmail}</span>
                </div>
              ))}
              {auditLogs.length === 0 && (
                <p className="py-4 text-[#6E857C]">No audit log entries recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
