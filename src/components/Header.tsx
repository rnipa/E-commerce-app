import { useState } from 'react';
import { MonitorDown, Search, ShoppingBag, User, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { t, UI_COPY } from '../lib/i18n';
import { isSafeMediaUrl } from '../lib/mediaUtils';
import type { BusinessSettings, Language } from '../lib/types';

export type StorePage =
  | 'home'
  | 'shop'
  | 'categories'
  | 'offers'
  | 'track'
  | 'account'
  | 'product'
  | 'checkout'
  | 'policy';

interface HeaderProps {
  lang: Language;
  settings: BusinessSettings;
  activePage: StorePage;
  cartCount: number;
  announcementVisible: boolean;
  onDismissAnnouncement: () => void;
  onNavigate: (page: StorePage) => void;
  onOpenCart: () => void;
  onOpenSearch?: () => void;
}

export function Header({
  lang,
  settings,
  activePage,
  cartCount,
  announcementVisible,
  onDismissAnnouncement,
  onNavigate,
  onOpenCart,
  onOpenSearch,
}: HeaderProps) {
  const [logoError, setLogoError] = useState(false);
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const navLabels = settings.layoutConfig?.navLabels;
  const pickNav = (key: keyof NonNullable<typeof navLabels>, bn: string, en: string) =>
    t(lang, navLabels?.[key]?.bn?.trim() || bn, navLabels?.[key]?.en?.trim() || en);

  const navItems: { id: StorePage; label: string }[] = [
    { id: 'shop', label: pickNav('shop', UI_COPY.navShop.bn, UI_COPY.navShop.en) },
    { id: 'categories', label: pickNav('categories', UI_COPY.navCategories.bn, UI_COPY.navCategories.en) },
    { id: 'offers', label: pickNav('offers', UI_COPY.navOffers.bn, UI_COPY.navOffers.en) },
    { id: 'track', label: pickNav('track', UI_COPY.navTrack.bn, UI_COPY.navTrack.en) },
    { id: 'account', label: pickNav('account', UI_COPY.navAccount.bn, UI_COPY.navAccount.en) },
  ];

  const brandName = lang === 'bn' ? settings.businessNameBn || settings.businessName : settings.businessName;
  const announcementText = lang === 'bn' ? settings.announcementBn || settings.announcement : settings.announcement;
  const hasLogo = isSafeMediaUrl(settings.logoUrl) && !logoError;
  const showAnnouncement = announcementVisible && settings.announcementEnabled !== false && Boolean(announcementText);

  return (
    <div className="sticky top-0 z-40 no-print bg-white/95 backdrop-blur-md border-b border-[#D8E3DE]">
      {showAnnouncement && (
        <div className="bg-[#064030] text-white text-xs px-4 py-1.5 flex items-center justify-between gap-4">
          <p className="truncate flex-1 text-center font-medium">{announcementText}</p>
          <button
            type="button"
            aria-label="Dismiss announcement"
            onClick={onDismissAnnouncement}
            className="text-white/80 hover:text-white shrink-0 p-1 min-w-[28px] min-h-[28px] flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <header className="max-w-[1280px] mx-auto px-3 sm:px-4 md:px-6 h-14 sm:h-16 flex items-center justify-between gap-3 md:gap-8">
        {/* Brand Zone */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight text-[#064030] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6E52] rounded min-h-[44px]"
        >
          {hasLogo && (
            <img
              src={settings.logoUrl}
              alt={brandName}
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="h-8 w-8 rounded-lg object-cover border border-[#D8E3DE] shrink-0"
            />
          )}
          <span className="truncate max-w-[170px] sm:max-w-none">{brandName}</span>
        </button>

        {/* Desktop Nav Links (all existing links preserved) */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#4C635A]">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activePage === item.id
                  ? 'text-[#0B6E52] border-[#0B6E52]'
                  : 'border-transparent hover:text-[#0F1F1A] hover:border-[#D8E3DE]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Action Zone: Smart Search + Profile + Cart with live count */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {isInstallable && !isInstalled && (
            <button
              type="button"
              onClick={() => install()}
              title={t(lang, 'কম্পিউটারে বা ফোনে অ্যাপ ইনস্টল করুন', 'Install app on this device')}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 min-h-[38px] text-xs font-semibold text-[#064030] bg-[#EEF7F3] border border-[#C6E3D7] rounded-lg hover:bg-[#DCF2E9] transition-colors whitespace-nowrap shrink-0"
            >
              <MonitorDown className="w-3.5 h-3.5" />
              <span>{t(lang, 'অ্যাপ ইনস্টল', 'Install')}</span>
            </button>
          )}
          {onOpenSearch && (
            <button
              type="button"
              aria-label={t(lang, 'পণ্য খুঁজুন', 'Search products')}
              onClick={onOpenSearch}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#273D35] hover:bg-[#EEF7F3] hover:text-[#0B6E52] transition-colors"
            >
              <Search className="w-[18px] h-[18px]" />
            </button>
          )}
          <button
            type="button"
            aria-label={t(lang, 'গ্রাহক অ্যাকাউন্ট', 'Customer account')}
            onClick={() => onNavigate('account')}
            className={`hidden sm:flex min-w-[40px] min-h-[40px] items-center justify-center rounded-lg transition-colors ${
              activePage === 'account'
                ? 'bg-[#EEF7F3] text-[#0B6E52]'
                : 'text-[#273D35] hover:bg-[#EEF7F3] hover:text-[#0B6E52]'
            }`}
          >
            <User className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 min-h-[40px] text-xs sm:text-sm font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 tabular-nums"
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="hidden sm:inline">{pickNav('cart', UI_COPY.cart.bn, UI_COPY.cart.en)}</span>
            <span>({cartCount})</span>
          </button>
        </div>
      </header>
    </div>
  );
}
