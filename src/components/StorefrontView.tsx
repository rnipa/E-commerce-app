import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Check,
  Clock,
  Copy,
  Grid2x2,
  Home,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Truck,
  User as UserIcon,
  WifiOff,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  clearCachedAppData,
  pushRecentProductId,
  readRecentProductIds,
} from '../lib/cacheStore';
import { formatBDT, formatDateDhaka, t } from '../lib/i18n';
import {
  buildProductShareUrl,
  isSafeMediaUrl,
  parseSafeVideoUrl,
  shareProductOnline,
} from '../lib/mediaUtils';
import { HERO_BANNER_IMAGE, INITIAL_CATEGORIES } from '../lib/seedData';
import type {
  AppWorkspace,
  BusinessSettings,
  CartItem,
  Coupon,
  DeliveryZone,
  IntegrationState,
  Language,
  Order,
  Product,
} from '../lib/types';
import { CheckoutView } from './CheckoutView';
import { Header, type StorePage } from './Header';
import { ProductCard } from './ProductCard';
import { SmartSearchModal } from './SmartSearchModal';

interface StorefrontViewProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  settings: BusinessSettings;
  products: Product[];
  zones: DeliveryZone[];
  coupons: Coupon[];
  cart: CartItem[];
  appliedCoupon: Coupon | null;
  customerOrders: Order[];
  integrations: IntegrationState[];
  user: User | null;
  isAdmin: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onAddToCart: (product: Product, qty?: number) => void;
  onOpenCart: () => void;
  onOrderCreated: (order: Order) => void;
  customerOnlyApp?: boolean;
  catalogLoading?: boolean;
  onRetryCatalog?: () => void;
  onSwitchWorkspace: (w: AppWorkspace) => void;
}

const POLICIES: Record<string, { titleBn: string; titleEn: string; bodyBn: string; bodyEn: string }> = {
  about: {
    titleBn: 'আমাদের সম্পর্কে',
    titleEn: 'About Us',
    bodyBn: 'রুবিয়া ফার্মেসি বাংলাদেশের একটি সমন্বিত ডিজিটাল ও ফিজিক্যাল ফার্মেসি। সকল পণ্য মেয়াদ-যাচাইকৃত (FEFO) ব্যাচের মাধ্যমে সংরক্ষণ ও সরবরাহ করা হয়।',
    bodyEn: 'RUBAIYA PHARMACY operates an integrated physical and online pharmacy in Bangladesh with FEFO-managed batch tracking and synchronized inventory.',
  },
  delivery: {
    titleBn: 'ডেলিভারি নীতিমালা',
    titleEn: 'Delivery Policy',
    bodyBn: 'লোকাল এলাকায় সাধারণত ২–৬ ঘণ্টায়, পার্শ্ববর্তী এলাকায় ২৪ ঘণ্টায় এবং জেলার বাইরে অনুমোদিত কুরিয়ারের মাধ্যমে ২–৪ কার্যদিবসে ডেলিভারি দেওয়া হয়।',
    bodyEn: 'Local deliveries are dispatched in 2–6 hours, nearby suburbs within 24 hours, and outside districts in 2–4 business days via courier.',
  },
  return: {
    titleBn: 'রিটার্ন ও রিফান্ড নীতিমালা',
    titleEn: 'Return & Refund Policy',
    bodyBn: 'অব্যবহৃত ও সিলকৃত পণ্য নির্ধারিত সময়ের মধ্যে রসিদসহ ফেরতযোগ্য। সংবেদনশীল ও তাপমাত্রা-নির্ভর ওষুধ ফেরতযোগ্য নয়।',
    bodyEn: 'Unopened, sealed items are eligible for return with receipt within the allowed window. Temperature-sensitive items are non-returnable.',
  },
  privacy: {
    titleBn: 'গোপনীয়তা নীতি',
    titleEn: 'Privacy Policy',
    bodyBn: 'গ্রাহকের ঠিকানা, মোবাইল নম্বর ও অর্ডারের তথ্য কেবল ডেলিভারি ও গ্রাহকসেবায় ব্যবহৃত হয় এবং অন্য কারো সাথে শেয়ার করা হয় না।',
    bodyEn: 'Customer addresses, phone numbers, and order histories are strictly isolated and used only for order fulfillment and customer support.',
  },
  terms: {
    titleBn: 'শর্তাবলী',
    titleEn: 'Terms & Conditions',
    bodyBn: 'প্রেসক্রিপশনযুক্ত পণ্য কেবল বৈধ প্রেসক্রিপশন যাচাইয়ের পরই ডিসপ্যাচ করা হয়। পণ্যের মূল্য ও স্টক যেকোনো সময় হালনাগাদ হতে পারে।',
    bodyEn: 'Prescription-only items require valid review before dispensing. Prices and stock availability remain synchronized with our central inventory.',
  },
  rx: {
    titleBn: 'প্রেসক্রিপশন সংক্রান্ত তথ্য',
    titleEn: 'Prescription Information',
    bodyBn: 'যেসব পণ্যে "Rx Review" চিহ্ন রয়েছে, সেগুলো অর্ডারের পর আমাদের ফার্মাসিস্ট কর্তৃক যাচাই করে সরবরাহ করা হবে।',
    bodyEn: 'Items marked Rx Review are verified by pharmacy staff before dispatch or pickup.',
  },
  faq: {
    titleBn: 'সাধারণ জিজ্ঞাসা',
    titleEn: 'Frequently Asked Questions',
    bodyBn: 'ক্যাশ অন ডেলিভারি ও স্টোর পিকআপ উভয় সুবিধাই চালু আছে। অর্ডার নম্বর ব্যবহার করে "অর্ডার ট্র্যাক" পেজ থেকে অবস্থা জানতে পারবেন।',
    bodyEn: 'Both Cash on Delivery and Store Pickup are available. Use the Track Order page with your order number to check live fulfillment status.',
  },
};

export function StorefrontView({
  lang,
  onChangeLang,
  settings,
  products,
  zones,
  coupons,
  cart,
  appliedCoupon,
  customerOrders,
  integrations,
  user,
  isAdmin,
  onSignIn,
  onSignOut,
  onAddToCart,
  onOpenCart,
  onOrderCreated,
  customerOnlyApp = false,
  catalogLoading = false,
  onRetryCatalog,
  onSwitchWorkspace,
}: StorefrontViewProps) {
  const [page, setPage] = useState<StorePage>('home');
  const [announcementVisible, setAnnouncementVisible] = useState(true);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [detailQty, setDetailQty] = useState(1);
  const [search, setSearch] = useState('');
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc'>('featured');
  const [policyKey, setPolicyKey] = useState<string>('about');
  const [trackInput, setTrackInput] = useState('');
  const [shareCopied, setShareCopied] = useState(false);
  const [copiedCouponId, setCopiedCouponId] = useState<string | null>(null);
  const [recentIds, setRecentIds] = useState<string[]>(() => readRecentProductIds());
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [cacheNotice, setCacheNotice] = useState('');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    const onScroll = () => setShowScrollTop(window.scrollY > 450);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  useEffect(() => {
    const onOpenCheckout = () => setPage('checkout');
    window.addEventListener('rp-open-checkout', onOpenCheckout);
    return () => window.removeEventListener('rp-open-checkout', onOpenCheckout);
  }, []);

  // Support shared product deep-links (?product=<id>)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedId = params.get('product');
    if (sharedId && products.length > 0) {
      const match = products.find((p) => p.id === sharedId);
      if (match) {
        setSelectedProduct(match);
        setPage('product');
      }
    }
  }, [products]);

  const onlineProducts = useMemo(() => products.filter((p) => p.onlineVisible), [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return onlineProducts
      .filter((p) => (categoryFilter === 'all' ? true : p.category === categoryFilter))
      .filter((p) =>
        !q
          ? true
          : p.name.toLowerCase().includes(q) ||
            p.bnName.toLowerCase().includes(q) ||
            p.brand.toLowerCase().includes(q) ||
            p.generic.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const pa = a.discountPrice || a.sellingPrice;
        const pb = b.discountPrice || b.sellingPrice;
        if (sortBy === 'price_asc') return pa - pb;
        if (sortBy === 'price_desc') return pb - pa;
        return Number(b.featured) - Number(a.featured);
      });
  }, [onlineProducts, search, categoryFilter, sortBy]);

  const cartCount = cart.reduce((s, i) => s + i.qty, 0);

  const openProduct = (p: Product) => {
    setSelectedProduct(p);
    setDetailQty(1);
    setShareCopied(false);
    setRecentIds(pushRecentProductId(p.id));
    setPage('product');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const recentProducts = useMemo(() => {
    if (recentIds.length === 0) return [];
    const byId = new Map(onlineProducts.map((p) => [p.id, p]));
    return recentIds.map((id) => byId.get(id)).filter((p): p is Product => Boolean(p));
  }, [recentIds, onlineProducts]);

  const trackedOrder = useMemo(() => {
    const q = trackInput.trim().toUpperCase();
    if (!q) return null;
    return customerOrders.find((o) => o.orderNumber.toUpperCase() === q) || null;
  }, [trackInput, customerOrders]);

  const activeVideo = selectedProduct ? parseSafeVideoUrl(selectedProduct.videoUrl) : null;
  const shareUrl = selectedProduct ? buildProductShareUrl(selectedProduct.id) : '';
  const shareTitle = selectedProduct
    ? lang === 'bn'
      ? selectedProduct.bnName || selectedProduct.name
      : selectedProduct.name
    : '';
  const sharePrice = selectedProduct
    ? formatBDT(selectedProduct.discountPrice || selectedProduct.sellingPrice)
    : '';

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F7F5] pb-20 md:pb-0">
      <Header
        lang={lang}
        settings={settings}
        activePage={page}
        cartCount={cartCount}
        announcementVisible={announcementVisible}
        onDismissAnnouncement={() => setAnnouncementVisible(false)}
        onNavigate={(next) => {
          setPage(next);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenCart={onOpenCart}
        onOpenSearch={() => setSearchModalOpen(true)}
      />

      {!isOnline && (
        <div className="bg-[#9A5B00] text-white text-xs px-4 py-2 flex items-center justify-center gap-3 no-print">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>
            {t(
              lang,
              'ইন্টারনেট সংযোগ বিচ্ছিন্ন আছে। সংযোগ ফিরে এলে আবার চেষ্টা করুন।',
              'You appear to be offline. Live stock and orders require a connection.'
            )}
          </span>
          {onRetryCatalog && (
            <button
              type="button"
              onClick={onRetryCatalog}
              className="px-2.5 py-1 bg-white/20 hover:bg-white/30 rounded font-semibold whitespace-nowrap shrink-0"
            >
              {t(lang, 'রিস্টার্ট', 'Retry')}
            </button>
          )}
        </div>
      )}

      {/* Quiet sub-bar for language + workspace routing */}
      <div className="bg-white border-b border-[#EDF2F0] no-print">
        <div className="max-w-[1280px] mx-auto px-4 md:px-6 h-10 flex items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-5 overflow-x-auto">
            {customerOnlyApp ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setPage('shop');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`whitespace-nowrap shrink-0 font-medium transition-colors ${
                    page === 'shop' ? 'text-[#0B6E52]' : 'text-[#4C635A] hover:text-[#0B6E52]'
                  }`}
                >
                  {t(lang, 'ওষুধ', 'Shop')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPage('offers');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`whitespace-nowrap shrink-0 font-medium transition-colors ${
                    page === 'offers' ? 'text-[#0B6E52]' : 'text-[#4C635A] hover:text-[#0B6E52]'
                  }`}
                >
                  {t(lang, 'অফার', 'Offers')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPage('track');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`whitespace-nowrap shrink-0 font-medium transition-colors ${
                    page === 'track' ? 'text-[#0B6E52]' : 'text-[#4C635A] hover:text-[#0B6E52]'
                  }`}
                >
                  {t(lang, 'ট্র্যাক', 'Track')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPage('account');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`whitespace-nowrap shrink-0 font-medium transition-colors ${
                    page === 'account' ? 'text-[#0B6E52]' : 'text-[#4C635A] hover:text-[#0B6E52]'
                  }`}
                >
                  {t(lang, 'অ্যাকাউন্ট', 'Account')}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onSwitchWorkspace('pos')}
                  className="text-[#4C635A] hover:text-[#0B6E52] whitespace-nowrap shrink-0 font-medium transition-colors"
                >
                  {t(lang, 'উইন্ডোজ POS', 'Windows POS')}
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchWorkspace('admin')}
                  className="text-[#4C635A] hover:text-[#0B6E52] whitespace-nowrap shrink-0 font-medium transition-colors"
                >
                  {t(lang, 'অ্যাডমিন ERP', 'Owner Admin ERP')}
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchWorkspace('android')}
                  className="text-[#4C635A] hover:text-[#0B6E52] whitespace-nowrap shrink-0 font-medium transition-colors"
                >
                  {t(lang, 'অ্যান্ড্রয়েড অ্যাপ', 'Android App')}
                </button>
              </>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onChangeLang('bn')}
              className={`px-2.5 py-0.5 rounded font-semibold transition-colors ${
                lang === 'bn' ? 'bg-[#EEF7F3] text-[#0B6E52]' : 'text-[#4C635A] hover:text-[#0F1F1A]'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`px-2.5 py-0.5 rounded font-semibold transition-colors ${
                lang === 'en' ? 'bg-[#EEF7F3] text-[#0B6E52]' : 'text-[#4C635A] hover:text-[#0F1F1A]'
              }`}
            >
              EN
            </button>
          </div>
        </div>
      </div>

      <main className="flex-1">
        {page === 'checkout' && (
          <CheckoutView
            lang={lang}
            user={user}
            settings={settings}
            cart={cart}
            zones={zones}
            appliedCoupon={appliedCoupon}
            integrations={integrations}
            onSignIn={onSignIn}
            onOrderCreated={onOrderCreated}
            onBackToShop={() => setPage('shop')}
          />
        )}

        {page === 'home' && (
          <div>
            {/* Hero */}
            <section className="max-w-[1280px] mx-auto px-4 md:px-6 pt-8 pb-10">
              <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch bg-white border border-[#D8E3DE] rounded-2xl overflow-hidden">
                <div className="lg:col-span-6 p-8 md:p-12 flex flex-col justify-center">
                  <p className="text-xs font-semibold text-[#0B6E52] tracking-wide mb-3">
                    {t(lang, 'ঢাকা, বাংলাদেশ · অনুমোদিত ফার্মেসি', 'Dhaka, Bangladesh · Trusted Pharmacy')}
                  </p>
                  <h1
                    className="text-3xl md:text-5xl font-bold text-[#0F1F1A] leading-[1.15] tracking-tight"
                    style={{ textWrap: 'balance' }}
                  >
                    {lang === 'bn' ? settings.heroTitleBn : settings.heroTitle}
                  </h1>
                  <p className="mt-4 text-base text-[#4C635A] leading-relaxed max-w-xl">
                    {lang === 'bn' ? settings.heroSubtitleBn : settings.heroSubtitle}
                  </p>

                  <div className="mt-6 flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-[#6E857C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && setPage('shop')}
                        placeholder={t(lang, 'ওষুধ, ব্র্যান্ড বা জেনেরিক খুঁজুন...', 'Search medicines, brands, generics...')}
                        className="w-full pl-10 pr-4 py-3 text-sm bg-[#F4F7F5] border border-[#D8E3DE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setPage('shop')}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942] transition-colors whitespace-nowrap shrink-0"
                    >
                      {t(lang, 'সব পণ্য দেখুন', 'Browse Shop')}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-6 relative min-h-[260px] lg:min-h-[420px] bg-[#EEF7F3]">
                  <img
                    src={HERO_BANNER_IMAGE}
                    alt={settings.businessName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>

              {/* Compact Editable App / Promo Mini-Banner */}
              {settings.miniBannerEnabled && (
                <div className="mt-6 bg-[#064030] text-white rounded-2xl px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-5 overflow-hidden">
                  <div className="flex items-center gap-4 min-w-0">
                    {isSafeMediaUrl(settings.miniBannerImageUrl) ? (
                      <img
                        src={settings.miniBannerImageUrl}
                        alt={settings.miniBannerTitle || 'App banner'}
                        referrerPolicy="no-referrer"
                        className="w-16 h-14 rounded-xl object-cover shrink-0 border border-white/20"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                        <Smartphone className="w-6 h-6 text-white" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-base font-bold truncate">
                        {lang === 'bn'
                          ? settings.miniBannerTitleBn || settings.miniBannerTitle
                          : settings.miniBannerTitle}
                      </p>
                      <p className="text-xs text-white/85 mt-0.5 line-clamp-2">
                        {lang === 'bn'
                          ? settings.miniBannerSubtitleBn || settings.miniBannerSubtitle
                          : settings.miniBannerSubtitle}
                      </p>
                    </div>
                  </div>
                  {!customerOnlyApp && (
                    <button
                      type="button"
                      onClick={() => onSwitchWorkspace('android')}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#064030] bg-white rounded-lg hover:bg-[#EEF7F3] transition-colors whitespace-nowrap shrink-0"
                    >
                      {lang === 'bn'
                        ? settings.miniBannerCtaBn || settings.miniBannerCta || 'অ্যাপ দেখুন'
                        : settings.miniBannerCta || 'Explore App'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}

              {/* Clean 3-column trust strip */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-8 pt-6 border-t border-[#D8E3DE]">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-[#0B6E52] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-[#0F1F1A]">{t(lang, 'FEFO ব্যাচ ও মেয়াদ যাচাই', 'FEFO Batch & Expiry Control')}</p>
                    <p className="text-xs text-[#4C635A] mt-0.5">{t(lang, 'মেয়াদোত্তীর্ণ ব্যাচ স্বয়ংক্রিয়ভাবে বিক্রয় থেকে ব্লক করা হয়।', 'Expired batches are strictly blocked from sale.')}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Truck className="w-5 h-5 text-[#0B6E52] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-[#0F1F1A]">{t(lang, 'হোম ডেলিভারি ও স্টোর পিকআপ', 'Home Delivery & Store Pickup')}</p>
                    <p className="text-xs text-[#4C635A] mt-0.5">{t(lang, 'সারা বাংলাদেশে নির্ধারিত জোনে ডেলিভারি ও ক্যাশ অন ডেলিভারি।', 'Zone-based delivery across Bangladesh with COD.')}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Clock className="w-5 h-5 text-[#0B6E52] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-[#0F1F1A]">{t(lang, 'সিঙ্ক্রোনাইজড স্টক', 'Real-time Synchronized Stock')}</p>
                    <p className="text-xs text-[#4C635A] mt-0.5">{t(lang, 'ওয়েবসাইট, অ্যান্ড্রয়েড অ্যাপ ও POS একই ইনভেন্টরি ব্যবহার করে।', 'Website, Android app, and POS share one central inventory.')}</p>
                  </div>
                </div>
              </div>
            </section>

            {/* Featured Collection */}
            <section className="max-w-[1280px] mx-auto px-4 md:px-6 pb-16">
              <div className="flex items-end justify-between gap-4 mb-6">
                <div>
                  <h2 className="text-2xl font-bold text-[#0F1F1A]">{t(lang, 'জনপ্রিয় স্বাস্থ্যপণ্য', 'Featured Essentials')}</h2>
                  <p className="text-sm text-[#4C635A] mt-1">{t(lang, 'স্টোর ও অনলাইন — উভয় ক্ষেত্রেই একই লাইভ মূল্য ও স্টক।', 'Synchronized retail pricing and verified sellable stock.')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPage('shop')}
                  className="text-sm font-semibold text-[#0B6E52] hover:underline whitespace-nowrap shrink-0"
                >
                  {t(lang, 'সব দেখুন', 'View all')}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {catalogLoading && onlineProducts.length === 0
                  ? [0, 1, 2, 3, 4, 5].map((i) => (
                      <div
                        key={i}
                        className="bg-white border border-[#D8E3DE] rounded-xl overflow-hidden animate-pulse"
                      >
                        <div className="aspect-[4/3] bg-[#E6ECE9]" />
                        <div className="p-4 space-y-2.5">
                          <div className="h-3 w-24 bg-[#E6ECE9] rounded" />
                          <div className="h-4 w-3/4 bg-[#E6ECE9] rounded" />
                          <div className="h-8 w-full bg-[#EEF2F0] rounded mt-3" />
                        </div>
                      </div>
                    ))
                  : onlineProducts.slice(0, 6).map((p) => (
                      <ProductCard
                        key={p.id}
                        product={p}
                        lang={lang}
                        onSelect={openProduct}
                        onAddToCart={onAddToCart}
                      />
                    ))}
              </div>
            </section>

            {/* Recently Viewed Products (stored locally for instant repeat reordering) */}
            {recentProducts.length > 0 && (
              <section className="max-w-[1280px] mx-auto px-4 md:px-6 pb-16">
                <div className="flex items-end justify-between gap-4 mb-5">
                  <div>
                    <h2 className="text-xl font-bold text-[#0F1F1A]">
                      {t(lang, 'সম্প্রতি দেখা পণ্য', 'Recently Viewed')}
                    </h2>
                    <p className="text-xs text-[#4C635A] mt-0.5">
                      {t(lang, 'দ্রুত পুনরায় অর্ডারের জন্য সংরক্ষিত।', 'Saved on this device for quick reordering.')}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {recentProducts.map((p) => (
                    <ProductCard
                      key={`recent-${p.id}`}
                      product={p}
                      lang={lang}
                      onSelect={openProduct}
                      onAddToCart={onAddToCart}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {(page === 'shop' || page === 'categories' || page === 'offers') && (
          <section className="max-w-[1280px] mx-auto px-4 md:px-6 py-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#D8E3DE]">
              <div>
                <h1 className="text-2xl md:text-3xl font-bold text-[#0F1F1A]">
                  {page === 'offers'
                    ? t(lang, 'বিশেষ অফার ও কুপন', 'Special Offers & Coupons')
                    : t(lang, 'সকল পণ্য', 'Pharmacy Catalog')}
                </h1>
                <p className="text-sm text-[#4C635A] mt-1">
                  {page === 'offers'
                    ? t(lang, 'সক্রিয় কুপন কোড কার্টে ব্যবহার করুন: WELCOME5, FREESHIP', 'Apply active coupon codes in cart: WELCOME5, FREESHIP')
                    : t(lang, `${filteredProducts.length}টি পণ্য দেখানো হচ্ছে`, `Showing ${filteredProducts.length} products`)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t(lang, 'খুঁজুন...', 'Search...')}
                  className="px-3.5 py-2 text-sm bg-white border border-[#D8E3DE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
                />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'featured' | 'price_asc' | 'price_desc')}
                  className="px-3 py-2 text-sm bg-white border border-[#D8E3DE] rounded-lg"
                >
                  <option value="featured">{t(lang, 'জনপ্রিয়', 'Featured')}</option>
                  <option value="price_asc">{t(lang, 'কম দাম আগে', 'Price: Low to High')}</option>
                  <option value="price_desc">{t(lang, 'বেশি দাম আগে', 'Price: High to Low')}</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1.5 py-4 overflow-x-auto">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 ${
                  categoryFilter === 'all' ? 'bg-[#0B6E52] text-white' : 'bg-white border border-[#D8E3DE] text-[#4C635A]'
                }`}
              >
                {t(lang, 'সব বিভাগ', 'All Categories')}
              </button>
              {INITIAL_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategoryFilter(c.slug)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 ${
                    categoryFilter === c.slug ? 'bg-[#0B6E52] text-white' : 'bg-white border border-[#D8E3DE] text-[#4C635A]'
                  }`}
                >
                  {lang === 'bn' ? c.bnName : c.name}
                </button>
              ))}
            </div>

            {page === 'offers' && coupons.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                {coupons.filter((c) => c.active).map((c) => (
                  <div key={c.id} className="bg-[#EEF7F3] border border-[#C6E3D7] rounded-xl p-5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-mono font-bold text-lg text-[#0B6E52]">{c.code}</p>
                      <p className="text-xs text-[#0F1F1A] mt-1">
                        {c.type === 'percent' ? `${c.value}% discount (max ${formatBDT(c.maxDiscount)})` : c.type === 'free_delivery' ? 'Free Delivery' : `${formatBDT(c.value)} off`}
                        {' · '}Min {formatBDT(c.minOrder)}
                      </p>
                      <p className="text-[11px] text-[#4C635A] mt-1">Exp: {c.expiryDate}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(c.code);
                          setCopiedCouponId(c.id);
                          window.setTimeout(() => setCopiedCouponId(null), 1800);
                        } catch {
                          setCopiedCouponId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-[#0B6E52]/30 text-[#0B6E52] hover:bg-[#0B6E52] hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      {copiedCouponId === c.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedCouponId === c.id ? t(lang, 'কপি হয়েছে', 'Copied') : t(lang, 'কপি', 'Copy')}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {(() => {
              const displayed =
                page === 'offers'
                  ? filteredProducts.filter((p) => p.discountPrice)
                  : filteredProducts;

              if (catalogLoading && displayed.length === 0) {
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {[0, 1, 2, 3, 4, 5].map((i) => (
                      <div
                        key={i}
                        className="bg-white border border-[#D8E3DE] rounded-xl overflow-hidden animate-pulse"
                      >
                        <div className="aspect-[4/3] bg-[#E6ECE9]" />
                        <div className="p-4 space-y-2.5">
                          <div className="h-3 w-24 bg-[#E6ECE9] rounded" />
                          <div className="h-4 w-3/4 bg-[#E6ECE9] rounded" />
                          <div className="h-8 w-full bg-[#EEF2F0] rounded mt-3" />
                        </div>
                      </div>
                    ))}
                  </div>
                );
              }

              if (displayed.length === 0) {
                return (
                  <div className="bg-white border border-[#D8E3DE] rounded-2xl py-16 px-6 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-[#EEF7F3] text-[#0B6E52] flex items-center justify-center mx-auto">
                      <Search className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-bold text-[#0F1F1A]">
                      {t(lang, 'কোনো পণ্য পাওয়া যায়নি', 'No matching products found')}
                    </h3>
                    <p className="text-sm text-[#4C635A] max-w-sm mx-auto">
                      {t(
                        lang,
                        'অন্য নাম বা ক্যাটাগরি দিয়ে চেষ্টা করুন অথবা ফিল্টার মুছে ফেলুন।',
                        'Try a different keyword or category, or reset your filters to view all medicines.'
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setCategoryFilter('all');
                      }}
                      className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
                    >
                      {t(lang, 'ফিল্টার রিসেট করুন', 'Clear filters')}
                    </button>
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {displayed.map((p) => (
                    <ProductCard
                      key={p.id}
                      product={p}
                      lang={lang}
                      onSelect={openProduct}
                      onAddToCart={onAddToCart}
                    />
                  ))}
                </div>
              );
            })()}
          </section>
        )}

        {page === 'product' && selectedProduct && (
          <section className="max-w-5xl mx-auto px-4 md:px-6 py-8 space-y-6">
            <button type="button" onClick={() => setPage('shop')} className="text-sm text-[#4C635A] hover:text-[#0F1F1A]">
              ← {t(lang, 'সব পণ্যে ফিরে যান', 'Back to Catalog')}
            </button>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 bg-white border border-[#D8E3DE] rounded-2xl p-6 md:p-8 items-start">
              <div className="space-y-4">
                <div className="aspect-[4/3] rounded-xl overflow-hidden bg-[#EEF3F0]">
                  <img
                    src={isSafeMediaUrl(selectedProduct.imageUrl) ? selectedProduct.imageUrl : HERO_BANNER_IMAGE}
                    alt={selectedProduct.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>

                {activeVideo && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#273D35]">
                      {t(lang, 'পণ্যের ভিডিও', 'Product Video')}
                    </p>
                    <div className="aspect-video w-full rounded-xl overflow-hidden border border-[#D8E3DE] bg-black">
                      {activeVideo.kind === 'direct' ? (
                        <video controls src={activeVideo.src} className="w-full h-full object-contain" />
                      ) : (
                        <iframe
                          src={activeVideo.src}
                          title={`${selectedProduct.name} video`}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          className="w-full h-full"
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <p className="text-xs text-[#4C635A]">
                  {selectedProduct.brand} · {selectedProduct.dosageForm} · {selectedProduct.packSize}
                </p>
                <h1 className="text-2xl font-bold text-[#0F1F1A]">
                  {lang === 'bn' ? selectedProduct.bnName : selectedProduct.name}
                </h1>
                <p className="text-sm text-[#4C635A]">
                  {t(lang, 'জেনেরিক:', 'Generic:')} {selectedProduct.generic} · {selectedProduct.strength}
                </p>
                <div className="flex flex-wrap items-baseline gap-3 tabular-nums">
                  <span className="text-2xl font-bold text-[#0B6E52]">
                    {formatBDT(
                      selectedProduct.discountPrice && selectedProduct.discountPrice < selectedProduct.sellingPrice
                        ? selectedProduct.discountPrice
                        : selectedProduct.sellingPrice
                    )}
                  </span>
                  {selectedProduct.discountPrice && selectedProduct.discountPrice < selectedProduct.sellingPrice && (
                    <>
                      <span className="text-sm text-[#6E857C] line-through">{formatBDT(selectedProduct.sellingPrice)}</span>
                      <span className="text-xs font-bold text-[#B91C1C]">
                        -{Math.round(((selectedProduct.sellingPrice - selectedProduct.discountPrice) / selectedProduct.sellingPrice) * 100)}% ({t(lang, `সাশ্রয় ${formatBDT(selectedProduct.sellingPrice - selectedProduct.discountPrice)}`, `Save ${formatBDT(selectedProduct.sellingPrice - selectedProduct.discountPrice)}`)})
                      </span>
                    </>
                  )}
                </div>
                <p className="text-sm text-[#273D35] leading-relaxed">
                  {lang === 'bn' ? selectedProduct.bnDescription : selectedProduct.description}
                </p>
                {selectedProduct.rxRequired && (
                  <p className="text-xs text-[#9A5B00] bg-[#FEF8EC] border border-[#F3DCAB] rounded-lg p-3">
                    {t(lang, 'এই পণ্যটি সরবরাহের পূর্বে বৈধ প্রেসক্রিপশন যাচাই প্রয়োজন।', 'Prescription review is required before dispensing this item.')}
                  </p>
                )}
                <div className="flex items-center gap-3 pt-2">
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, selectedProduct.availableStock - selectedProduct.reservedStock)}
                    value={detailQty}
                    onChange={(e) => setDetailQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-20 px-3 py-2.5 text-sm border border-[#D8E3DE] rounded-lg tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => onAddToCart(selectedProduct, detailQty)}
                    className="flex-1 py-2.5 px-6 text-sm font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
                  >
                    {t(lang, 'কার্টে যোগ করুন', 'Add to Cart')}
                  </button>
                </div>

                {/* Online Product Share Bar */}
                <div className="pt-4 border-t border-[#EDF2F0] space-y-2">
                  <p className="text-xs font-medium text-[#4C635A]">
                    {t(lang, 'অনলাইনে শেয়ার করুন', 'Share this product')}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await shareProductOnline({
                          title: shareTitle,
                          priceLabel: sharePrice,
                          productId: selectedProduct.id,
                        });
                        if (res === 'copied') {
                          setShareCopied(true);
                          window.setTimeout(() => setShareCopied(false), 2000);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#EEF7F3] text-[#0B6E52] rounded-lg hover:bg-[#DCF2E9]"
                    >
                      {shareCopied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                      {shareCopied ? t(lang, 'লিংক কপি হয়েছে', 'Link copied') : t(lang, 'শেয়ার', 'Share')}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(shareUrl);
                        setShareCopied(true);
                        window.setTimeout(() => setShareCopied(false), 2000);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D8E3DE] text-[#273D35] rounded-lg hover:bg-[#F4F7F5]"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {t(lang, 'লিংক কপি', 'Copy Link')}
                    </button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(`${shareTitle} (${sharePrice}) - ${shareUrl}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 text-xs font-medium border border-[#D8E3DE] text-[#0B6E52] rounded-lg hover:bg-[#EEF7F3]"
                    >
                      WhatsApp
                    </a>
                    <a
                      href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 text-xs font-medium border border-[#D8E3DE] text-[#273D35] rounded-lg hover:bg-[#F4F7F5]"
                    >
                      Facebook
                    </a>
                  </div>
                </div>

                <p className="text-xs text-[#6E857C]">
                  {t(lang, 'প্রস্তুতকারক:', 'Manufacturer:')} {selectedProduct.manufacturer} · SKU: {selectedProduct.sku}
                </p>
              </div>
            </div>
          </section>
        )}

        {page === 'track' && (
          <section className="max-w-2xl mx-auto px-4 md:px-6 py-12">
            <div className="bg-white border border-[#D8E3DE] rounded-xl p-8">
              <h1 className="text-2xl font-bold text-[#0F1F1A]">{t(lang, 'অর্ডার ট্র্যাক করুন', 'Track Your Order')}</h1>
              <p className="text-sm text-[#4C635A] mt-1">
                {t(lang, 'সাইন ইন থাকা অবস্থায় আপনার অর্ডার নম্বর লিখুন।', 'Enter your order number while signed in to view live delivery status.')}
              </p>
              <div className="mt-5 flex gap-2">
                <input
                  value={trackInput}
                  onChange={(e) => setTrackInput(e.target.value)}
                  placeholder="RP-2026-XXXXXX"
                  className="flex-1 px-4 py-2.5 text-sm border border-[#D8E3DE] rounded-lg font-mono"
                />
              </div>
              {trackedOrder ? (
                <div className="mt-6 pt-5 border-t border-[#EDF2F0] space-y-2 text-sm">
                  <p><strong>Order:</strong> {trackedOrder.orderNumber}</p>
                  <p><strong>Status:</strong> {trackedOrder.status}</p>
                  <p><strong>Payment:</strong> {trackedOrder.paymentMethod.toUpperCase()} ({trackedOrder.paymentStatus})</p>
                  <p><strong>Total:</strong> {formatBDT(trackedOrder.grandTotal)}</p>
                  {trackedOrder.trackingId && <p><strong>Courier Tracking ID:</strong> {trackedOrder.trackingId}</p>}
                </div>
              ) : trackInput.trim() ? (
                <p className="mt-4 text-sm text-[#6E857C]">
                  {t(lang, 'এই অর্ডার নম্বরটি আপনার অ্যাকাউন্টে পাওয়া যায়নি।', 'No matching order found under your signed-in account.')}
                </p>
              ) : null}
            </div>
          </section>
        )}

        {page === 'account' && (
          <section className="max-w-4xl mx-auto px-4 md:px-6 py-10 space-y-6">
            <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-xl font-bold text-[#0F1F1A]">
                  {user ? user.displayName || user.email : t(lang, 'গ্রাহক অ্যাকাউন্ট', 'Customer Account')}
                </h1>
                <p className="text-sm text-[#4C635A] mt-0.5">
                  {user
                    ? `${user.email}${isAdmin ? ' · Owner Admin' : ''}`
                    : t(lang, 'অর্ডার ইতিহাস ও ঠিকানা সংরক্ষণের জন্য সাইন ইন করুন।', 'Sign in with Google to view orders, addresses, and notifications.')}
                </p>
              </div>
              {user ? (
                <button type="button" onClick={onSignOut} className="px-4 py-2 text-sm font-medium border border-[#D8E3DE] rounded-lg hover:bg-[#F4F7F5]">
                  {t(lang, 'সাইন আউট', 'Sign out')}
                </button>
              ) : (
                <button type="button" onClick={onSignIn} className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]">
                  {t(lang, 'Google দিয়ে সাইন ইন', 'Sign in with Google')}
                </button>
              )}
            </div>

            {/* Quick Cache Refresh Option */}
            <div className="bg-white border border-[#D8E3DE] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#0F1F1A]">
                  {t(lang, 'অ্যাপ ক্যাশ ও দ্রুত লোডিং', 'Cached data & fast loading')}
                </p>
                <p className="text-xs text-[#4C635A] mt-0.5">
                  {t(
                    lang,
                    'দ্রুত ওপেন হওয়ার জন্য পণ্যের তালিকা ডিভাইসে সংরক্ষিত থাকে। নতুন আপডেট আনতে রিফ্রেশ করুন।',
                    'Products are cached on this device for instant startup. Tap refresh to pull the latest data.'
                  )}
                </p>
                {cacheNotice && <p className="text-xs font-semibold text-[#0B6E52] mt-1">{cacheNotice}</p>}
              </div>
              <button
                type="button"
                onClick={() => {
                  clearCachedAppData();
                  setRecentIds([]);
                  onRetryCatalog?.();
                  setCacheNotice(t(lang, 'ক্যাশ পরিষ্কার করে নতুন ডাটা লোড হয়েছে।', 'Cache cleared and refreshed.'));
                  window.setTimeout(() => setCacheNotice(''), 2500);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0B6E52] bg-[#EEF7F3] border border-[#C6E3D7] rounded-lg hover:bg-[#DCF2E9] whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {t(lang, 'ক্যাশ রিফ্রেশ', 'Refresh cache')}
              </button>
            </div>

            {user && (
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-6">
                <h2 className="text-lg font-semibold mb-4">{t(lang, 'আমার অর্ডারসমূহ', 'My Orders')}</h2>
                {customerOrders.length === 0 ? (
                  <p className="text-sm text-[#4C635A]">{t(lang, 'এখনো কোনো অর্ডার নেই।', 'No orders placed yet.')}</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-left text-xs text-[#4C635A] border-b border-[#D8E3DE]">
                        <tr>
                          <th className="py-2 pr-4">Order #</th>
                          <th className="py-2 pr-4">Date</th>
                          <th className="py-2 pr-4">Status</th>
                          <th className="py-2 pr-4">Payment</th>
                          <th className="py-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
                        {customerOrders.map((o) => (
                          <tr key={o.id}>
                            <td className="py-3 pr-4 font-mono text-xs">{o.orderNumber}</td>
                            <td className="py-3 pr-4">{formatDateDhaka(o.createdAt)}</td>
                            <td className="py-3 pr-4">{o.status}</td>
                            <td className="py-3 pr-4">{o.paymentStatus}</td>
                            <td className="py-3 text-right font-semibold">{formatBDT(o.grandTotal)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {page === 'policy' && (
          <section className="max-w-3xl mx-auto px-4 md:px-6 py-12">
            <div className="bg-white border border-[#D8E3DE] rounded-xl p-8">
              <h1 className="text-2xl font-bold text-[#0F1F1A]">
                {t(lang, POLICIES[policyKey]?.titleBn || '', POLICIES[policyKey]?.titleEn || '')}
              </h1>
              <p className="mt-4 text-sm text-[#273D35] leading-relaxed">
                {t(lang, POLICIES[policyKey]?.bodyBn || '', POLICIES[policyKey]?.bodyEn || '')}
              </p>
            </div>
          </section>
        )}
      </main>

      <footer className="bg-white border-t border-[#D8E3DE] mt-16 no-print">
        <div className="max-w-[1280px] mx-auto px-4 md:px-6 py-10 grid grid-cols-1 md:grid-cols-3 gap-8 text-sm">
          <div>
            <div className="flex items-center gap-2.5">
              {isSafeMediaUrl(settings.logoUrl) && (
                <img
                  src={settings.logoUrl}
                  alt={settings.businessName}
                  referrerPolicy="no-referrer"
                  className="h-8 w-8 rounded-lg object-cover border border-[#D8E3DE]"
                />
              )}
              <p className="text-base font-bold text-[#064030]">
                {lang === 'bn' ? settings.businessNameBn : settings.businessName}
              </p>
            </div>
            <p className="text-xs text-[#4C635A] mt-2 leading-relaxed">
              {lang === 'bn' ? settings.taglineBn : settings.tagline}
            </p>
            <div className="mt-4 space-y-1.5 text-xs text-[#4C635A]">
              <p className="flex items-center gap-2"><MapPin className="w-3.5 h-3.5" /> {lang === 'bn' ? settings.addressBn : settings.address}</p>
              <p className="flex items-center gap-2"><Phone className="w-3.5 h-3.5" /> {settings.phone}</p>
            </div>
          </div>

          <div>
            <p className="font-semibold text-[#0F1F1A] mb-3">{t(lang, 'তথ্য ও নীতিমালা', 'Information & Policies')}</p>
            <div className="grid grid-cols-2 gap-2 text-xs text-[#4C635A]">
              {Object.entries(POLICIES).map(([k, val]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setPolicyKey(k);
                    setPage('policy');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="text-left hover:text-[#0B6E52]"
                >
                  {t(lang, val.titleBn, val.titleEn)}
                </button>
              ))}
            </div>
          </div>

          {!customerOnlyApp && (
            <div>
              <p className="font-semibold text-[#0F1F1A] mb-3">{t(lang, 'সংযুক্ত প্ল্যাটফর্ম', 'Connected Interfaces')}</p>
              <div className="flex flex-col items-start gap-2 text-xs text-[#4C635A]">
                <button type="button" onClick={() => onSwitchWorkspace('admin')} className="hover:text-[#0B6E52]">Owner Admin ERP</button>
                <button type="button" onClick={() => onSwitchWorkspace('pos')} className="hover:text-[#0B6E52]">Windows 58mm POS</button>
                <button type="button" onClick={() => onSwitchWorkspace('android')} className="hover:text-[#0B6E52]">Native Android App (Kotlin + Compose)</button>
              </div>
            </div>
          )}
        </div>
        <div className="border-t border-[#EDF2F0] py-4 text-center text-xs text-[#6E857C]">
          © {new Date().getFullYear()} {settings.businessName}. {t(lang, 'সর্বস্বত্ব সংরক্ষিত।', 'All rights reserved.')}
        </div>
      </footer>

      {/* Mobile Bottom Navigation (Home, Categories, Search, Cart, Account) */}
      <nav
        aria-label={t(lang, 'মোবাইল নেভিগেশন', 'Mobile navigation')}
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#D8E3DE] grid grid-cols-5 h-16 no-print"
      >
        <button
          type="button"
          onClick={() => {
            setPage('home');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
            page === 'home' ? 'text-[#0B6E52]' : 'text-[#6E857C]'
          }`}
        >
          <Home className="w-5 h-5" />
          <span className="text-[10px] font-semibold whitespace-nowrap">{t(lang, 'হোম', 'Home')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setPage('categories');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
            page === 'categories' || page === 'shop' ? 'text-[#0B6E52]' : 'text-[#6E857C]'
          }`}
        >
          <Grid2x2 className="w-5 h-5" />
          <span className="text-[10px] font-semibold whitespace-nowrap">{t(lang, 'বিভাগ', 'Categories')}</span>
        </button>

        <button
          type="button"
          onClick={() => setSearchModalOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[#6E857C] hover:text-[#0B6E52] transition-colors"
        >
          <Search className="w-5 h-5" />
          <span className="text-[10px] font-semibold whitespace-nowrap">{t(lang, 'খুঁজুন', 'Search')}</span>
        </button>

        <button
          type="button"
          onClick={onOpenCart}
          className="relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[#6E857C] hover:text-[#0B6E52] transition-colors"
        >
          <span className="relative inline-flex">
            <ShoppingBag className="w-5 h-5" />
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#0B6E52] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </span>
          <span className="text-[10px] font-semibold whitespace-nowrap">{t(lang, 'কার্ট', 'Cart')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setPage('account');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
            page === 'account' ? 'text-[#0B6E52]' : 'text-[#6E857C]'
          }`}
        >
          <UserIcon className="w-5 h-5" />
          <span className="text-[10px] font-semibold whitespace-nowrap">{t(lang, 'অ্যাকাউন্ট', 'Account')}</span>
        </button>
      </nav>

      {/* Smart Product Search Modal (uses existing catalog & localStorage history) */}
      <SmartSearchModal
        open={searchModalOpen}
        lang={lang}
        products={products}
        initialQuery={search}
        onClose={() => setSearchModalOpen(false)}
        onSelectProduct={openProduct}
        onViewAllResults={(q) => {
          setSearch(q);
          setCategoryFilter('all');
          setPage('shop');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
      {/* Scroll-to-Top Floating Button */}
      {showScrollTop && (
        <button
          type="button"
          aria-label={t(lang, 'উপরে যান', 'Scroll to top')}
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed right-4 bottom-20 md:bottom-6 z-30 w-11 h-11 rounded-full bg-[#064030] text-white shadow-lg flex items-center justify-center hover:bg-[#0B6E52] active:scale-95 transition-all no-print"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
      )}
    </div>
  );
}
