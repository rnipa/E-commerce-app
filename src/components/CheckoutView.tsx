import { useState } from 'react';
import { CheckCircle2, ArrowLeft } from 'lucide-react';
import type { User } from 'firebase/auth';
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

interface CheckoutViewProps {
  lang: Language;
  user: User | null;
  settings: BusinessSettings;
  cart: CartItem[];
  zones: DeliveryZone[];
  appliedCoupon: Coupon | null;
  integrations: IntegrationState[];
  onSignIn: () => void;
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
  onOrderCreated,
  onBackToShop,
}: CheckoutViewProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [customerName, setCustomerName] = useState(user?.displayName || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');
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
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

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
    if (!user) {
      setError(t(lang, 'অর্ডার সম্পন্ন করতে অনুগ্রহ করে প্রথমে Google দিয়ে সাইন ইন করুন।', 'Please sign in with Google to place your order.'));
      return;
    }
    if (!customerName.trim() || customerPhone.trim().length < 6) {
      setError(t(lang, 'সঠিক নাম ও মোবাইল নম্বর দিন।', 'Please enter a valid name and mobile number.'));
      return;
    }
    if (deliveryMethod !== 'store_pickup' && !fullAddress.trim()) {
      setError(t(lang, 'ডেলিভারির সম্পূর্ণ ঠিকানা দিন।', 'Please enter the full delivery address.'));
      return;
    }
    if (paymentMethod === 'gateway' && !gatewayConfigured) {
      setError(t(lang, 'অনলাইন পেমেন্ট গেটওয়ে বর্তমানে সংযুক্ত নয়। ক্যাশ অন ডেলিভারি বা স্টোর পিকআপ নির্বাচন করুন।', 'Online payment gateway is not connected. Please choose Cash on Delivery or Store Pickup.'));
      return;
    }

    setSubmitting(true);
    try {
      const id = `ord-${Date.now()}`;
      const orderNumber = `RP-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
      const order: Order = {
        id,
        orderNumber,
        customerUid: user.uid,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || user.email || '',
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
                phone: customerPhone.trim(),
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
        createdAt: new Date().toISOString(),
      };
      await createOrderDoc(order);
      setConfirmedOrder(order);
      setStep(6);
      onOrderCreated(order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to place order.');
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
          {!user && (
            <div className="p-4 bg-[#EBF5F1] rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-[#13221D]">
                {t(lang, 'অর্ডার সংরক্ষণ ও ট্র্যাক করতে Google দিয়ে সাইন ইন করুন।', 'Sign in with Google to place and track your order.')}
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0B6B4F] rounded-lg whitespace-nowrap shrink-0"
              >
                {t(lang, 'সাইন ইন করুন', 'Sign in')}
              </button>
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
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#DCE5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B6B4F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4F635B] mb-1">{t(lang, 'মোবাইল নম্বর *', 'Mobile Number *')}</label>
                  <input
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3 py-2 text-sm border border-[#DCE5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B6B4F]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4F635B] mb-1">{t(lang, 'ইমেইল (ঐচ্ছিক)', 'Email (optional)')}</label>
                <input
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#DCE5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B6B4F]"
                />
              </div>
              <button type="button" onClick={() => setStep(2)} className="px-5 py-2.5 text-sm font-medium text-white bg-[#0B6B4F] rounded-lg">
                {t(lang, 'পরবর্তী ধাপ', 'Next Step')}
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">{t(lang, 'ডেলিভারি ঠিকানা', 'Delivery Address')}</h2>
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
