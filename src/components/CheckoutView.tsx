import { useEffect, useState } from 'react';
import { CheckCircle2, ArrowLeft, ChevronDown, ChevronUp, ExternalLink, MapPin, UserCheck } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  bengaliToAsciiDigits,
  continueAsGuest,
  detectAuthMethod,
  formatAuthError,
  getFriendlyUserInfo,
  normalizeBdPhone,
} from '../lib/customerAuth';
import { BANGLADESH_DIVISIONS, formatBDT, formatDateDhaka, t } from '../lib/i18n';
import { createOrderDoc } from '../lib/firestoreStore';
import type {
  BusinessSettings,
  CartItem,
  Coupon,
  DeliveryMethod,
  DeliveryZone,
  IntegrationState,
  Language,
  Order,
  PaymentMethod,
} from '../lib/types';
import { CustomerAuthPanel } from './CustomerAuthPanel';
import { LiveLocationPicker, type LiveLocationResult } from './LiveLocationPicker';

interface CheckoutViewProps {
  lang: Language;
  user: User | null;
  settings: BusinessSettings;
  cart: CartItem[];
  zones: DeliveryZone[];
  appliedCoupon: Coupon | null;
  integrations: IntegrationState[];
  onSignIn: () => Promise<void> | void;
  onAuthChanged?: () => void;
  onOrderCreated: (order: Order) => void;
  onBackToShop: () => void;
}

export function CheckoutView({
  lang,
  user,
  settings,
  cart,
  zones,
  appliedCoupon,
  integrations,
  onSignIn,
  onAuthChanged,
  onOrderCreated,
  onBackToShop,
}: CheckoutViewProps) {
  const userInfo = getFriendlyUserInfo(user);
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [customerName, setCustomerName] = useState(userInfo.name);
  const [customerPhone, setCustomerPhone] = useState(userInfo.phone);
  const [customerEmail, setCustomerEmail] = useState(userInfo.email);
  const [division, setDivision] = useState('Dhaka');
  const [district, setDistrict] = useState('Dhaka');
  const [upazila, setUpazila] = useState('Dhanmondi');
  const [area, setArea] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [rxNote, setRxNote] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('home_delivery');
  const [selectedZoneId, setSelectedZoneId] = useState(zones[0]?.id || 'zone-local');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(settings.codEnabled ? 'cod' : 'store_pickup');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [stepError, setStepError] = useState('');
  const [showAuthPanel, setShowAuthPanel] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [guestUpgraded, setGuestUpgraded] = useState(false);
  const [liveLocation, setLiveLocation] = useState<{
    latitude: number;
    longitude: number;
    mapsUrl: string;
    formattedLocation: string;
  } | null>(null);

  const handleLiveLocationSelect = (res: LiveLocationResult) => {
    setLiveLocation({
      latitude: res.latitude,
      longitude: res.longitude,
      mapsUrl: res.mapsUrl,
      formattedLocation: res.formattedAddress,
    });
    if (res.division) {
      const divMatch = Object.keys(BANGLADESH_DIVISIONS).find(
        (d) => d.toLowerCase() === res.division.toLowerCase() || res.division.toLowerCase().includes(d.toLowerCase())
      );
      if (divMatch) {
        setDivision(divMatch);
        const distList = BANGLADESH_DIVISIONS[divMatch] || [];
        const distMatch = distList.find(
          (d) => d.toLowerCase() === res.district.toLowerCase() || res.district.toLowerCase().includes(d.toLowerCase())
        );
        if (distMatch) setDistrict(distMatch);
      }
    }
    if (res.upazila) setUpazila(res.upazila);
    if (res.area) setArea(res.area);
    if (res.formattedAddress) setFullAddress(res.formattedAddress);
  };

  // Sync user profile fields cleanly when user signs in mid-checkout
  useEffect(() => {
    const info = getFriendlyUserInfo(user);
    if (info.name && !customerName) setCustomerName(info.name);
    if (info.phone && !customerPhone) setCustomerPhone(info.phone);
    if (info.email && !customerEmail) setCustomerEmail(info.email);
    if (user && !user.isAnonymous) setShowAuthPanel(false);
  }, [user]);

  const hasRxItems = cart.some((c) => c.product.rxRequired);
  const gatewayConfigured = integrations.some((i) => i.category === 'payment' && i.configured);

  const subtotal = cart.reduce((sum, item) => {
    const unit = item.product.discountPrice && item.product.discountPrice < item.product.sellingPrice
      ? item.product.discountPrice
      : item.product.sellingPrice;
    return sum + unit * item.qty;
  }, 0);

  let couponDiscount = 0;
  if (appliedCoupon && subtotal >= appliedCoupon.minOrder) {
    if (appliedCoupon.type === 'percent') {
      couponDiscount = Math.min((subtotal * appliedCoupon.value) / 100, appliedCoupon.maxDiscount || Infinity);
    } else if (appliedCoupon.type === 'fixed') {
      couponDiscount = Math.min(appliedCoupon.value, subtotal);
    }
  }

  const activeZone = zones.find((z) => z.id === selectedZoneId) || zones[0];
  let deliveryCharge = 0;
  if (deliveryMethod !== 'store_pickup' && activeZone) {
    const freeByThreshold = activeZone.freeDeliveryThreshold > 0 && subtotal >= activeZone.freeDeliveryThreshold;
    const freeByCoupon = appliedCoupon?.type === 'free_delivery';
    deliveryCharge = freeByThreshold || freeByCoupon ? 0 : activeZone.charge;
  }

  const grandTotal = Math.max(0, subtotal - couponDiscount + deliveryCharge);

  const handlePlaceOrder = async () => {
    setError('');
    const cleanPhone = normalizeBdPhone(customerPhone) || bengaliToAsciiDigits(customerPhone).trim();
    if (!customerName.trim() || cleanPhone.length < 6) {
      setError(t(lang, 'সঠিক নাম ও মোবাইল নম্বর দিন।', 'Please enter a valid name and mobile number.'));
      setStep(1);
      return;
    }
    if (deliveryMethod !== 'store_pickup' && !fullAddress.trim()) {
      setError(t(lang, 'ডেলিভারির সম্পূর্ণ ঠিকানা দিন।', 'Please enter the full delivery address.'));
      setStep(2);
      return;
    }
    if (paymentMethod === 'gateway' && !gatewayConfigured) {
      setError(t(lang, 'অনলাইন পেমেন্ট গেটওয়ে বর্তমানে সংযুক্ত নয়। ক্যাশ অন ডেলিভারি বা স্টোর পিকআপ নির্বাচন করুন।', 'Online payment gateway is not connected. Please choose Cash on Delivery or Store Pickup.'));
      return;
    }

    setSubmitting(true);
    try {
      // If customer has not signed in, automatically start a Guest session so ordering is effortless!
      const activeUser = user || (await continueAsGuest());
      const authMethod = detectAuthMethod(activeUser) || 'guest';
      const isGuest = authMethod === 'guest';
      const safeEmail = getFriendlyUserInfo(activeUser).email;

      const id = `ord-${Date.now()}`;
      const orderNumber = `RP-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
      const order: Order = {
        id,
        orderNumber,
        customerUid: activeUser.uid,
        customerName: customerName.trim(),
        customerPhone: cleanPhone,
        customerEmail: customerEmail.trim() || safeEmail || '',
        channel: 'web',
        status: 'Pending',
        deliveryMethod,
        deliveryZoneId: deliveryMethod === 'store_pickup' ? 'zone-pickup' : activeZone?.id,
        deliveryAddress:
          deliveryMethod === 'store_pickup'
            ? undefined
            : {
                division,
                district,
                upazila,
                area: area.trim(),
                fullAddress: fullAddress.trim(),
                landmark: landmark.trim(),
                phone: cleanPhone,
                ...(liveLocation
                  ? {
                      latitude: liveLocation.latitude,
                      longitude: liveLocation.longitude,
                      mapsUrl: liveLocation.mapsUrl,
                      ...(liveLocation.formattedLocation
                        ? { formattedLocation: liveLocation.formattedLocation }
                        : {}),
                    }
                  : {}),
              },
        paymentMethod,
        paymentStatus: 'pending',
        items: cart.map((item) => {
          const unit = item.product.discountPrice && item.product.discountPrice < item.product.sellingPrice
            ? item.product.discountPrice
            : item.product.sellingPrice;
          return {
            productId: item.product.id,
            name: item.product.name,
            bnName: item.product.bnName,
            qty: item.qty,
            unitPrice: unit,
            lineTotal: unit * item.qty,
            rxRequired: item.product.rxRequired,
          };
        }),
        subtotal,
        couponCode: appliedCoupon?.code || '',
        couponDiscount,
        deliveryCharge,
        grandTotal,
        rxNote: rxNote.trim(),
        isGuest,
        authMethod,
        createdAt: new Date().toISOString(),
      };
      await createOrderDoc(order);
      if (isGuest) {
        try {
          const raw = localStorage.getItem('rp_guest_orders_v1');
          const prev = raw ? (JSON.parse(raw) as string[]) : [];
          const next = [order.orderNumber, ...prev.filter((x) => x !== order.orderNumber)].slice(0, 10);
          localStorage.setItem('rp_guest_orders_v1', JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
      }
      setConfirmedOrder(order);
      setStep(6);
      onAuthChanged?.();
      onOrderCreated(order);
    } catch (err) {
      const code = (err as { code?: string } | null)?.code || '';
      if (code.startsWith('auth/')) {
        setError(formatAuthError(err, lang));
      } else {
        setError(err instanceof Error ? err.message : 'Failed to place order.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (step === 6 && confirmedOrder) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-white border border-[#DCE5E1] rounded-xl p-8 text-center">
          <CheckCircle2 className="w-12 h-12 text-[#0B6B4F] mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-[#13221D]">
            {t(lang, 'আপনার অর্ডার সফলভাবে গ্রহণ করা হয়েছে', 'Order Confirmed')}
          </h1>
          <p className="mt-2 text-sm text-[#4F635B]">
            {t(lang, 'অর্ডার নম্বর:', 'Order Number:')}{' '}
            <span className="font-mono font-semibold text-[#13221D]">{confirmedOrder.orderNumber}</span> ·{' '}
            {formatDateDhaka(confirmedOrder.createdAt)}
          </p>

          <div className="mt-6 text-left border-t border-b border-[#EDF2F0] py-4 space-y-2 text-sm tabular-nums">
            {confirmedOrder.items.map((it) => (
              <div key={it.productId} className="flex justify-between">
                <span>
                  {lang === 'bn' ? it.bnName || it.name : it.name} × {it.qty}
                </span>
                <span>{formatBDT(it.lineTotal)}</span>
              </div>
            ))}
            <div className="flex justify-between pt-2 border-t border-[#EDF2F0] font-semibold text-[#13221D]">
              <span>{t(lang, 'সর্বমোট', 'Grand Total')}</span>
              <span>{formatBDT(confirmedOrder.grandTotal)}</span>
            </div>
          </div>

          <p className="mt-4 text-xs text-[#4F635B]">
            {t(
              lang,
              'পেমেন্ট স্ট্যাটাস: পেন্ডিং (ক্যাশ অন ডেলিভারি / স্টোর পিকআপ / যাচাইয়ের অপেক্ষায়)।',
              'Payment Status: Pending (Cash on Delivery / Store Pickup / awaiting server verification).'
            )}
          </p>

          {confirmedOrder.deliveryAddress?.mapsUrl && (
            <div className="mt-4">
              <a
                href={confirmedOrder.deliveryAddress.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#064030] bg-[#EEF7F3] border border-[#C6E3D7] rounded-lg hover:bg-[#DCF2E9]"
              >
                <MapPin className="w-3.5 h-3.5" />
                {t(lang, 'সংরক্ষিত লাইভ লোকেশন দেখুন', 'View Attached Live Location')}
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}

          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={onBackToShop}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#0B6B4F] rounded-lg hover:bg-[#08543E]"
            >
              {t(lang, 'দোকানে ফিরে যান', 'Return to Shop')}
            </button>
          </div>
        </div>

        {/* Optional one-step account creation for guest shoppers so they keep their order history */}
        {confirmedOrder.isGuest && !guestUpgraded && (
          <div className="mt-6">
            <CustomerAuthPanel
              lang={lang}
              upgradeMode
              initialName={confirmedOrder.customerName}
              initialPhone={confirmedOrder.customerPhone}
              initialEmail={confirmedOrder.customerEmail}
              supportPhone={settings.phone}
              onSuccess={() => {
                setGuestUpgraded(true);
                onAuthChanged?.();
              }}
            />
          </div>
        )}

        {guestUpgraded && (
          <div className="mt-6 p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-center text-sm font-semibold text-[#047857]">
            {t(
              lang,
              'আপনার অ্যাকাউন্ট তৈরি হয়েছে! এই অর্ডারসহ সব অর্ডার এখন "অ্যাকাউন্ট" পেজে সংরক্ষিত থাকবে।',
              'Account saved! This order and future orders are now linked to your account.'
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 md:px-6 py-8">
      <button
        type="button"
        onClick={onBackToShop}
        className="inline-flex items-center gap-1.5 text-sm text-[#4F635B] hover:text-[#13221D] mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        {t(lang, 'কেনাকাটায় ফিরে যান', 'Back to Shop')}
      </button>

      <div className="flex items-center gap-2 text-xs text-[#4F635B] mb-6 flex-wrap">
        {[
          { n: 1, label: t(lang, '১. তথ্য', '1. Info') },
          { n: 2, label: t(lang, '২. ঠিকানা', '2. Address') },
          { n: 3, label: t(lang, '৩. ডেলিভারি', '3. Delivery') },
          { n: 4, label: t(lang, '৪. পেমেন্ট', '4. Payment') },
          { n: 5, label: t(lang, '৫. পর্যালোচনা', '5. Review') },
        ].map((s) => (
          <button
            key={s.n}
            type="button"
            onClick={() => setStep(s.n as 1 | 2 | 3 | 4 | 5)}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap ${
              step === s.n ? 'bg-[#0B6B4F] text-white' : 'bg-white border border-[#DCE5E1] text-[#4F635B]'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2 bg-white border border-[#DCE5E1] rounded-xl p-6 space-y-5">
          {(!user || user.isAnonymous) && (
            <div className="border border-[#C6E3D7] bg-[#EEF7F3] rounded-xl overflow-hidden">
              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <UserCheck className="w-5 h-5 text-[#0B6E52] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-[#064030]">
                      {user?.isAnonymous
                        ? t(lang, 'গেস্ট হিসেবে অর্ডার করছেন', 'Ordering as Guest')
                        : t(lang, 'অ্যাকাউন্ট ছাড়াই সরাসরি অর্ডার করতে পারেন!', 'Order Directly as Guest — No Account Needed!')}
                    </p>
                    <p className="text-xs text-[#4C635A] mt-0.5">
                      {t(
                        lang,
                        'নিচে শুধু নাম, মোবাইল নম্বর ও ঠিকানা লিখে অর্ডার করুন। আগে অ্যাকাউন্ট থাকলে ডানপাশে ক্লিক করে লগইন করুন।',
                        'Simply enter your name, phone, and address below. Already have an account? Log in with Phone, Email, or Google.'
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAuthPanel((v) => !v)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#064030] bg-white border border-[#C6E3D7] rounded-lg hover:bg-[#F7F9F8] whitespace-nowrap shrink-0"
                >
                  {showAuthPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {t(lang, 'লগইন / অ্যাকাউন্ট', 'Log in / Sign up')}
                </button>
              </div>
              {showAuthPanel && (
                <div className="p-4 bg-white border-t border-[#C6E3D7]">
                  <CustomerAuthPanel
                    lang={lang}
                    compact
                    supportPhone={settings.phone}
                    initialName={customerName}
                    initialPhone={customerPhone}
                    initialEmail={customerEmail}
                    onGoogleSignIn={onSignIn}
                    onSuccess={() => {
                      setShowAuthPanel(false);
                      onAuthChanged?.();
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">{t(lang, 'গ্রাহকের তথ্য', 'Customer Information')}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#4F635B] mb-1">{t(lang, 'পূর্ণ নাম *', 'Full Name *')}</label>
                  <input
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      setStepError('');
                    }}
                    placeholder={t(lang, 'যেমন: মো. রহিম', 'e.g., Md. Rahim')}
                    className="w-full px-3 py-2.5 text-sm border border-[#DCE5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B6B4F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4F635B] mb-1">{t(lang, 'মোবাইল নম্বর *', 'Mobile Number *')}</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={customerPhone}
                    onChange={(e) => {
                      setCustomerPhone(bengaliToAsciiDigits(e.target.value));
                      setStepError('');
                    }}
                    placeholder="017XXXXXXXX"
                    className="w-full px-3 py-2.5 text-sm border border-[#DCE5E1] rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#0B6B4F]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4F635B] mb-1">{t(lang, 'ইমেইল (ঐচ্ছিক)', 'Email (optional)')}</label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-[#DCE5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B6B4F]"
                />
              </div>
              {stepError && <p className="text-xs text-[#B91C1C] font-medium">{stepError}</p>}
              <button
                type="button"
                onClick={() => {
                  const clean = normalizeBdPhone(customerPhone) || bengaliToAsciiDigits(customerPhone).trim();
                  if (!customerName.trim() || clean.length < 6) {
                    setStepError(t(lang, 'পরবর্তী ধাপে যেতে সঠিক নাম ও মোবাইল নম্বর দিন।', 'Enter a valid name and mobile number to continue.'));
                    return;
                  }
                  setStepError('');
                  setStep(2);
                }}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#0B6B4F] rounded-lg"
              >
                {t(lang, 'পরবর্তী ধাপ', 'Next Step')}
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">{t(lang, 'ডেলিভারি ঠিকানা', 'Delivery Address')}</h2>
              <LiveLocationPicker
                lang={lang}
                value={liveLocation}
                onSelect={handleLiveLocationSelect}
                onClear={() => setLiveLocation(null)}
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#4F635B] mb-1">{t(lang, 'বিভাগ', 'Division')}</label>
                  <select
                    value={division}
                    onChange={(e) => {
                      const nextDiv = e.target.value;
                      setDivision(nextDiv);
                      setDistrict(BANGLADESH_DIVISIONS[nextDiv]?.[0] || nextDiv);
                    }}
                    className="w-full px-3 py-2 text-sm border border-[#DCE5E1] rounded-lg bg-white"
                  >
                    {Object.keys(BANGLADESH_DIVISIONS).map((div) => (
                      <option key={div} value={div}>{div}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4F635B] mb-1">{t(lang, 'জেলা', 'District')}</label>
                  <select
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#DCE5E1] rounded-lg bg-white"
                  >
                    {(BANGLADESH_DIVISIONS[division] || []).map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4F635B] mb-1">{t(lang, 'উপজেলা / থানা', 'Upazila / Thana')}</label>
                  <input
                    value={upazila}
                    onChange={(e) => setUpazila(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#DCE5E1] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#4F635B] mb-1">{t(lang, 'এলাকা', 'Area')}</label>
                  <input value={area} onChange={(e) => setArea(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#DCE5E1] rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4F635B] mb-1">{t(lang, 'ল্যান্ডমার্ক', 'Landmark')}</label>
                  <input value={landmark} onChange={(e) => setLandmark(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#DCE5E1] rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4F635B] mb-1">{t(lang, 'সম্পূর্ণ ঠিকানা *', 'Full Address *')}</label>
                <textarea
                  rows={2}
                  value={fullAddress}
                  onChange={(e) => setFullAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#DCE5E1] rounded-lg"
                />
              </div>
              {hasRxItems && (
                <div>
                  <label className="block text-xs font-medium text-[#9A5B00] mb-1">
                    {t(lang, 'প্রেসক্রিপশন নোট (বাধ্যতামূলক পর্যালোচনার জন্য)', 'Prescription Reference Note (Required for Rx items)')}
                  </label>
                  <input
                    value={rxNote}
                    onChange={(e) => setRxNote(e.target.value)}
                    placeholder={t(lang, 'ডাক্তারের নাম বা প্রেসক্রিপশন নোট লিখুন', 'Doctor name or verification note')}
                    className="w-full px-3 py-2 text-sm border border-[#DCE5E1] rounded-lg"
                  />
                </div>
              )}
              <button type="button" onClick={() => setStep(3)} className="px-5 py-2.5 text-sm font-medium text-white bg-[#0B6B4F] rounded-lg">
                {t(lang, 'পরবর্তী ধাপ', 'Next Step')}
              </button>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">{t(lang, 'ডেলিভারি পদ্ধতি', 'Delivery Method')}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setDeliveryMethod('home_delivery')}
                  className={`p-4 text-left border rounded-xl ${deliveryMethod === 'home_delivery' ? 'border-[#0B6B4F] bg-[#EBF5F1]' : 'border-[#DCE5E1]'}`}
                >
                  <p className="font-semibold text-sm">{t(lang, 'হোম ডেলিভারি', 'Home Delivery')}</p>
                  <p className="text-xs text-[#4F635B] mt-1">{t(lang, 'আপনার ঠিকানায় পৌঁছে দেওয়া হবে', 'Delivered to your doorstep')}</p>
                </button>
                {settings.storePickupEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeliveryMethod('store_pickup');
                      setPaymentMethod('store_pickup');
                    }}
                    className={`p-4 text-left border rounded-xl ${deliveryMethod === 'store_pickup' ? 'border-[#0B6B4F] bg-[#EBF5F1]' : 'border-[#DCE5E1]'}`}
                  >
                    <p className="font-semibold text-sm">{t(lang, 'স্টোর পিকআপ (ফ্রি)', 'Store Pickup (Free)')}</p>
                    <p className="text-xs text-[#4F635B] mt-1">{settings.storePickupSchedule}</p>
                  </button>
                )}
              </div>

              {deliveryMethod === 'home_delivery' && (
                <div className="space-y-2 pt-2">
                  <label className="block text-xs font-medium text-[#4F635B]">{t(lang, 'ডেলিভারি জোন নির্বাচন করুন', 'Select Delivery Zone')}</label>
                  {zones.filter((z) => z.id !== 'zone-pickup' && z.active).map((z) => (
                    <label key={z.id} className="flex items-center justify-between p-3 border border-[#DCE5E1] rounded-lg cursor-pointer hover:bg-[#F7F9F8]">
                      <div className="flex items-center gap-2.5">
                        <input
                          type="radio"
                          checked={selectedZoneId === z.id}
                          onChange={() => setSelectedZoneId(z.id)}
                        />
                        <div>
                          <p className="text-sm font-medium">{lang === 'bn' ? z.bnName : z.name}</p>
                          <p className="text-xs text-[#72857E]">{z.estimatedTime}</p>
                        </div>
                      </div>
                      <span className="text-sm font-semibold tabular-nums">{formatBDT(z.charge)}</span>
                    </label>
                  ))}
                </div>
              )}

              <button type="button" onClick={() => setStep(4)} className="px-5 py-2.5 text-sm font-medium text-white bg-[#0B6B4F] rounded-lg">
                {t(lang, 'পরবর্তী ধাপ', 'Next Step')}
              </button>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">{t(lang, 'পেমেন্ট পদ্ধতি', 'Payment Method')}</h2>
              <div className="space-y-2.5">
                {settings.codEnabled && deliveryMethod !== 'store_pickup' && (
                  <label className="flex items-start gap-3 p-4 border border-[#DCE5E1] rounded-xl cursor-pointer">
                    <input type="radio" checked={paymentMethod === 'cod'} onChange={() => setPaymentMethod('cod')} className="mt-1" />
                    <div>
                      <p className="text-sm font-semibold">{t(lang, 'ক্যাশ অন ডেলিভারি (COD)', 'Cash on Delivery (COD)')}</p>
                      <p className="text-xs text-[#4F635B] mt-0.5">
                        {t(lang, 'পণ্য হাতে পেয়ে নগদ পরিশোধ করুন।', 'Pay in cash when your order arrives.')}
                      </p>
                    </div>
                  </label>
                )}

                {deliveryMethod === 'store_pickup' && (
                  <label className="flex items-start gap-3 p-4 border border-[#DCE5E1] rounded-xl cursor-pointer">
                    <input type="radio" checked={paymentMethod === 'store_pickup'} onChange={() => setPaymentMethod('store_pickup')} className="mt-1" />
                    <div>
                      <p className="text-sm font-semibold">{t(lang, 'কাউন্টারে পেমেন্ট (স্টোর পিকআপ)', 'Pay at Store Counter')}</p>
                      <p className="text-xs text-[#4F635B] mt-0.5">{settings.storePickupInstructions}</p>
                    </div>
                  </label>
                )}

                <label className={`flex items-start gap-3 p-4 border border-[#DCE5E1] rounded-xl ${gatewayConfigured ? 'cursor-pointer' : 'opacity-70'}`}>
                  <input
                    type="radio"
                    disabled={!gatewayConfigured}
                    checked={paymentMethod === 'gateway'}
                    onChange={() => setPaymentMethod('gateway')}
                    className="mt-1"
                  />
                  <div>
                    <p className="text-sm font-semibold">
                      {t(lang, 'অনলাইন পেমেন্ট গেটওয়ে (কার্ড / ব্যাংকিং)', 'Online Payment Gateway (SSLCOMMERZ / aamarPay / shurjoPay)')}
                    </p>
                    <p className="text-xs text-[#4F635B] mt-0.5">
                      {gatewayConfigured
                        ? t(lang, 'নিরাপদ সার্ভার-ভেরিফাইড গেটওয়ে চেকআউট।', 'Server-verified payment gateway checkout.')
                        : t(lang, 'বর্তমানে সংযুক্ত নয় — সার্ভারে মার্চেন্ট ক্রেডেনশিয়াল সেট না করা পর্যন্ত ক্যাশ অন ডেলিভারি ব্যবহার করুন।', 'Not Connected — Use Cash on Delivery or Store Pickup until merchant credentials are configured.')}
                    </p>
                  </div>
                </label>
              </div>

              <button type="button" onClick={() => setStep(5)} className="px-5 py-2.5 text-sm font-medium text-white bg-[#0B6B4F] rounded-lg">
                {t(lang, 'অর্ডার পর্যালোচনা', 'Review Order')}
              </button>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">{t(lang, 'অর্ডার পর্যালোচনা ও নিশ্চিতকরণ', 'Order Review & Confirm')}</h2>
              <div className="text-sm text-[#4F635B] space-y-1">
                <p><strong className="text-[#13221D]">{t(lang, 'গ্রাহক:', 'Customer:')}</strong> {customerName} ({customerPhone})</p>
                <p>
                  <strong className="text-[#13221D]">{t(lang, 'ডেলিভারি:', 'Delivery:')}</strong>{' '}
                  {deliveryMethod === 'store_pickup' ? settings.storePickupAddress : `${fullAddress}, ${upazila}, ${district}, ${division}`}
                </p>
                {deliveryMethod !== 'store_pickup' && liveLocation && (
                  <p className="flex items-center gap-2 text-xs text-[#064030] bg-[#EEF7F3] px-2.5 py-1.5 rounded-lg w-fit">
                    <MapPin className="w-3.5 h-3.5 text-[#0B6E52]" />
                    <span>{t(lang, 'লাইভ GPS পিন সংযুক্ত', 'Live GPS Pin Attached')}</span>
                    <a
                      href={liveLocation.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 underline font-semibold text-[#0B6E52]"
                    >
                      {t(lang, 'ম্যাপ', 'Map')}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </p>
                )}
                <p><strong className="text-[#13221D]">{t(lang, 'পেমেন্ট:', 'Payment:')}</strong> {paymentMethod.toUpperCase()}</p>
              </div>
              {error && <p className="text-sm text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-3">{error}</p>}
              <button
                type="button"
                disabled={submitting || cart.length === 0}
                onClick={handlePlaceOrder}
                className="w-full py-3 text-sm font-semibold text-white bg-[#0B6B4F] rounded-lg hover:bg-[#08543E] disabled:opacity-50"
              >
                {submitting ? t(lang, 'প্রসেস হচ্ছে...', 'Placing Order...') : t(lang, 'অর্ডার নিশ্চিত করুন', 'Confirm Order')}
              </button>
            </div>
          )}
        </div>

        <div className="bg-white border border-[#DCE5E1] rounded-xl p-6 space-y-4 tabular-nums">
          <h3 className="font-semibold text-[#13221D]">{t(lang, 'অর্ডার সারসংক্ষেপ', 'Order Summary')}</h3>
          <div className="divide-y divide-[#EDF2F0] text-sm">
            {cart.map((it) => {
              const unit = it.product.discountPrice && it.product.discountPrice < it.product.sellingPrice
                ? it.product.discountPrice
                : it.product.sellingPrice;
              return (
                <div key={it.product.id} className="py-2 flex justify-between gap-2">
                  <span className="truncate">{lang === 'bn' ? it.product.bnName : it.product.name} × {it.qty}</span>
                  <span className="shrink-0">{formatBDT(unit * it.qty)}</span>
                </div>
              );
            })}
          </div>
          <div className="space-y-1.5 pt-3 border-t border-[#DCE5E1] text-sm">
            <div className="flex justify-between text-[#4F635B]">
              <span>{t(lang, 'সাবটোটাল', 'Subtotal')}</span>
              <span>{formatBDT(subtotal)}</span>
            </div>
            {couponDiscount > 0 && (
              <div className="flex justify-between text-[#0B6B4F]">
                <span>{t(lang, 'ছাড়', 'Discount')}</span>
                <span>-{formatBDT(couponDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#4F635B]">
              <span>{t(lang, 'ডেলিভারি চার্জ', 'Delivery Charge')}</span>
              <span>{formatBDT(deliveryCharge)}</span>
            </div>
            <div className="flex justify-between font-bold text-base text-[#13221D] pt-2 border-t border-[#DCE5E1]">
              <span>{t(lang, 'সর্বমোট', 'Grand Total')}</span>
              <span>{formatBDT(grandTotal)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
