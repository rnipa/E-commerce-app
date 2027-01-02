import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
} from '@vis.gl/react-google-maps';
import { Crosshair, ExternalLink, Loader2, MapPin, Trash2 } from 'lucide-react';
import { t } from '../lib/i18n';
import type { Language } from '../lib/types';

export interface LiveLocationResult {
  latitude: number;
  longitude: number;
  mapsUrl: string;
  formattedAddress: string;
  division: string;
  district: string;
  upazila: string;
  area: string;
}

interface LiveLocationPickerProps {
  lang: Language;
  value: {
    latitude?: number;
    longitude?: number;
    mapsUrl?: string;
    formattedLocation?: string;
  } | null;
  onSelect: (result: LiveLocationResult) => void;
  onClear: () => void;
}

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
const DHAKA_DEFAULT = { lat: 23.8103, lng: 90.4125 };

function MapStatusGuard({ lang }: { lang: Language }) {
  const status = useApiLoadingStatus();
  if (status === APILoadingStatus.AUTH_FAILURE || status === APILoadingStatus.FAILED) {
    return (
      <div className="p-3 text-xs text-[#92400E] bg-[#FFFBEB] border-t border-[#FDE68A]">
        {t(
          lang,
          'ম্যাপ প্রিভিউ লোড হয়নি, তবে আপনার GPS লোকেশন পিন ও লিংক নিরাপদে সংরক্ষিত হয়েছে।',
          'Map preview could not load, but your exact GPS pin and map link are saved.'
        )}
      </div>
    );
  }
  return null;
}

export function LiveLocationPicker({
  lang,
  value,
  onSelect,
  onClear,
}: LiveLocationPickerProps) {
  const [locating, setLocating] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [mapOpen, setMapOpen] = useState(Boolean(value?.latitude && value?.longitude));
  const [error, setError] = useState('');
  const [center, setCenter] = useState<{ lat: number; lng: number }>(() =>
    value?.latitude && value?.longitude
      ? { lat: value.latitude, lng: value.longitude }
      : DHAKA_DEFAULT
  );
  const lastKeyRef = useRef<string>('');
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  const resolveCoordinates = useCallback(
    async (lat: number, lng: number) => {
      const requestKey = `${lat.toFixed(5)},${lng.toFixed(5)},${lang}`;
      if (lastKeyRef.current === requestKey) return;
      lastKeyRef.current = requestKey;

      const fallbackUrl = `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
      setResolving(true);
      setError('');

      // Save coordinates immediately so even if geocoding is slow/limited, the delivery pin is captured
      onSelectRef.current({
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        mapsUrl: fallbackUrl,
        formattedAddress: '',
        division: '',
        district: '',
        upazila: '',
        area: '',
      });

      try {
        const res = await fetch(
          `/api/geo/reverse?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}&lang=${lang}`
        );
        if (res.status === 429) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          error?: string;
          status?: string;
          mapsUrl?: string;
          formattedAddress?: string;
          division?: string;
          district?: string;
          upazila?: string;
          area?: string;
        };
        if (data?.status === 'RESOURCE_EXHAUSTED') {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          return;
        }
        onSelectRef.current({
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
          mapsUrl: data.mapsUrl || fallbackUrl,
          formattedAddress: data.formattedAddress || '',
          division: data.division || '',
          district: data.district || '',
          upazila: data.upazila || '',
          area: data.area || '',
        });
      } catch {
        // Keep the captured GPS coordinates even if reverse lookup fails
      } finally {
        setResolving(false);
      }
    },
    [lang]
  );

  const handleUseLiveLocation = () => {
    setError('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError(
        t(
          lang,
          'আপনার ব্রাউজার বা ডিভাইসে লাইভ লোকেশন সুবিধা নেই। নিচে ম্যাপ থেকে পিন বসান বা ঠিকানা লিখুন।',
          'Geolocation is not supported on this device. Please pick a pin on the map or type your address.'
        )
      );
      setMapOpen(true);
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setCenter({ lat, lng });
        setMapOpen(true);
        setLocating(false);
        void resolveCoordinates(lat, lng);
      },
      (geoErr) => {
        setLocating(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setError(
            t(
              lang,
              'লোকেশন অনুমতি বন্ধ আছে। ব্রাউজার বা ফোনের Location চালু করে আবার চেষ্টা করুন, অথবা ম্যাপে ট্যাপ করে পিন বসান।',
              'Location permission was denied. Enable location access and try again, or tap on the map to drop a pin.'
            )
          );
        } else if (geoErr.code === geoErr.TIMEOUT) {
          setError(
            t(
              lang,
              'লোকেশন পেতে বেশি সময় লাগছে। আবার চেষ্টা করুন অথবা ম্যাপে ট্যাপ করে পিন বসান।',
              'Location request timed out. Please retry or tap on the map.'
            )
          );
        } else {
          setError(
            t(
              lang,
              'বর্তমান লোকেশন পাওয়া যায়নি। ম্যাপে ট্যাপ করে পিন বসাতে পারেন অথবা হাতে ঠিকানা লিখুন।',
              'Could not determine your current location. You can tap the map or enter the address manually.'
            )
          );
        }
        setMapOpen(true);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const hasPin = Boolean(value?.latitude && value?.longitude);
  const pinPosition = hasPin
    ? { lat: value!.latitude!, lng: value!.longitude! }
    : center;

  return (
    <div className="rounded-xl border border-[#C6E3D7] bg-[#EEF7F3] overflow-hidden">
      <div className="p-3.5 sm:p-4 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <MapPin className="w-5 h-5 text-[#0B6E52] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#064030]">
                {t(lang, 'লাইভ লোকেশন শেয়ার করুন (ঐচ্ছিক)', 'Share Live Location (Optional)')}
              </p>
              <p className="text-xs text-[#4C635A] mt-0.5">
                {t(
                  lang,
                  'এক ক্লিকে আপনার বর্তমান GPS পিন যুক্ত করলে ঠিকানা অটোমেটিক পূরণ হবে এবং ডেলিভারি ম্যান সহজে পৌঁছে যাবে।',
                  'Tap once to auto-fill your address and send your exact delivery pin to the rider.'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={locating}
              onClick={handleUseLiveLocation}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942] active:scale-[0.98] transition-all disabled:opacity-60 whitespace-nowrap"
            >
              {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5" />}
              {locating
                ? t(lang, 'খুঁজছি...', 'Locating...')
                : t(lang, 'আমার লাইভ লোকেশন নিন', 'Use Live Location')}
            </button>

            {MAPS_API_KEY && !mapOpen && (
              <button
                type="button"
                onClick={() => setMapOpen(true)}
                className="px-3 py-2 text-xs font-semibold text-[#064030] bg-white border border-[#C6E3D7] rounded-lg hover:bg-[#F7F9F8] whitespace-nowrap"
              >
                {t(lang, 'ম্যাপ খুলুন', 'Open Map')}
              </button>
            )}
          </div>
        </div>

        {error && (
          <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        {hasPin && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#C6E3D7] rounded-lg px-3 py-2 text-xs">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-[#064030] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#0B6E52] shrink-0" />
                <span>
                  {resolving
                    ? t(lang, 'ঠিকানা বের করা হচ্ছে...', 'Finding address...')
                    : t(lang, 'লাইভ লোকেশন সংযুক্ত হয়েছে', 'Live location attached')}
                </span>
              </p>
              {value?.formattedLocation && (
                <p className="text-[#4C635A] mt-0.5 truncate">{value.formattedLocation}</p>
              )}
              <p className="font-mono text-[11px] text-[#6E857C] mt-0.5 tabular-nums">
                {value!.latitude!.toFixed(5)}, {value!.longitude!.toFixed(5)}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {value?.mapsUrl && (
                <a
                  href={value.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-[#0B6E52] bg-[#EEF7F3] rounded-md hover:bg-[#DCF2E9]"
                >
                  <ExternalLink className="w-3 h-3" />
                  {t(lang, 'ম্যাপে দেখুন', 'View Map')}
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  lastKeyRef.current = '';
                  onClear();
                }}
                aria-label={t(lang, 'লোকেশন মুছুন', 'Clear location')}
                className="p-1.5 text-[#6E857C] hover:text-[#B91C1C] rounded-md"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {mapOpen && MAPS_API_KEY && (
        <div className="bg-white border-t border-[#C6E3D7]">
          <p className="px-3.5 py-2 text-[11px] font-medium text-[#4C635A] bg-[#F7F9F8] border-b border-[#EDF2F0]">
            {t(
              lang,
              'সঠিক বাড়ির গেটে পিন বসাতে ম্যাপে ট্যাপ করুন অথবা লাল পিনটি টেনে সরান।',
              'Tap anywhere on the map or drag the pin to fine-tune your exact delivery spot.'
            )}
          </p>
          {/* Explicit height required to avoid 0x0 map collapse */}
          <div className="w-full h-[250px] relative">
            <APIProvider apiKey={MAPS_API_KEY} language={lang} region="BD">
              <GoogleMap
                defaultCenter={pinPosition}
                center={center}
                onCenterChanged={(ev) => {
                  if (ev?.detail?.center) {
                    setCenter(ev.detail.center);
                  }
                }}
                defaultZoom={hasPin ? 16 : 12}
                mapId="DEMO_MAP_ID"
                gestureHandling="greedy"
                disableDefaultUI={false}
                streetViewControl={false}
                mapTypeControl={false}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                onClick={(ev) => {
                  const ll = ev.detail?.latLng;
                  if (ll) {
                    setCenter({ lat: ll.lat, lng: ll.lng });
                    void resolveCoordinates(ll.lat, ll.lng);
                  }
                }}
                style={{ width: '100%', height: '100%' }}
              >
                {hasPin && (
                  <AdvancedMarker
                    position={pinPosition}
                    draggable
                    onDragEnd={(ev) => {
                      const pos = ev.latLng;
                      if (!pos) return;
                      const nextLat = typeof pos.lat === 'function' ? pos.lat() : pos.lat;
                      const nextLng = typeof pos.lng === 'function' ? pos.lng() : pos.lng;
                      setCenter({ lat: nextLat, lng: nextLng });
                      void resolveCoordinates(nextLat, nextLng);
                    }}
                  >
                    <Pin background="#0B6E52" glyphColor="#FFFFFF" borderColor="#064030" />
                  </AdvancedMarker>
                )}
              </GoogleMap>
              <MapStatusGuard lang={lang} />
            </APIProvider>
          </div>
        </div>
      )}
    </div>
  );
}
