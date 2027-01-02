export type Language = 'bn' | 'en';
export type AppWorkspace = 'storefront' | 'pos' | 'admin' | 'android';

export type OrderStatus =
  | 'Pending'
  | 'Accepted'
  | 'Preparing'
  | 'Ready for Pickup'
  | 'Courier Booking Pending'
  | 'Booked'
  | 'Picked Up'
  | 'In Transit'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Delivery Failed'
  | 'Returned'
  | 'Cancelled';

export type DeliveryMethod = 'home_delivery' | 'store_pickup' | 'pharmacy_own' | 'courier' | 'local';
export type PaymentMethod = 'cod' | 'store_pickup' | 'gateway' | 'cash' | 'online' | 'qr' | 'card';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'cancelled' | 'refunded';
export type SalesChannel = 'web' | 'android' | 'pos';

export interface ReceiptConfig {
  showLogo: boolean;
  showAddress: boolean;
  showPhone: boolean;
  showCustomer: boolean;
  showBatch: boolean;
  showDiscount: boolean;
  showTaxNote: boolean;
  licenseLine: string;
  headerNote: string;
  headerNoteBn: string;
  footerNote: string;
  footerNoteBn: string;
  fontSize: 'compact' | 'normal' | 'large';
  paperWidthMm?: number;
  printableWidthMm?: number;
  marginLeftMm?: number;
  marginRightMm?: number;
  marginTopMm?: number;
  marginBottomMm?: number;
  showQr?: boolean;
  qrMode?: 'store_url' | 'order_verify' | 'custom';
  qrCustomValue?: string;
  qrLabel?: string;
  qrLabelBn?: string;
  qrSizeMm?: number;
  autoPrintOnSale?: boolean;
  printerNameNote?: string;
}

export interface TrustStripItem {
  title: string;
  titleBn: string;
  subtitle: string;
  subtitleBn: string;
}

export interface CustomLabelPair {
  bn?: string;
  en?: string;
}

export interface PolicyOverride {
  titleBn?: string;
  titleEn?: string;
  bodyBn?: string;
  bodyEn?: string;
}

export interface MessageTemplateOverride {
  labelBn?: string;
  labelEn?: string;
  bodyBn?: string;
  bodyEn?: string;
  smsBodyBn?: string;
  smsBodyEn?: string;
}

export interface StoreLayoutConfig {
  showHeroSection?: boolean;
  showTrustStrip?: boolean;
  showCategoriesStrip?: boolean;
  showFlashSaleSection?: boolean;
  showDiscountSection?: boolean;
  showFeaturedSection?: boolean;
  showRecentlyViewedSection?: boolean;
  showFooterPlatforms?: boolean;

  flashSaleTitle?: string;
  flashSaleTitleBn?: string;
  flashSaleSubtitle?: string;
  flashSaleSubtitleBn?: string;
  flashSaleEndAt?: string;
  flashSaleLimit?: number;
  flashSaleProductIds?: string[];

  discountTitle?: string;
  discountTitleBn?: string;
  discountSubtitle?: string;
  discountSubtitleBn?: string;
  discountMode?: 'auto' | 'manual';
  discountLimit?: number;
  discountProductIds?: string[];

  featuredTitle?: string;
  featuredTitleBn?: string;
  featuredSubtitle?: string;
  featuredSubtitleBn?: string;
  featuredMode?: 'featured_first' | 'manual' | 'newest';
  featuredLimit?: number;
  featuredProductIds?: string[];

  categoriesTitle?: string;
  categoriesTitleBn?: string;

  recentTitle?: string;
  recentTitleBn?: string;
  recentSubtitle?: string;
  recentSubtitleBn?: string;

  navLabels?: {
    shop?: CustomLabelPair;
    categories?: CustomLabelPair;
    offers?: CustomLabelPair;
    track?: CustomLabelPair;
    account?: CustomLabelPair;
    cart?: CustomLabelPair;
  };
}

export interface BusinessSettings {
  businessName: string;
  businessNameBn: string;
  tagline: string;
  taglineBn: string;
  logoUrl?: string;
  phone: string;
  email: string;
  whatsappNumber?: string;
  facebookUrl?: string;
  address: string;
  addressBn: string;
  copyrightText?: string;
  copyrightTextBn?: string;
  currency: 'BDT';
  currencySymbol: string;
  defaultLanguage: Language;
  timezone: string;
  dateFormat: string;
  primaryColor: string;
  codEnabled: boolean;
  codMinAmount: number;
  codMaxAmount: number;
  codExtraCharge: number;
  storePickupEnabled: boolean;
  storePickupAddress: string;
  storePickupSchedule: string;
  storePickupInstructions: string;
  expiryAlertDays: number[];
  heroBadge?: string;
  heroBadgeBn?: string;
  heroTitle: string;
  heroTitleBn: string;
  heroSubtitle: string;
  heroSubtitleBn: string;
  heroImageUrl?: string;
  heroCtaLabel?: string;
  heroCtaLabelBn?: string;
  heroSearchPlaceholder?: string;
  heroSearchPlaceholderBn?: string;
  announcementEnabled?: boolean;
  announcement: string;
  announcementBn: string;
  miniBannerEnabled?: boolean;
  miniBannerTitle?: string;
  miniBannerTitleBn?: string;
  miniBannerSubtitle?: string;
  miniBannerSubtitleBn?: string;
  miniBannerImageUrl?: string;
  miniBannerCta?: string;
  miniBannerCtaBn?: string;
  miniBannerAction?: 'android' | 'shop' | 'offers' | 'track' | 'custom_url';
  miniBannerUrl?: string;
  trustItems?: TrustStripItem[];
  layoutConfig?: StoreLayoutConfig;
  adminMenuLabels?: Record<string, CustomLabelPair>;
  customPolicies?: Record<string, PolicyOverride>;
  messageTemplates?: Record<string, MessageTemplateOverride>;
  receiptConfig?: ReceiptConfig;
  supportConfig?: SupportChatConfig;
  latestAppVersion: string;
  updatedAt?: string;
}

export interface Product {
  id: string;
  name: string;
  bnName: string;
  brand: string;
  generic: string;
  category: string;
  manufacturer: string;
  strength: string;
  dosageForm: string;
  packSize: string;
  barcode: string;
  sku: string;
  imageUrl: string;
  videoUrl?: string;
  description: string;
  bnDescription: string;
  sellingPrice: number;
  discountPrice?: number;
  availableStock: number;
  reservedStock: number;
  reorderLevel: number;
  rxRequired: boolean;
  featured: boolean;
  bestSeller: boolean;
  newArrival: boolean;
  onlineVisible: boolean;
}

export interface ProductInternal {
  productId: string;
  purchasePrice: number;
  supplierId: string;
  supplierName: string;
  updatedAt?: string;
}

export interface Category {
  id: string;
  name: string;
  bnName: string;
  slug: string;
  active: boolean;
}

export interface Brand {
  id: string;
  name: string;
  manufacturer: string;
  active: boolean;
}

export interface GenericMedicine {
  id: string;
  name: string;
  category: string;
}

export interface Coupon {
  id: string;
  code: string;
  type: 'percent' | 'fixed' | 'free_delivery';
  value: number;
  minOrder: number;
  maxDiscount: number;
  expiryDate: string;
  usageLimit: number;
  usedCount: number;
  active: boolean;
}

export interface DeliveryZone {
  id: string;
  name: string;
  bnName: string;
  charge: number;
  estimatedTime: string;
  minOrder: number;
  freeDeliveryThreshold: number;
  codAllowed: boolean;
  active: boolean;
}

export interface Batch {
  id: string;
  productId: string;
  productName: string;
  batchNumber: string;
  supplierId: string;
  purchaseDate: string;
  mfgDate: string;
  expiryDate: string; // YYYY-MM-DD
  purchasePrice: number;
  sellingPrice: number;
  initialQty: number;
  availableQty: number;
  status: 'active' | 'expired' | 'depleted';
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  payableBalance: number;
}

export interface Purchase {
  id: string;
  invoiceNumber: string;
  supplierId: string;
  supplierName: string;
  type: 'invoice' | 'order' | 'return';
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  status: string;
  date: string;
  productId?: string;
  productName?: string;
  batchId?: string;
  batchNumber?: string;
  expiryDate?: string;
  qty?: number;
  unitCost?: number;
  returned?: boolean;
  returnDate?: string;
}

export interface OrderItem {
  productId: string;
  name: string;
  bnName?: string;
  batchNumber?: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  rxRequired?: boolean;
}

export interface DeliveryAddress {
  division: string;
  district: string;
  upazila: string;
  area?: string;
  fullAddress: string;
  landmark?: string;
  phone: string;
  latitude?: number;
  longitude?: number;
  mapsUrl?: string;
  formattedLocation?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerUid: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  channel: SalesChannel;
  status: OrderStatus;
  deliveryMethod: DeliveryMethod;
  deliveryZoneId?: string;
  deliveryAddress?: DeliveryAddress;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentRef?: string;
  paidAmount?: number;
  changeAmount?: number;
  gatewayProvider?: string;
  gatewayRef?: string;
  courierProvider?: string;
  trackingId?: string;
  items: OrderItem[];
  subtotal: number;
  productDiscount?: number;
  couponCode?: string;
  couponDiscount: number;
  deliveryCharge: number;
  grandTotal: number;
  creditApproved?: boolean;
  rxNote?: string;
  isGuest?: boolean;
  authMethod?: 'google' | 'phone' | 'email' | 'guest';
  createdAt: string;
  updatedAt?: string;
}

export type CustomerRating = 'good' | 'average' | 'bad';

export interface Customer {
  id: string;
  uid?: string;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  creditLimit: number;
  dueBalance: number;
  totalPurchases: number;
  smsConsent: boolean;
  whatsappConsent: boolean;
  rating?: CustomerRating; // ভালো / মাঝারি / খারাপ লেনদেন প্রোফাইল
  behaviorNote?: string; // গ্রাহকের লেনদেন সম্পর্কে মন্তব্য
  lastPaymentDate?: string; // YYYY-MM-DD — সর্বশেষ টাকা পরিশোধের তারিখ
  interestRatePercent?: number; // মাসিক ইন্টারেস্ট হার (%), কাস্টমারভেদে আলাদা
  dueOver500Since?: string; // YYYY-MM-DD — ব্যালেন্স ৳৫০০+ থাকা ও ৩০ দিনের হিসাব শুরুর তারিখ
  lastInterestAppliedAt?: string; // YYYY-MM-DD — সর্বশেষ ইন্টারেস্ট চার্জ করার তারিখ
  totalInterestCharged?: number; // মোট চার্জকৃত ইন্টারেস্ট (৳)
  interestWaivedAmount?: number; // মালিক কর্তৃক মোট মুকুবকৃত ইন্টারেস্ট (৳)
}

export interface CustomerLedgerEntry {
  id: string;
  customerId: string;
  customerUid?: string;
  date: string;
  type: 'opening' | 'sale' | 'payment' | 'return' | 'adjustment' | 'interest' | 'waiver';
  reference: string;
  debit: number;
  credit: number;
  runningBalance: number;
  note?: string;
}

export interface CreditRequest {
  id: string;
  customerId: string;
  customerName: string;
  requestedBy: string;
  amount: number;
  orderRef: string;
  status: 'pending' | 'approved' | 'rejected';
  note?: string;
  createdAt: string;
}

export interface Account {
  id: string;
  code: string;
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
  balance: number;
}

export interface JournalLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
}

export interface JournalEntry {
  id: string;
  entryNumber: string;
  date: string;
  description: string;
  channel: 'pos' | 'web' | 'android' | 'general';
  referenceId?: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  status: 'posted';
}

export interface Expense {
  id: string;
  category: string;
  description: string;
  amount: number;
  paymentAccount: string;
  date: string;
  note?: string;
}

export interface ReturnRecord {
  id: string;
  returnNumber: string;
  orderNumber: string;
  channel: SalesChannel;
  customerName: string;
  refundAmount: number;
  reason: string;
  status: 'processed' | 'pending';
  date: string;
}

export interface MessageLog {
  id: string;
  channel: 'sms' | 'whatsapp';
  recipientPhone: string;
  recipientName: string;
  template: string;
  body: string;
  status: 'queued' | 'not_connected' | 'sent' | 'failed';
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  recipientUid: string;
  title: string;
  message: string;
  type: 'order' | 'payment' | 'delivery' | 'expiry' | 'system';
  read: boolean;
  createdAt: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  batchNumber?: string;
  type: 'purchase' | 'pos_sale' | 'online_reserve' | 'online_release' | 'online_deduct' | 'return' | 'adjustment';
  qtyChange: number;
  balanceAfter: number;
  channel: string;
  referenceId?: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorEmail: string;
  action: string;
  entity: string;
  entityId?: string;
  details: string;
  createdAt: string;
}

export interface CartItem {
  product: Product;
  qty: number;
}

export interface SavedAddress extends DeliveryAddress {
  id: string;
  label: string;
  isDefault?: boolean;
}

export interface IntegrationState {
  id: string;
  label: string;
  category: 'payment' | 'courier' | 'sms' | 'whatsapp';
  status: 'not_connected' | 'sandbox' | 'live';
  mode: 'sandbox' | 'live';
  configured: boolean;
  note: string;
}

export interface HeldSale {
  id: string;
  label: string;
  items: { product: Product; batchId: string; batchNumber: string; qty: number; unitPrice: number }[];
  discount: number;
  customerId: string;
  heldAt: string;
}

export interface CashMovement {
  id: string;
  date: string; // YYYY-MM-DD
  direction: 'in' | 'out';
  counterparty: string; // কার কাছ থেকে নিলাম / কাকে দিলাম
  reason: string;
  amount: number;
  note?: string;
  createdAt: string;
}

export interface CashClosing {
  id: string;
  date: string; // YYYY-MM-DD
  openingCash: number;
  cashSales: number;
  onlineSales: number;
  qrSales: number;
  cardSales: number;
  dueCollected: number;
  supplierPaid: number;
  expensesPaid: number;
  manualCashIn: number;
  manualCashOut: number;
  expectedCash: number;
  actualCash: number;
  difference: number; // actualCash - expectedCash
  status: 'matched' | 'over' | 'short';
  note?: string;
  closedBy?: string;
  closedAt: string;
}

export type SupportThreadStatus = 'bot' | 'waiting_agent' | 'agent_active' | 'resolved';
export type SupportSenderType = 'customer' | 'bot' | 'agent';

export interface SupportQuickReply {
  labelBn: string;
  textBn: string;
}

export interface SupportChatConfig {
  enabled?: boolean;
  welcomeMessageBn?: string;
  welcomeMessageEn?: string;
  officeHoursBn?: string;
  officeHoursEn?: string;
  agentAwayNoteBn?: string;
  agentAwayNoteEn?: string;
  cannedReplies?: SupportQuickReply[];
}

export interface SupportThread {
  id: string;
  customerUid: string;
  customerName: string;
  customerPhone?: string;
  authMethod?: 'google' | 'phone' | 'email' | 'guest';
  status: SupportThreadStatus;
  lastMessage: string;
  lastSender: SupportSenderType;
  unreadByAdmin: number;
  unreadByCustomer: number;
  createdAt: string;
  updatedAt: string;
}

export interface SupportMessage {
  id: string;
  sender: SupportSenderType;
  senderName: string;
  text: string;
  quickAction?: string;
  createdAt: string;
}

