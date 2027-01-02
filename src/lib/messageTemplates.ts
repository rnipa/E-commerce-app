import { formatBDT, formatDateDhaka } from './i18n';
import type { BusinessSettings, Customer, Language, Order } from './types';

export const GOOGLE_MESSAGES_WEB_URL = 'https://messages.google.com/web/conversations/new';

export type MessageChannelKind = 'whatsapp' | 'sms';

export type MessageTemplateKey =
  | 'pos_receipt'
  | 'due_reminder'
  | 'payment_confirmation'
  | 'interest_alert'
  | 'order_confirmation'
  | 'delivery_update'
  | 'promotion';

export interface MessageTemplateDefinition {
  key: MessageTemplateKey;
  labelBn: string;
  labelEn: string;
  descBn: string;
  descEn: string;
  /** Rich, warm, beautifully formatted text for WhatsApp (no character fee) */
  bodyBn: string;
  bodyEn: string;
  /** Ultra-concise text for SMS (minimizes character count / SMS bundle cost) */
  smsBodyBn: string;
  smsBodyEn: string;
  placeholders: string[];
}

export const MESSAGE_TEMPLATE_KEYS: MessageTemplateKey[] = [
  'pos_receipt',
  'due_reminder',
  'payment_confirmation',
  'interest_alert',
  'order_confirmation',
  'delivery_update',
  'promotion',
];

export const DEFAULT_MESSAGE_TEMPLATES: Record<MessageTemplateKey, MessageTemplateDefinition> = {
  pos_receipt: {
    key: 'pos_receipt',
    labelBn: 'কেনাকাটার রশিদ (POS)',
    labelEn: 'POS Sale Receipt',
    descBn: 'বিক্রয়ের পর SMS-এ সংক্ষিপ্ত বিল ও WhatsApp-এ বিস্তারিত রশিদ পাঠান।',
    descEn: 'Send a short SMS bill or a full formatted WhatsApp receipt after POS sale.',
    smsBodyBn: `{shopName}: রশিদ {orderNumber}, মোট {total} ({paymentMethod})। ধন্যবাদ! কল: {phone}`,
    smsBodyEn: `{shopName}: Bill {orderNumber}, Total {total} ({paymentMethod}). Thanks! Call: {phone}`,
    bodyBn: `🌿 *{shopName}*
আসসালামু আলাইকুম প্রিয় *{customerName}*,
আমাদের কাছ থেকে কেনাকাটার জন্য আপনাকে আন্তরিক ধন্যবাদ! 💚

🧾 *ডিজিটাল রশিদ*
রশিদ নং: *{orderNumber}*
তারিখ: {date}
━━━━━━━━━━━━━━━━
{items}
━━━━━━━━━━━━━━━━
💰 *মোট বিল:* {total}
💳 *পেমেন্ট:* {paymentMethod}
{paidLine}

যেকোনো ওষুধের প্রয়োজনে বা পরামর্শের জন্য আমাদের সাথে যোগাযোগ করুন:
📞 {phone}
📍 {address}

আপনি ও আপনার পরিবার সুস্থ ও ভালো থাকুন! 🙏
— *{shopName}*`,
    bodyEn: `🌿 *{shopName}*
Hello *{customerName}*,
Thank you so much for shopping with us! 💚

🧾 *Digital Receipt*
Receipt No: *{orderNumber}*
Date: {date}
━━━━━━━━━━━━━━━━
{items}
━━━━━━━━━━━━━━━━
💰 *Total Bill:* {total}
💳 *Payment:* {paymentMethod}
{paidLine}

For any medicine needs or assistance, feel free to contact us:
📞 {phone}
📍 {address}

Wishing you and your family good health! 🙏
— *{shopName}*`,
    placeholders: [
      '{shopName}',
      '{customerName}',
      '{orderNumber}',
      '{date}',
      '{items}',
      '{total}',
      '{paidLine}',
      '{paymentMethod}',
      '{phone}',
      '{address}',
    ],
  },
  due_reminder: {
    key: 'due_reminder',
    labelBn: 'বকেয়া পরিশোধের অনুরোধ',
    labelEn: 'Due Reminder',
    descBn: 'SMS-এ ছোট তাগাদা ও WhatsApp-এ সম্মানের সাথে বিস্তারিত অনুরোধ পাঠান।',
    descEn: 'Short SMS reminder or warm, respectful detailed WhatsApp message.',
    smsBodyBn: `{shopName}: প্রিয় {customerName}, বাকি {dueBalance}। সুবিধামতো পরিশোধ করুন। কল: {phone}`,
    smsBodyEn: `{shopName}: Hi {customerName}, due {dueBalance}. Kindly pay when convenient. Call: {phone}`,
    bodyBn: `🌿 *{shopName}*
আসসালামু আলাইকুম প্রিয় *{customerName}*,
আশা করি আপনি ও আপনার পরিবার সুস্থ ও ভালো আছেন। 🙏

আমাদের হিসাব অনুযায়ী আপনার বর্তমান বকেয়া ব্যালেন্স রয়েছে:
💰 *বকেয়া পরিমাণ:* {dueBalance}
{interestNote}

আপনার সুবিধামতো সময়ে বকেয়াটি পরিশোধ করার জন্য বিনীত অনুরোধ জানাচ্ছি। এরই মধ্যে পরিশোধ করে থাকলে অনুগ্রহ করে এই বার্তাটি উপেক্ষা করুন।

কোনো হিসাব নিয়ে প্রশ্ন থাকলে আমাদের সাথে নির্দ্বিধায় যোগাযোগ করুন:
📞 {phone}
📍 {address}

আন্তরিক ধন্যবাদ ও শুভকামনাসহ,
— *{shopName}*`,
    bodyEn: `🌿 *{shopName}*
Hello *{customerName}*,
Hope you and your family are doing well and staying healthy. 🙏

As per our records, your current outstanding balance is:
💰 *Due Balance:* {dueBalance}
{interestNote}

We kindly request you to settle this at your convenience. Please disregard this message if you have already made the payment.

Feel free to reach out if you have any questions about your account:
📞 {phone}
📍 {address}

With warm regards,
— *{shopName}*`,
    placeholders: [
      '{shopName}',
      '{customerName}',
      '{dueBalance}',
      '{interestRate}',
      '{interestNote}',
      '{phone}',
      '{address}',
      '{date}',
    ],
  },
  payment_confirmation: {
    key: 'payment_confirmation',
    labelBn: 'টাকা জমার নিশ্চিতকরণ',
    labelEn: 'Payment Received',
    descBn: 'পেমেন্ট গ্রহণ করার পর পরিশোধের পরিমাণ ও অবশিষ্ট ব্যালেন্সসহ SMS ও WhatsApp পাঠান।',
    descEn: 'Confirm received payment with previous due and updated remaining balance.',
    smsBodyBn: `{shopName}: {customerName}, জমা {paidAmount} পেয়েছি। অবশিষ্ট বাকি {dueBalance}। ধন্যবাদ! {phone}`,
    smsBodyEn: `{shopName}: {customerName}, Paid {paidAmount} received. Remaining due {dueBalance}. Thanks! {phone}`,
    bodyBn: `🌿 *{shopName}*
আসসালামু আলাইকুম প্রিয় *{customerName}*,
আপনার বকেয়া পরিশোধের টাকা আমরা সফলভাবে গ্রহণ করেছি। ✅

📌 *পূর্বের বকেয়া:* {prevBalance}
💵 *আজকের পরিশোধ:* {paidAmount}
📊 *বর্তমান অবশিষ্ট ব্যালেন্স:* {dueBalance}
📅 *তারিখ:* {date}

সময়মতো পরিশোধ করার জন্য আপনাকে আন্তরিক ধন্যবাদ! 💚
যেকোনো প্রয়োজনে যোগাযোগ করুন:
📞 {phone}
— *{shopName}*`,
    bodyEn: `🌿 *{shopName}*
Hello *{customerName}*,
Your due payment has been received successfully! ✅

📌 *Previous Balance:* {prevBalance}
💵 *Amount Paid:* {paidAmount}
📊 *Remaining Balance:* {dueBalance}
📅 *Date:* {date}

Thank you so much for your timely payment! 💚
For support:
📞 {phone}
— *{shopName}*`,
    placeholders: [
      '{shopName}',
      '{customerName}',
      '{prevBalance}',
      '{paidAmount}',
      '{dueBalance}',
      '{date}',
      '{phone}',
    ],
  },
  interest_alert: {
    key: 'interest_alert',
    labelBn: 'মাসিক সার্ভিস চার্জ / ইন্টারেস্ট সতর্কবার্তা',
    labelEn: 'Interest Alert',
    descBn: '৳৫০০+ বকেয়া ১ মাসের বেশি হলে সংক্ষিপ্ত SMS বা বিস্তারিত WhatsApp সতর্কবার্তা।',
    descEn: 'Polite notice before/when monthly interest applies on overdue balances.',
    smsBodyBn: `{shopName}: বাকি {dueBalance}। ১মাস পর {interestRate}% চার্জ প্রযোজ্য। কল: {phone}`,
    smsBodyEn: `{shopName}: Due {dueBalance}. {interestRate}%/mo charge after 30d. Call: {phone}`,
    bodyBn: `🌿 *{shopName}*
আসসালামু আলাইকুম প্রিয় *{customerName}*,
বিনীতভাবে জানাচ্ছি যে আমাদের দোকানে আপনার বকেয়া ব্যালেন্স বর্তমানে *{dueBalance}*।

আমাদের নিয়ম অনুযায়ী ৳৫০০-এর বেশি বকেয়া ১ মাসের বেশি মেয়াদোত্তীর্ণ হলে মাসিক *{interestRate}%* সার্ভিস চার্জ / ইন্টারেস্ট স্বয়ংক্রিয়ভাবে যুক্ত হয়।

অতিরিক্ত চার্জ এড়াতে আপনার সুবিধামতো সময়ে বকেয়াটি পরিশোধ করার অনুরোধ রইল। কোনো হিসাব বুঝতে সমস্যা হলে আমাদের সাথে নির্দ্বিধায় কথা বলুন:
📞 {phone}
📍 {address}

আন্তরিক ধন্যবাদসহ,
— *{shopName}*`,
    bodyEn: `🌿 *{shopName}*
Hello *{customerName}*,
This is a polite reminder that your current due balance at our pharmacy is *{dueBalance}*.

Please note that balances over ৳500 remaining unpaid for more than 30 days automatically incur a *{interestRate}%* monthly service charge / interest.

To avoid extra charges, kindly settle your balance at your convenience. Questions? Call us anytime:
📞 {phone}
📍 {address}

Thank you for your understanding,
— *{shopName}*`,
    placeholders: [
      '{shopName}',
      '{customerName}',
      '{dueBalance}',
      '{interestRate}',
      '{phone}',
      '{address}',
      '{date}',
    ],
  },
  order_confirmation: {
    key: 'order_confirmation',
    labelBn: 'অনলাইন অর্ডার নিশ্চিতকরণ',
    labelEn: 'Order Confirmation',
    descBn: 'নতুন অনলাইন অর্ডার নিশ্চিত করে গ্রাহককে বার্তা পাঠান।',
    descEn: 'Confirm a new online order to the customer.',
    smsBodyBn: `{shopName}: অর্ডার {orderNumber} কনফার্ম, মোট {total}। কল: {phone}`,
    smsBodyEn: `{shopName}: Order {orderNumber} confirmed, Total {total}. Call: {phone}`,
    bodyBn: `🌿 *{shopName}*
আসসালামু আলাইকুম প্রিয় *{customerName}*,
আপনার অনলাইন অর্ডারটি সফলভাবে গ্রহণ ও নিশ্চিত করা হয়েছে! ✅

📦 *অর্ডার নং:* {orderNumber}
📅 *তারিখ:* {date}
💰 *মোট বিল:* {total}
💳 *পেমেন্ট মাধ্যম:* {paymentMethod}

আমরা যত্নসহকারে আপনার অর্ডার প্রস্তুত করছি। ডেলিভারির আগে আপনাকে জানানো হবে।
📞 যেকোনো তথ্যের জন্য: {phone}

ধন্যবাদ! 💚
— *{shopName}*`,
    bodyEn: `🌿 *{shopName}*
Hello *{customerName}*,
Your online order has been confirmed! ✅

📦 *Order No:* {orderNumber}
📅 *Date:* {date}
💰 *Total:* {total}
💳 *Payment:* {paymentMethod}

We are carefully preparing your order and will notify you before dispatch.
📞 Support: {phone}

Thank you! 💚
— *{shopName}*`,
    placeholders: [
      '{shopName}',
      '{customerName}',
      '{orderNumber}',
      '{date}',
      '{total}',
      '{paymentMethod}',
      '{phone}',
    ],
  },
  delivery_update: {
    key: 'delivery_update',
    labelBn: 'ডেলিভারি আপডেট',
    labelEn: 'Delivery Update',
    descBn: 'ওষুধ/পণ্য ডেলিভারির জন্য প্রস্তুত বা বের হলে গ্রাহককে জানান।',
    descEn: 'Notify customer when their order is ready or out for delivery.',
    smsBodyBn: `{shopName}: অর্ডার {orderNumber} ডেলিভারির জন্য প্রস্তুত। কল: {phone}`,
    smsBodyEn: `{shopName}: Order {orderNumber} ready for delivery. Call: {phone}`,
    bodyBn: `🌿 *{shopName}*
আসসালামু আলাইকুম প্রিয় *{customerName}*,
আপনার অর্ডার (*{orderNumber}*) ডেলিভারির জন্য সম্পূর্ণ প্রস্তুত / ডেলিভারি শুরু হয়েছে! 🚚

অনুগ্রহ করে আপনার ফোনটি চালু রাখবেন যাতে আমাদের ডেলিভারি প্রতিনিধি সহজেই যোগাযোগ করতে পারেন।
📞 যোগাযোগ: {phone}

সুস্থ থাকুন, আমাদের সাথেই থাকুন! 💚
— *{shopName}*`,
    bodyEn: `🌿 *{shopName}*
Hello *{customerName}*,
Great news! Your order (*{orderNumber}*) is ready / out for delivery! 🚚

Please keep your phone reachable so our delivery team can contact you smoothly.
📞 Assistance: {phone}

Stay healthy! 💚
— *{shopName}*`,
    placeholders: [
      '{shopName}',
      '{customerName}',
      '{orderNumber}',
      '{total}',
      '{phone}',
      '{address}',
    ],
  },
  promotion: {
    key: 'promotion',
    labelBn: 'বিশেষ অফার ও শুভেচ্ছা',
    labelEn: 'Offer & Greeting',
    descBn: 'নিয়মিত গ্রাহকদের সৌজন্যমূলক অফার বা শুভেচ্ছা বার্তা পাঠান।',
    descEn: 'Send a courteous promotional offer or greeting to customers.',
    smsBodyBn: `{shopName}: বিশেষ ছাড় ও হোম ডেলিভারি চলছে! অর্ডার: {phone}`,
    smsBodyEn: `{shopName}: Special discounts & fast delivery! Call: {phone}`,
    bodyBn: `🌿 *{shopName}*
আসসালামু আলাইকুম প্রিয় *{customerName}*,
আমাদের পক্ষ থেকে আপনাকে আন্তরিক শুভেচ্ছা! 💚

আমাদের সম্মানিত নিয়মিত গ্রাহকদের জন্য চলছে:
✅ আসল ও মেয়াদোত্তীর্ণ-মুক্ত ওষুধে বিশেষ ছাড়
✅ দ্রুত হোম ডেলিভারি সুবিধা
✅ বিশ্বস্ত পরামর্শ ও সেবা

আপনার প্রয়োজনীয় ওষুধ বা স্বাস্থ্যপণ্য অর্ডার করতে সরাসরি মেসেজ করুন অথবা কল করুন:
📞 {phone}
📍 {address}

আপনি ও আপনার পরিবার সর্বদা সুস্থ থাকুন! 🙏
— *{shopName}*`,
    bodyEn: `🌿 *{shopName}*
Hello *{customerName}*,
Warm greetings from all of us at *{shopName}*! 💚

Exclusive benefits for our valued customers:
✅ Special discounts on genuine medicines & wellness products
✅ Fast, reliable home delivery
✅ Trusted pharmacy guidance

Reply here or call anytime to order:
📞 {phone}
📍 {address}

Wishing you good health always! 🙏
— *{shopName}*`,
    placeholders: ['{shopName}', '{customerName}', '{phone}', '{address}', '{date}'],
  },
};

export function resolveTemplateLabel(
  settings: BusinessSettings,
  key: MessageTemplateKey,
  lang: Language
): string {
  const override = settings.messageTemplates?.[key];
  const def = DEFAULT_MESSAGE_TEMPLATES[key];
  if (lang === 'bn') return override?.labelBn?.trim() || def.labelBn;
  return override?.labelEn?.trim() || def.labelEn;
}

export function resolveMessageTemplate(
  settings: BusinessSettings,
  key: MessageTemplateKey,
  lang: Language,
  channel: MessageChannelKind = 'whatsapp'
): string {
  const override = settings.messageTemplates?.[key];
  const def = DEFAULT_MESSAGE_TEMPLATES[key];
  if (channel === 'sms') {
    if (lang === 'bn') return override?.smsBodyBn?.trim() || def.smsBodyBn;
    return override?.smsBodyEn?.trim() || def.smsBodyEn;
  }
  if (lang === 'bn') return override?.bodyBn?.trim() || def.bodyBn;
  return override?.bodyEn?.trim() || def.bodyEn;
}

export function renderMessageTemplate(
  templateText: string,
  vars: Record<string, string | undefined>
): string {
  const replaced = templateText.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, token: string) => {
    const val = vars[token];
    return val !== undefined ? val : '';
  });
  return replaced
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function formatPaymentMethodLabel(method: string, lang: Language): string {
  if (lang === 'bn') {
    if (method === 'cash') return 'নগদ';
    if (method === 'online') return 'অনলাইন';
    if (method === 'qr') return 'QR/MFS';
    if (method === 'card') return 'কার্ড';
    if (method === 'cod') return 'COD';
    if (method === 'store_pickup') return 'পিকআপ';
    return method.toUpperCase();
  }
  if (method === 'cash') return 'Cash';
  if (method === 'online') return 'Online';
  if (method === 'qr') return 'QR/MFS';
  if (method === 'card') return 'Card';
  if (method === 'cod') return 'COD';
  if (method === 'store_pickup') return 'Pickup';
  return method.toUpperCase();
}

export function buildOrderTemplateVars(
  settings: BusinessSettings,
  order: Order,
  lang: Language
): Record<string, string> {
  const shopName =
    lang === 'bn'
      ? settings.businessNameBn || settings.businessName
      : settings.businessName;
  const address =
    lang === 'bn' ? settings.addressBn || settings.address : settings.address;
  const customerName =
    order.customerName?.trim() || (lang === 'bn' ? 'সম্মানিত গ্রাহক' : 'Valued Customer');

  const items = order.items
    .map(
      (it) =>
        `• ${lang === 'bn' ? it.bnName || it.name : it.name} × ${it.qty} = ${formatBDT(it.lineTotal)}`
    )
    .join('\n');

  const paidLine =
    typeof order.paidAmount === 'number' && order.paidAmount > 0
      ? lang === 'bn'
        ? `💵 *পরিশোধ:* ${formatBDT(order.paidAmount)}${
            order.changeAmount && order.changeAmount > 0
              ? ` | *ফেরত:* ${formatBDT(order.changeAmount)}`
              : ''
          }`
        : `💵 *Paid:* ${formatBDT(order.paidAmount)}${
            order.changeAmount && order.changeAmount > 0
              ? ` | *Change:* ${formatBDT(order.changeAmount)}`
              : ''
          }`
      : '';

  return {
    shopName,
    customerName,
    orderNumber: order.orderNumber,
    date: formatDateDhaka(order.createdAt),
    items,
    total: formatBDT(order.grandTotal),
    paid: typeof order.paidAmount === 'number' ? formatBDT(order.paidAmount) : formatBDT(order.grandTotal),
    change: typeof order.changeAmount === 'number' ? formatBDT(order.changeAmount) : formatBDT(0),
    paidLine,
    paymentMethod: formatPaymentMethodLabel(order.paymentMethod, lang),
    phone: settings.phone || '',
    address,
  };
}

export function buildCustomerTemplateVars(
  settings: BusinessSettings,
  customer: Customer | null | undefined,
  lang: Language,
  extras?: {
    paidAmount?: number;
    prevBalance?: number;
    dueBalanceOverride?: number;
    dateOverride?: string;
    orderNumber?: string;
    total?: number;
  }
): Record<string, string> {
  const shopName =
    lang === 'bn'
      ? settings.businessNameBn || settings.businessName
      : settings.businessName;
  const address =
    lang === 'bn' ? settings.addressBn || settings.address : settings.address;
  const customerName =
    customer?.name?.trim() || (lang === 'bn' ? 'সম্মানিত গ্রাহক' : 'Valued Customer');
  const rate = customer?.interestRatePercent || 0;
  const dueBalance = extras?.dueBalanceOverride ?? customer?.dueBalance ?? 0;
  const prevBalance =
    extras?.prevBalance !== undefined
      ? extras.prevBalance
      : extras?.paidAmount !== undefined
        ? dueBalance + extras.paidAmount
        : dueBalance;

  const interestNote =
    rate > 0
      ? lang === 'bn'
        ? `(উল্লেখ্য: ৳৫০০-এর বেশি বকেয়া ১ মাসের বেশি মেয়াদোত্তীর্ণ হলে মাসিক ${rate}% সার্ভিস চার্জ অটো যুক্ত হয়।)`
        : `(Note: ${rate}% monthly interest applies automatically when balance stays over ৳500 for 30+ days.)`
      : '';

  return {
    shopName,
    customerName,
    customerPhone: customer?.phone || '',
    prevBalance: formatBDT(prevBalance),
    dueBalance: formatBDT(dueBalance),
    interestRate: String(rate),
    interestNote,
    paidAmount:
      extras?.paidAmount !== undefined ? formatBDT(extras.paidAmount) : formatBDT(0),
    orderNumber: extras?.orderNumber || '',
    total: extras?.total !== undefined ? formatBDT(extras.total) : formatBDT(dueBalance),
    phone: settings.phone || '',
    address,
    date: extras?.dateOverride ? extras.dateOverride : formatDateDhaka(new Date()),
  };
}

/**
 * Estimates SMS parts: Unicode (Bengali) uses ~70 chars per segment (67 concatenated),
 * while pure ASCII (English) uses ~160 chars per segment (153 concatenated).
 */
export function estimateSmsSegments(text: string): { chars: number; segments: number; isUnicode: boolean } {
  const chars = text.length;
  if (chars === 0) return { chars: 0, segments: 0, isUnicode: false };
  const isUnicode = /[^\x00-\x7F]/.test(text);
  const single = isUnicode ? 70 : 160;
  const multi = isUnicode ? 67 : 153;
  const segments = chars <= single ? 1 : Math.ceil(chars / multi);
  return { chars, segments, isUnicode };
}
