import { bengaliToAsciiDigits } from './customerAuth';
import { formatBDT } from './i18n';
import type {
  BusinessSettings,
  Coupon,
  DeliveryZone,
  Language,
  Order,
  Product,
  SupportQuickReply,
} from './types';

export interface BotContext {
  lang: Language;
  settings: BusinessSettings;
  products: Product[];
  zones: DeliveryZone[];
  coupons: Coupon[];
  customerOrders: Order[];
}

export interface BotSuggestion {
  label: string;
  action: 'query' | 'live_agent' | 'open_track' | 'open_offers';
  value?: string;
}

export interface BotReply {
  text: string;
  matchedProducts?: Product[];
  matchedOrder?: Order;
  suggestions?: BotSuggestion[];
  triggerLiveAgent?: boolean;
  intent:
    | 'greeting'
    | 'product'
    | 'order'
    | 'delivery'
    | 'address'
    | 'contact'
    | 'payment'
    | 'offers'
    | 'return'
    | 'rx'
    | 'live_agent'
    | 'fallback';
}

export const DEFAULT_CANNED_REPLIES: SupportQuickReply[] = [
  {
    labelBn: 'অর্ডার চেক করছি',
    textBn: 'ধন্যবাদ! আপনার অর্ডারটি আমরা এখনই চেক করে জানাচ্ছি। একটু অপেক্ষা করুন।',
  },
  {
    labelBn: 'স্টকে আছে',
    textBn: 'জ্বি, পণ্যটি আমাদের স্টকে আছে। আপনি চাইলে এখনই অর্ডার করতে পারেন।',
  },
  {
    labelBn: 'স্টকে নেই',
    textBn: 'দুঃখিত, পণ্যটি বর্তমানে স্টকে নেই। নতুন স্টক এলে আপনাকে জানিয়ে দেওয়া হবে।',
  },
  {
    labelBn: 'প্রেসক্রিপশন পাঠান',
    textBn: 'এই ওষুধটির জন্য প্রেসক্রিপশন প্রয়োজন। অনুগ্রহ করে অর্ডারের সময় আপনার প্রেসক্রিপশন নোট বা ছবি সংযুক্ত করুন।',
  },
  {
    labelBn: 'ডেলিভারি চলছে',
    textBn: 'আপনার অর্ডারটি ডেলিভারির জন্য প্রস্তুত/রওনা হয়েছে। কোনো প্রয়োজনে আমাদের ফোনে যোগাযোগ করতে পারেন।',
  },
  {
    labelBn: 'ধন্যবাদ',
    textBn: 'আমাদের সাথে যোগাযোগ করার জন্য ধন্যবাদ! আর কোনো সাহায্য লাগলে জানাবেন।',
  },
];

export function getWelcomeMessage(settings: BusinessSettings, lang: Language): string {
  const cfg = settings.supportConfig;
  if (lang === 'bn') {
    return (
      cfg?.welcomeMessageBn?.trim() ||
      `আসসালামু আলাইকুম! ${settings.businessNameBn || settings.businessName}-এ স্বাগতম। ওষুধের দাম/স্টক, ডেলিভারি চার্জ, ঠিকানা বা অর্ডার স্ট্যাটাস জানতে লিখুন — অথবা নিচের বাটনে চাপুন। সরাসরি কথা বলতে চাইলে "লাইভ এজেন্ট" নির্বাচন করুন।`
    );
  }
  return (
    cfg?.welcomeMessageEn?.trim() ||
    `Welcome to ${settings.businessName}! Ask about medicine price/stock, delivery charges, store hours, or order tracking — or tap "Live Agent" anytime to chat with our staff.`
  );
}

export function getStarterSuggestions(lang: Language): BotSuggestion[] {
  if (lang === 'bn') {
    return [
      { label: 'ওষুধের দাম ও স্টক', action: 'query', value: 'ওষুধের দাম জানতে চাই' },
      { label: 'ডেলিভারি চার্জ', action: 'query', value: 'ডেলিভারি চার্জ কত?' },
      { label: 'অর্ডার ট্র্যাক', action: 'query', value: 'আমার অর্ডারের অবস্থা কী?' },
      { label: 'ঠিকানা ও সময়', action: 'query', value: 'দোকানের ঠিকানা ও সময়' },
      { label: 'অফার ও কুপন', action: 'query', value: 'কোন কুপন বা অফার আছে?' },
      { label: 'লাইভ এজেন্ট', action: 'live_agent' },
    ];
  }
  return [
    { label: 'Medicine price & stock', action: 'query', value: 'Check medicine price' },
    { label: 'Delivery charge', action: 'query', value: 'Delivery charge?' },
    { label: 'Track order', action: 'query', value: 'Where is my order?' },
    { label: 'Address & hours', action: 'query', value: 'Store address and hours' },
    { label: 'Offers & coupons', action: 'query', value: 'Any active coupons?' },
    { label: 'Live Agent', action: 'live_agent' },
  ];
}

const STOP_WORDS = new Set([
  'দাম', 'কত', 'আছে', 'নাকি', 'স্টক', 'হবে', 'চাই', 'জানতে', 'ওষুধ', 'ওষুধের', 'বলেন', 'দেখি', 'একটু',
  'ভাই', 'আপা', 'স্যার', 'আমি', 'আমার', 'কোন', 'কি', 'কী', 'এবং', 'এর', 'টা', 'টি', 'পাতা', 'বক্স',
  'price', 'cost', 'stock', 'available', 'have', 'do', 'you', 'want', 'know', 'please', 'tell', 'me',
  'the', 'is', 'of', 'for', 'a', 'an', 'medicine', 'tablet', 'how', 'much', 'check', 'search', 'find',
  'in', 'need', 'buy', 'order', 'give',
]);

function normalizeQuery(raw: string): string {
  return bengaliToAsciiDigits(raw)
    .toLowerCase()
    .replace(/[?,।!;:()[\]{}'"`~@#$%^&*+=/\\|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function searchProducts(queryRaw: string, products: Product[]): Product[] {
  const cleaned = normalizeQuery(queryRaw);
  const tokens = cleaned
    .split(' ')
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  if (tokens.length === 0) return [];

  const online = products.filter((p) => p.onlineVisible);
  const scored = online
    .map((p) => {
      const hay = [
        p.name,
        p.bnName,
        p.generic,
        p.brand,
        p.category,
        p.strength,
        p.dosageForm,
        p.sku,
      ]
        .join(' ')
        .toLowerCase();

      let score = 0;
      const fullClean = tokens.join(' ');
      if (p.name.toLowerCase().includes(fullClean) || p.bnName.toLowerCase().includes(fullClean)) {
        score += 12;
      }
      if (p.generic.toLowerCase().includes(fullClean)) score += 9;
      for (const tok of tokens) {
        if (p.name.toLowerCase().startsWith(tok) || p.bnName.toLowerCase().startsWith(tok)) score += 6;
        else if (hay.includes(tok)) score += 3;
      }
      return { product: p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || Number(b.product.availableStock > 0) - Number(a.product.availableStock > 0));

  return scored.slice(0, 3).map((x) => x.product);
}

function findMatchingOrder(queryRaw: string, orders: Order[]): Order | undefined {
  const normalized = normalizeQuery(queryRaw).toUpperCase();
  const compact = normalized.replace(/\s+/g, '');
  const exact = orders.find((o) => {
    const num = o.orderNumber.toUpperCase();
    return compact.includes(num) || normalized.includes(num) || (num.length > 6 && compact.includes(num.slice(-6)));
  });
  return exact;
}

const ORDER_STATUS_BN: Record<string, string> = {
  Pending: 'অপেক্ষমান (Pending)',
  Accepted: 'গৃহীত (Accepted)',
  Preparing: 'প্রস্তুত হচ্ছে (Preparing)',
  'Ready for Pickup': 'পিকআপের জন্য প্রস্তুত',
  'Courier Booking Pending': 'কুরিয়ার বুকিং অপেক্ষমান',
  Booked: 'কুরিয়ারে বুক হয়েছে',
  'Picked Up': 'কুরিয়ার সংগ্রহ করেছে',
  'In Transit': 'পথে রয়েছে (In Transit)',
  'Out for Delivery': 'ডেলিভারির জন্য বের হয়েছে',
  Delivered: 'ডেলিভারি সম্পন্ন',
  'Delivery Failed': 'ডেলিভারি ব্যর্থ',
  Returned: 'রিটার্ন হয়েছে',
  Cancelled: 'বাতিল হয়েছে',
};

function hasAny(text: string, keywords: string[]): boolean {
  return keywords.some((kw) => text.includes(kw));
}

export function generateSupportBotReply(userInput: string, ctx: BotContext): BotReply {
  const { lang, settings, products, zones, coupons, customerOrders } = ctx;
  const q = normalizeQuery(userInput);
  const storeName = lang === 'bn' ? settings.businessNameBn || settings.businessName : settings.businessName;

  // 1. Live agent escalation request
  if (
    hasAny(q, [
      'লাইভ এজেন্ট', 'এজেন্ট', 'মানুষ', 'মালিক', 'অ্যাডমিন', 'এডমিন', 'ফার্মাসিস্ট', 'কথা বলতে চাই', 'সাহায্য লাগবে',
      'live agent', 'agent', 'human', 'real person', 'owner', 'admin', 'staff', 'talk to', 'support team',
    ])
  ) {
    return {
      intent: 'live_agent',
      triggerLiveAgent: true,
      text:
        lang === 'bn'
          ? 'অবশ্যই! আমাদের একজন ফার্মেসি এজেন্টের সাথে সরাসরি কথা বলতে নিচের ফর্মে আপনার নাম ও প্রয়োজনে ফোন নাম্বার দিয়ে "লাইভ এজেন্টকে জানান" বাটনে চাপুন।'
          : 'Of course! Please confirm your name (and optional phone number) below to connect directly with our pharmacy team.',
      suggestions: [],
    };
  }

  // 2. Specific order number lookup
  const exactOrder = findMatchingOrder(userInput, customerOrders);
  if (exactOrder) {
    const statusLabel = lang === 'bn' ? ORDER_STATUS_BN[exactOrder.status] || exactOrder.status : exactOrder.status;
    return {
      intent: 'order',
      matchedOrder: exactOrder,
      text:
        lang === 'bn'
          ? `অর্ডার #${exactOrder.orderNumber}-এর তথ্য:\n• অবস্থা: ${statusLabel}\n• মোট মূল্য: ${formatBDT(exactOrder.grandTotal)}\n• পেমেন্ট: ${exactOrder.paymentStatus === 'paid' ? 'পরিশোধিত' : 'বাকি / ক্যাশ অন ডেলিভারি'}${exactOrder.trackingId ? `\n• ট্র্যাকিং আইডি: ${exactOrder.trackingId}` : ''}`
          : `Order #${exactOrder.orderNumber}:\n• Status: ${statusLabel}\n• Total: ${formatBDT(exactOrder.grandTotal)}\n• Payment: ${exactOrder.paymentStatus}${exactOrder.trackingId ? `\n• Tracking ID: ${exactOrder.trackingId}` : ''}`,
      suggestions: [
        { label: lang === 'bn' ? 'অর্ডার ট্র্যাক পেজ খুলুন' : 'Open Track Page', action: 'open_track' },
        { label: lang === 'bn' ? 'লাইভ এজেন্ট' : 'Live Agent', action: 'live_agent' },
      ],
    };
  }

  // 3. Greeting
  if (
    /^(hi|hello|hey|salam|assalamu|assalam|hlw|হাই|হ্যালো|হেলো|সালাম|আসসালামু|নমস্কার|কেমন আছেন)(\s|$)/i.test(q) &&
    q.length <= 35
  ) {
    return {
      intent: 'greeting',
      text:
        lang === 'bn'
          ? `ওয়ালাইকুম আসসালাম / হ্যালো! ${storeName}-এ আপনাকে স্বাগতম। কোন ওষুধের দাম, স্টক, ডেলিভারি চার্জ বা অর্ডার সম্পর্কে জানতে চান?`
          : `Hello! Welcome to ${storeName}. How can I help you today? You can ask about medicines, prices, delivery, or your orders.`,
      suggestions: getStarterSuggestions(lang),
    };
  }

  // 4. Product search (check real website catalog BEFORE generic fallbacks!)
  const matchedProducts = searchProducts(userInput, products);
  const explicitlyAskingProduct = hasAny(q, [
    'দাম', 'স্টক', 'ওষুধ', 'পাওয়া', 'আছে', 'price', 'stock', 'available', 'tablet', 'syrup', 'capsule', 'mg', 'ml',
  ]);
  if (matchedProducts.length > 0) {
    const lines = matchedProducts.map((p) => {
      const displayName = lang === 'bn' && p.bnName ? `${p.bnName} (${p.name})` : p.name;
      const sellable = Math.max(0, p.availableStock - p.reservedStock);
      const price = p.discountPrice && p.discountPrice < p.sellingPrice ? p.discountPrice : p.sellingPrice;
      const stockTxt =
        lang === 'bn'
          ? sellable > 0
            ? `স্টকে আছে (${sellable})`
            : 'স্টক শেষ'
          : sellable > 0
            ? `In stock (${sellable})`
            : 'Out of stock';
      return `• ${displayName} — ${formatBDT(price)} · ${stockTxt}${p.rxRequired ? ' · Rx' : ''}`;
    });
    return {
      intent: 'product',
      matchedProducts,
      text:
        lang === 'bn'
          ? `আমাদের ওয়েবসাইট থেকে পাওয়া তথ্য:\n${lines.join('\n')}\n\nনিচের কার্ড থেকে সরাসরি কার্টে যোগ করতে পারেন।`
          : `Here is live info from our store:\n${lines.join('\n')}\n\nYou can add directly to cart from the cards below.`,
      suggestions: [
        { label: lang === 'bn' ? 'ডেলিভারি চার্জ' : 'Delivery charge', action: 'query', value: 'ডেলিভারি চার্জ কত?' },
        { label: lang === 'bn' ? 'লাইভ এজেন্ট' : 'Live Agent', action: 'live_agent' },
      ],
    };
  }

  // 5. Delivery charge / zones / timing
  if (hasAny(q, ['ডেলিভারি', 'চার্জ', 'কুরিয়ার', 'পৌঁছাবে', 'কত দিন', 'delivery', 'shipping', 'courier', 'charge', 'fee'])) {
    const activeZones = zones.filter((z) => z.active);
    if (activeZones.length > 0) {
      const zoneLines = activeZones.map((z) => {
        const zName = lang === 'bn' ? z.bnName || z.name : z.name;
        const freeNote =
          z.freeDeliveryThreshold > 0
            ? lang === 'bn'
              ? ` (${formatBDT(z.freeDeliveryThreshold)}+ অর্ডারে ফ্রি)`
              : ` (Free on ${formatBDT(z.freeDeliveryThreshold)}+)`
            : '';
        return `• ${zName}: ${formatBDT(z.charge)} · ${z.estimatedTime}${freeNote}`;
      });
      return {
        intent: 'delivery',
        text:
          lang === 'bn'
            ? `আমাদের বর্তমান ডেলিভারি চার্জ ও সময়:\n${zoneLines.join('\n')}`
            : `Our current delivery zones & charges:\n${zoneLines.join('\n')}`,
        suggestions: [
          { label: lang === 'bn' ? 'অফার ও কুপন' : 'Offers & coupons', action: 'query', value: 'কোন কুপন আছে?' },
          { label: lang === 'bn' ? 'লাইভ এজেন্ট' : 'Live Agent', action: 'live_agent' },
        ],
      };
    }
  }

  // 6. Store address / opening hours / pickup schedule
  if (hasAny(q, ['ঠিকানা', 'লোকেশন', 'কোথায়', 'খোলা', 'বন্ধ', 'সময়', 'দোকান', 'address', 'location', 'hour', 'open', 'close', 'schedule'])) {
    const addr = lang === 'bn' ? settings.addressBn || settings.address : settings.address;
    const hours =
      lang === 'bn'
        ? settings.supportConfig?.officeHoursBn?.trim() || settings.storePickupSchedule || 'প্রতিদিন সকাল ৯টা – রাত ১০টা'
        : settings.supportConfig?.officeHoursEn?.trim() || settings.storePickupSchedule || 'Daily 9:00 AM – 10:00 PM';
    return {
      intent: 'address',
      text:
        lang === 'bn'
          ? `${storeName}\n• ঠিকানা: ${addr}\n• খোলা থাকার সময়: ${hours}\n• ফোন: ${settings.phone}`
          : `${storeName}\n• Address: ${addr}\n• Hours: ${hours}\n• Phone: ${settings.phone}`,
      suggestions: [
        { label: lang === 'bn' ? 'ডেলিভারি চার্জ' : 'Delivery charge', action: 'query', value: 'ডেলিভারি চার্জ কত?' },
        { label: lang === 'bn' ? 'লাইভ এজেন্ট' : 'Live Agent', action: 'live_agent' },
      ],
    };
  }

  // 7. Contact / Phone / WhatsApp
  if (hasAny(q, ['ফোন', 'নাম্বার', 'নম্বর', 'কল', 'যোগাযোগ', 'whatsapp', 'হোয়াটসঅ্যাপ', 'phone', 'call', 'contact', 'number'])) {
    return {
      intent: 'contact',
      text:
        lang === 'bn'
          ? `যোগাযোগের তথ্য:\n• ফোন: ${settings.phone}${settings.whatsappNumber ? `\n• WhatsApp: ${settings.whatsappNumber}` : ''}${settings.email ? `\n• ইমেইল: ${settings.email}` : ''}\nআপনি এখানে "লাইভ এজেন্ট" বেছে নিলেও সরাসরি মেসেজ করতে পারবেন।`
          : `Contact details:\n• Phone: ${settings.phone}${settings.whatsappNumber ? `\n• WhatsApp: ${settings.whatsappNumber}` : ''}${settings.email ? `\n• Email: ${settings.email}` : ''}\nOr tap "Live Agent" to chat right here.`,
      suggestions: [{ label: lang === 'bn' ? 'লাইভ এজেন্ট' : 'Live Agent', action: 'live_agent' }],
    };
  }

  // 8. Coupons / Offers / Discounts
  if (hasAny(q, ['অফার', 'কুপন', 'ডিসকাউন্ট', 'ছাড়', 'প্রোমো', 'offer', 'coupon', 'discount', 'promo', 'deal'])) {
    const today = new Date().toISOString().slice(0, 10);
    const activeCoupons = coupons.filter((c) => c.active && (!c.expiryDate || c.expiryDate >= today));
    const discountedCount = products.filter(
      (p) => p.onlineVisible && p.discountPrice && p.discountPrice < p.sellingPrice
    ).length;
    if (activeCoupons.length > 0) {
      const cLines = activeCoupons.slice(0, 5).map((c) => {
        const desc =
          c.type === 'percent'
            ? `${c.value}%`
            : c.type === 'free_delivery'
              ? lang === 'bn'
                ? 'ফ্রি ডেলিভারি'
                : 'Free Delivery'
              : formatBDT(c.value);
        return `• ${c.code} — ${desc}${c.minOrder > 0 ? (lang === 'bn' ? ` (সর্বনিম্ন ${formatBDT(c.minOrder)})` : ` (Min ${formatBDT(c.minOrder)})`) : ''}`;
      });
      return {
        intent: 'offers',
        text:
          lang === 'bn'
            ? `চলমান কুপন ও অফারসমূহ:\n${cLines.join('\n')}${discountedCount > 0 ? `\n\nএছাড়াও ${discountedCount}টি পণ্যে সরাসরি ছাড় চলছে!` : ''}`
            : `Active coupons & offers:\n${cLines.join('\n')}${discountedCount > 0 ? `\n\nPlus ${discountedCount} products are currently on discount!` : ''}`,
        suggestions: [
          { label: lang === 'bn' ? 'অফার পেজ দেখুন' : 'View Offers', action: 'open_offers' },
          { label: lang === 'bn' ? 'লাইভ এজেন্ট' : 'Live Agent', action: 'live_agent' },
        ],
      };
    }
    return {
      intent: 'offers',
      text:
        lang === 'bn'
          ? discountedCount > 0
            ? `বর্তমানে কোনো কুপন কোড চালু নেই, তবে ${discountedCount}টি পণ্যে সরাসরি ডিসকাউন্ট চলছে।`
            : 'বর্তমানে কোনো কুপন কোড চালু নেই। নতুন অফার এলে ওয়েবসাইটে জানিয়ে দেওয়া হবে।'
          : discountedCount > 0
            ? `No promo codes are active right now, but ${discountedCount} products have direct discounts.`
            : 'There are no active promo codes right now. Please check back soon!',
      suggestions: [{ label: lang === 'bn' ? 'অফার পেজ দেখুন' : 'View Offers', action: 'open_offers' }],
    };
  }

  // 9. Payment methods
  if (hasAny(q, ['পেমেন্ট', 'বিকাশ', 'নগদ', 'ক্যাশ', 'পিকআপ', 'টাকা', 'payment', 'cod', 'bkash', 'nagad', 'pickup', 'pay'])) {
    const methods: string[] = [];
    if (settings.codEnabled) {
      methods.push(lang === 'bn' ? 'ক্যাশ অন ডেলিভারি (COD)' : 'Cash on Delivery (COD)');
    }
    if (settings.storePickupEnabled) {
      methods.push(lang === 'bn' ? 'দোকান থেকে পিকআপ (Store Pickup)' : 'Store Pickup');
    }
    return {
      intent: 'payment',
      text:
        lang === 'bn'
          ? `আমাদের উপলব্ধ পেমেন্ট মাধ্যম:\n${methods.length ? methods.map((m) => `• ${m}`).join('\n') : '• দোকানে পেমেন্ট / ক্যাশ অন ডেলিভারি'}\nঅন্যান্য পেমেন্ট সংক্রান্ত প্রশ্নে লাইভ এজেন্টের সাথে কথা বলতে পারেন।`
          : `Available payment options:\n${methods.length ? methods.map((m) => `• ${m}`).join('\n') : '• Cash on Delivery / In-store'}\nNeed help with payment? Connect to a Live Agent.`,
      suggestions: [
        { label: lang === 'bn' ? 'ডেলিভারি চার্জ' : 'Delivery charge', action: 'query', value: 'ডেলিভারি চার্জ কত?' },
        { label: lang === 'bn' ? 'লাইভ এজেন্ট' : 'Live Agent', action: 'live_agent' },
      ],
    };
  }

  // 10. Order status / tracking (without specific number)
  if (hasAny(q, ['অর্ডার', 'ট্র্যাক', 'কোথায় আছে', 'পার্সেল', 'order', 'track', 'status', 'parcel'])) {
    if (customerOrders.length > 0) {
      const latest = customerOrders[0];
      const st = lang === 'bn' ? ORDER_STATUS_BN[latest.status] || latest.status : latest.status;
      return {
        intent: 'order',
        matchedOrder: latest,
        text:
          lang === 'bn'
            ? `আপনার সর্বশেষ অর্ডার #${latest.orderNumber}:\n• অবস্থা: ${st}\n• মোট মূল্য: ${formatBDT(latest.grandTotal)}\nঅন্য কোনো অর্ডার চেক করতে অর্ডার নম্বরটি লিখুন।`
            : `Your latest order #${latest.orderNumber}:\n• Status: ${st}\n• Total: ${formatBDT(latest.grandTotal)}\nType another order number to check it.`,
        suggestions: [
          { label: lang === 'bn' ? 'অর্ডার ট্র্যাক পেজ' : 'Track Order Page', action: 'open_track' },
          { label: lang === 'bn' ? 'লাইভ এজেন্ট' : 'Live Agent', action: 'live_agent' },
        ],
      };
    }
    return {
      intent: 'order',
      text:
        lang === 'bn'
          ? 'আপনার অর্ডারের অবস্থা জানতে অর্ডার নম্বরটি এখানে লিখুন অথবা "অর্ডার ট্র্যাক" পেজ ব্যবহার করুন। না পেলে লাইভ এজেন্টের সাথে কথা বলুন।'
          : 'Please type your order number here or open the Track Order page. You can also connect with a Live Agent for help.',
      suggestions: [
        { label: lang === 'bn' ? 'অর্ডার ট্র্যাক পেজ' : 'Track Order Page', action: 'open_track' },
        { label: lang === 'bn' ? 'লাইভ এজেন্ট' : 'Live Agent', action: 'live_agent' },
      ],
    };
  }

  // 11. Return / refund policy
  if (hasAny(q, ['রিটার্ন', 'ফেরত', 'রিফান্ড', 'বদলাতে', 'return', 'refund', 'exchange'])) {
    return {
      intent: 'return',
      text:
        lang === 'bn'
          ? 'অব্যবহৃত ও সিলকৃত পণ্য নির্ধারিত সময়ের মধ্যে রসিদসহ ফেরতযোগ্য। সংবেদনশীল ও তাপমাত্রা-নির্ভর ওষুধ ফেরতযোগ্য নয়। কোনো অর্ডার রিটার্ন করতে চাইলে "লাইভ এজেন্ট" নির্বাচন করুন।'
          : 'Unopened, sealed items are eligible for return with receipt. Temperature-sensitive medicines are non-returnable. Connect to a Live Agent to request a return.',
      suggestions: [{ label: lang === 'bn' ? 'লাইভ এজেন্ট' : 'Live Agent', action: 'live_agent' }],
    };
  }

  // 12. Prescription / Rx
  if (hasAny(q, ['প্রেসক্রিপশন', 'ডাক্তার', 'rx', 'prescription', 'doctor'])) {
    return {
      intent: 'rx',
      text:
        lang === 'bn'
          ? 'যেসব ওষুধে "Rx Review" চিহ্ন রয়েছে, সেগুলো অর্ডারের পর আমাদের ফার্মাসিস্ট যাচাই করে সরবরাহ করেন। ওষুধের নাম জানতে চাইলে এখানে লিখুন বা লাইভ এজেন্টের সাথে কথা বলুন।'
          : 'Items marked "Rx Review" are verified by our pharmacist before dispatch. You can type a medicine name here or speak with a Live Agent.',
      suggestions: [{ label: lang === 'bn' ? 'লাইভ এজেন্ট' : 'Live Agent', action: 'live_agent' }],
    };
  }

  // 13. Explicitly asked about a product, but no match found
  if (explicitlyAskingProduct) {
    return {
      intent: 'product',
      text:
        lang === 'bn'
          ? 'দুঃখিত, এই নামে ওয়েবসাইটে কোনো ওষুধ খুঁজে পাওয়া যায়নি। বানান যাচাই করে আবার লিখুন (যেমন: Napa, Seclo, নাপা) অথবা সরাসরি আমাদের লাইভ এজেন্টকে জিজ্ঞাসা করুন।'
          : 'Sorry, I could not find a matching medicine in our online catalog. Try checking the spelling (e.g., Napa, Seclo) or ask our Live Agent directly.',
      suggestions: [
        { label: lang === 'bn' ? 'লাইভ এজেন্ট' : 'Live Agent', action: 'live_agent' },
        { label: lang === 'bn' ? 'ঠিকানা ও ফোন' : 'Address & Phone', action: 'query', value: 'দোকানের ঠিকানা ও সময়' },
      ],
    };
  }

  // 14. Helpful fallback with Live Agent handoff
  return {
    intent: 'fallback',
    text:
      lang === 'bn'
        ? 'আপনার প্রশ্নটি আমি পুরোপুরি বুঝতে পারিনি। নিচের যেকোনো বিষয়ে সাহায্য নিতে পারেন — অথবা সরাসরি আমাদের ফার্মেসি এজেন্টের সাথে কথা বলতে "লাইভ এজেন্ট" নির্বাচন করুন।'
        : 'I did not quite catch that. You can pick a quick topic below, search a medicine name, or tap "Live Agent" to speak with our staff.',
    suggestions: getStarterSuggestions(lang),
  };
}
