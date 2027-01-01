import type { BusinessSettings, Coupon, DeliveryZone, Language, Product } from './types';

const CATALOG_CACHE_KEY = 'rp_public_catalog_cache_v1';
const RECENT_PRODUCTS_KEY = 'rp_recent_products_v1';
const LANG_CACHE_KEY = 'rp_lang_v1';
const MAX_CACHE_BYTES = 2_400_000; // ~2.4 MB safety cap for localStorage
const MAX_RECENT_PRODUCTS = 6;

export interface CachedPublicCatalog {
  products: Product[];
  zones: DeliveryZone[];
  coupons: Coupon[];
  settings: BusinessSettings;
  savedAt: string;
}

export function readCachedCatalog(): CachedPublicCatalog | null {
  try {
    const raw = localStorage.getItem(CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedPublicCatalog>;
    if (!Array.isArray(parsed.products) || !parsed.settings) return null;
    return {
      products: parsed.products,
      zones: Array.isArray(parsed.zones) ? parsed.zones : [],
      coupons: Array.isArray(parsed.coupons) ? parsed.coupons : [],
      settings: parsed.settings,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function writeCachedCatalog(payload: Omit<CachedPublicCatalog, 'savedAt'>): void {
  try {
    const data: CachedPublicCatalog = {
      ...payload,
      savedAt: new Date().toISOString(),
    };
    const serialized = JSON.stringify(data);
    if (serialized.length > MAX_CACHE_BYTES) {
      // Save trimmed top-300 online products if catalog grows very large
      const trimmed: CachedPublicCatalog = {
        ...data,
        products: data.products.slice(0, 300),
      };
      localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(CATALOG_CACHE_KEY, serialized);
  } catch {
    // Quota exceeded or private mode — fail silently without interrupting the app
  }
}

export function clearCachedAppData(): void {
  try {
    localStorage.removeItem(CATALOG_CACHE_KEY);
    localStorage.removeItem(RECENT_PRODUCTS_KEY);
    if ('caches' in window) {
      caches.keys().then((keys) => {
        keys.forEach((k) => {
          if (k.startsWith('rubaiya-pharmacy-')) {
            caches.delete(k).catch(() => null);
          }
        });
      }).catch(() => null);
    }
  } catch {
    // Ignore
  }
}

export function readRecentProductIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_PRODUCTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string').slice(0, MAX_RECENT_PRODUCTS)
      : [];
  } catch {
    return [];
  }
}

export function pushRecentProductId(productId: string): string[] {
  const existing = readRecentProductIds();
  const next = [productId, ...existing.filter((id) => id !== productId)].slice(0, MAX_RECENT_PRODUCTS);
  try {
    localStorage.setItem(RECENT_PRODUCTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function readCachedLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANG_CACHE_KEY);
    return saved === 'en' ? 'en' : 'bn';
  } catch {
    return 'bn';
  }
}

export function writeCachedLanguage(lang: Language): void {
  try {
    localStorage.setItem(LANG_CACHE_KEY, lang);
  } catch {
    // Ignore
  }
}
