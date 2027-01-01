import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Boxes,
  Calculator,
  Database,
  Download,
  FileSpreadsheet,
  ImagePlus,
  LayoutDashboard,
  MessageCircle,
  MessageSquare,
  Package,
  Pencil,
  Percent,
  Phone,
  Plug,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Settings,
  ShoppingCart,
  Tag,
  Trash2,
  TrendingUp,
  Truck,
  UserPlus,
  Users,
  Warehouse,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { getCustomerInterestStatus, INTEREST_MIN_BALANCE, todayDhakaIso } from '../lib/creditInterest';
import { exportCsv, exportJsonBackup, importCsvFile, printThermal58mm } from '../lib/exportUtils';
import { daysUntil, formatBDT, formatDateDhaka, t } from '../lib/i18n';
import { buildSmsUrl, buildWhatsAppUrl, compressImageFile, isSafeMediaUrl } from '../lib/mediaUtils';
import { INITIAL_CATEGORIES } from '../lib/seedData';
import type {
  Account,
  AuditLog,
  Batch,
  BusinessSettings,
  CashClosing,
  CashMovement,
  Coupon,
  CreditRequest,
  Customer,
  CustomerLedgerEntry,
  DeliveryZone,
  Expense,
  IntegrationState,
  JournalEntry,
  Language,
  MessageLog,
  Order,
  OrderStatus,
  Product,
  ProductInternal,
  Purchase,
  ReceiptConfig,
  ReturnRecord,
  StockMovement,
  Supplier,
} from '../lib/types';
import { CashMatchingTab } from './CashMatchingTab';
import { DailySalesTab } from './DailySalesTab';
import { StockManagementTab } from './StockManagementTab';
import { DEFAULT_RECEIPT_CONFIG, ThermalReceipt58 } from './ThermalReceipt58';

type AdminTab =
  | 'dashboard'
  | 'cash-matching'
  | 'daily-sales'
  | 'stock'
  | 'products'
  | 'batches'
  | 'suppliers'
  | 'orders'
  | 'customers'
  | 'promotions'
  | 'receipts'
  | 'integrations'
  | 'messaging'
  | 'accounting'
  | 'reports'
  | 'settings';

const ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Accepted',
  'Preparing',
  'Ready for Pickup',
  'Courier Booking Pending',
  'Booked',
  'Picked Up',
  'In Transit',
  'Out for Delivery',
  'Delivered',
  'Delivery Failed',
  'Returned',
  'Cancelled',
];

interface AdminErpViewProps {
  lang: Language;
  isAdmin: boolean;
  userEmail?: string | null;
  settings: BusinessSettings;
  products: Product[];
  productInternals: ProductInternal[];
  batches: Batch[];
  suppliers: Supplier[];
  purchases: Purchase[];
  orders: Order[];
  customers: Customer[];
  customerLedger: CustomerLedgerEntry[];
  creditRequests: CreditRequest[];
  coupons: Coupon[];
  zones: DeliveryZone[];
  accounts: Account[];
  journalEntries: JournalEntry[];
  expenses: Expense[];
  cashMovements: CashMovement[];
  cashClosings: CashClosing[];
  returns: ReturnRecord[];
  messages: MessageLog[];
  stockMovements: StockMovement[];
  auditLogs: AuditLog[];
  integrations: IntegrationState[];
  onSignIn: () => void;
  onBack: () => void;
  onOpenPos: () => void;
  onSeedStarterData: () => Promise<void>;
  onSaveProduct: (product: Product, internal?: ProductInternal) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onDeleteAllProducts: () => Promise<void>;
  onSaveBatch: (batch: Batch) => Promise<void>;
  onAdjustStock: (product: Product, newStock: number, reason: string) => Promise<void>;
  onRefreshStock: () => Promise<void>;
  onUpdateOrder: (orderId: string, patch: Partial<Order>) => Promise<void>;
  onDeleteOrder: (order: Order, restoreStock: boolean) => Promise<void>;
  onRefundOrder: (order: Order, reason: string) => Promise<void>;
  onRefreshSales: () => Promise<void>;
  onDecideCredit: (req: CreditRequest, approve: boolean) => Promise<void>;
  onCollectDue: (customer: Customer, amount: number) => Promise<void>;
  onSaveCustomer: (customer: Customer, openingDue?: number) => Promise<void>;
  onRunInterestCheck: () => Promise<{ chargedCustomerCount: number; totalInterestAdded: number }>;
  onSaveSupplier: (supplier: Supplier) => Promise<void>;
  onDeleteSupplier: (supplierId: string) => Promise<void>;
  onRecordPurchase: (payload: {
    supplierId: string;
    productId: string;
    invoiceNumber: string;
    batchNumber: string;
    expiryDate: string;
    qty: number;
    unitCost: number;
    paidAmount: number;
    date: string;
  }) => Promise<void>;
  onReturnPurchase: (purchase: Purchase) => Promise<void>;
  onSaveCoupon: (coupon: Coupon) => Promise<void>;
  onSaveSettings: (next: BusinessSettings) => Promise<void>;
  onPostJournal: (entry: JournalEntry) => Promise<void>;
  onSaveExpense: (expense: Expense) => Promise<void>;
  onSaveCashMovement: (movement: CashMovement) => Promise<void>;
  onDeleteCashMovement: (id: string) => Promise<void>;
  onSaveCashClosing: (closing: CashClosing) => Promise<void>;
  onSendMessage: (msg: {
    channel: 'sms' | 'whatsapp';
    recipientPhone: string;
    recipientName: string;
    template: string;
    body: string;
    hasConsent: boolean;
  }) => Promise<void>;
}

interface ProductDraft {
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
  videoUrl: string;
  description: string;
  bnDescription: string;
  purchasePrice: string;
  sellingPrice: string;
  discountPrice: string;
  availableStock: string;
  reorderLevel: string;
  rxRequired: boolean;
  featured: boolean;
  onlineVisible: boolean;
}

const EMPTY_PRODUCT_DRAFT: ProductDraft = {
  id: '',
  name: '',
  bnName: '',
  brand: '',
  generic: '',
  category: 'vitamins',
  manufacturer: '',
  strength: '',
  dosageForm: 'Tablet',
  packSize: '1 Pack',
  barcode: '',
  sku: '',
  imageUrl: '',
  videoUrl: '',
  description: '',
  bnDescription: '',
  purchasePrice: '',
  sellingPrice: '',
  discountPrice: '',
  availableStock: '10',
  reorderLevel: '5',
  rxRequired: false,
  featured: false,
  onlineVisible: true,
};

const SAMPLE_RECEIPT_ORDER: Order = {
  id: 'sample-58',
  orderNumber: 'POS-2026-1042',
  customerUid: 'sample',
  customerName: 'Sample Customer',
  customerPhone: '01700-000000',
  channel: 'pos',
  status: 'Delivered',
  deliveryMethod: 'store_pickup',
  paymentMethod: 'cash',
  paymentStatus: 'paid',
  items: [
    {
      productId: 'prod-1',
      name: 'Daily Multivitamin Supplement',
      bnName: 'দৈনিক মাল্টিভিটামিন সাপ্লিমেন্ট',
      batchNumber: 'MV-2601',
      qty: 2,
      unitPrice: 410,
      lineTotal: 820,
    },
    {
      productId: 'prod-2',
      name: 'Family First Aid Box',
      bnName: 'পারিবারিক ফার্স্ট এইড বক্স',
      batchNumber: 'FA-2602',
      qty: 1,
      unitPrice: 820,
      lineTotal: 820,
    },
  ],
  subtotal: 1640,
  couponDiscount: 40,
  deliveryCharge: 0,
  grandTotal: 1600,
  createdAt: new Date().toISOString(),
};

export function AdminErpView(props: AdminErpViewProps) {
  const {
    lang,
    isAdmin,
    userEmail,
    settings,
    products,
    productInternals,
    batches,
    suppliers,
    purchases,
    orders,
    customers,
    customerLedger,
    creditRequests,
    coupons,
    zones,
    accounts,
    journalEntries,
    expenses,
    cashMovements,
    cashClosings,
    messages,
    stockMovements,
    auditLogs,
    integrations,
  } = props;

  const currentMonthDefault = useMemo(
    () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()).slice(0, 7),
    []
  );

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [statusMsg, setStatusMsg] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState(customers[0]?.id || '');
  const [dueCollectAmount, setDueCollectAmount] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(currentMonthDefault);

  // Add Customer form state
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cAddress, setCAddress] = useState('');
  const [cCreditLimit, setCCreditLimit] = useState('5000');
  const [cOpeningDue, setCOpeningDue] = useState('0');
  const [cInterestRate, setCInterestRate] = useState('0');
  const [cOverdueSince, setCOverdueSince] = useState(() => todayDhakaIso());
  const [cSmsConsent, setCSmsConsent] = useState(true);
  const [cWhatsappConsent, setCWhatsappConsent] = useState(true);
  const [editInterestRate, setEditInterestRate] = useState('0');
  const [editOverdueSince, setEditOverdueSince] = useState('');
  const [editingInterestForId, setEditingInterestForId] = useState('');

  // Add Supplier form state
  const [sName, setSName] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sAddress, setSAddress] = useState('');
  const [sOpeningPayable, setSOpeningPayable] = useState('0');

  // Auto-Stock Purchase form state
  const [pSupId, setPSupId] = useState(suppliers[0]?.id || '');
  const [pProdId, setPProdId] = useState(products[0]?.id || '');
  const [pInvoice, setPInvoice] = useState('');
  const [pBatchNo, setPBatchNo] = useState('');
  const [pExpiry, setPExpiry] = useState('2027-12-31');
  const [pQty, setPQty] = useState('10');
  const [pUnitCost, setPUnitCost] = useState('');
  const [pPaid, setPPaid] = useState('');
  const [pDate, setPDate] = useState(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()));
  const [confirmReturnPurchaseId, setConfirmReturnPurchaseId] = useState<string | null>(null);
  const [confirmDeleteSupplierId, setConfirmDeleteSupplierId] = useState<string | null>(null);
  const [confirmDeleteAllOpen, setConfirmDeleteAllOpen] = useState(false);
  const [confirmDeleteAllText, setConfirmDeleteAllText] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [showAdvancedProduct, setShowAdvancedProduct] = useState(false);

  // Full Product CRUD draft state
  const [draft, setDraft] = useState<ProductDraft>(EMPTY_PRODUCT_DRAFT);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Batch form state
  const [batchProdId, setBatchProdId] = useState(products[0]?.id || 'prod-1');
  const [batchNo, setBatchNo] = useState('');
  const [batchExp, setBatchExp] = useState('2027-06-30');
  const [batchQty, setBatchQty] = useState('20');

  // Journal form state
  const [jDesc, setJDesc] = useState('');
  const [jDebitAcc, setJDebitAcc] = useState('1010');
  const [jCreditAcc, setJCreditAcc] = useState('4010');
  const [jAmount, setJAmount] = useState('');

  // Expense form state
  const [expCat, setExpCat] = useState('Utilities');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');

  // Messaging form state
  const [msgChannel, setMsgChannel] = useState<'sms' | 'whatsapp'>('sms');
  const [msgPhone, setMsgPhone] = useState('');
  const [msgTemplate, setMsgTemplate] = useState('order_confirmation');
  const [msgBody, setMsgBody] = useState('');
  const [msgConsent, setMsgConsent] = useState(true);

  // Coupon form state
  const [cpnCode, setCpnCode] = useState('');
  const [cpnValue, setCpnValue] = useState('10');
  const [cpnMin, setCpnMin] = useState('500');

  // Settings & Receipt Designer state
  const [draftSettings, setDraftSettings] = useState<BusinessSettings>(settings);
  const [draftReceipt, setDraftReceipt] = useState<ReceiptConfig>({
    ...DEFAULT_RECEIPT_CONFIG,
    ...(settings.receiptConfig || {}),
  });
  const [previewLang, setPreviewLang] = useState<Language>(lang);

  const navItems: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'dashboard', label: t(lang, 'ড্যাশবোর্ড', 'Dashboard'), icon: LayoutDashboard },
    { id: 'cash-matching', label: t(lang, 'ক্যাশ ম্যাচিং', 'Cash Matching'), icon: Calculator },
    { id: 'daily-sales', label: t(lang, 'ডেইলি সেলস হিস্ট্রি', 'Daily Sales History'), icon: Receipt },
    { id: 'stock', label: t(lang, 'স্টক ম্যানেজমেন্ট', 'Stock'), icon: Warehouse },
    { id: 'products', label: t(lang, 'পণ্য ও মিডিয়া', 'Products'), icon: Package },
    { id: 'batches', label: t(lang, 'ব্যাচ ও মেয়াদ', 'Batches & Expiry'), icon: Boxes },
    { id: 'suppliers', label: t(lang, 'সাপ্লায়ার ও ক্রয়', 'Suppliers'), icon: Truck },
    { id: 'orders', label: t(lang, 'অনলাইন অর্ডার', 'Online Orders'), icon: ShoppingCart },
    { id: 'customers', label: t(lang, 'গ্রাহক ও লেজার', 'Customers & Due'), icon: Users },
    { id: 'promotions', label: t(lang, 'কুপন ও ডেলিভারি', 'Promos & Zones'), icon: Tag },
    { id: 'receipts', label: t(lang, 'রশিদ ডিজাইন (58mm)', 'Receipt Designer'), icon: Printer },
    { id: 'integrations', label: t(lang, 'পেমেন্ট ও কুরিয়ার', 'Gateways & Couriers'), icon: Plug },
    { id: 'messaging', label: t(lang, 'SMS ও WhatsApp', 'Messaging'), icon: MessageSquare },
    { id: 'accounting', label: t(lang, 'ডাবল-এন্ট্রি হিসাব', 'Accounting'), icon: BookOpen },
    { id: 'reports', label: t(lang, 'রিপোর্ট ও CSV', 'Reports'), icon: BarChart3 },
    { id: 'settings', label: t(lang, 'লোগো, ব্যানার ও সেটিংস', 'Branding & Settings'), icon: Settings },
  ];

  const stats = useMemo(() => {
    const posSales = orders.filter((o) => o.channel === 'pos').reduce((s, o) => s + o.grandTotal, 0);
    const webSales = orders.filter((o) => o.channel === 'web').reduce((s, o) => s + o.grandTotal, 0);
    const androidSales = orders.filter((o) => o.channel === 'android').reduce((s, o) => s + o.grandTotal, 0);
    const lowStock = products.filter((p) => p.availableStock <= p.reorderLevel).length;
    const expiring30 = batches.filter((b) => {
      const d = daysUntil(b.expiryDate);
      return d >= 0 && d <= 30 && b.availableQty > 0;
    }).length;
    const expiredCount = batches.filter((b) => daysUntil(b.expiryDate) < 0 && b.availableQty > 0).length;
    const totalDue = customers.reduce((s, c) => s + c.dueBalance, 0);
    const invValuation = batches
      .filter((b) => daysUntil(b.expiryDate) >= 0)
      .reduce((s, b) => s + b.availableQty * b.purchasePrice, 0);

    return {
      totalSales: posSales + webSales + androidSales,
      posSales,
      webSales,
      androidSales,
      lowStock,
      expiring30,
      expiredCount,
      totalDue,
      invValuation,
      pendingOrders: orders.filter((o) => o.status === 'Pending').length,
      pendingCredits: creditRequests.filter((r) => r.status === 'pending').length,
    };
  }, [orders, products, batches, customers, creditRequests]);

  const channelChartData = [
    { channel: 'Physical POS', sales: stats.posSales },
    { channel: 'Online Web', sales: stats.webSales },
    { channel: 'Android App', sales: stats.androidSales },
  ];

  const trialBalance = useMemo(() => {
    const drTotal = accounts
      .filter((a) => a.type === 'asset' || a.type === 'expense')
      .reduce((s, a) => s + a.balance, 0);
    const crTotal = accounts
      .filter((a) => a.type === 'liability' || a.type === 'equity' || a.type === 'revenue')
      .reduce((s, a) => s + a.balance, 0);
    return { drTotal, crTotal };
  }, [accounts]);

  const productProfitRows = useMemo(() => {
    const costMap = new Map<string, number>();
    productInternals.forEach((pi) => costMap.set(pi.productId, pi.purchasePrice));
    const agg = new Map<string, { productId: string; name: string; qtySold: number; revenue: number; cost: number }>();

    orders
      .filter((o) => o.status !== 'Cancelled' && o.status !== 'Returned')
      .forEach((o) => {
        o.items.forEach((it) => {
          const prev = agg.get(it.productId) || {
            productId: it.productId,
            name: lang === 'bn' && it.bnName ? it.bnName : it.name,
            qtySold: 0,
            revenue: 0,
            cost: 0,
          };
          const unitCost = costMap.get(it.productId) ?? 0;
          prev.qtySold += it.qty;
          prev.revenue += it.lineTotal;
          prev.cost += unitCost * it.qty;
          agg.set(it.productId, prev);
        });
      });

    return Array.from(agg.values())
      .map((r) => {
        const profit = Number((r.revenue - r.cost).toFixed(2));
        const marginPct = r.revenue > 0 ? Number(((profit / r.revenue) * 100).toFixed(1)) : 0;
        return { ...r, profit, marginPct };
      })
      .sort((a, b) => b.profit - a.profit);
  }, [orders, productInternals, lang]);

  const monthlyProfitSummary = useMemo(() => {
    const costMap = new Map<string, number>();
    productInternals.forEach((pi) => costMap.set(pi.productId, pi.purchasePrice));

    const monthOrders = orders.filter(
      (o) => o.status !== 'Cancelled' && o.status !== 'Returned' && o.createdAt.slice(0, 7) === selectedMonth
    );
    const revenue = monthOrders.reduce((s, o) => s + o.grandTotal, 0);
    const cogs = monthOrders.reduce(
      (s, o) => s + o.items.reduce((is, it) => is + (costMap.get(it.productId) ?? 0) * it.qty, 0),
      0
    );
    const grossProfit = Number((revenue - cogs).toFixed(2));
    const operatingExpenses = expenses
      .filter((e) => e.date.slice(0, 7) === selectedMonth)
      .reduce((s, e) => s + e.amount, 0);
    const netProfit = Number((grossProfit - operatingExpenses).toFixed(2));

    return {
      orderCount: monthOrders.length,
      revenue: Number(revenue.toFixed(2)),
      cogs: Number(cogs.toFixed(2)),
      grossProfit,
      operatingExpenses: Number(operatingExpenses.toFixed(2)),
      netProfit,
    };
  }, [orders, expenses, productInternals, selectedMonth]);

  const supplierSummaryRows = useMemo(() => {
    return suppliers.map((s) => {
      const invs = purchases.filter((p) => p.supplierId === s.id && p.type === 'invoice');
      const rets = purchases.filter((p) => p.supplierId === s.id && p.type === 'return');
      const totalPurchased = invs.reduce((sum, p) => sum + p.totalAmount, 0);
      const totalPaid = invs.reduce((sum, p) => sum + p.paidAmount, 0);
      const totalReturned = rets.reduce((sum, p) => sum + p.totalAmount, 0);
      return {
        supplier: s,
        invoiceCount: invs.length,
        totalPurchased: Number(totalPurchased.toFixed(2)),
        totalPaid: Number(totalPaid.toFixed(2)),
        totalReturned: Number(totalReturned.toFixed(2)),
        netPurchased: Number((totalPurchased - totalReturned).toFixed(2)),
        payableBalance: s.payableBalance,
      };
    });
  }, [suppliers, purchases]);

  const monthlyPurchaseSummary = useMemo(() => {
    const monthInvs = purchases.filter((p) => p.type === 'invoice' && p.date.slice(0, 7) === selectedMonth);
    const monthRets = purchases.filter((p) => p.type === 'return' && p.date.slice(0, 7) === selectedMonth);
    const totalPurchased = monthInvs.reduce((s, p) => s + p.totalAmount, 0);
    const totalPaid = monthInvs.reduce((s, p) => s + p.paidAmount, 0);
    const totalReturned = monthRets.reduce((s, p) => s + p.totalAmount, 0);
    return {
      invoiceCount: monthInvs.length,
      returnCount: monthRets.length,
      totalPurchased: Number(totalPurchased.toFixed(2)),
      totalPaid: Number(totalPaid.toFixed(2)),
      totalReturned: Number(totalReturned.toFixed(2)),
      netPurchased: Number((totalPurchased - totalReturned).toFixed(2)),
    };
  }, [purchases, selectedMonth]);

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#F4F7F5] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#D8E3DE] rounded-2xl p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-[#0F1F1A]">
            {t(lang, 'Owner Admin ERP — অ্যাক্সেস সংরক্ষিত', 'Owner Admin ERP — Restricted')}
          </h1>
          <p className="text-sm text-[#4C635A]">
            {userEmail
              ? t(lang, `বর্তমান অ্যাকাউন্ট (${userEmail}) অ্যাডমিন হিসেবে অনুমোদিত নয়।`, `Signed in as ${userEmail}, which does not have Owner Admin access.`)
              : t(lang, 'সম্পূর্ণ ERP, হিসাবরক্ষণ, ইনভেন্টরি ও সেটিংস দেখতে Owner Google অ্যাকাউন্ট দিয়ে সাইন ইন করুন।', 'Sign in with the verified Owner Google account to manage inventory, accounting, and orders.')}
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button type="button" onClick={props.onBack} className="px-4 py-2 text-sm border border-[#D8E3DE] rounded-lg">
              {t(lang, 'স্টোরে ফিরে যান', 'Back to Store')}
            </button>
            <button type="button" onClick={props.onSignIn} className="px-4 py-2 text-sm font-semibold text-white bg-[#0B6E52] rounded-lg">
              {t(lang, 'Google সাইন ইন', 'Sign in')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleEditProduct = (p: Product) => {
    const internal = productInternals.find((pi) => pi.productId === p.id);
    setDraft({
      id: p.id,
      name: p.name,
      bnName: p.bnName,
      brand: p.brand,
      generic: p.generic,
      category: p.category,
      manufacturer: p.manufacturer,
      strength: p.strength,
      dosageForm: p.dosageForm,
      packSize: p.packSize,
      barcode: p.barcode,
      sku: p.sku,
      imageUrl: p.imageUrl,
      videoUrl: p.videoUrl || '',
      description: p.description,
      bnDescription: p.bnDescription,
      purchasePrice: internal ? String(internal.purchasePrice) : '',
      sellingPrice: String(p.sellingPrice),
      discountPrice: p.discountPrice ? String(p.discountPrice) : '',
      availableStock: String(p.availableStock),
      reorderLevel: String(p.reorderLevel),
      rxRequired: p.rxRequired,
      featured: p.featured,
      onlineVisible: p.onlineVisible,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveProductDraft = async () => {
    if (!draft.name.trim() || !draft.sku.trim()) {
      setStatusMsg(t(lang, 'পণ্যের নাম ও SKU অবশ্যই দিতে হবে।', 'Product Name and SKU are required.'));
      return;
    }
    const id = draft.id || `prod-${Date.now()}`;
    const safeImg = draft.imageUrl.trim() && isSafeMediaUrl(draft.imageUrl.trim()) ? draft.imageUrl.trim() : '';
    const product: Product = {
      id,
      name: draft.name.trim(),
      bnName: draft.bnName.trim() || draft.name.trim(),
      brand: draft.brand.trim() || 'General',
      generic: draft.generic.trim() || 'Verify in Admin',
      category: draft.category || 'vitamins',
      manufacturer: draft.manufacturer.trim() || 'Update via Admin',
      strength: draft.strength.trim() || 'Standard',
      dosageForm: draft.dosageForm.trim() || 'Unit',
      packSize: draft.packSize.trim() || '1 Pack',
      barcode: draft.barcode.trim() || id,
      sku: draft.sku.trim(),
      imageUrl: safeImg,
      videoUrl: draft.videoUrl.trim() || '',
      description: draft.description.trim(),
      bnDescription: draft.bnDescription.trim(),
      sellingPrice: Math.max(0, Number(draft.sellingPrice) || 0),
      ...(Number(draft.discountPrice) > 0 ? { discountPrice: Number(draft.discountPrice) } : {}),
      availableStock: Math.max(0, Number(draft.availableStock) || 0),
      reservedStock: 0,
      reorderLevel: Math.max(0, Number(draft.reorderLevel) || 5),
      rxRequired: draft.rxRequired,
      featured: draft.featured,
      bestSeller: false,
      newArrival: !draft.id,
      onlineVisible: draft.onlineVisible,
    };

    const internal: ProductInternal = {
      productId: id,
      purchasePrice: Math.max(0, Number(draft.purchasePrice) || 0),
      supplierId: suppliers[0]?.id || '',
      supplierName: suppliers[0]?.name || '',
    };

    await props.onSaveProduct(product, internal);
    setStatusMsg(draft.id ? t(lang, 'পণ্য সফলভাবে আপডেট হয়েছে।', 'Product updated successfully.') : t(lang, 'নতুন পণ্য সফলভাবে যুক্ত হয়েছে।', 'New product added successfully.'));
    setDraft(EMPTY_PRODUCT_DRAFT);
  };

  const handleImageUpload = async (file: File | undefined, onDone: (dataUrl: string) => void, maxDim = 640) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, maxDim, 0.78);
      onDone(dataUrl);
      setStatusMsg(t(lang, 'ছবি সংযুক্ত করা হয়েছে — সংরক্ষণ করতে Save চাপুন।', 'Image attached — click Save to persist.'));
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Image upload failed.');
    }
  };

  const handleCsvImport = async (file?: File) => {
    if (!file) return;
    try {
      const rows = await importCsvFile(file);
      let imported = 0;
      for (const r of rows) {
        if (!r.name || !r.sku) continue;
        const id = `prod-csv-${Date.now()}-${imported}`;
        await props.onSaveProduct({
          id,
          name: r.name,
          bnName: r.bnName || r.name,
          brand: r.brand || 'General',
          generic: r.generic || 'Verify in Admin',
          category: r.category || 'vitamins',
          manufacturer: r.manufacturer || 'Update via Admin',
          strength: r.strength || 'Standard',
          dosageForm: r.dosageForm || 'Unit',
          packSize: r.packSize || '1 Pack',
          barcode: r.barcode || id,
          sku: r.sku,
          imageUrl: r.imageUrl && isSafeMediaUrl(r.imageUrl) ? r.imageUrl : '',
          videoUrl: r.videoUrl || '',
          description: r.description || '',
          bnDescription: r.bnDescription || '',
          sellingPrice: Number(r.sellingPrice) || 0,
          availableStock: Number(r.availableStock) || 0,
          reservedStock: 0,
          reorderLevel: Number(r.reorderLevel) || 5,
          rxRequired: r.rxRequired === 'true',
          featured: false,
          bestSeller: false,
          newArrival: true,
          onlineVisible: true,
        });
        imported += 1;
      }
      setStatusMsg(`Imported ${imported} products from CSV.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'CSV import failed.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7F5] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-[#D8E3DE] flex flex-col shrink-0 no-print">
        <div className="px-5 h-16 border-b border-[#D8E3DE] flex items-center justify-between gap-2">
          <button type="button" onClick={props.onBack} className="inline-flex items-center gap-2 text-sm font-bold text-[#064030] truncate">
            {isSafeMediaUrl(settings.logoUrl) ? (
              <img src={settings.logoUrl} alt="" referrerPolicy="no-referrer" className="w-7 h-7 rounded object-cover shrink-0 border border-[#D8E3DE]" />
            ) : (
              <ArrowLeft className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">{lang === 'bn' ? settings.businessNameBn : settings.businessName}</span>
          </button>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setStatusMsg('');
                }}
                className={`flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 text-left ${
                  tab === item.id
                    ? 'bg-[#EEF7F3] text-[#0B6E52] font-semibold'
                    : 'text-[#4C635A] hover:bg-[#F4F7F5] hover:text-[#0F1F1A]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:block mt-auto p-4 border-t border-[#D8E3DE] space-y-2">
          <button
            type="button"
            onClick={props.onOpenPos}
            className="w-full py-2.5 text-xs font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
          >
            Open Windows POS
          </button>
          <p className="text-[11px] text-[#6E857C] truncate">{userEmail}</p>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-5 md:p-8 max-w-[1280px] w-full space-y-6 overflow-x-hidden no-print">
        {statusMsg && (
          <div className="px-4 py-2.5 text-sm bg-[#EEF7F3] border border-[#C6E3D7] text-[#0F1F1A] rounded-lg">
            {statusMsg}
          </div>
        )}

        {tab === 'dashboard' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-[#0F1F1A]">{t(lang, 'ব্যবসায়িক ড্যাশবোর্ড', 'Business Overview')}</h1>
                <p className="text-sm text-[#4C635A]">Asia/Dhaka · {formatDateDhaka(new Date())} · BDT (৳)</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTab('cash-matching')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
                >
                  <Calculator className="w-4 h-4" />
                  {t(lang, 'ক্যাশ ম্যাচিং (দিন শেষের হিসাব)', 'Open Cash Matching')}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await props.onSeedStarterData();
                    setStatusMsg('Starter catalog, batches, delivery zones, and Chart of Accounts initialized in Firestore.');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-white border border-[#0B6E52] text-[#0B6E52] rounded-lg hover:bg-[#EEF7F3]"
                >
                  <Database className="w-4 h-4" />
                  {t(lang, 'প্রাথমিক ডেটা সেটআপ', 'Sync Starter Data to Firestore')}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-5">
                <p className="text-xs text-[#4C635A]">Total Sales (All Channels)</p>
                <p className="text-2xl font-bold text-[#0F1F1A] mt-1">{formatBDT(stats.totalSales)}</p>
              </div>
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-5">
                <p className="text-xs text-[#4C635A]">Inventory Valuation (Active)</p>
                <p className="text-2xl font-bold text-[#0F1F1A] mt-1">{formatBDT(stats.invValuation)}</p>
              </div>
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-5">
                <p className="text-xs text-[#4C635A]">Pending Online Orders</p>
                <p className="text-2xl font-bold text-[#0B6E52] mt-1">{stats.pendingOrders}</p>
              </div>
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-5">
                <p className="text-xs text-[#4C635A]">Customer Due Receivable</p>
                <p className="text-2xl font-bold text-[#0F1F1A] mt-1">{formatBDT(stats.totalDue)}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white border border-[#D8E3DE] rounded-xl p-6">
                <h2 className="text-base font-semibold mb-4">Sales by Channel (৳)</h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={channelChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EDF2F0" />
                      <XAxis dataKey="channel" tick={{ fontSize: 12, fill: '#4C635A' }} />
                      <YAxis tick={{ fontSize: 12, fill: '#4C635A' }} />
                      <Tooltip />
                      <Bar dataKey="sales" fill="#0B6E52" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-4">
                <h2 className="text-base font-semibold">Alerts & Action Queue</h2>
                <div className="divide-y divide-[#EDF2F0] text-sm tabular-nums">
                  <div className="py-2.5 flex justify-between">
                    <span className="text-[#4C635A]">Expiring within 30 days</span>
                    <span className="font-semibold text-[#9A5B00]">{stats.expiring30} batches</span>
                  </div>
                  <div className="py-2.5 flex justify-between">
                    <span className="text-[#4C635A]">Expired (blocked from sale)</span>
                    <span className="font-semibold text-[#B91C1C]">{stats.expiredCount} batches</span>
                  </div>
                  <div className="py-2.5 flex justify-between">
                    <span className="text-[#4C635A]">Low stock products</span>
                    <span className="font-semibold">{stats.lowStock} items</span>
                  </div>
                  <div className="py-2.5 flex justify-between">
                    <span className="text-[#4C635A]">Credit approval requests</span>
                    <span className="font-semibold text-[#0B6E52]">{stats.pendingCredits} pending</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Monthly Profit & Purchase Pulse */}
            <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-5 h-5 text-[#0B6E52]" />
                  <h2 className="text-base font-semibold text-[#0F1F1A]">
                    {t(lang, 'মাসিক লাভ ও ক্রয়ের সারসংক্ষেপ', 'Monthly Profit & Purchase Summary')}
                  </h2>
                </div>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-[#D8E3DE] rounded-lg bg-white"
                />
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 tabular-nums">
                <div className="p-4 bg-[#F4F7F5] rounded-lg">
                  <p className="text-xs text-[#4C635A]">{t(lang, 'মাসিক বিক্রি', 'Monthly Revenue')}</p>
                  <p className="text-lg font-bold text-[#0F1F1A] mt-1">{formatBDT(monthlyProfitSummary.revenue)}</p>
                </div>
                <div className="p-4 bg-[#F4F7F5] rounded-lg">
                  <p className="text-xs text-[#4C635A]">{t(lang, 'ক্রয়মূল্য (COGS)', 'Est. COGS')}</p>
                  <p className="text-lg font-bold text-[#0F1F1A] mt-1">{formatBDT(monthlyProfitSummary.cogs)}</p>
                </div>
                <div className="p-4 bg-[#F4F7F5] rounded-lg">
                  <p className="text-xs text-[#4C635A]">{t(lang, 'মাসিক খরচ', 'Operating Expenses')}</p>
                  <p className="text-lg font-bold text-[#0F1F1A] mt-1">{formatBDT(monthlyProfitSummary.operatingExpenses)}</p>
                </div>
                <div className="p-4 bg-[#EEF7F3] rounded-lg">
                  <p className="text-xs text-[#0B6E52]">{t(lang, 'নিট লাভ', 'Monthly Net Profit')}</p>
                  <p className={`text-lg font-bold mt-1 ${monthlyProfitSummary.netProfit < 0 ? 'text-[#B91C1C]' : 'text-[#0B6E52]'}`}>
                    {formatBDT(monthlyProfitSummary.netProfit)}
                  </p>
                </div>
                <div className="p-4 bg-[#F4F7F5] rounded-lg">
                  <p className="text-xs text-[#4C635A]">{t(lang, 'মাসিক মোট ক্রয়', 'Monthly Purchases')}</p>
                  <p className="text-lg font-bold text-[#0F1F1A] mt-1">{formatBDT(monthlyPurchaseSummary.netPurchased)}</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'cash-matching' && (
          <CashMatchingTab
            lang={lang}
            userEmail={userEmail}
            orders={orders}
            customerLedger={customerLedger}
            purchases={purchases}
            expenses={expenses}
            cashMovements={cashMovements}
            cashClosings={cashClosings}
            onSaveCashMovement={props.onSaveCashMovement}
            onDeleteCashMovement={props.onDeleteCashMovement}
            onSaveCashClosing={props.onSaveCashClosing}
            onStatus={setStatusMsg}
          />
        )}

        {tab === 'daily-sales' && (
          <DailySalesTab
            lang={lang}
            settings={settings}
            orders={orders}
            products={products}
            productInternals={productInternals}
            customers={customers}
            onDeleteOrder={props.onDeleteOrder}
            onRefundOrder={props.onRefundOrder}
            onRefreshSales={props.onRefreshSales}
            onSendMessage={props.onSendMessage}
            onStatus={setStatusMsg}
          />
        )}

        {tab === 'stock' && (
          <StockManagementTab
            lang={lang}
            settings={settings}
            products={products}
            productInternals={productInternals}
            batches={batches}
            stockMovements={stockMovements}
            onAdjustStock={props.onAdjustStock}
            onRefreshStock={props.onRefreshStock}
            onStatus={setStatusMsg}
          />
        )}

        {tab === 'products' && (() => {
          const pq = productSearch.trim().toLowerCase();
          const filteredProducts = products.filter(
            (p) =>
              !pq ||
              p.name.toLowerCase().includes(pq) ||
              p.bnName.toLowerCase().includes(pq) ||
              p.sku.toLowerCase().includes(pq) ||
              p.barcode.toLowerCase().includes(pq)
          );
          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold">{t(lang, 'দ্রুত পণ্য ব্যবস্থাপনা', 'Fast Product Management')}</h1>
                  <p className="text-xs text-[#4C635A]">
                    {t(lang, 'মোট পণ্য:', 'Total:')} <strong>{products.length}</strong> · {t(lang, 'যেকোনো পণ্যের নামে ক্লিক করলেই ১ ক্লিকে এডিট হবে।', 'Click any product row for 1-click edit.')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#D8E3DE] rounded-lg hover:bg-[#F4F7F5]">
                    <FileSpreadsheet className="w-4 h-4" /> Import CSV
                    <input type="file" accept=".csv" className="hidden" onChange={(e) => handleCsvImport(e.target.files?.[0])} />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      exportCsv(
                        'rubaiya-products.csv',
                        products.map((p) => ({
                          sku: p.sku,
                          name: p.name,
                          bnName: p.bnName,
                          brand: p.brand,
                          category: p.category,
                          sellingPrice: p.sellingPrice,
                          availableStock: p.availableStock,
                          imageUrl: p.imageUrl,
                          videoUrl: p.videoUrl || '',
                          rxRequired: p.rxRequired,
                        }))
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0B6E52] rounded-lg"
                  >
                    <Download className="w-4 h-4" /> Export CSV
                  </button>
                  {products.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteAllOpen((v) => !v);
                        setConfirmDeleteAllText('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg hover:bg-[#FEE2E2]"
                    >
                      <Trash2 className="w-4 h-4" /> {t(lang, 'সকল পণ্য ডিলিট', 'Delete All')}
                    </button>
                  )}
                </div>
              </div>

              {confirmDeleteAllOpen && (
                <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-xl flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#991B1B] space-y-0.5">
                    <p className="font-bold">
                      {t(lang, `সতর্কতা: মোট ${products.length}টি পণ্য স্থায়ীভাবে মুছে যাবে!`, `Warning: This will permanently delete all ${products.length} products.`)}
                    </p>
                    <p>{t(lang, 'নিশ্চিত করতে নিচে DELETE লিখুন:', 'Type DELETE to confirm:')}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      value={confirmDeleteAllText}
                      onChange={(e) => setConfirmDeleteAllText(e.target.value)}
                      placeholder="DELETE"
                      className="w-28 px-2.5 py-1.5 text-xs font-mono bg-white border border-[#FCA5A5] rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={confirmDeleteAllText.trim().toUpperCase() !== 'DELETE'}
                      onClick={async () => {
                        await props.onDeleteAllProducts();
                        setConfirmDeleteAllOpen(false);
                        setConfirmDeleteAllText('');
                        setDraft(EMPTY_PRODUCT_DRAFT);
                        setStatusMsg(t(lang, 'সকল পণ্য সফলভাবে মুছে ফেলা হয়েছে।', 'All products deleted.'));
                      }}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] rounded-lg disabled:opacity-40"
                    >
                      {t(lang, 'নিশ্চিত ডিলিট', 'Confirm Delete All')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteAllOpen(false);
                        setConfirmDeleteAllText('');
                      }}
                      className="px-3 py-1.5 text-xs bg-white border border-[#D8E3DE] rounded-lg"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Fast Add / 1-Click Edit Product Form */}
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold text-[#0F1F1A] text-sm">
                    {draft.id ? t(lang, `সম্পাদনা: ${draft.bnName || draft.name}`, `Editing: ${draft.name}`) : t(lang, 'দ্রুত নতুন পণ্য যুক্ত করুন', 'Quick Add Product')}
                  </h2>
                  <div className="flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => setShowAdvancedProduct((v) => !v)}
                      className="text-[#0B6E52] font-medium underline"
                    >
                      {showAdvancedProduct ? t(lang, 'অতিরিক্ত অপশন লুকান', 'Hide Details') : t(lang, 'ছবি / ভিডিও / বিস্তারিত', 'Image / Video / Details')}
                    </button>
                    {draft.id && (
                      <button
                        type="button"
                        onClick={() => setDraft(EMPTY_PRODUCT_DRAFT)}
                        className="text-[#4C635A] underline"
                      >
                        {t(lang, 'নতুন পণ্য', 'Cancel & New')}
                      </button>
                    )}
                  </div>
                </div>

                {/* Essential fast fields with side-by-side Cost, Selling & Offer Price */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                  <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Product Name (EN) *" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  <input value={draft.bnName} onChange={(e) => setDraft({ ...draft, bnName: e.target.value })} placeholder="পণ্যের নাম (বাংলা)" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  <input value={draft.sku} onChange={(e) => setDraft({ ...draft, sku: e.target.value })} placeholder="SKU * (e.g. RP-007)" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg font-mono" />
                  <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg bg-white">
                    {INITIAL_CATEGORIES.map((c) => (
                      <option key={c.slug} value={c.slug}>{lang === 'bn' ? c.bnName : c.name}</option>
                    ))}
                  </select>

                  <input type="number" value={draft.purchasePrice} onChange={(e) => setDraft({ ...draft, purchasePrice: e.target.value })} placeholder="কেনা দাম (৳) [গোপন]" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  <input type="number" value={draft.sellingPrice} onChange={(e) => setDraft({ ...draft, sellingPrice: e.target.value })} placeholder="বিক্রয় / আসল দাম (৳) *" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  <input type="number" value={draft.discountPrice} onChange={(e) => setDraft({ ...draft, discountPrice: e.target.value })} placeholder="অনলাইন অফার দাম (৳)" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  <input type="number" value={draft.availableStock} onChange={(e) => setDraft({ ...draft, availableStock: e.target.value })} placeholder="স্টক সংখ্যা" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                </div>

                {/* Live admin margin & online discount preview */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="text-xs text-[#4C635A] tabular-nums flex flex-wrap items-center gap-3">
                    {(() => {
                      const cost = Number(draft.purchasePrice) || 0;
                      const sell = Number(draft.sellingPrice) || 0;
                      const offer = Number(draft.discountPrice) || 0;
                      const effective = offer > 0 && offer < sell ? offer : sell;
                      const profit = effective - cost;
                      const margin = effective > 0 && cost > 0 ? Math.round((profit / effective) * 100) : 0;
                      const discPct = offer > 0 && offer < sell ? Math.round(((sell - offer) / sell) * 100) : 0;
                      return (
                        <>
                          {sell > 0 && cost > 0 && (
                            <span className={profit < 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#0B6E52] font-semibold'}>
                              {t(lang, `লাভ: ${formatBDT(profit)} (${margin}%)`, `Profit: ${formatBDT(profit)} (${margin}%)`)}
                            </span>
                          )}
                          {discPct > 0 && (
                            <span className="text-[#9A5B00] font-medium">
                              {t(lang, `অনলাইনে দেখাবে: ${formatBDT(offer)} (আসল ${formatBDT(sell)} · -${discPct}%)`, `Online display: ${formatBDT(offer)} (was ${formatBDT(sell)} · -${discPct}%)`)}
                            </span>
                          )}
                        </>
                      );
                    })()}
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveProductDraft}
                    className="px-5 py-2 text-sm font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
                  >
                    {draft.id ? t(lang, 'আপডেট করুন', 'Update') : t(lang, '+ পণ্য যোগ করুন', '+ Add Product')}
                  </button>
                </div>

                {/* Collapsible Advanced Media / Details */}
                {(showAdvancedProduct || draft.id) && (
                  <div className="space-y-3 pt-3 border-t border-[#EDF2F0]">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                      <input value={draft.brand} onChange={(e) => setDraft({ ...draft, brand: e.target.value })} placeholder="Brand" className="px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg" />
                      <input value={draft.generic} onChange={(e) => setDraft({ ...draft, generic: e.target.value })} placeholder="Generic Name" className="px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg" />
                      <input type="number" value={draft.discountPrice} onChange={(e) => setDraft({ ...draft, discountPrice: e.target.value })} placeholder="Discount Price (৳)" className="px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg" />
                      <input value={draft.barcode} onChange={(e) => setDraft({ ...draft, barcode: e.target.value })} placeholder="Barcode" className="px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg font-mono" />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                      <div className="md:col-span-5 flex gap-2">
                        <input
                          value={draft.imageUrl}
                          onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })}
                          placeholder="Image URL https://..."
                          className="flex-1 px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg"
                        />
                        <label className="cursor-pointer inline-flex items-center gap-1 px-3 py-2 text-xs font-medium bg-[#EEF7F3] text-[#0B6E52] rounded-lg hover:bg-[#DCF2E9] shrink-0">
                          <ImagePlus className="w-4 h-4" /> Upload
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => handleImageUpload(e.target.files?.[0], (url) => setDraft((d) => ({ ...d, imageUrl: url })))}
                          />
                        </label>
                      </div>
                      <input
                        value={draft.videoUrl}
                        onChange={(e) => setDraft({ ...draft, videoUrl: e.target.value })}
                        placeholder="Video URL (YouTube / Vimeo / MP4)"
                        className="md:col-span-5 px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg"
                      />
                      <div className="md:col-span-2 flex justify-center">
                        <div className="w-16 h-12 rounded-lg border border-[#D8E3DE] bg-[#F4F7F5] overflow-hidden flex items-center justify-center">
                          {isSafeMediaUrl(draft.imageUrl) ? (
                            <img src={draft.imageUrl} alt="Preview" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-[10px] text-[#6E857C]">No Img</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-[#273D35]">
                      <label className="inline-flex items-center gap-1.5">
                        <input type="checkbox" checked={draft.onlineVisible} onChange={(e) => setDraft({ ...draft, onlineVisible: e.target.checked })} />
                        Online Visible
                      </label>
                      <label className="inline-flex items-center gap-1.5">
                        <input type="checkbox" checked={draft.featured} onChange={(e) => setDraft({ ...draft, featured: e.target.checked })} />
                        Featured
                      </label>
                      <label className="inline-flex items-center gap-1.5">
                        <input type="checkbox" checked={draft.rxRequired} onChange={(e) => setDraft({ ...draft, rxRequired: e.target.checked })} />
                        Rx Required
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Search Bar + Fast 1-Click Edit Table */}
              <div className="bg-white border border-[#D8E3DE] rounded-xl overflow-x-auto">
                <div className="p-3 border-b border-[#EDF2F0] flex items-center justify-between gap-3">
                  <input
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder={t(lang, 'পণ্য খুঁজুন (নাম, SKU, বারকোড)...', 'Filter products (name, SKU, barcode)...')}
                    className="max-w-sm w-full px-3 py-1.5 text-xs bg-[#F4F7F5] border border-[#D8E3DE] rounded-lg"
                  />
                  <span className="text-xs text-[#6E857C] tabular-nums">{filteredProducts.length} items</span>
                </div>
                <table className="w-full text-sm">
                  <thead className="bg-[#F4F7F5] text-left text-xs text-[#4C635A] border-b border-[#D8E3DE]">
                    <tr>
                      <th className="py-2.5 px-4">Product (Click to Edit)</th>
                      <th className="py-2.5 px-4">SKU</th>
                      <th className="py-2.5 px-4 text-right">Cost</th>
                      <th className="py-2.5 px-4 text-right">Price</th>
                      <th className="py-2.5 px-4 text-right">Stock</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
                    {filteredProducts.map((p) => {
                      const internal = productInternals.find((pi) => pi.productId === p.id);
                      const isEditing = draft.id === p.id;
                      return (
                        <tr
                          key={p.id}
                          className={`cursor-pointer transition-colors ${isEditing ? 'bg-[#EEF7F3]' : 'hover:bg-[#FAFCFB]'}`}
                          onClick={() => handleEditProduct(p)}
                        >
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-2.5">
                              <div className="w-9 h-8 rounded overflow-hidden bg-[#EEF3F0] shrink-0 flex items-center justify-center">
                                {isSafeMediaUrl(p.imageUrl) ? (
                                  <img src={p.imageUrl} alt={p.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                                ) : (
                                  <Package className="w-3.5 h-3.5 text-[#6E857C]" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="font-medium text-[#0F1F1A] truncate max-w-[220px]">{lang === 'bn' ? p.bnName : p.name}</p>
                                <p className="text-[11px] text-[#6E857C] truncate">
                                  {p.brand}{p.videoUrl ? ' · Video' : ''}{p.rxRequired ? ' · Rx' : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-4 font-mono text-xs">{p.sku}</td>
                          <td className="py-2.5 px-4 text-right">{internal ? formatBDT(internal.purchasePrice) : '-'}</td>
                          <td className="py-2.5 px-4 text-right font-semibold">{formatBDT(p.discountPrice || p.sellingPrice)}</td>
                          <td className="py-2.5 px-4 text-right">{p.availableStock}</td>
                          <td className="py-2.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleEditProduct(p)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#0B6E52] bg-[#EEF7F3] hover:bg-[#DCF2E9] rounded-md"
                                title="1-Click Edit"
                              >
                                <Pencil className="w-3.5 h-3.5" /> Edit
                              </button>
                              {confirmDeleteId === p.id ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await props.onDeleteProduct(p.id);
                                      setConfirmDeleteId(null);
                                      setStatusMsg(t(lang, 'পণ্যটি মুছে ফেলা হয়েছে।', 'Product deleted.'));
                                    }}
                                    className="px-2 py-1 text-xs font-semibold text-white bg-[#B91C1C] rounded"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 text-xs border border-[#D8E3DE] rounded"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(p.id)}
                                  className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg"
                                  title="Delete"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredProducts.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-xs text-[#6E857C]">
                          {t(lang, 'কোনো পণ্য পাওয়া যায়নি।', 'No products found.')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {tab === 'receipts' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold">{t(lang, 'কাস্টমার রশিদ ডিজাইনার (৫৮মিমি)', '58mm Thermal Receipt Designer')}</h1>
                <p className="text-sm text-[#4C635A]">
                  {t(lang, 'আপনার পছন্দমতো লোগো, শিরোনাম, ফুটার নোট ও ফন্ট সাইজ নির্ধারণ করে সেভ করুন।', 'Customize logo, notes, visible fields, and font size for your 58mm USB thermal printer.')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewLang(previewLang === 'bn' ? 'en' : 'bn')}
                  className="px-3 py-2 text-xs font-medium bg-white border border-[#D8E3DE] rounded-lg"
                >
                  {previewLang === 'bn' ? 'Preview: বাংলা' : 'Preview: EN'}
                </button>
                <button
                  type="button"
                  onClick={printThermal58mm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-white border border-[#0B6E52] text-[#0B6E52] rounded-lg"
                >
                  <Printer className="w-4 h-4" /> Test Print 58mm
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs text-[#273D35]">
                  {[
                    { key: 'showLogo', label: 'Show Shop Logo' },
                    { key: 'showAddress', label: 'Show Address' },
                    { key: 'showPhone', label: 'Show Phone' },
                    { key: 'showCustomer', label: 'Show Customer' },
                    { key: 'showBatch', label: 'Show Batch No.' },
                    { key: 'showDiscount', label: 'Show Discount' },
                    { key: 'showTaxNote', label: 'Show Currency Note' },
                  ].map((opt) => (
                    <label key={opt.key} className="inline-flex items-center gap-2 p-2.5 border border-[#EDF2F0] rounded-lg">
                      <input
                        type="checkbox"
                        checked={Boolean(draftReceipt[opt.key as keyof ReceiptConfig])}
                        onChange={(e) => setDraftReceipt({ ...draftReceipt, [opt.key]: e.target.checked })}
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>

                <div>
                  <label className="block text-xs text-[#4C635A] mb-1">Receipt Text Size</label>
                  <div className="flex gap-2">
                    {(['compact', 'normal', 'large'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setDraftReceipt({ ...draftReceipt, fontSize: sz })}
                        className={`px-4 py-1.5 text-xs font-medium rounded-lg capitalize ${
                          draftReceipt.fontSize === sz ? 'bg-[#0B6E52] text-white' : 'bg-[#F4F7F5] border border-[#D8E3DE]'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[#4C635A] mb-1">License / Registration Line</label>
                    <input value={draftReceipt.licenseLine} onChange={(e) => setDraftReceipt({ ...draftReceipt, licenseLine: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs text-[#4C635A] mb-1">Header Note (EN)</label>
                    <input value={draftReceipt.headerNote} onChange={(e) => setDraftReceipt({ ...draftReceipt, headerNote: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs text-[#4C635A] mb-1">হেডার নোট (বাংলা)</label>
                    <input value={draftReceipt.headerNoteBn} onChange={(e) => setDraftReceipt({ ...draftReceipt, headerNoteBn: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs text-[#4C635A] mb-1">Footer Note (EN)</label>
                    <input value={draftReceipt.footerNote} onChange={(e) => setDraftReceipt({ ...draftReceipt, footerNote: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-[#4C635A] mb-1">ফুটার ধন্যবাদ নোট (বাংলা)</label>
                    <input value={draftReceipt.footerNoteBn} onChange={(e) => setDraftReceipt({ ...draftReceipt, footerNoteBn: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    const next: BusinessSettings = {
                      ...draftSettings,
                      receiptConfig: draftReceipt,
                      updatedAt: new Date().toISOString(),
                    };
                    setDraftSettings(next);
                    await props.onSaveSettings(next);
                    setStatusMsg(t(lang, 'রশিদ ডিজাইন সেভ করা হয়েছে — POS প্রিন্টে এখন এটি ব্যবহার হবে।', 'Receipt template saved and synced with Windows POS.'));
                  }}
                  className="px-6 py-2.5 text-sm font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
                >
                  {t(lang, 'রশিদ ডিজাইন সেভ করুন', 'Save Receipt Template')}
                </button>
              </div>

              <div className="lg:col-span-5 bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-3">
                <p className="text-xs font-semibold text-[#4C635A] text-center">Live 58mm Thermal Paper Preview</p>
                <div className="bg-[#EEF2F0] rounded-lg py-6 px-3 flex justify-center">
                  <ThermalReceipt58
                    settings={draftSettings}
                    order={SAMPLE_RECEIPT_ORDER}
                    lang={previewLang}
                    config={draftReceipt}
                    className="border border-dashed border-[#A6B8B0] shadow-sm"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'batches' && (
          <div className="space-y-6">
            <h1 className="text-2xl font-bold">FEFO Batch & Expiry Management</h1>
            <p className="text-sm text-[#4C635A]">
              Alert intervals: {settings.expiryAlertDays.join(' / ')} days · Expired batches are automatically blocked from POS and online sales.
            </p>

            <div className="bg-white border border-[#D8E3DE] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-5 gap-3">
              <select value={batchProdId} onChange={(e) => setBatchProdId(e.target.value)} className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg bg-white">
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
              <input value={batchNo} onChange={(e) => setBatchNo(e.target.value)} placeholder="Batch No" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
              <input type="date" value={batchExp} onChange={(e) => setBatchExp(e.target.value)} className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
              <input type="number" value={batchQty} onChange={(e) => setBatchQty(e.target.value)} placeholder="Qty" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
              <button
                type="button"
                onClick={async () => {
                  const p = products.find((x) => x.id === batchProdId);
                  if (!p || !batchNo.trim()) return;
                  await props.onSaveBatch({
                    id: `batch-${Date.now()}`,
                    productId: p.id,
                    productName: p.name,
                    batchNumber: batchNo.trim(),
                    supplierId: suppliers[0]?.id || '',
                    purchaseDate: new Date().toISOString().slice(0, 10),
                    mfgDate: new Date().toISOString().slice(0, 10),
                    expiryDate: batchExp,
                    purchasePrice: productInternals.find((pi) => pi.productId === p.id)?.purchasePrice || 0,
                    sellingPrice: p.sellingPrice,
                    initialQty: Number(batchQty) || 0,
                    availableQty: Number(batchQty) || 0,
                    status: daysUntil(batchExp) < 0 ? 'expired' : 'active',
                  });
                  setBatchNo('');
                  setStatusMsg('Batch added.');
                }}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#0B6E52] rounded-lg"
              >
                Add Batch
              </button>
            </div>

            <div className="bg-white border border-[#D8E3DE] rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F4F7F5] text-left text-xs text-[#4C635A] border-b border-[#D8E3DE]">
                  <tr>
                    <th className="py-3 px-4">Batch</th>
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4">Expiry Date</th>
                    <th className="py-3 px-4 text-right">Days Left</th>
                    <th className="py-3 px-4 text-right">Available Qty</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
                  {[...batches].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)).map((b) => {
                    const left = daysUntil(b.expiryDate);
                    const stateText = left < 0 ? 'Expired (Blocked)' : left <= 10 ? 'Alert (≤10d)' : left <= 20 ? 'Alert (≤20d)' : left <= 30 ? 'Alert (≤30d)' : 'Active';
                    return (
                      <tr key={b.id}>
                        <td className="py-3 px-4 font-mono text-xs">{b.batchNumber}</td>
                        <td className="py-3 px-4">{b.productName}</td>
                        <td className="py-3 px-4">{b.expiryDate}</td>
                        <td className="py-3 px-4 text-right">{left}</td>
                        <td className="py-3 px-4 text-right">{b.availableQty}</td>
                        <td className={`py-3 px-4 font-medium ${left < 0 ? 'text-[#B91C1C]' : left <= 30 ? 'text-[#9A5B00]' : 'text-[#0B6E52]'}`}>
                          {stateText}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'suppliers' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold">{t(lang, 'সাপ্লায়ার, অটো-স্টক ক্রয় ও ফেরত', 'Suppliers, Auto-Stock Purchases & Returns')}</h1>
                <p className="text-sm text-[#4C635A]">
                  {t(lang, 'সাপ্লায়ার থেকে পণ্য ক্রয় করলে ব্যাচ, স্টক, কেনা দাম এবং হিসাব স্বয়ংক্রিয়ভাবে আপডেট হয়।', 'Recording a purchase automatically updates batch stock, product stock, unit cost, payable balance, and double-entry ledger.')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-[#D8E3DE] rounded-lg bg-white"
                />
                <button
                  type="button"
                  onClick={() =>
                    exportCsv(
                      `purchases-${selectedMonth}.csv`,
                      purchases
                        .filter((p) => p.date.slice(0, 7) === selectedMonth)
                        .map((p) => ({
                          date: p.date,
                          invoiceNumber: p.invoiceNumber,
                          type: p.type,
                          supplier: p.supplierName,
                          product: p.productName || '',
                          batch: p.batchNumber || '',
                          qty: p.qty || 0,
                          unitCost: p.unitCost || 0,
                          totalAmount: p.totalAmount,
                          paidAmount: p.paidAmount,
                          dueAmount: p.dueAmount,
                          status: p.status,
                        }))
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0B6E52] rounded-lg"
                >
                  <Download className="w-4 h-4" /> Export CSV
                </button>
              </div>
            </div>

            {/* Monthly Purchase Summary */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
                <p className="text-xs text-[#4C635A]">{t(lang, 'মাসিক মোট ক্রয়', 'Monthly Purchased')} ({selectedMonth})</p>
                <p className="text-xl font-bold text-[#0F1F1A] mt-1">{formatBDT(monthlyPurchaseSummary.totalPurchased)}</p>
                <p className="text-[11px] text-[#6E857C] mt-0.5">{monthlyPurchaseSummary.invoiceCount} invoices</p>
              </div>
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
                <p className="text-xs text-[#4C635A]">{t(lang, 'মাসিক ফেরত', 'Monthly Returns')}</p>
                <p className="text-xl font-bold text-[#B91C1C] mt-1">{formatBDT(monthlyPurchaseSummary.totalReturned)}</p>
                <p className="text-[11px] text-[#6E857C] mt-0.5">{monthlyPurchaseSummary.returnCount} returns</p>
              </div>
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
                <p className="text-xs text-[#4C635A]">{t(lang, 'নিট মাসিক ক্রয়', 'Net Monthly Purchase')}</p>
                <p className="text-xl font-bold text-[#0B6E52] mt-1">{formatBDT(monthlyPurchaseSummary.netPurchased)}</p>
              </div>
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
                <p className="text-xs text-[#4C635A]">{t(lang, 'মোট সাপ্লায়ার দেনা', 'Total Supplier Payable')}</p>
                <p className="text-xl font-bold text-[#0F1F1A] mt-1">
                  {formatBDT(suppliers.reduce((s, x) => s + x.payableBalance, 0))}
                </p>
              </div>
            </div>

            {/* Record Auto-Stock Purchase Invoice */}
            <div className="bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold text-[#0F1F1A]">
                  {t(lang, 'নতুন ক্রয় এন্ট্রি (অটোমেটিক স্টক আপডেট)', 'Record Purchase Invoice (Auto-Stock Update)')}
                </h2>
                <span className="text-xs font-medium text-[#0B6E52] tabular-nums">
                  Total: {formatBDT((Number(pQty) || 0) * (Number(pUnitCost) || 0))} · Due:{' '}
                  {formatBDT(Math.max(0, (Number(pQty) || 0) * (Number(pUnitCost) || 0) - (Number(pPaid) || 0)))}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <select
                  value={pSupId || suppliers[0]?.id || ''}
                  onChange={(e) => setPSupId(e.target.value)}
                  className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg bg-white"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <select
                  value={pProdId || products[0]?.id || ''}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setPProdId(pid);
                    const pi = productInternals.find((x) => x.productId === pid);
                    if (pi && pi.purchasePrice > 0) setPUnitCost(String(pi.purchasePrice));
                  }}
                  className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg bg-white"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{lang === 'bn' ? p.bnName : p.name} (Stock: {p.availableStock})</option>
                  ))}
                </select>
                <input value={pInvoice} onChange={(e) => setPInvoice(e.target.value)} placeholder="Invoice # (Optional)" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg font-mono" />
                <input value={pBatchNo} onChange={(e) => setPBatchNo(e.target.value)} placeholder="Batch No (e.g. SQ-2605)" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg font-mono" />

                <input type="date" value={pDate} onChange={(e) => setPDate(e.target.value)} className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <input type="date" value={pExpiry} onChange={(e) => setPExpiry(e.target.value)} className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" title="Batch Expiry Date" />
                <input type="number" min={1} value={pQty} onChange={(e) => setPQty(e.target.value)} placeholder="Qty *" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <input type="number" min={0} value={pUnitCost} onChange={(e) => setPUnitCost(e.target.value)} placeholder="Unit Purchase Cost (৳) *" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />

                <input type="number" min={0} value={pPaid} onChange={(e) => setPPaid(e.target.value)} placeholder="Paid Now (৳)" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <button
                  type="button"
                  onClick={async () => {
                    const supplierId = pSupId || suppliers[0]?.id;
                    const productId = pProdId || products[0]?.id;
                    const qty = Number(pQty) || 0;
                    const unitCost = Number(pUnitCost) || 0;
                    if (!supplierId || !productId || qty <= 0 || unitCost <= 0) {
                      setStatusMsg(t(lang, 'সাপ্লায়ার, পণ্য, পরিমাণ এবং কেনা দাম অবশ্যই দিন।', 'Select supplier, product, positive qty, and unit purchase cost.'));
                      return;
                    }
                    await props.onRecordPurchase({
                      supplierId,
                      productId,
                      invoiceNumber: pInvoice,
                      batchNumber: pBatchNo,
                      expiryDate: pExpiry,
                      qty,
                      unitCost,
                      paidAmount: Number(pPaid) || 0,
                      date: pDate,
                    });
                    setPInvoice('');
                    setPBatchNo('');
                    setPQty('10');
                    setPPaid('');
                    setStatusMsg(t(lang, 'ক্রয় সংরক্ষিত — ব্যাচ, স্টক, কেনা দাম এবং হিসাব স্বয়ংক্রিয়ভাবে আপডেট হয়েছে।', 'Purchase recorded — stock, batch, unit cost, payable, and journal automatically updated.'));
                  }}
                  className="sm:col-span-2 lg:col-span-3 px-5 py-2 text-sm font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
                >
                  {t(lang, 'ক্রয় সেভ করুন ও স্টক আপডেট করুন', 'Save Purchase & Auto-Update Stock')}
                </button>
              </div>
            </div>

            {/* Add New Supplier */}
            <div className="bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-3">
              <h2 className="font-semibold text-[#0F1F1A] inline-flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#0B6E52]" />
                {t(lang, 'নতুন সাপ্লায়ার যুক্ত করুন', 'Add New Supplier')}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <input value={sName} onChange={(e) => setSName(e.target.value)} placeholder="Supplier Name *" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <input value={sPhone} onChange={(e) => setSPhone(e.target.value)} placeholder="Phone *" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <input value={sEmail} onChange={(e) => setSEmail(e.target.value)} placeholder="Email" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <input value={sAddress} onChange={(e) => setSAddress(e.target.value)} placeholder="Address" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <input type="number" min={0} value={sOpeningPayable} onChange={(e) => setSOpeningPayable(e.target.value)} placeholder="Opening Due (৳)" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <button
                  type="button"
                  onClick={async () => {
                    if (!sName.trim() || !sPhone.trim()) {
                      setStatusMsg(t(lang, 'সাপ্লায়ারের নাম ও ফোন নম্বর দিন।', 'Supplier name and phone are required.'));
                      return;
                    }
                    const newSup: Supplier = {
                      id: `sup-${Date.now()}`,
                      name: sName.trim(),
                      phone: sPhone.trim(),
                      email: sEmail.trim(),
                      address: sAddress.trim(),
                      payableBalance: Math.max(0, Number(sOpeningPayable) || 0),
                    };
                    await props.onSaveSupplier(newSup);
                    setPSupId(newSup.id);
                    setSName('');
                    setSPhone('');
                    setSEmail('');
                    setSAddress('');
                    setSOpeningPayable('0');
                    setStatusMsg(t(lang, 'নতুন সাপ্লায়ার যুক্ত হয়েছে।', 'Supplier added.'));
                  }}
                  className="px-4 py-2 text-sm font-semibold bg-[#EEF7F3] text-[#0B6E52] rounded-lg hover:bg-[#DCF2E9]"
                >
                  {t(lang, 'সাপ্লায়ার যোগ করুন', 'Add Supplier')}
                </button>
              </div>
            </div>

            {/* Supplier-wise Total Purchased Breakdown */}
            <div className="bg-white border border-[#D8E3DE] rounded-xl overflow-x-auto">
              <div className="px-4 py-3 border-b border-[#EDF2F0] flex items-center justify-between">
                <h2 className="font-semibold text-sm">{t(lang, 'সাপ্লায়ার অনুযায়ী মোট ক্রয় ও দেনা', 'Supplier-wise Total Purchased & Payables')}</h2>
                <button
                  type="button"
                  onClick={() =>
                    exportCsv(
                      'supplier-summary.csv',
                      supplierSummaryRows.map((r) => ({
                        supplier: r.supplier.name,
                        phone: r.supplier.phone,
                        invoices: r.invoiceCount,
                        totalPurchased: r.totalPurchased,
                        totalPaid: r.totalPaid,
                        totalReturned: r.totalReturned,
                        netPurchased: r.netPurchased,
                        payableBalance: r.payableBalance,
                      }))
                    )
                  }
                  className="text-xs text-[#0B6E52] underline"
                >
                  Export CSV
                </button>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-[#F4F7F5] text-left text-xs text-[#4C635A] border-b border-[#D8E3DE]">
                  <tr>
                    <th className="py-3 px-4">Supplier</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4 text-right">Invoices</th>
                    <th className="py-3 px-4 text-right">Total Bought</th>
                    <th className="py-3 px-4 text-right">Paid</th>
                    <th className="py-3 px-4 text-right">Returned</th>
                    <th className="py-3 px-4 text-right">Payable Balance</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
                  {supplierSummaryRows.map((r) => (
                    <tr key={r.supplier.id}>
                      <td className="py-3 px-4">
                        <p className="font-medium">{r.supplier.name}</p>
                        <p className="text-xs text-[#6E857C]">{r.supplier.address}</p>
                      </td>
                      <td className="py-3 px-4">{r.supplier.phone}</td>
                      <td className="py-3 px-4 text-right">{r.invoiceCount}</td>
                      <td className="py-3 px-4 text-right font-medium">{formatBDT(r.totalPurchased)}</td>
                      <td className="py-3 px-4 text-right">{formatBDT(r.totalPaid)}</td>
                      <td className="py-3 px-4 text-right text-[#B91C1C]">{formatBDT(r.totalReturned)}</td>
                      <td className="py-3 px-4 text-right font-semibold">{formatBDT(r.payableBalance)}</td>
                      <td className="py-3 px-4 text-right">
                        {confirmDeleteSupplierId === r.supplier.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await props.onDeleteSupplier(r.supplier.id);
                                setConfirmDeleteSupplierId(null);
                                if (pSupId === r.supplier.id) setPSupId('');
                                setStatusMsg(t(lang, 'সাপ্লায়ারটি মুছে ফেলা হয়েছে।', 'Supplier deleted.'));
                              }}
                              className="px-2 py-1 text-xs font-semibold text-white bg-[#B91C1C] rounded"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSupplierId(null)}
                              className="px-2 py-1 text-xs border border-[#D8E3DE] rounded"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSupplierId(r.supplier.id)}
                            className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg"
                            title={r.payableBalance > 0 ? 'Delete supplier (has payable balance)' : 'Delete supplier'}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Purchase & Return History */}
            <div className="bg-white border border-[#D8E3DE] rounded-xl overflow-x-auto">
              <div className="px-4 py-3 border-b border-[#EDF2F0]">
                <h2 className="font-semibold text-sm">{t(lang, 'ক্রয় ও ফেরতের ইতিহাস', 'Purchase & Return History')}</h2>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-[#F4F7F5] text-left text-xs text-[#4C635A] border-b border-[#D8E3DE]">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Invoice</th>
                    <th className="py-3 px-4">Supplier</th>
                    <th className="py-3 px-4">Product / Batch</th>
                    <th className="py-3 px-4 text-right">Qty</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Due</th>
                    <th className="py-3 px-4 text-right">Status / Return</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
                  {[...purchases].sort((a, b) => b.date.localeCompare(a.date)).map((p) => (
                    <tr key={p.id} className={p.type === 'return' ? 'bg-[#FEF2F2]/40' : ''}>
                      <td className="py-2.5 px-4 text-xs">{p.date}</td>
                      <td className="py-2.5 px-4 font-mono text-xs">{p.invoiceNumber}</td>
                      <td className="py-2.5 px-4">{p.supplierName}</td>
                      <td className="py-2.5 px-4 text-xs">
                        {p.productName || '-'} {p.batchNumber ? `(${p.batchNumber})` : ''}
                      </td>
                      <td className="py-2.5 px-4 text-right">{p.qty ?? '-'}</td>
                      <td className="py-2.5 px-4 text-right font-semibold">{formatBDT(p.totalAmount)}</td>
                      <td className="py-2.5 px-4 text-right">{formatBDT(p.dueAmount)}</td>
                      <td className="py-2.5 px-4 text-right">
                        {p.type === 'return' ? (
                          <span className="text-xs font-semibold text-[#B91C1C]">Returned</span>
                        ) : p.returned ? (
                          <span className="text-xs text-[#6E857C]">Returned ({p.returnDate})</span>
                        ) : confirmReturnPurchaseId === p.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await props.onReturnPurchase(p);
                                setConfirmReturnPurchaseId(null);
                                setStatusMsg(t(lang, 'ক্রয় ফেরত সম্পন্ন — স্টক ও দেনা সমন্বয় হয়েছে।', 'Purchase returned — stock and payable adjusted.'));
                              }}
                              className="px-2 py-1 text-xs font-semibold text-white bg-[#B91C1C] rounded"
                            >
                              Confirm Return
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmReturnPurchaseId(null)}
                              className="px-2 py-1 text-xs border border-[#D8E3DE] rounded"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmReturnPurchaseId(p.id)}
                            className="inline-flex items-center gap-1 text-xs text-[#B91C1C] hover:underline"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Return
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {purchases.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-xs text-[#6E857C]">
                        {t(lang, 'এখনো কোনো ক্রয় রেকর্ড করা হয়নি।', 'No purchase invoices recorded yet.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'orders' && (
          <div className="space-y-6">
            <h1 className="text-2xl font-bold">Online Orders & Fulfillment</h1>
            <div className="bg-white border border-[#D8E3DE] rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F4F7F5] text-left text-xs text-[#4C635A] border-b border-[#D8E3DE]">
                  <tr>
                    <th className="py-3 px-4">Order #</th>
                    <th className="py-3 px-4">Channel</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4">Payment</th>
                    <th className="py-3 px-4">Status Workflow</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-3 px-4 font-mono text-xs">{o.orderNumber}</td>
                      <td className="py-3 px-4 uppercase text-xs">{o.channel}</td>
                      <td className="py-3 px-4">
                        <p className="font-medium">{o.customerName}</p>
                        <p className="text-xs text-[#6E857C]">{o.customerPhone}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-semibold">{formatBDT(o.grandTotal)}</td>
                      <td className="py-3 px-4 text-xs">{o.paymentMethod} · {o.paymentStatus}</td>
                      <td className="py-3 px-4">
                        <select
                          value={o.status}
                          onChange={(e) => props.onUpdateOrder(o.id, { status: e.target.value as OrderStatus })}
                          className="px-2 py-1 text-xs border border-[#D8E3DE] rounded bg-white"
                        >
                          {ORDER_STATUSES.map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'customers' && (() => {
          const todayIso = todayDhakaIso();
          const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);
          const selectedInterest = selectedCustomer ? getCustomerInterestStatus(selectedCustomer, todayIso) : null;
          const selectedLedger = customerLedger
            .filter((e) => e.customerId === selectedCustomerId)
            .sort((a, b) => b.date.localeCompare(a.date));
          const shopName = lang === 'bn' ? settings.businessNameBn : settings.businessName;
          const rateNoteBn =
            selectedCustomer && (selectedCustomer.interestRatePercent || 0) > 0
              ? ` (উল্লেখ্য: ৳৫০০-এর উপরে ১ মাস মেয়াদোত্তীর্ণ হলে মাসিক ${selectedCustomer.interestRatePercent}% ইন্টারেস্ট অটো যুক্ত হয়।)`
              : '';
          const rateNoteEn =
            selectedCustomer && (selectedCustomer.interestRatePercent || 0) > 0
              ? ` (Note: ${selectedCustomer.interestRatePercent}% monthly interest applies automatically when balance stays over ৳500 for 30+ days.)`
              : '';
          const reminderText = selectedCustomer
            ? lang === 'bn'
              ? `আসসালামু আলাইকুম ${selectedCustomer.name}, ${shopName}-এ আপনার বর্তমান বাকি ${formatBDT(selectedCustomer.dueBalance)}।${rateNoteBn} অনুগ্রহ করে সুবিধামতো পরিশোধ করুন। ধন্যবাদ।`
              : `Hello ${selectedCustomer.name}, your current due balance at ${shopName} is ${formatBDT(selectedCustomer.dueBalance)}.${rateNoteEn} Please settle at your convenience. Thank you.`
            : '';
          const waHref = selectedCustomer ? buildWhatsAppUrl(selectedCustomer.phone, reminderText) : null;
          const smsHref = selectedCustomer ? buildSmsUrl(selectedCustomer.phone, reminderText) : null;
          const eligibleCount = customers.filter((c) => getCustomerInterestStatus(c, todayIso).cyclesDue > 0).length;

          const selectCustomerForView = (c: Customer) => {
            setSelectedCustomerId(c.id);
            setEditingInterestForId(c.id);
            setEditInterestRate(String(c.interestRatePercent || 0));
            setEditOverdueSince(c.dueOver500Since || (c.dueBalance > INTEREST_MIN_BALANCE ? todayIso : ''));
          };

          const activeRateVal =
            editingInterestForId === selectedCustomerId
              ? editInterestRate
              : String(selectedCustomer?.interestRatePercent || 0);
          const activeSinceVal =
            editingInterestForId === selectedCustomerId
              ? editOverdueSince
              : (selectedCustomer?.dueOver500Since || (selectedCustomer && selectedCustomer.dueBalance > INTEREST_MIN_BALANCE ? todayIso : ''));

          return (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold">{t(lang, 'বাকি গ্রাহক, প্রোফাইল ও অটো ইন্টারেস্ট', 'Customers, Profiles & Auto Interest')}</h1>
                  <p className="text-sm text-[#4C635A]">
                    {t(lang, 'যেকোনো আংশিক অ্যামাউন্ট পরিশোধ করুন। ব্যালেন্স ৳৫০০-এর উপরে ১ মাস থাকলে সেট করা % অনুযায়ী অটো ইন্টারেস্ট যুক্ত হবে।', 'Accept any partial payment. Balances over ৳500 for 30+ days automatically accrue each customer’s configured monthly interest %.')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await props.onRunInterestCheck();
                      if (res.chargedCustomerCount > 0) {
                        setStatusMsg(
                          t(
                            lang,
                            `${res.chargedCustomerCount} জন গ্রাহকের অ্যাকাউন্টে মোট ${formatBDT(res.totalInterestAdded)} অটো ইন্টারেস্ট যুক্ত হয়েছে।`,
                            `Applied ${formatBDT(res.totalInterestAdded)} automatic interest to ${res.chargedCustomerCount} customer(s).`
                          )
                        );
                      } else {
                        setStatusMsg(
                          t(
                            lang,
                            'বর্তমানে কোনো গ্রাহকের ১ মাসের বেশি মেয়াদোত্তীর্ণ ৳৫০০+ বাকি নেই।',
                            'No customers currently have overdue balances over ৳500 requiring interest.'
                          )
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#FEF8EC] text-[#9A5B00] border border-[#F3DCAB] rounded-lg hover:bg-[#FDF0D5]"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {t(lang, 'ইন্টারেস্ট চেক করুন', 'Run Interest Check')}
                    {eligibleCount > 0 ? ` (${eligibleCount})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportCsv(
                        'all-customers-due.csv',
                        customers.map((c) => ({
                          name: c.name,
                          phone: c.phone,
                          email: c.email || '',
                          address: c.address || '',
                          creditLimit: c.creditLimit,
                          dueBalance: c.dueBalance,
                          interestRatePercent: c.interestRatePercent || 0,
                          dueOver500Since: c.dueOver500Since || '',
                          lastInterestAppliedAt: c.lastInterestAppliedAt || '',
                          totalInterestCharged: c.totalInterestCharged || 0,
                          totalPurchases: c.totalPurchases,
                        }))
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0B6E52] rounded-lg"
                  >
                    <Download className="w-4 h-4" /> Export All CSV
                  </button>
                </div>
              </div>

              {/* Add Credit Customer Form */}
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-3">
                <h2 className="font-semibold text-[#0F1F1A] inline-flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#0B6E52]" />
                  {t(lang, 'বাকির জন্য নতুন গ্রাহক যুক্ত করুন', 'Add New Credit Customer')}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Customer Name *" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  <input value={cPhone} onChange={(e) => setCPhone(e.target.value)} placeholder="Mobile (01XXXXXXXXX) *" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  <input value={cAddress} onChange={(e) => setCAddress(e.target.value)} placeholder="Address / Area" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  <input value={cEmail} onChange={(e) => setCEmail(e.target.value)} placeholder="Email (Optional)" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  <input type="number" min={0} value={cCreditLimit} onChange={(e) => setCCreditLimit(e.target.value)} placeholder="Credit Limit (৳)" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  <input type="number" min={0} value={cOpeningDue} onChange={(e) => setCOpeningDue(e.target.value)} placeholder="Opening Due (৳)" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      value={cInterestRate}
                      onChange={(e) => setCInterestRate(e.target.value)}
                      placeholder="মাসিক ইন্টারেস্ট (%)"
                      className="w-full px-3 py-2 pr-8 text-sm border border-[#D8E3DE] rounded-lg"
                      title={t(lang, '৳৫০০-এর উপরে ১ মাস থাকলে মাসিক ইন্টারেস্ট %', 'Monthly interest % when due > ৳500 for 30+ days')}
                    />
                    <Percent className="w-3.5 h-3.5 text-[#6E857C] absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                  <input
                    type="date"
                    value={cOverdueSince}
                    onChange={(e) => setCOverdueSince(e.target.value)}
                    className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg"
                    title={t(lang, 'বাকি শুরুর তারিখ (৫০০+ টাকার ক্ষেত্রে)', 'Date balance exceeded ৳500')}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[#4C635A]">
                    <label className="inline-flex items-center gap-2">
                      <input type="checkbox" checked={cSmsConsent} onChange={(e) => setCSmsConsent(e.target.checked)} />
                      SMS Consent
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input type="checkbox" checked={cWhatsappConsent} onChange={(e) => setCWhatsappConsent(e.target.checked)} />
                      WhatsApp Consent
                    </label>
                    <span className="text-[11px] text-[#6E857C]">
                      {t(lang, 'নোট: ইন্টারেস্ট ০% রাখলে কোনো ইন্টারেস্ট কাটবে না।', 'Note: 0% disables interest for this customer.')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!cName.trim() || !cPhone.trim()) {
                        setStatusMsg(t(lang, 'গ্রাহকের নাম ও মোবাইল নম্বর দিন।', 'Customer name and phone are required.'));
                        return;
                      }
                      const openingDue = Math.max(0, Number(cOpeningDue) || 0);
                      const interestRatePercent = Math.max(0, Math.min(100, Number(cInterestRate) || 0));
                      const newCustomer: Customer = {
                        id: `cust-${Date.now()}`,
                        name: cName.trim(),
                        phone: cPhone.trim(),
                        email: cEmail.trim(),
                        address: cAddress.trim(),
                        creditLimit: Math.max(0, Number(cCreditLimit) || 0),
                        dueBalance: openingDue,
                        totalPurchases: 0,
                        smsConsent: cSmsConsent,
                        whatsappConsent: cWhatsappConsent,
                        interestRatePercent,
                        dueOver500Since: openingDue > INTEREST_MIN_BALANCE ? (cOverdueSince || todayIso) : '',
                        totalInterestCharged: 0,
                      };
                      await props.onSaveCustomer(newCustomer, openingDue);
                      selectCustomerForView(newCustomer);
                      setCName('');
                      setCPhone('');
                      setCEmail('');
                      setCAddress('');
                      setCCreditLimit('5000');
                      setCOpeningDue('0');
                      setCInterestRate('0');
                      setCOverdueSince(todayIso);
                      setStatusMsg(t(lang, 'নতুন গ্রাহকের প্রোফাইল তৈরি হয়েছে।', 'Customer profile created.'));
                    }}
                    className="px-5 py-2 text-sm font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
                  >
                    {t(lang, 'গ্রাহক প্রোফাইল তৈরি করুন', 'Create Customer Profile')}
                  </button>
                </div>
              </div>

              {creditRequests.filter((r) => r.status === 'pending').length > 0 && (
                <div className="bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-3">
                  <h2 className="font-semibold text-sm text-[#9A5B00]">Owner Credit Approval Queue</h2>
                  {creditRequests.filter((r) => r.status === 'pending').map((r) => (
                    <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2 border-t border-[#EDF2F0] text-sm">
                      <span>{r.customerName} · {r.orderRef} · <strong>{formatBDT(r.amount)}</strong></span>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => props.onDecideCredit(r, true)} className="px-3 py-1 text-xs font-medium text-white bg-[#0B6E52] rounded">Approve</button>
                        <button type="button" onClick={() => props.onDecideCredit(r, false)} className="px-3 py-1 text-xs border border-[#D8E3DE] rounded">Reject</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-5 bg-white border border-[#D8E3DE] rounded-xl overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-[#F4F7F5] text-left text-xs text-[#4C635A] border-b border-[#D8E3DE]">
                      <tr>
                        <th className="py-3 px-4">Customer</th>
                        <th className="py-3 px-4 text-right">Due</th>
                        <th className="py-3 px-4 text-right">Profile</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
                      {customers.map((c) => {
                        const ist = getCustomerInterestStatus(c, todayIso);
                        return (
                          <tr
                            key={c.id}
                            onClick={() => selectCustomerForView(c)}
                            className={`cursor-pointer ${selectedCustomerId === c.id ? 'bg-[#EEF7F3]' : 'hover:bg-[#FAFCFB]'}`}
                          >
                            <td className="py-3 px-4">
                              <p className="font-medium text-[#0F1F1A]">{c.name}</p>
                              <p className="text-xs text-[#6E857C]">
                                {c.phone}
                                {ist.ratePercent > 0 && ` · ${ist.ratePercent}%/mo`}
                              </p>
                              {ist.isAboveThreshold && ist.ratePercent > 0 && (
                                <p className={`text-[10px] font-semibold mt-0.5 ${ist.cyclesDue > 0 ? 'text-[#B91C1C]' : 'text-[#9A5B00]'}`}>
                                  {ist.cyclesDue > 0
                                    ? t(lang, `ইন্টারেস্ট প্রাপ্য (+${formatBDT(ist.totalPendingInterest)})`, `Interest due (+${formatBDT(ist.totalPendingInterest)})`)
                                    : t(lang, `${ist.daysElapsed}/30 দিন`, `${ist.daysElapsed}/30 days`)}
                                </p>
                              )}
                            </td>
                            <td className={`py-3 px-4 text-right font-semibold ${c.dueBalance > 0 ? 'text-[#B91C1C]' : 'text-[#0B6E52]'}`}>
                              {formatBDT(c.dueBalance)}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button type="button" onClick={() => selectCustomerForView(c)} className="text-xs text-[#0B6E52] font-medium underline">
                                Open
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Selected Customer Profile, Interest Settings, Partial Payment & Statement */}
                <div className="lg:col-span-7 bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-4">
                  {selectedCustomer && selectedInterest ? (
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#EDF2F0]">
                        <div>
                          <h2 className="text-lg font-bold text-[#0F1F1A]">{selectedCustomer.name}</h2>
                          <p className="text-xs text-[#4C635A]">
                            {selectedCustomer.phone}
                            {selectedCustomer.email ? ` · ${selectedCustomer.email}` : ''}
                            {selectedCustomer.address ? ` · ${selectedCustomer.address}` : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[#D8E3DE] rounded-lg hover:bg-[#F4F7F5]"
                          >
                            <Printer className="w-3.5 h-3.5" /> Print
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              exportCsv(`customer-report-${selectedCustomer.phone}.csv`, [
                                {
                                  date: formatDateDhaka(new Date()),
                                  type: 'PROFILE_SUMMARY',
                                  reference: selectedCustomer.name,
                                  debit: selectedCustomer.dueBalance,
                                  credit: selectedCustomer.creditLimit,
                                  runningBalance: selectedCustomer.dueBalance,
                                  note: `Phone: ${selectedCustomer.phone} | Interest: ${selectedCustomer.interestRatePercent || 0}%/mo | Total Interest: ${selectedCustomer.totalInterestCharged || 0} BDT`,
                                },
                                ...selectedLedger.map((e) => ({
                                  date: e.date,
                                  type: e.type,
                                  reference: e.reference,
                                  debit: e.debit,
                                  credit: e.credit,
                                  runningBalance: e.runningBalance,
                                  note: e.note || '',
                                })),
                              ])
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0B6E52] bg-[#EEF7F3] rounded-lg"
                          >
                            <Download className="w-3.5 h-3.5" /> Report CSV
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                        <div className="p-3 bg-[#F4F7F5] rounded-lg">
                          <p className="text-[11px] text-[#4C635A]">{t(lang, 'বর্তমান বাকি', 'Current Due')}</p>
                          <p className="text-base font-bold text-[#B91C1C] mt-0.5">{formatBDT(selectedCustomer.dueBalance)}</p>
                        </div>
                        <div className="p-3 bg-[#F4F7F5] rounded-lg">
                          <p className="text-[11px] text-[#4C635A]">{t(lang, 'মোট ইন্টারেস্ট চার্জ', 'Interest Charged')}</p>
                          <p className="text-base font-bold text-[#9A5B00] mt-0.5">{formatBDT(selectedCustomer.totalInterestCharged || 0)}</p>
                        </div>
                        <div className="p-3 bg-[#F4F7F5] rounded-lg">
                          <p className="text-[11px] text-[#4C635A]">{t(lang, 'বাকির সীমা', 'Credit Limit')}</p>
                          <p className="text-base font-bold text-[#0F1F1A] mt-0.5">{formatBDT(selectedCustomer.creditLimit)}</p>
                        </div>
                        <div className="p-3 bg-[#F4F7F5] rounded-lg">
                          <p className="text-[11px] text-[#4C635A]">{t(lang, 'মোট ক্রয়', 'Total Purchases')}</p>
                          <p className="text-base font-bold text-[#0B6E52] mt-0.5">{formatBDT(selectedCustomer.totalPurchases)}</p>
                        </div>
                      </div>

                      {/* Manual Per-Customer Auto Monthly Interest Settings */}
                      <div className="p-4 bg-[#FEF8EC] border border-[#F3DCAB] rounded-xl space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[#9A5B00]">
                            {t(lang, 'অটো মাসিক ইন্টারেস্ট সেটিংস (৳৫০০+ বাকি · ১ মাস পর)', 'Auto Monthly Interest (> ৳500 · 30+ Days)')}
                          </p>
                          <span className="text-[11px] text-[#7A4900] tabular-nums">
                            {!selectedInterest.isAboveThreshold
                              ? t(lang, 'বাকি ৳৫০০ বা কম — ইন্টারেস্ট বন্ধ', 'Balance ≤ ৳500 — Inactive')
                              : selectedInterest.ratePercent <= 0
                                ? t(lang, 'ইন্টারেস্ট হার ০% (বন্ধ)', 'Rate 0% (Disabled)')
                                : selectedInterest.cyclesDue > 0
                                  ? t(lang, `${selectedInterest.daysElapsed} দিন পার (${selectedInterest.cyclesDue} মাস বাকি)`, `${selectedInterest.daysElapsed}d elapsed (${selectedInterest.cyclesDue} cycle due)`)
                                  : t(lang, `${selectedInterest.daysElapsed} দিন পার · পরবর্তী চার্জ: ${selectedInterest.nextChargeDate} (~${formatBDT(selectedInterest.estimatedNextInterest)})`, `${selectedInterest.daysElapsed}d elapsed · Next: ${selectedInterest.nextChargeDate} (~${formatBDT(selectedInterest.estimatedNextInterest)})`)}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                          <div>
                            <label className="block text-[11px] text-[#7A4900] mb-1">
                              {t(lang, 'মাসিক ইন্টারেস্ট (%)', 'Monthly Interest (%)')}
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              value={activeRateVal}
                              onChange={(e) => {
                                setEditingInterestForId(selectedCustomer.id);
                                setEditInterestRate(e.target.value);
                              }}
                              className="w-full px-3 py-1.5 text-sm bg-white border border-[#E5C687] rounded-lg tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#7A4900] mb-1">
                              {t(lang, '৳৫০০+ বাকি শুরুর তারিখ', 'Due > ৳500 Since')}
                            </label>
                            <input
                              type="date"
                              value={activeSinceVal}
                              onChange={(e) => {
                                setEditingInterestForId(selectedCustomer.id);
                                setEditOverdueSince(e.target.value);
                              }}
                              className="w-full px-3 py-1.5 text-sm bg-white border border-[#E5C687] rounded-lg"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const nextRate = Math.max(0, Math.min(100, Number(activeRateVal) || 0));
                              const updated: Customer = {
                                ...selectedCustomer,
                                interestRatePercent: nextRate,
                                dueOver500Since:
                                  selectedCustomer.dueBalance > INTEREST_MIN_BALANCE
                                    ? (activeSinceVal || todayIso)
                                    : '',
                              };
                              await props.onSaveCustomer(updated, 0);
                              setStatusMsg(
                                t(
                                  lang,
                                  `${selectedCustomer.name}-এর মাসিক ইন্টারেস্ট ${nextRate}% সংরক্ষণ করা হয়েছে।`,
                                  `Saved ${nextRate}% monthly interest for ${selectedCustomer.name}.`
                                )
                              );
                            }}
                            className="px-4 py-1.5 text-xs font-semibold text-white bg-[#9A5B00] rounded-lg hover:bg-[#7A4900] h-[34px]"
                          >
                            {t(lang, 'ইন্টারেস্ট সেভ করুন', 'Save Interest Rule')}
                          </button>
                        </div>
                      </div>

                      {/* Direct WhatsApp & SMS Actions */}
                      <div className="flex flex-wrap gap-2">
                        {waHref && (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => {
                              props.onSendMessage({
                                channel: 'whatsapp',
                                recipientPhone: selectedCustomer.phone,
                                recipientName: selectedCustomer.name,
                                template: 'due_reminder',
                                body: reminderText,
                                hasConsent: selectedCustomer.whatsappConsent,
                              }).catch(() => null);
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] rounded-lg hover:bg-[#166534]"
                          >
                            <MessageCircle className="w-4 h-4" /> {t(lang, 'WhatsApp-এ তাগাদা পাঠান', 'Send WhatsApp Reminder')}
                          </a>
                        )}
                        {smsHref && (
                          <a
                            href={smsHref}
                            onClick={() => {
                              props.onSendMessage({
                                channel: 'sms',
                                recipientPhone: selectedCustomer.phone,
                                recipientName: selectedCustomer.name,
                                template: 'due_reminder',
                                body: reminderText,
                                hasConsent: selectedCustomer.smsConsent,
                              }).catch(() => null);
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B6E52] bg-[#EEF7F3] border border-[#C6E3D7] rounded-lg hover:bg-[#DCF2E9]"
                          >
                            <Phone className="w-4 h-4" /> {t(lang, 'মোবাইল SMS পাঠান', 'Send Mobile SMS')}
                          </a>
                        )}
                      </div>

                      {/* Flexible Partial Payment */}
                      <div className="space-y-2 p-3.5 bg-[#F4F7F5] border border-[#D8E3DE] rounded-xl">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#0F1F1A]">
                            {t(lang, 'যেকোনো অ্যামাউন্ট পরিশোধ গ্রহণ করুন', 'Record Any Partial / Full Payment')}
                          </span>
                          <div className="flex flex-wrap gap-1.5 tabular-nums">
                            {[200, 500, 1000].map((amt) => (
                              <button
                                key={amt}
                                type="button"
                                onClick={() => setDueCollectAmount(String(amt))}
                                className="px-2 py-0.5 text-[11px] bg-white border border-[#D8E3DE] rounded hover:border-[#0B6E52]"
                              >
                                {formatBDT(amt)}
                              </button>
                            ))}
                            {selectedCustomer.dueBalance > 0 && (
                              <button
                                type="button"
                                onClick={() => setDueCollectAmount(String(selectedCustomer.dueBalance))}
                                className="px-2 py-0.5 text-[11px] font-semibold text-[#0B6E52] bg-[#EEF7F3] border border-[#C6E3D7] rounded"
                              >
                                {t(lang, 'সম্পূর্ণ বাকি', 'Full Due')}
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="number"
                            min={1}
                            value={dueCollectAmount}
                            onChange={(e) => setDueCollectAmount(e.target.value)}
                            placeholder={t(lang, 'যেকোনো পরিমাণ (৳)', 'Enter any amount (৳)')}
                            className="flex-1 px-3 py-2 text-sm bg-white border border-[#D8E3DE] rounded-lg tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const amt = Number(dueCollectAmount) || 0;
                              if (amt <= 0) return;
                              await props.onCollectDue(selectedCustomer, amt);
                              setDueCollectAmount('');
                              setStatusMsg(t(lang, `${formatBDT(amt)} পরিশোধ গ্রহণ ও লেজার আপডেট হয়েছে।`, `Recorded ${formatBDT(amt)} payment and updated ledger.`));
                            }}
                            className="px-4 py-2 text-xs font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
                          >
                            {t(lang, 'পরিশোধ নিন', 'Record Payment')}
                          </button>
                        </div>
                      </div>

                      {/* Ledger Statement */}
                      <div className="divide-y divide-[#EDF2F0] text-xs tabular-nums">
                        {selectedLedger.map((e) => (
                          <div
                            key={e.id}
                            className={`py-2 px-1.5 flex justify-between gap-2 rounded ${
                              e.type === 'interest' ? 'bg-[#FEF8EC] text-[#7A4900]' : e.type === 'payment' ? 'text-[#0B6E52]' : ''
                            }`}
                          >
                            <span>
                              {e.date} ·{' '}
                              <strong className="uppercase">
                                {e.type === 'interest'
                                  ? t(lang, 'ইন্টারেস্ট', 'INTEREST')
                                  : e.type === 'payment'
                                    ? t(lang, 'পরিশোধ', 'PAYMENT')
                                    : e.type}
                              </strong>{' '}
                              · {e.reference}{e.note ? ` (${e.note})` : ''}
                            </span>
                            <span className="shrink-0 font-medium">
                              {e.debit > 0 ? `+${formatBDT(e.debit)}` : `-${formatBDT(e.credit)}`} · Bal {formatBDT(e.runningBalance)}
                            </span>
                          </div>
                        ))}
                        {selectedLedger.length === 0 && (
                          <p className="py-6 text-center text-[#6E857C]">No ledger entries yet.</p>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="py-10 text-center text-sm text-[#6E857C]">Select a customer to view profile & statement.</p>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {tab === 'promotions' && (
          <div className="space-y-6">
            <h1 className="text-2xl font-bold">Coupons & Delivery Zones</h1>
            <div className="bg-white border border-[#D8E3DE] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input value={cpnCode} onChange={(e) => setCpnCode(e.target.value)} placeholder="COUPON CODE" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg font-mono" />
              <input type="number" value={cpnValue} onChange={(e) => setCpnValue(e.target.value)} placeholder="Discount %" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
              <input type="number" value={cpnMin} onChange={(e) => setCpnMin(e.target.value)} placeholder="Min Order ৳" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
              <button
                type="button"
                onClick={async () => {
                  if (!cpnCode.trim()) return;
                  await props.onSaveCoupon({
                    id: `cpn-${Date.now()}`,
                    code: cpnCode.trim().toUpperCase(),
                    type: 'percent',
                    value: Number(cpnValue) || 5,
                    minOrder: Number(cpnMin) || 0,
                    maxDiscount: 500,
                    expiryDate: '2027-12-31',
                    usageLimit: 100,
                    usedCount: 0,
                    active: true,
                  });
                  setCpnCode('');
                  setStatusMsg('Coupon created.');
                }}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#0B6E52] rounded-lg"
              >
                Add Coupon
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-5">
                <h2 className="font-semibold mb-3">Active Coupons</h2>
                <div className="divide-y divide-[#EDF2F0] text-sm tabular-nums">
                  {coupons.map((c) => (
                    <div key={c.id} className="py-2.5 flex justify-between">
                      <span className="font-mono font-semibold">{c.code}</span>
                      <span>{c.type === 'percent' ? `${c.value}%` : c.type} · Min {formatBDT(c.minOrder)}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-5">
                <h2 className="font-semibold mb-3">Bangladesh Delivery Zones</h2>
                <div className="divide-y divide-[#EDF2F0] text-sm tabular-nums">
                  {zones.map((z) => (
                    <div key={z.id} className="py-2.5 flex justify-between">
                      <span>{z.name} ({z.estimatedTime})</span>
                      <span className="font-semibold">{formatBDT(z.charge)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'integrations' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-bold">Payment Gateways & Courier Adapters</h1>
              <p className="text-sm text-[#4C635A] mt-1">
                Credentials stay strictly server-side in environment variables. Separate MFS business accounting modules are disabled by policy.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {integrations.map((int) => (
                <div key={int.id} className="bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-semibold text-[#0F1F1A]">{int.label}</h2>
                    <span className={`text-xs font-semibold ${int.configured ? 'text-[#0B6E52]' : 'text-[#9A5B00]'}`}>
                      {int.status === 'not_connected' ? 'Not Connected' : int.status.toUpperCase()}
                    </span>
                  </div>
                  <p className="text-xs text-[#4C635A]">{int.category.toUpperCase()} · {int.note}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'messaging' && (
          <div className="space-y-6">
            <h1 className="text-2xl font-bold">SMS & Official WhatsApp Communication Center</h1>
            <div className="bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select value={msgChannel} onChange={(e) => setMsgChannel(e.target.value as 'sms' | 'whatsapp')} className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg bg-white">
                  <option value="sms">SMS Gateway</option>
                  <option value="whatsapp">WhatsApp Business</option>
                </select>
                <input value={msgPhone} onChange={(e) => setMsgPhone(e.target.value)} placeholder="01XXXXXXXXX" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <select value={msgTemplate} onChange={(e) => setMsgTemplate(e.target.value)} className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg bg-white">
                  <option value="order_confirmation">Order Confirmation</option>
                  <option value="payment_confirmation">Payment Confirmation</option>
                  <option value="due_reminder">Due Reminder</option>
                  <option value="delivery_update">Delivery Update</option>
                  <option value="promotion">Promotional (Consent Required)</option>
                </select>
              </div>
              <textarea rows={2} value={msgBody} onChange={(e) => setMsgBody(e.target.value)} placeholder="Message text..." className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
              <div className="flex items-center justify-between gap-4">
                <label className="text-xs text-[#4C635A] flex items-center gap-2">
                  <input type="checkbox" checked={msgConsent} onChange={(e) => setMsgConsent(e.target.checked)} />
                  Customer consent confirmed
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    if (!msgPhone.trim() || !msgBody.trim()) return;
                    await props.onSendMessage({
                      channel: msgChannel,
                      recipientPhone: msgPhone.trim(),
                      recipientName: msgPhone.trim(),
                      template: msgTemplate,
                      body: msgBody.trim(),
                      hasConsent: msgConsent,
                    });
                    setMsgBody('');
                    setStatusMsg('Message dispatched through server adapter (logged honestly if provider is not connected).');
                  }}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#0B6E52] rounded-lg"
                >
                  Send Message
                </button>
              </div>
            </div>

            <div className="bg-white border border-[#D8E3DE] rounded-xl p-5">
              <h2 className="font-semibold mb-3">Communication History</h2>
              <div className="divide-y divide-[#EDF2F0] text-xs">
                {messages.map((m) => (
                  <div key={m.id} className="py-2 flex justify-between gap-2">
                    <span>[{m.channel.toUpperCase()}] {m.recipientPhone} · {m.template}</span>
                    <span className="font-mono">{m.status}</span>
                  </div>
                ))}
                {messages.length === 0 && <p className="py-4 text-[#6E857C]">No messages logged yet.</p>}
              </div>
            </div>
          </div>
        )}

        {tab === 'accounting' && (
          <div className="space-y-6">
            <h1 className="text-2xl font-bold">Double-Entry Accounting</h1>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 tabular-nums">
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-5">
                <p className="text-xs text-[#4C635A]">Trial Balance — Total Debits (Assets + Expenses)</p>
                <p className="text-2xl font-bold text-[#0F1F1A] mt-1">{formatBDT(trialBalance.drTotal)}</p>
              </div>
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-5">
                <p className="text-xs text-[#4C635A]">Trial Balance — Total Credits (Liab + Equity + Rev)</p>
                <p className="text-2xl font-bold text-[#0B6E52] mt-1">{formatBDT(trialBalance.crTotal)}</p>
              </div>
            </div>

            <div className="bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-3">
              <h2 className="font-semibold text-sm">Post Balanced Journal Entry (Immutable)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                <input value={jDesc} onChange={(e) => setJDesc(e.target.value)} placeholder="Description" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <select value={jDebitAcc} onChange={(e) => setJDebitAcc(e.target.value)} className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg bg-white">
                  {accounts.map((a) => <option key={a.code} value={a.code}>Dr {a.code} {a.name}</option>)}
                </select>
                <select value={jCreditAcc} onChange={(e) => setJCreditAcc(e.target.value)} className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg bg-white">
                  {accounts.map((a) => <option key={a.code} value={a.code}>Cr {a.code} {a.name}</option>)}
                </select>
                <input type="number" value={jAmount} onChange={(e) => setJAmount(e.target.value)} placeholder="Amount ৳" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <button
                  type="button"
                  onClick={async () => {
                    const amt = Number(jAmount) || 0;
                    if (amt <= 0 || !jDesc.trim()) return;
                    const dr = accounts.find((a) => a.code === jDebitAcc);
                    const cr = accounts.find((a) => a.code === jCreditAcc);
                    await props.onPostJournal({
                      id: `je-${Date.now()}`,
                      entryNumber: `JE-${String(Date.now()).slice(-6)}`,
                      date: new Date().toISOString().slice(0, 10),
                      description: jDesc.trim(),
                      channel: 'general',
                      lines: [
                        { accountCode: jDebitAcc, accountName: dr?.name || jDebitAcc, debit: amt, credit: 0 },
                        { accountCode: jCreditAcc, accountName: cr?.name || jCreditAcc, debit: 0, credit: amt },
                      ],
                      totalDebit: amt,
                      totalCredit: amt,
                      status: 'posted',
                    });
                    setJDesc('');
                    setJAmount('');
                    setStatusMsg('Balanced journal entry posted.');
                  }}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#0B6E52] rounded-lg"
                >
                  Post Journal
                </button>
              </div>
            </div>

            <div className="bg-white border border-[#D8E3DE] rounded-xl p-5 space-y-3">
              <h2 className="font-semibold text-sm">Record Operating Expense</h2>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input value={expCat} onChange={(e) => setExpCat(e.target.value)} placeholder="Category" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <input value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Description" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <input type="number" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} placeholder="Amount ৳" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <button
                  type="button"
                  onClick={async () => {
                    const amt = Number(expAmount) || 0;
                    if (amt <= 0 || !expDesc.trim()) return;
                    await props.onSaveExpense({
                      id: `exp-${Date.now()}`,
                      category: expCat.trim(),
                      description: expDesc.trim(),
                      amount: amt,
                      paymentAccount: '1010',
                      date: new Date().toISOString().slice(0, 10),
                    });
                    setExpDesc('');
                    setExpAmount('');
                    setStatusMsg('Expense saved.');
                  }}
                  className="px-4 py-2 text-sm font-semibold bg-[#EEF7F3] text-[#0B6E52] rounded-lg"
                >
                  Save Expense
                </button>
              </div>
            </div>

            <div className="bg-white border border-[#D8E3DE] rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F4F7F5] text-left text-xs text-[#4C635A] border-b border-[#D8E3DE]">
                  <tr>
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Account Name</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
                  {accounts.map((a) => (
                    <tr key={a.code}>
                      <td className="py-2.5 px-4 font-mono text-xs">{a.code}</td>
                      <td className="py-2.5 px-4">{a.name}</td>
                      <td className="py-2.5 px-4 capitalize text-xs text-[#4C635A]">{a.type}</td>
                      <td className="py-2.5 px-4 text-right font-semibold">{formatBDT(a.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'reports' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold">{t(lang, 'লাভ-ক্ষতি, রিপোর্ট ও CSV এক্সপোর্ট', 'Profit Analytics, Reports & CSV Exports')}</h1>
                <p className="text-sm text-[#4C635A]">
                  {t(lang, 'কোন পণ্যে কত লাভ এবং মাসে মোট কত লাভ হয়েছে তা এখানে দেখুন।', 'Track product-wise gross profit and monthly net profit after operating expenses.')}
                </p>
              </div>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg bg-white"
              />
            </div>

            {/* Monthly Profit Card */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 tabular-nums">
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
                <p className="text-xs text-[#4C635A]">Orders ({selectedMonth})</p>
                <p className="text-xl font-bold mt-1">{monthlyProfitSummary.orderCount}</p>
              </div>
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
                <p className="text-xs text-[#4C635A]">{t(lang, 'বিক্রয় আয়', 'Sales Revenue')}</p>
                <p className="text-xl font-bold mt-1">{formatBDT(monthlyProfitSummary.revenue)}</p>
              </div>
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
                <p className="text-xs text-[#4C635A]">{t(lang, 'কেনা খরচ (COGS)', 'Est. COGS')}</p>
                <p className="text-xl font-bold mt-1">{formatBDT(monthlyProfitSummary.cogs)}</p>
              </div>
              <div className="bg-white border border-[#D8E3DE] rounded-xl p-4">
                <p className="text-xs text-[#4C635A]">{t(lang, 'অন্যান্য খরচ', 'Expenses')}</p>
                <p className="text-xl font-bold mt-1">{formatBDT(monthlyProfitSummary.operatingExpenses)}</p>
              </div>
              <div className="bg-[#EEF7F3] border border-[#C6E3D7] rounded-xl p-4">
                <p className="text-xs text-[#0B6E52]">{t(lang, 'মাসিক নিট লাভ', 'Net Profit')}</p>
                <p className={`text-xl font-bold mt-1 ${monthlyProfitSummary.netProfit < 0 ? 'text-[#B91C1C]' : 'text-[#0B6E52]'}`}>
                  {formatBDT(monthlyProfitSummary.netProfit)}
                </p>
              </div>
            </div>

            {/* Product-wise Profit Table */}
            <div className="bg-white border border-[#D8E3DE] rounded-xl overflow-x-auto">
              <div className="px-4 py-3 border-b border-[#EDF2F0] flex items-center justify-between">
                <h2 className="font-semibold text-sm">{t(lang, 'কোন প্রোডাক্টে কত লাভ', 'Product-wise Profit Breakdown')}</h2>
                <button
                  type="button"
                  onClick={() =>
                    exportCsv(
                      'product-profit-report.csv',
                      productProfitRows.map((r) => ({
                        product: r.name,
                        qtySold: r.qtySold,
                        revenue: r.revenue,
                        cost: r.cost,
                        profit: r.profit,
                        marginPct: r.marginPct,
                      }))
                    )
                  }
                  className="text-xs text-[#0B6E52] underline"
                >
                  Export Profit CSV
                </button>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-[#F4F7F5] text-left text-xs text-[#4C635A] border-b border-[#D8E3DE]">
                  <tr>
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4 text-right">Qty Sold</th>
                    <th className="py-3 px-4 text-right">Revenue</th>
                    <th className="py-3 px-4 text-right">Cost</th>
                    <th className="py-3 px-4 text-right">Profit</th>
                    <th className="py-3 px-4 text-right">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0] tabular-nums">
                  {productProfitRows.map((r) => (
                    <tr key={r.productId}>
                      <td className="py-2.5 px-4 font-medium">{r.name}</td>
                      <td className="py-2.5 px-4 text-right">{r.qtySold}</td>
                      <td className="py-2.5 px-4 text-right">{formatBDT(r.revenue)}</td>
                      <td className="py-2.5 px-4 text-right">{formatBDT(r.cost)}</td>
                      <td className={`py-2.5 px-4 text-right font-semibold ${r.profit < 0 ? 'text-[#B91C1C]' : 'text-[#0B6E52]'}`}>
                        {formatBDT(r.profit)}
                      </td>
                      <td className="py-2.5 px-4 text-right">{r.marginPct}%</td>
                    </tr>
                  ))}
                  {productProfitRows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-[#6E857C]">
                        {t(lang, 'এখনো কোনো বিক্রয়ের তথ্য নেই।', 'No completed sales yet to compute product profit.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                { label: 'Sales Report (All Channels)', fn: () => exportCsv('sales-report.csv', orders.map((o) => ({ orderNumber: o.orderNumber, channel: o.channel, date: o.createdAt, status: o.status, paymentStatus: o.paymentStatus, grandTotal: o.grandTotal }))) },
                { label: `Monthly Profit (${selectedMonth})`, fn: () => exportCsv(`monthly-profit-${selectedMonth}.csv`, [{ month: selectedMonth, ...monthlyProfitSummary }]) },
                { label: 'Product-wise Profit Report', fn: () => exportCsv('product-profit.csv', productProfitRows.map((r) => ({ product: r.name, qtySold: r.qtySold, revenue: r.revenue, cost: r.cost, profit: r.profit, marginPct: r.marginPct }))) },
                { label: 'Supplier Purchases Summary', fn: () => exportCsv('supplier-summary.csv', supplierSummaryRows.map((r) => ({ supplier: r.supplier.name, totalPurchased: r.totalPurchased, totalPaid: r.totalPaid, totalReturned: r.totalReturned, payableBalance: r.payableBalance }))) },
                { label: 'Inventory & Stock Report', fn: () => exportCsv('inventory-report.csv', products.map((p) => ({ sku: p.sku, name: p.name, availableStock: p.availableStock, reservedStock: p.reservedStock, sellingPrice: p.sellingPrice }))) },
                { label: 'Batch & Expiry Report', fn: () => exportCsv('expiry-report.csv', batches.map((b) => ({ batchNumber: b.batchNumber, productName: b.productName, expiryDate: b.expiryDate, daysLeft: daysUntil(b.expiryDate), availableQty: b.availableQty }))) },
                { label: 'Customer Due Report', fn: () => exportCsv('customer-due-report.csv', customers.map((c) => ({ name: c.name, phone: c.phone, dueBalance: c.dueBalance, totalPurchases: c.totalPurchases }))) },
                { label: 'Journal Entries Report', fn: () => exportCsv('journal-entries.csv', journalEntries.map((j) => ({ entryNumber: j.entryNumber, date: j.date, description: j.description, totalDebit: j.totalDebit, totalCredit: j.totalCredit }))) },
                { label: 'Operating Expenses Report', fn: () => exportCsv('expenses.csv', expenses.map((e) => ({ date: e.date, category: e.category, description: e.description, amount: e.amount }))) },
              ].map((rep) => (
                <button
                  key={rep.label}
                  type="button"
                  onClick={rep.fn}
                  className="bg-white border border-[#D8E3DE] rounded-xl p-5 text-left hover:border-[#0B6E52] transition-colors flex items-center justify-between gap-3"
                >
                  <span className="text-sm font-medium">{rep.label}</span>
                  <Download className="w-4 h-4 text-[#0B6E52] shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === 'settings' && (
          <div className="space-y-6">
            <h1 className="text-2xl font-bold">{t(lang, 'দোকানের লোগো, অ্যাপ ব্যানার ও সেটিংস', 'Shop Logo, Mini-Banner & Settings')}</h1>

            {/* Shop Logo & Identity */}
            <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-5">
              <h2 className="font-semibold text-[#0F1F1A]">{t(lang, 'দোকানের লোগো ও পরিচয়', 'Shop Logo & Identity')}</h2>
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                <div className="w-20 h-20 rounded-xl border border-[#D8E3DE] bg-[#F4F7F5] overflow-hidden flex items-center justify-center shrink-0">
                  {isSafeMediaUrl(draftSettings.logoUrl) ? (
                    <img src={draftSettings.logoUrl} alt="Logo" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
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
                      <ImagePlus className="w-4 h-4" /> Upload Logo
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleImageUpload(e.target.files?.[0], (url) => setDraftSettings((s) => ({ ...s, logoUrl: url })), 320)}
                      />
                    </label>
                  </div>
                  <p className="text-xs text-[#6E857C]">
                    {t(lang, 'লোগোটি হেডার, ফুটার, অ্যাডমিন সাইডবার এবং ৫৮মিমি রসিদে দেখা যাবে।', 'Displayed in Header, Footer, Admin Sidebar, and 58mm thermal receipts.')}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#4C635A] mb-1">Business Name (EN)</label>
                  <input value={draftSettings.businessName} onChange={(e) => setDraftSettings({ ...draftSettings, businessName: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs text-[#4C635A] mb-1">Business Name (BN)</label>
                  <input value={draftSettings.businessNameBn} onChange={(e) => setDraftSettings({ ...draftSettings, businessNameBn: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs text-[#4C635A] mb-1">Phone</label>
                  <input value={draftSettings.phone} onChange={(e) => setDraftSettings({ ...draftSettings, phone: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs text-[#4C635A] mb-1">Email</label>
                  <input value={draftSettings.email} onChange={(e) => setDraftSettings({ ...draftSettings, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                </div>
              </div>
            </div>

            {/* Compact App Mini-Banner Editor */}
            <div className="bg-white border border-[#D8E3DE] rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-[#0F1F1A]">{t(lang, 'অ্যাপসের ছোট ব্যানার সেটিংস', 'Compact App Mini-Banner')}</h2>
                <label className="inline-flex items-center gap-2 text-xs text-[#273D35]">
                  <input
                    type="checkbox"
                    checked={Boolean(draftSettings.miniBannerEnabled)}
                    onChange={(e) => setDraftSettings({ ...draftSettings, miniBannerEnabled: e.target.checked })}
                  />
                  Show on Homepage
                </label>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input value={draftSettings.miniBannerTitleBn || ''} onChange={(e) => setDraftSettings({ ...draftSettings, miniBannerTitleBn: e.target.value })} placeholder="ব্যানার শিরোনাম (বাংলা)" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <input value={draftSettings.miniBannerTitle || ''} onChange={(e) => setDraftSettings({ ...draftSettings, miniBannerTitle: e.target.value })} placeholder="Banner Title (EN)" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <input value={draftSettings.miniBannerSubtitleBn || ''} onChange={(e) => setDraftSettings({ ...draftSettings, miniBannerSubtitleBn: e.target.value })} placeholder="ব্যানার বিবরণ (বাংলা)" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
                <input value={draftSettings.miniBannerSubtitle || ''} onChange={(e) => setDraftSettings({ ...draftSettings, miniBannerSubtitle: e.target.value })} placeholder="Banner Subtitle (EN)" className="px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg" />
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
                    onChange={(e) => handleImageUpload(e.target.files?.[0], (url) => setDraftSettings((s) => ({ ...s, miniBannerImageUrl: url })), 480)}
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={async () => {
                  const next = { ...draftSettings, receiptConfig: draftReceipt, updatedAt: new Date().toISOString() };
                  await props.onSaveSettings(next);
                  setStatusMsg(t(lang, 'সকল সেটিংস, লোগো ও ব্যানার সংরক্ষণ করা হয়েছে।', 'Branding, logo, mini-banner, and settings saved.'));
                }}
                className="px-6 py-2.5 text-sm font-semibold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
              >
                {t(lang, 'সেটিংস সেভ করুন', 'Save All Settings')}
              </button>
              <button
                type="button"
                onClick={() => exportJsonBackup('rubaiya-pharmacy-backup.json', { settings: draftSettings, products, batches, suppliers, orders, customers, accounts, journalEntries, expenses })}
                className="px-5 py-2.5 text-sm font-medium border border-[#D8E3DE] bg-white rounded-lg hover:bg-[#F4F7F5]"
              >
                Download JSON Backup
              </button>
            </div>

            <div className="bg-white border border-[#D8E3DE] rounded-xl p-5">
              <h2 className="font-semibold mb-3">Recent Audit Logs</h2>
              <div className="divide-y divide-[#EDF2F0] text-xs">
                {auditLogs.slice(0, 20).map((log) => (
                  <div key={log.id} className="py-2 flex justify-between gap-2">
                    <span>{log.action} · {log.entity} · {log.details}</span>
                    <span className="text-[#6E857C]">{log.actorEmail}</span>
                  </div>
                ))}
                {auditLogs.length === 0 && <p className="py-4 text-[#6E857C]">No audit log entries recorded yet.</p>}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Print-only 58mm test receipt target when testing from Receipt Designer */}
      {tab === 'receipts' && (
        <div className="hidden thermal-receipt-58">
          <ThermalReceipt58
            settings={draftSettings}
            order={SAMPLE_RECEIPT_ORDER}
            lang={previewLang}
            config={draftReceipt}
          />
        </div>
      )}
    </div>
  );
}
