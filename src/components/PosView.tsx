import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Banknote,
  Barcode,
  CheckCircle2,
  CreditCard,
  Globe,
  Hash,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  Minus,
  MoreHorizontal,
  Percent,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  ShoppingCart,
  Tag,
  Trash2,
  User,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { CUSTOMER_RATING_META } from '../lib/creditInterest';
import { printThermal58mm } from '../lib/exportUtils';
import { getSellableBatches } from '../lib/firestoreStore';
import { formatBDT, formatDateDhaka, t } from '../lib/i18n';
import {
  buildOrderTemplateVars,
  estimateSmsSegments,
  renderMessageTemplate,
  resolveMessageTemplate,
  type MessageChannelKind,
} from '../lib/messageTemplates';
import { INITIAL_CATEGORIES } from '../lib/seedData';
import type {
  Batch,
  BusinessSettings,
  Customer,
  CustomerRating,
  HeldSale,
  Language,
  Order,
  Product,
  ProductInternal,
} from '../lib/types';
import { ManualMessageActions } from './ManualMessageActions';
import { PrinterSetupModal } from './PrinterSetupModal';
import { ThermalReceipt58, getEffectiveReceiptConfig, writeLocalReceiptConfig } from './ThermalReceipt58';

export type PosPaymentType = 'cash' | 'online' | 'qr' | 'card' | 'credit_request';
type SearchMode = 'all' | 'barcode' | 'code' | 'name';
type ActiveModal =
  | null
  | 'search'
  | 'quantity'
  | 'discount'
  | 'comment'
  | 'customer'
  | 'transfer'
  | 'drawer'
  | 'refund'
  | 'void'
  | 'receiptPreview'
  | 'printerSetup'
  | 'pinSetup';

interface PosViewProps {
  lang: Language;
  settings: BusinessSettings;
  products: Product[];
  productInternals: ProductInternal[];
  batches: Batch[];
  customers: Customer[];
  orders?: Order[];
  isAdmin: boolean;
  onSignIn: () => void;
  onBack: () => void;
  onOpenSalesHistory?: () => void;
  onSendReceiptLog?: (msg: {
    channel: 'sms' | 'whatsapp';
    recipientPhone: string;
    recipientName: string;
    template: string;
    body: string;
    hasConsent: boolean;
  }) => Promise<void>;
  onSaveCustomer?: (customer: Customer, openingDue?: number) => Promise<void>;
  onSaveSettings?: (next: BusinessSettings) => Promise<void>;
  onCompleteSale: (payload: {
    items: { product: Product; batchId: string; batchNumber: string; qty: number; unitPrice: number }[];
    discount: number;
    customerId: string;
    customerPhoneOverride?: string;
    paymentType: PosPaymentType;
    paymentRef?: string;
    paidAmount: number;
    changeAmount: number;
  }) => Promise<Order | null>;
}

interface PosLine {
  product: Product;
  batchId: string;
  batchNumber: string;
  qty: number;
  unitPrice: number;
}

export function PosView({
  lang,
  settings,
  products,
  productInternals,
  batches,
  customers,
  orders = [],
  isAdmin,
  onSignIn,
  onBack,
  onOpenSalesHistory,
  onSendReceiptLog,
  onSaveCustomer,
  onSaveSettings,
  onCompleteSale,
}: PosViewProps) {
  const [searchMode, setSearchMode] = useState<SearchMode>('all');
  const [searchText, setSearchText] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [modalSearchText, setModalSearchText] = useState('');

  const [lines, setLines] = useState<PosLine[]>([]);
  const [selectedLineIdx, setSelectedLineIdx] = useState<number>(-1);
  const [discountMode, setDiscountMode] = useState<'flat' | 'percent'>('flat');
  const [discountInput, setDiscountInput] = useState<number>(0);
  const [allowBelowCost, setAllowBelowCost] = useState(false);

  const [customerId, setCustomerId] = useState(customers[0]?.id || 'cust-1');
  const [customerQuery, setCustomerQuery] = useState('');
  const [showAddCustForm, setShowAddCustForm] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [newCustCreditLimit, setNewCustCreditLimit] = useState('5000');
  const [newCustOpeningDue, setNewCustOpeningDue] = useState('0');
  const [newCustRating, setNewCustRating] = useState<CustomerRating>('good');
  const [newCustSaving, setNewCustSaving] = useState(false);
  const [newCustError, setNewCustError] = useState('');
  const [receiptPhoneInput, setReceiptPhoneInput] = useState('');
  const [orderComment, setOrderComment] = useState('');

  const [selectedPayMethod, setSelectedPayMethod] = useState<PosPaymentType>('cash');
  const [paymentRef, setPaymentRef] = useState('');
  const [paidInput, setPaidInput] = useState<string>('');
  const [heldSales, setHeldSales] = useState<HeldSale[]>([]);

  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [qtyDraft, setQtyDraft] = useState('1');
  const [moreOpen, setMoreOpen] = useState(false);

  const [lastReceipt, setLastReceipt] = useState<Order | null>(null);
  const [receiptModalOrder, setReceiptModalOrder] = useState<Order | null>(null);
  const [modalPhone, setModalPhone] = useState('');
  const [receiptChannel, setReceiptChannel] = useState<MessageChannelKind>('sms');
  const [receiptSmsCustom, setReceiptSmsCustom] = useState<string | null>(null);
  const [receiptWaCustom, setReceiptWaCustom] = useState<string | null>(null);
  const [receiptLang, setReceiptLang] = useState<Language>(lang);
  const [notice, setNotice] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [receiptCfgRevision, setReceiptCfgRevision] = useState(0);
  const effectiveReceiptConfig = useMemo(
    () => getEffectiveReceiptConfig(settings),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings, receiptCfgRevision]
  );

  const [autoPrint, setAutoPrint] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('rp_pos_autoprint');
      if (stored !== null) return stored !== 'false';
    } catch {
      // ignore
    }
    return getEffectiveReceiptConfig(settings).autoPrintOnSale !== false;
  });

  const [allowZeroStock, setAllowZeroStock] = useState<boolean>(() => {
    try {
      return localStorage.getItem('rp_pos_allow_zero_stock') !== 'false';
    } catch {
      return true;
    }
  });

  const [savedPin, setSavedPin] = useState<string>(() => {
    try {
      return localStorage.getItem('rp_pos_pin_v1') || '1234';
    } catch {
      return '1234';
    }
  });
  const [isLocked, setIsLocked] = useState(false);
  const [pinEntry, setPinEntry] = useState('');
  const [pinError, setPinError] = useState('');
  const [newPinInput, setNewPinInput] = useState('');

  const searchInputRef = useRef<HTMLInputElement>(null);
  const modalSearchRef = useRef<HTMLInputElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const pendingAutoPrintOrderIdRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('rp_pos_autoprint', String(autoPrint));
    } catch {
      // ignore
    }
  }, [autoPrint]);

  // Print strictly AFTER React has committed the newly completed order & inline SVG QR code
  useEffect(() => {
    if (!lastReceipt) return;
    if (pendingAutoPrintOrderIdRef.current !== lastReceipt.id) return;
    pendingAutoPrintOrderIdRef.current = null;
    const timer = window.setTimeout(() => {
      printThermal58mm(effectiveReceiptConfig);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [lastReceipt, effectiveReceiptConfig]);

  useEffect(() => {
    try {
      localStorage.setItem('rp_pos_allow_zero_stock', String(allowZeroStock));
    } catch {
      // ignore
    }
  }, [allowZeroStock]);

  useEffect(() => {
    searchInputRef.current?.focus();
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (activeModal === 'search') {
      window.setTimeout(() => modalSearchRef.current?.focus(), 40);
    }
  }, [activeModal]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setNotice(
        t(
          lang,
          'এই ব্রাউজার ফ্রেমে ফুল স্ক্রিন ব্লক আছে — কিবোর্ডে F11 চাপুন।',
          'Fullscreen is restricted in this frame — press F11.'
        )
      );
    }
  };

  const formatPaymentLabel = (method: string) => {
    if (method === 'cash') return t(lang, 'নগদ', 'Cash');
    if (method === 'online') return t(lang, 'অনলাইন', 'Online');
    if (method === 'qr') return 'QR';
    if (method === 'card') return t(lang, 'কার্ড', 'Card');
    return t(lang, 'বাকি', 'Credit / Due');
  };

  const getProductBatchState = (product: Product) => {
    const sellableBatches = getSellableBatches(batches, product.id);
    const anyBatchesForProduct = batches.some((b) => b.productId === product.id);
    const bestBatch = sellableBatches[0] || null;
    const onlyExpired =
      !bestBatch &&
      anyBatchesForProduct &&
      batches.some((b) => b.productId === product.id && b.availableQty > 0);
    const displayQty = bestBatch ? bestBatch.availableQty : Math.max(0, product.availableStock);
    const canAdd = Boolean(bestBatch) || (!onlyExpired && (product.availableStock > 0 || allowZeroStock));
    return { bestBatch, onlyExpired, displayQty, canAdd };
  };

  const matchProduct = (p: Product, raw: string, mode: SearchMode) => {
    const q = raw.trim().toLowerCase();
    if (!q) return true;
    if (mode === 'barcode') return p.barcode.toLowerCase().includes(q);
    if (mode === 'code') return p.sku.toLowerCase().includes(q);
    if (mode === 'name') {
      return p.name.toLowerCase().includes(q) || p.bnName.toLowerCase().includes(q);
    }
    return (
      p.name.toLowerCase().includes(q) ||
      p.bnName.toLowerCase().includes(q) ||
      p.barcode.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q)
    );
  };

  const dropdownResults = useMemo(() => {
    const q = searchText.trim();
    if (!q) return [];
    return products.filter((p) => matchProduct(p, q, searchMode)).slice(0, 12);
  }, [products, searchText, searchMode]);

  const modalProducts = useMemo(() => {
    return products
      .filter((p) => (categoryFilter === 'all' ? true : p.category === categoryFilter))
      .filter((p) => matchProduct(p, modalSearchText, searchMode))
      .slice(0, 120);
  }, [products, categoryFilter, modalSearchText, searchMode]);

  const filteredCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)
    );
  }, [customers, customerQuery]);

  const todayPosStats = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const todayOrders = orders.filter(
      (o) =>
        o.channel === 'pos' &&
        o.status !== 'Cancelled' &&
        o.status !== 'Returned' &&
        o.createdAt.slice(0, 10) === todayKey
    );
    const totalSales = todayOrders.reduce((s, o) => s + o.grandTotal, 0);
    const cashSales = todayOrders
      .filter((o) => o.paymentMethod === 'cash')
      .reduce((s, o) => s + o.grandTotal, 0);
    const otherSales = totalSales - cashSales;
    return { count: todayOrders.length, totalSales, cashSales, otherSales };
  }, [orders]);

  const recentPosOrders = useMemo(() => {
    return orders
      .filter((o) => o.channel === 'pos')
      .slice()
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, 12);
  }, [orders]);

  const addProductFefo = (product: Product) => {
    setNotice('');
    const { bestBatch, onlyExpired, canAdd } = getProductBatchState(product);
    const unitPrice =
      product.discountPrice && product.discountPrice < product.sellingPrice
        ? product.discountPrice
        : product.sellingPrice;

    if (onlyExpired) {
      setNotice(
        t(
          lang,
          `${product.bnName || product.name}: মেয়াদোত্তীর্ণ ব্যাচ — বিক্রি বন্ধ।`,
          `${product.name}: Expired batch — blocked from sale.`
        )
      );
      return;
    }

    if (!canAdd) {
      setNotice(
        t(
          lang,
          `${product.bnName || product.name}: স্টক ০ — বিক্রি করতে 0-স্টক চালু করুন বা স্টক যোগ করুন।`,
          `${product.name}: Stock is 0 — enable 0-Stock or add stock first.`
        )
      );
      return;
    }

    const batchId = bestBatch ? bestBatch.id : '';
    const batchNumber = bestBatch ? bestBatch.batchNumber : 'DIRECT';
    const maxQty = bestBatch
      ? bestBatch.availableQty
      : product.availableStock > 0
      ? product.availableStock
      : Infinity;

    if (!bestBatch && product.availableStock <= 0) {
      setNotice(
        t(
          lang,
          `${product.bnName || product.name} (স্টক ০) যোগ হয়েছে — পরে স্টক আপডেট করুন।`,
          `${product.name} added (0 stock — update inventory later).`
        )
      );
    }

    setLines((prev) => {
      const idx = prev.findIndex((l) => l.product.id === product.id && l.batchId === batchId);
      if (idx >= 0) {
        const nextQty = prev[idx].qty + 1;
        if (nextQty > maxQty) {
          setNotice(t(lang, `সর্বোচ্চ স্টক: ${maxQty}`, `Max qty: ${maxQty}`));
          setSelectedLineIdx(idx);
          return prev;
        }
        setSelectedLineIdx(idx);
        return prev.map((l, i) => (i === idx ? { ...l, qty: nextQty } : l));
      }
      setSelectedLineIdx(prev.length);
      return [...prev, { product, batchId, batchNumber, qty: 1, unitPrice }];
    });
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      if (dropdownResults.length > 0) {
        e.preventDefault();
        setSearchOpen(true);
        setHighlightIdx((prev) => Math.min(dropdownResults.length - 1, prev + 1));
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      if (dropdownResults.length > 0) {
        e.preventDefault();
        setHighlightIdx((prev) => Math.max(0, prev - 1));
      }
      return;
    }
    if (e.key === 'Escape') {
      setSearchOpen(false);
      setSearchText('');
      return;
    }
    if (e.key === 'Enter') {
      const raw = searchText.trim();
      if (!raw) return;
      e.preventDefault();
      const exact = products.find(
        (p) => p.barcode === raw || p.sku.toLowerCase() === raw.toLowerCase()
      );
      const chosen = exact || dropdownResults[highlightIdx] || dropdownResults[0];
      if (chosen) {
        addProductFefo(chosen);
        setSearchText('');
        setSearchOpen(false);
        setHighlightIdx(0);
      } else {
        setNotice(t(lang, `পাওয়া যায়নি: ${raw}`, `Not found: ${raw}`));
      }
    }
  };

  const updateLineQty = (idx: number, nextQtyRaw: number) => {
    const line = lines[idx];
    if (!line) return;
    if (nextQtyRaw <= 0) {
      setLines((prev) => prev.filter((_, i) => i !== idx));
      setSelectedLineIdx((prev) => {
        const nextLen = lines.length - 1;
        if (nextLen <= 0) return -1;
        return Math.min(prev, nextLen - 1);
      });
      return;
    }
    const batch = batches.find((b) => b.id === line.batchId);
    const maxQty = batch
      ? batch.availableQty
      : line.product.availableStock > 0
      ? line.product.availableStock
      : Infinity;
    if (nextQtyRaw > maxQty) {
      setNotice(t(lang, `সর্বোচ্চ স্টক: ${maxQty}`, `Max qty: ${maxQty}`));
      setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, qty: maxQty } : l)));
      return;
    }
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, qty: nextQtyRaw } : l)));
  };

  const deleteSelectedLine = () => {
    if (lines.length === 0) return;
    const idx = selectedLineIdx >= 0 && selectedLineIdx < lines.length ? selectedLineIdx : lines.length - 1;
    setLines((prev) => prev.filter((_, i) => i !== idx));
    setSelectedLineIdx((prev) => {
      const nextLen = lines.length - 1;
      if (nextLen <= 0) return -1;
      return Math.min(Math.max(0, prev), nextLen - 1);
    });
  };

  const openQuantityModal = () => {
    if (lines.length === 0) {
      setNotice(t(lang, 'প্রথমে একটি পণ্য যোগ করুন।', 'Add an item first.'));
      return;
    }
    const idx = selectedLineIdx >= 0 && selectedLineIdx < lines.length ? selectedLineIdx : 0;
    setSelectedLineIdx(idx);
    setQtyDraft(String(lines[idx].qty));
    setActiveModal('quantity');
  };

  const subtotal = lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
  const totalPurchaseCost = lines.reduce((sum, l) => {
    const batch = batches.find((b) => b.id === l.batchId);
    const internal = productInternals.find((pi) => pi.productId === l.product.id);
    return sum + l.qty * (batch?.purchasePrice ?? internal?.purchasePrice ?? 0);
  }, 0);
  const discount =
    discountMode === 'percent'
      ? Math.min(subtotal, Math.max(0, Number(((subtotal * Math.min(100, discountInput)) / 100).toFixed(2))))
      : Math.min(subtotal, Math.max(0, discountInput));
  const taxAmount = 0;
  const grandTotal = Math.max(0, subtotal - discount + taxAmount);
  const estimatedProfit = grandTotal - totalPurchaseCost;
  const isBelowCost = isAdmin && lines.length > 0 && totalPurchaseCost > 0 && grandTotal < totalPurchaseCost;
  const paidNum = paidInput === '' ? grandTotal : Math.max(0, Number(paidInput) || 0);
  const changeDue = Math.max(0, paidNum - grandTotal);

  const resetActiveOrder = () => {
    setLines([]);
    setSelectedLineIdx(-1);
    setDiscountInput(0);
    setAllowBelowCost(false);
    setPaidInput('');
    setPaymentRef('');
    setOrderComment('');
    setReceiptPhoneInput('');
    setSelectedPayMethod('cash');
    window.setTimeout(() => searchInputRef.current?.focus(), 60);
  };

  const handleHoldSale = (silentEmpty = false) => {
    if (lines.length === 0) {
      if (!silentEmpty) setNotice(t(lang, 'হোল্ড করার জন্য কোনো পণ্য নেই।', 'No items to save.'));
      return;
    }
    const label = `#${heldSales.length + 1} · ${lines.length} ${t(lang, 'টি', 'items')}`;
    setHeldSales((prev) => [
      ...prev,
      {
        id: `hold-${Date.now()}`,
        label,
        items: lines,
        discount,
        customerId,
        heldAt: new Date().toISOString(),
      },
    ]);
    resetActiveOrder();
    setNotice(t(lang, `বিল সংরক্ষিত হয়েছে (${label})`, `Sale saved (${label})`));
  };

  const handleResumeSale = (h: HeldSale) => {
    setLines(h.items);
    setSelectedLineIdx(h.items.length > 0 ? 0 : -1);
    setDiscountMode('flat');
    setDiscountInput(h.discount);
    setAllowBelowCost(false);
    setCustomerId(h.customerId);
    setHeldSales((prev) => prev.filter((x) => x.id !== h.id));
    setActiveModal(null);
    window.setTimeout(() => searchInputRef.current?.focus(), 60);
  };

  const handleNewSale = () => {
    if (lines.length > 0) {
      handleHoldSale(true);
    } else {
      resetActiveOrder();
      setNotice(t(lang, 'নতুন বিক্রি প্রস্তুত।', 'Ready for new sale.'));
    }
  };

  const handleCheckout = async (paymentType: PosPaymentType) => {
    setNotice('');
    if (lines.length === 0) {
      setNotice(t(lang, 'রশিদে কোনো পণ্য নেই।', 'No items on receipt.'));
      return;
    }
    if (isBelowCost && !allowBelowCost) {
      setActiveModal('discount');
      return;
    }
    if (!isAdmin) {
      setNotice(t(lang, 'বিক্রি সেভ করতে অ্যাডমিন সাইন ইন করুন।', 'Sign in as Owner Admin to complete sales.'));
      return;
    }
    const cust = customers.find((c) => c.id === customerId) || customers[0];
    const effectivePhone =
      receiptPhoneInput.trim() || (cust?.phone && cust.phone !== '01700000000' ? cust.phone : '');
    const isPaidSale = paymentType !== 'credit_request';

    try {
      const order = await onCompleteSale({
        items: lines,
        discount,
        customerId,
        customerPhoneOverride: effectivePhone || undefined,
        paymentType,
        paymentRef:
          paymentType !== 'cash' && paymentType !== 'credit_request'
            ? paymentRef.trim() || undefined
            : undefined,
        paidAmount: isPaidSale ? (paymentType === 'cash' ? paidNum : grandTotal) : 0,
        changeAmount: paymentType === 'cash' ? changeDue : 0,
      });
      if (order) {
        if (autoPrint) {
          pendingAutoPrintOrderIdRef.current = order.id;
        }
        setLastReceipt(order);
        setModalPhone(effectivePhone || (order.customerPhone !== '01700000000' ? order.customerPhone : ''));
        setReceiptModalOrder(order);
        resetActiveOrder();
        setNotice(`${order.orderNumber} ✓`);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'POS sale failed.');
    }
  };

  const submitPin = (candidate: string) => {
    if (candidate === savedPin) {
      setIsLocked(false);
      setPinEntry('');
      setPinError('');
      window.setTimeout(() => searchInputRef.current?.focus(), 60);
    } else {
      setPinError(t(lang, 'ভুল পিন! আবার চেষ্টা করুন।', 'Wrong PIN. Try again.'));
      setPinEntry('');
    }
  };

  const handlePinDigit = (d: string) => {
    setPinError('');
    const next = (pinEntry + d).slice(0, 4);
    setPinEntry(next);
    if (next.length === 4) {
      window.setTimeout(() => submitPin(next), 80);
    }
  };

  // Full Aronium-style keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isLocked) {
        if (/^\d$/.test(e.key)) handlePinDigit(e.key);
        else if (e.key === 'Backspace') setPinEntry((p) => p.slice(0, -1));
        else if (e.key === 'Enter' && pinEntry.length === 4) submitPin(pinEntry);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        if (activeModal) {
          setActiveModal(null);
          window.setTimeout(() => searchInputRef.current?.focus(), 40);
        } else if (moreOpen) {
          setMoreOpen(false);
        } else if (searchOpen) {
          setSearchOpen(false);
        }
        return;
      }
      if (e.key === 'F2') {
        e.preventDefault();
        setActiveModal('discount');
      } else if (e.key === 'F3') {
        e.preventDefault();
        setActiveModal('search');
      } else if (e.key === 'F4') {
        e.preventDefault();
        if (lines.length > 0 && !activeModal) openQuantityModal();
        else searchInputRef.current?.focus();
      } else if (e.key === 'F7') {
        e.preventDefault();
        setActiveModal('transfer');
      } else if (e.key === 'F8') {
        e.preventDefault();
        handleNewSale();
      } else if (e.key === 'F9') {
        e.preventDefault();
        handleHoldSale();
      } else if (e.key === 'F10') {
        e.preventDefault();
        handleCheckout(selectedPayMethod);
      } else if (e.key === 'F11') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'F12') {
        e.preventDefault();
        setSelectedPayMethod('cash');
        handleCheckout('cash');
      } else if (!inInput && !activeModal && e.key === 'Delete') {
        e.preventDefault();
        deleteSelectedLine();
      } else if (!inInput && !activeModal && e.key === 'ArrowDown' && lines.length > 0) {
        e.preventDefault();
        setSelectedLineIdx((prev) => Math.min(lines.length - 1, prev < 0 ? 0 : prev + 1));
      } else if (!inInput && !activeModal && e.key === 'ArrowUp' && lines.length > 0) {
        e.preventDefault();
        setSelectedLineIdx((prev) => Math.max(0, prev <= 0 ? 0 : prev - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const activeCustomer = customers.find((c) => c.id === customerId) || customers[0];
  const selectedLine =
    selectedLineIdx >= 0 && selectedLineIdx < lines.length ? lines[selectedLineIdx] : null;

  const previewOrder: Order = lastReceipt || {
    id: 'draft-preview',
    orderNumber: 'DRAFT-PREVIEW',
    customerUid: 'pos',
    customerName: activeCustomer?.name || 'Walk-in Customer',
    customerPhone: activeCustomer?.phone || '',
    channel: 'pos',
    status: 'Pending',
    deliveryMethod: 'store_pickup',
    paymentMethod: selectedPayMethod === 'credit_request' ? 'store_pickup' : selectedPayMethod,
    paymentStatus: 'pending',
    items: lines.map((l) => ({
      productId: l.product.id,
      name: l.product.name,
      bnName: l.product.bnName,
      batchNumber: l.batchNumber,
      qty: l.qty,
      unitPrice: l.unitPrice,
      lineTotal: l.qty * l.unitPrice,
    })),
    subtotal,
    couponDiscount: discount,
    deliveryCharge: 0,
    grandTotal,
    createdAt: new Date().toISOString(),
  };

  const payTiles: {
    id: PosPaymentType;
    label: string;
    shortcut?: string;
    accentClass: string;
    activeBg: string;
    icon: React.ElementType;
  }[] = [
    {
      id: 'cash',
      label: t(lang, 'নগদ', 'Cash'),
      shortcut: 'F12',
      accentClass: 'border-t-[#0B6E52]',
      activeBg: 'bg-[#E8F4EF] border-[#0B6E52]',
      icon: Banknote,
    },
    {
      id: 'online',
      label: t(lang, 'অনলাইন', 'Online'),
      accentClass: 'border-t-[#0284C7]',
      activeBg: 'bg-[#EFF6FF] border-[#0284C7]',
      icon: Globe,
    },
    {
      id: 'qr',
      label: 'QR',
      accentClass: 'border-t-[#0D9488]',
      activeBg: 'bg-[#F0FDFA] border-[#0D9488]',
      icon: QrCode,
    },
    {
      id: 'card',
      label: t(lang, 'কার্ড', 'Card'),
      accentClass: 'border-t-[#4F46E5]',
      activeBg: 'bg-[#EEF2FF] border-[#4F46E5]',
      icon: CreditCard,
    },
    {
      id: 'credit_request',
      label: t(lang, 'বাকি / ক্রেডিট', 'Credit / Due'),
      accentClass: 'border-t-[#D97706]',
      activeBg: 'bg-[#FFFBEB] border-[#D97706]',
      icon: Wallet,
    },
  ];

  const searchModes: { id: SearchMode; title: string; icon: React.ElementType }[] = [
    { id: 'all', title: t(lang, 'সব', 'All'), icon: Search },
    { id: 'barcode', title: t(lang, 'বারকোড', 'Barcode'), icon: Barcode },
    { id: 'code', title: t(lang, 'কোড / SKU', 'Code / SKU'), icon: Hash },
    { id: 'name', title: t(lang, 'নাম', 'Name'), icon: Tag },
  ];

  return (
    <div className="h-screen bg-[#EEF2F0] text-[#0F1F1A] flex flex-col overflow-hidden">
      {/* Main Aronium-style Single-Screen Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row no-print">
        {/* LEFT COLUMN: Top Search Strip + Receipt Table + Bottom Summary */}
        <section className="flex-1 min-w-0 min-h-0 flex flex-col bg-white lg:border-r border-[#C9D6D0]">
          {/* Top Search Bar (matching reference layout) */}
          <header className="h-12 px-2.5 border-b border-[#C9D6D0] bg-[#F8FAF9] flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onBack}
              className="h-8 px-2 inline-flex items-center gap-1 rounded text-xs font-semibold text-[#064030] hover:bg-[#E5EEE9] whitespace-nowrap shrink-0"
              title={t(lang, 'ফিরে যান', 'Back')}
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">{t(lang, 'ব্যাক', 'Back')}</span>
            </button>

            <div className="h-5 w-px bg-[#D8E3DE] shrink-0" aria-hidden="true" />

            {/* Search Mode Selector Icons (* / Barcode / # / Tag) */}
            <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Search mode">
              {searchModes.map((m) => {
                const Icon = m.icon;
                const active = searchMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    title={m.title}
                    onClick={() => {
                      setSearchMode(m.id);
                      searchInputRef.current?.focus();
                    }}
                    className={`w-8 h-8 rounded flex items-center justify-center transition-colors ${
                      active
                        ? 'bg-[#064030] text-white'
                        : 'text-[#4C635A] hover:bg-[#E5EEE9] hover:text-[#064030]'
                    }`}
                  >
                    {m.id === 'all' ? (
                      <span className="text-base font-bold leading-none">*</span>
                    ) : (
                      <Icon className="w-4 h-4" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Instant Search / Barcode Input with Live Dropdown */}
            <div ref={searchBoxRef} className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#6E857C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                value={searchText}
                onFocus={() => searchText.trim() && setSearchOpen(true)}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setSearchOpen(e.target.value.trim().length > 0);
                  setHighlightIdx(0);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder={t(
                  lang,
                  'নাম, কোড বা বারকোড লিখে Enter চাপুন...',
                  'Search products by name, code or barcode'
                )}
                className="w-full h-9 pl-8 pr-8 text-sm bg-white border border-[#C6D5CE] rounded focus:outline-none focus:ring-2 focus:ring-[#0B6E52] focus:border-[#0B6E52]"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchText('');
                    setSearchOpen(false);
                    searchInputRef.current?.focus();
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#6E857C] hover:text-[#0F1F1A]"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {searchOpen && (
                <div className="absolute left-0 right-0 top-10 z-30 bg-white border border-[#B7C9C1] rounded-md shadow-xl max-h-80 overflow-y-auto divide-y divide-[#EDF2F0]">
                  {dropdownResults.length === 0 ? (
                    <div className="px-3 py-4 text-xs text-[#6E857C] text-center">
                      {t(lang, 'কোনো পণ্য পাওয়া যায়নি', 'No matching products found')}
                    </div>
                  ) : (
                    dropdownResults.map((p, idx) => {
                      const { onlyExpired, displayQty, canAdd } = getProductBatchState(p);
                      const price =
                        p.discountPrice && p.discountPrice < p.sellingPrice
                          ? p.discountPrice
                          : p.sellingPrice;
                      const active = idx === highlightIdx;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onMouseEnter={() => setHighlightIdx(idx)}
                          onClick={() => {
                            addProductFefo(p);
                            setSearchText('');
                            setSearchOpen(false);
                            setHighlightIdx(0);
                            searchInputRef.current?.focus();
                          }}
                          className={`w-full px-3 py-2 flex items-center justify-between gap-3 text-left text-xs transition-colors ${
                            active ? 'bg-[#E8F4EF]' : 'hover:bg-[#F7FBF9]'
                          } ${!canAdd ? 'opacity-60' : ''}`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-[#0F1F1A] truncate">
                              {lang === 'bn' ? p.bnName || p.name : p.name}
                            </p>
                            <p className="text-[11px] text-[#6E857C] truncate">
                              {p.sku || p.barcode || '—'}
                              {' · '}
                              <span
                                className={
                                  onlyExpired
                                    ? 'text-[#B91C1C] font-semibold'
                                    : displayQty <= 0
                                    ? 'text-[#9A5B00] font-semibold'
                                    : ''
                                }
                              >
                                {onlyExpired
                                  ? t(lang, 'মেয়াদ শেষ', 'EXP')
                                  : `${t(lang, 'স্টক', 'Stock')}: ${displayQty}`}
                              </span>
                            </p>
                          </div>
                          <span className="font-bold text-sm text-[#064030] tabular-nums shrink-0">
                            {formatBDT(price)}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setActiveModal('printerSetup')}
              title={t(lang, '৫৮মিমি প্রিন্টার ও অ্যাপ সেটআপ', '58mm Printer & App Setup')}
              className={`h-8 px-2.5 inline-flex items-center gap-1.5 rounded text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                autoPrint
                  ? 'bg-[#EEF7F3] text-[#064030] border-[#B7D7C8] hover:bg-[#DCF2E9]'
                  : 'bg-white text-[#4C635A] border-[#C9D6D0] hover:bg-[#F2F8F5]'
              }`}
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden md:inline">
                {autoPrint ? t(lang, 'অটো প্রিন্ট ON', 'Auto Print') : t(lang, 'প্রিন্টার', 'Printer')}
              </span>
            </button>

            {!isAdmin && (
              <button
                type="button"
                onClick={onSignIn}
                className="h-8 px-3 text-xs font-semibold text-white bg-[#0B6E52] rounded hover:bg-[#095942] whitespace-nowrap shrink-0"
              >
                {t(lang, 'সাইন ইন', 'Sign In')}
              </button>
            )}
          </header>

          {/* Receipt Table */}
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
            <table className="w-full text-sm border-collapse table-fixed">
              <thead className="sticky top-0 z-10 bg-[#F4F7F5] border-b border-[#C9D6D0] text-xs font-semibold text-[#3C5249]">
                <tr>
                  <th className="py-2.5 px-3 text-left">{t(lang, 'পণ্যের নাম', 'Product name')}</th>
                  <th className="py-2.5 px-3 text-right w-32 sm:w-36">{t(lang, 'পরিমাণ', 'Quantity')}</th>
                  <th className="py-2.5 px-3 text-right w-24 sm:w-28">{t(lang, 'দর', 'Price')}</th>
                  <th className="py-2.5 px-3 text-right w-28 sm:w-32">{t(lang, 'মোট', 'Amount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2F0]">
                {lines.map((line, idx) => {
                  const selected = idx === selectedLineIdx;
                  return (
                    <tr
                      key={`${line.product.id}-${line.batchId}`}
                      onClick={() => setSelectedLineIdx(idx)}
                      className={`cursor-pointer transition-colors ${
                        selected ? 'bg-[#E8F4EF]' : 'hover:bg-[#F7FBF9]'
                      }`}
                    >
                      <td className="py-2 px-3">
                        <div className="font-semibold text-[#0F1F1A] truncate">
                          {lang === 'bn' ? line.product.bnName || line.product.name : line.product.name}
                        </div>
                        <div className="text-[11px] text-[#6E857C] truncate">
                          {line.product.sku || line.product.barcode || line.product.packSize || line.product.dosageForm || '—'}
                          {line.batchNumber === 'DIRECT' && line.product.availableStock <= 0
                            ? ` · ${t(lang, 'স্টক ০', '0 stock')}`
                            : line.batchNumber && line.batchNumber !== 'DIRECT'
                            ? ` · ${line.batchNumber}`
                            : ''}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        <div
                          className="inline-flex items-center border border-[#C9D6D0] rounded bg-white"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => updateLineQty(idx, line.qty - 1)}
                            className="w-7 h-7 flex items-center justify-center hover:bg-[#EEF2F0] text-[#3C5249]"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-9 text-center text-xs font-bold text-[#0F1F1A]">
                            {line.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateLineQty(idx, line.qty + 1)}
                            className="w-7 h-7 flex items-center justify-center hover:bg-[#EEF2F0] text-[#3C5249]"
                            aria-label="Increase quantity"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right text-xs font-medium text-[#3C5249] tabular-nums">
                        {formatBDT(line.unitPrice)}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-[#064030] tabular-nums">
                        {formatBDT(line.qty * line.unitPrice)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {lines.length === 0 && (
              <div className="flex-1 flex flex-col items-center justify-center px-6 py-10 text-center">
                <p className="text-xl font-bold text-[#4C635A]">
                  {t(lang, 'কোনো পণ্য নেই', 'No items')}
                </p>
                <p className="mt-1.5 text-sm text-[#6E857C] max-w-md">
                  {t(
                    lang,
                    'বারকোড স্ক্যান করুন, কোড লিখুন বা F3 চেপে পণ্য খুঁজে রশিদে যোগ করুন।',
                    'Add products to receipt using barcode, code or search by pressing F3 button'
                  )}
                </p>
              </div>
            )}
          </div>

          {/* Bottom Left Context + Right Totals Summary */}
          <footer className="border-t border-[#C9D6D0] bg-[#F8FAF9] px-4 py-3 flex flex-col sm:flex-row sm:items-end justify-between gap-3 shrink-0">
            <div className="space-y-1 min-w-0 flex-1 text-xs">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[#4C635A]">
                <span className="font-semibold text-[#0F1F1A]">
                  {activeCustomer?.name || t(lang, 'সাধারণ কাস্টমার', 'Walk-in Customer')}
                </span>
                {activeCustomer?.phone && activeCustomer.phone !== '01700000000' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{activeCustomer.phone}</span>
                  </>
                )}
                {activeCustomer && activeCustomer.dueBalance > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#9A5B00] tabular-nums">
                      {t(lang, 'বাকি', 'Due')}: {formatBDT(activeCustomer.dueBalance)}
                    </span>
                  </>
                )}
              </div>

              {(orderComment || receiptPhoneInput) && (
                <div className="text-[#4C635A] truncate">
                  {receiptPhoneInput && (
                    <span>
                      {t(lang, 'রশিদ মোবাইল', 'Receipt')}: {receiptPhoneInput}
                    </span>
                  )}
                  {receiptPhoneInput && orderComment && <span aria-hidden="true"> · </span>}
                  {orderComment && <span>{orderComment}</span>}
                </div>
              )}

              {heldSales.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] text-[#6E857C]">
                    {t(lang, 'সংরক্ষিত:', 'Saved:')}
                  </span>
                  {heldSales.slice(0, 4).map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => handleResumeSale(h)}
                      className="text-[11px] font-semibold text-[#0B6E52] hover:underline"
                    >
                      {h.label}
                    </button>
                  ))}
                </div>
              )}

              {notice && (
                <p className="text-xs font-semibold text-[#0B6E52] truncate" role="status">
                  {notice}
                </p>
              )}
            </div>

            <div className="w-full sm:w-64 space-y-1 text-sm tabular-nums shrink-0">
              <div className="flex items-center justify-between text-[#4C635A]">
                <span>{t(lang, 'সাবটোটাল', 'Subtotal')}</span>
                <span className="font-semibold text-[#0F1F1A]">{formatBDT(subtotal)}</span>
              </div>
              {discount > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveModal('discount')}
                  className="w-full flex items-center justify-between text-[#B91C1C] hover:underline"
                >
                  <span>
                    {t(lang, 'ছাড়', 'Discount')}
                    {discountMode === 'percent' ? ` (${discountInput}%)` : ''}
                  </span>
                  <span className="font-semibold">-{formatBDT(discount)}</span>
                </button>
              )}
              <div className="flex items-center justify-between text-[#4C635A]">
                <span>{t(lang, 'ভ্যাট / ট্যাক্স', 'Tax')}</span>
                <span>{formatBDT(taxAmount)}</span>
              </div>
              <div className="border-t border-dashed border-[#A8BBB2] my-1.5" />
              <div className="flex items-baseline justify-between">
                <span className="text-base font-bold text-[#0F1F1A]">
                  {t(lang, 'সর্বমোট', 'Total')}
                </span>
                <span className="text-3xl font-extrabold text-[#064030] tracking-tight">
                  {formatBDT(grandTotal)}
                </span>
              </div>
            </div>
          </footer>
        </section>

        {/* RIGHT COLUMN: Aronium-style Fast Control Keypad */}
        <aside className="w-full lg:w-[376px] xl:w-[408px] shrink-0 bg-[#E6ECE9] p-2.5 flex flex-col gap-2 min-h-0">
          {/* Row 1: Delete / F3 Search / F4 Quantity / F8 New sale */}
          <div className="grid grid-cols-4 gap-1.5 shrink-0">
            <button
              type="button"
              disabled={lines.length === 0}
              onClick={deleteSelectedLine}
              className="h-[68px] rounded border border-[#C9D6D0] bg-white hover:bg-[#FEF2F2] hover:border-[#FCA5A5] disabled:opacity-45 disabled:hover:bg-white disabled:hover:border-[#C9D6D0] flex flex-col items-center justify-center gap-1 transition-colors"
            >
              <X className="w-5 h-5 text-[#4C635A]" />
              <span className="text-[11px] font-semibold text-[#273D35] whitespace-nowrap">
                {t(lang, 'মুছুন', 'Delete')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('search')}
              className="relative h-[68px] rounded border border-[#C9D6D0] bg-white hover:bg-[#F2F8F5] hover:border-[#0B6E52] flex flex-col items-center justify-center gap-1 transition-colors"
            >
              <span className="absolute top-1 left-1.5 text-[9px] font-mono font-bold text-[#6E857C]">
                F3
              </span>
              <Search className="w-5 h-5 text-[#064030]" />
              <span className="text-[11px] font-semibold text-[#0F1F1A] whitespace-nowrap">
                {t(lang, 'খুঁজুন', 'Search')}
              </span>
            </button>

            <button
              type="button"
              onClick={openQuantityModal}
              className="relative h-[68px] rounded border border-[#C9D6D0] bg-white hover:bg-[#F2F8F5] hover:border-[#0B6E52] flex flex-col items-center justify-center gap-1 transition-colors"
            >
              <span className="absolute top-1 left-1.5 text-[9px] font-mono font-bold text-[#6E857C]">
                F4
              </span>
              <ShoppingCart className="w-5 h-5 text-[#064030]" />
              <span className="text-[11px] font-semibold text-[#0F1F1A] whitespace-nowrap">
                {t(lang, 'পরিমাণ', 'Quantity')}
              </span>
            </button>

            <button
              type="button"
              onClick={handleNewSale}
              className="relative h-[68px] rounded border border-[#C9D6D0] bg-white hover:bg-[#F2F8F5] hover:border-[#0B6E52] flex flex-col items-center justify-center gap-1 transition-colors"
            >
              <span className="absolute top-1 left-1.5 text-[9px] font-mono font-bold text-[#6E857C]">
                F8
              </span>
              <Plus className="w-5 h-5 text-[#064030]" />
              <span className="text-[11px] font-semibold text-[#0F1F1A] whitespace-nowrap">
                {t(lang, 'নতুন বিল', 'New sale')}
              </span>
            </button>
          </div>

          {/* Row 2: Payment Type Selector Grid (top accent bar style matching reference) */}
          <div className="grid grid-cols-4 gap-1.5 shrink-0">
            {payTiles.slice(0, 4).map((pm) => {
              const active = selectedPayMethod === pm.id;
              return (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => setSelectedPayMethod(pm.id)}
                  className={`relative h-[52px] rounded border border-t-[3px] px-1 flex items-center justify-center text-xs font-semibold transition-colors ${
                    pm.accentClass
                  } ${
                    active
                      ? `${pm.activeBg} text-[#0F1F1A]`
                      : 'bg-white border-[#C9D6D0] text-[#3C5249] hover:bg-[#F7FBF9]'
                  }`}
                >
                  {pm.shortcut && (
                    <span className="absolute top-0.5 left-1 text-[9px] font-mono font-bold text-[#6E857C]">
                      {pm.shortcut}
                    </span>
                  )}
                  <span className="truncate">{pm.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSelectedPayMethod('credit_request')}
              className={`col-span-2 h-[44px] rounded border border-t-[3px] border-t-[#D97706] px-2 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors ${
                selectedPayMethod === 'credit_request'
                  ? 'bg-[#FFFBEB] border-[#D97706] text-[#92400E]'
                  : 'bg-white border-[#C9D6D0] text-[#3C5249] hover:bg-[#F7FBF9]'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span className="truncate">{t(lang, 'বাকি / ক্রেডিট', 'Credit / Due')}</span>
            </button>

            <button
              type="button"
              onClick={() => setAllowZeroStock((v) => !v)}
              className={`col-span-2 h-[44px] rounded border px-2 flex items-center justify-center text-xs font-semibold transition-colors ${
                allowZeroStock
                  ? 'bg-[#E8F4EF] border-[#0B6E52] text-[#064030]'
                  : 'bg-white border-[#C9D6D0] text-[#4C635A] hover:bg-[#F7FBF9]'
              }`}
              title={t(lang, 'স্টক ০ থাকলেও সরাসরি যোগ করা যাবে', 'Allow adding 0-stock items')}
            >
              {allowZeroStock ? t(lang, '0-স্টক চালু', '0-Stock ON') : t(lang, '0-স্টক বন্ধ', '0-Stock OFF')}
            </button>
          </div>

          {/* Calm Middle Zone: Live Tender / Change / Payment Ref / Below-Cost Warning */}
          <div className="flex-1 min-h-[84px] flex flex-col justify-center gap-2 px-1">
            {isBelowCost && (
              <div className="p-2.5 rounded border border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B] text-xs space-y-1">
                <p className="font-semibold">
                  {t(
                    lang,
                    `কেনা দামের (${formatBDT(totalPurchaseCost)}) নিচে! লোকসান: ${formatBDT(
                      Math.abs(estimatedProfit)
                    )}`,
                    `Below cost (${formatBDT(totalPurchaseCost)})! Loss: ${formatBDT(
                      Math.abs(estimatedProfit)
                    )}`
                  )}
                </p>
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                  <input
                    type="checkbox"
                    checked={allowBelowCost}
                    onChange={(e) => setAllowBelowCost(e.target.checked)}
                  />
                  {t(lang, 'আমি নিশ্চিত, বিক্রি সম্পন্ন করুন', 'Confirm below-cost sale')}
                </label>
              </div>
            )}

            {lines.length > 0 && selectedPayMethod === 'cash' && (
              <div className="bg-white border border-[#C9D6D0] rounded p-3 space-y-2 tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#4C635A]" htmlFor="pos-paid-input">
                    {t(lang, 'প্রাপ্ত টাকা', 'Cash received')}
                  </label>
                  <input
                    id="pos-paid-input"
                    type="number"
                    min={0}
                    placeholder={String(grandTotal)}
                    value={paidInput}
                    onChange={(e) => setPaidInput(e.target.value)}
                    className="w-28 h-8 px-2 text-right text-sm font-bold border border-[#C6D5CE] rounded focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
                  />
                </div>
                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    onClick={() => setPaidInput(String(grandTotal))}
                    className="h-7 text-[11px] font-semibold bg-[#F4F7F5] border border-[#D8E3DE] rounded hover:border-[#0B6E52]"
                  >
                    {t(lang, 'সঠিক', 'Exact')}
                  </button>
                  {[500, 1000, 2000].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setPaidInput(String(v))}
                      className="h-7 text-[11px] font-semibold bg-[#F4F7F5] border border-[#D8E3DE] rounded hover:border-[#0B6E52]"
                    >
                      ৳{v}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between text-xs pt-1 border-t border-[#EDF2F0]">
                  <span className="text-[#4C635A]">{t(lang, 'ফেরত', 'Change')}</span>
                  <span className="text-base font-extrabold text-[#0B6E52]">
                    {formatBDT(changeDue)}
                  </span>
                </div>
              </div>
            )}

            {lines.length > 0 &&
              selectedPayMethod !== 'cash' &&
              selectedPayMethod !== 'credit_request' && (
                <div className="bg-white border border-[#C9D6D0] rounded p-3 space-y-1.5">
                  <label className="text-xs font-semibold text-[#4C635A] block">
                    {formatPaymentLabel(selectedPayMethod)} ·{' '}
                    {t(lang, 'TrxID / শেষ ৪ সংখ্যা (ঐচ্ছিক)', 'Ref / Last 4 digits (optional)')}
                  </label>
                  <input
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    placeholder="TXN / ****"
                    className="w-full h-9 px-2.5 text-sm font-mono border border-[#C6D5CE] rounded focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
                  />
                </div>
              )}

            {lines.length > 0 && selectedPayMethod === 'credit_request' && (
              <div className="bg-[#FFFBEB] border border-[#FCD34D] rounded p-3 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-[#92400E] truncate">
                    {activeCustomer?.name || t(lang, 'কাস্টমার সিলেক্ট করুন', 'Select customer')}
                  </p>
                  <p className="text-[#A16207] tabular-nums">
                    {t(lang, 'বর্তমান বাকি', 'Current due')}:{' '}
                    {formatBDT(activeCustomer?.dueBalance || 0)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveModal('customer')}
                  className="px-2.5 py-1.5 rounded bg-white border border-[#F59E0B] text-[#92400E] font-semibold whitespace-nowrap shrink-0"
                >
                  {t(lang, 'পরিবর্তন', 'Change')}
                </button>
              </div>
            )}

            {lines.length === 0 && (
              <div className="text-center space-y-1 py-2">
                <p className="text-sm font-bold text-[#273D35]">
                  {lang === 'bn' ? settings.businessNameBn || settings.businessName : settings.businessName}
                </p>
                <p className="text-[11px] text-[#6E857C]">
                  {t(
                    lang,
                    'F3 খুঁজুন · F2 ছাড় · F9 হোল্ড · F10 পেমেন্ট · F12 নগদ',
                    'F3 Search · F2 Discount · F9 Save · F10 Payment · F12 Cash'
                  )}
                </p>
              </div>
            )}
          </div>

          {/* Bottom Control Grid (exact Aronium 4-column rhythm) */}
          <div className="mt-auto space-y-1.5 shrink-0">
            {/* Row A: F2 Discount / Comment / Customer / Cash drawer */}
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => setActiveModal('discount')}
                className="relative h-[62px] rounded border border-[#C9D6D0] bg-white hover:bg-[#F2F8F5] flex flex-col items-center justify-center gap-1 transition-colors"
              >
                <span className="absolute top-1 left-1.5 text-[9px] font-mono font-bold text-[#6E857C]">
                  F2
                </span>
                <Percent className="w-4 h-4 text-[#064030]" />
                <span className="text-[11px] font-semibold text-[#0F1F1A] whitespace-nowrap">
                  {t(lang, 'ছাড়', 'Discount')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveModal('comment')}
                className="h-[62px] rounded border border-[#C9D6D0] bg-white hover:bg-[#F2F8F5] flex flex-col items-center justify-center gap-1 transition-colors"
              >
                <MessageSquare className="w-4 h-4 text-[#064030]" />
                <span className="text-[11px] font-semibold text-[#0F1F1A] whitespace-nowrap">
                  {t(lang, 'নোট', 'Comment')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveModal('customer')}
                className="h-[62px] rounded border border-[#C9D6D0] bg-white hover:bg-[#F2F8F5] flex flex-col items-center justify-center gap-1 transition-colors"
              >
                <User className="w-4 h-4 text-[#064030]" />
                <span className="text-[11px] font-semibold text-[#0F1F1A] whitespace-nowrap">
                  {t(lang, 'কাস্টমার', 'Customer')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveModal('drawer')}
                className="h-[62px] rounded border border-[#C9D6D0] bg-white hover:bg-[#F2F8F5] flex flex-col items-center justify-center gap-1 transition-colors"
              >
                <Banknote className="w-4 h-4 text-[#064030]" />
                <span className="text-[11px] font-semibold text-[#0F1F1A] whitespace-nowrap">
                  {t(lang, 'ক্যাশ বক্স', 'Cash drawer')}
                </span>
              </button>
            </div>

            {/* Row B: F9 Save sale / Refund / F10 Payment (double-wide green) */}
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => handleHoldSale()}
                className="relative h-[68px] rounded border border-[#C9D6D0] bg-white hover:bg-[#F2F8F5] flex flex-col items-center justify-center gap-0.5 transition-colors"
              >
                <span className="text-xs font-mono font-bold text-[#064030]">F9</span>
                <span className="text-[11px] font-semibold text-[#0F1F1A] whitespace-nowrap">
                  {t(lang, 'হোল্ড', 'Save sale')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveModal('refund')}
                className="h-[68px] rounded border border-[#C9D6D0] bg-white hover:bg-[#F2F8F5] flex flex-col items-center justify-center gap-1 transition-colors"
              >
                <RotateCcw className="w-4 h-4 text-[#064030]" />
                <span className="text-[11px] font-semibold text-[#0F1F1A] whitespace-nowrap">
                  {t(lang, 'রিফান্ড', 'Refund')}
                </span>
              </button>

              <button
                type="button"
                disabled={lines.length === 0 || (isBelowCost && !allowBelowCost)}
                onClick={() => handleCheckout(selectedPayMethod)}
                className="col-span-2 h-[68px] rounded bg-[#0B6E52] hover:bg-[#095942] text-white flex flex-col items-center justify-center gap-0.5 disabled:opacity-45 transition-colors"
              >
                <span className="text-xl font-extrabold leading-none tracking-tight">F10</span>
                <span className="text-xs font-semibold whitespace-nowrap">
                  {t(lang, 'পেমেন্ট', 'Payment')} · {formatPaymentLabel(selectedPayMethod)}
                </span>
              </button>
            </div>

            {/* Row C: Lock / F7 Transfer / Void order (red) / More (...) */}
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIsLocked(true);
                  setPinEntry('');
                  setPinError('');
                }}
                className="h-[58px] rounded border border-[#C9D6D0] bg-white hover:bg-[#F2F8F5] flex flex-col items-center justify-center gap-1 transition-colors"
              >
                <Lock className="w-4 h-4 text-[#064030]" />
                <span className="text-[11px] font-semibold text-[#0F1F1A] whitespace-nowrap">
                  {t(lang, 'লক', 'Lock')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveModal('transfer')}
                className="relative h-[58px] rounded border border-[#C9D6D0] bg-white hover:bg-[#F2F8F5] flex flex-col items-center justify-center gap-1 transition-colors"
              >
                <span className="absolute top-1 left-1.5 text-[9px] font-mono font-bold text-[#6E857C]">
                  F7
                </span>
                <ArrowLeftRight className="w-4 h-4 text-[#064030]" />
                <span className="text-[11px] font-semibold text-[#0F1F1A] whitespace-nowrap">
                  {t(lang, 'হোল্ড লিস্ট', 'Transfer')}
                  {heldSales.length > 0 ? ` (${heldSales.length})` : ''}
                </span>
              </button>

              <button
                type="button"
                disabled={lines.length === 0}
                onClick={() => setActiveModal('void')}
                className="h-[58px] rounded bg-[#DC2626] hover:bg-[#B91C1C] text-white flex flex-col items-center justify-center gap-1 disabled:opacity-45 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span className="text-[11px] font-semibold whitespace-nowrap">
                  {t(lang, 'বাতিল', 'Void order')}
                </span>
              </button>

              <div ref={moreRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMoreOpen((v) => !v)}
                  className="w-full h-[58px] rounded border border-[#C9D6D0] bg-white hover:bg-[#F2F8F5] flex items-center justify-center transition-colors"
                  aria-label="More actions"
                >
                  <MoreHorizontal className="w-5 h-5 text-[#DC2626]" />
                </button>

                {moreOpen && (
                  <div className="absolute right-0 bottom-[64px] w-52 bg-white border border-[#B7C9C1] rounded-lg shadow-xl py-1 z-40 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        toggleFullscreen();
                      }}
                      className="w-full px-3 py-2 flex items-center justify-between hover:bg-[#F4F7F5]"
                    >
                      <span className="inline-flex items-center gap-2">
                        {isFullscreen ? (
                          <Minimize2 className="w-3.5 h-3.5" />
                        ) : (
                          <Maximize2 className="w-3.5 h-3.5" />
                        )}
                        {isFullscreen ? t(lang, 'ফুল স্ক্রিন বন্ধ', 'Exit fullscreen') : t(lang, 'ফুল স্ক্রিন', 'Fullscreen')}
                      </span>
                      <span className="text-[10px] font-mono text-[#6E857C]">F11</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAutoPrint((v) => {
                          const nextVal = !v;
                          writeLocalReceiptConfig({ ...effectiveReceiptConfig, autoPrintOnSale: nextVal });
                          setReceiptCfgRevision((r) => r + 1);
                          return nextVal;
                        });
                        setMoreOpen(false);
                      }}
                      className="w-full px-3 py-2 flex items-center justify-between hover:bg-[#F4F7F5]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Printer className="w-3.5 h-3.5" />
                        {t(lang, 'অটো প্রিন্ট', 'Auto print')}
                      </span>
                      <span className={autoPrint ? 'text-[#0B6E52] font-bold' : 'text-[#6E857C]'}>
                        {autoPrint ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        setActiveModal('printerSetup');
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-[#F4F7F5] font-semibold text-[#064030]"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      {t(lang, 'প্রিন্টার, QR ও অ্যাপ সেটআপ', 'Printer, QR & App Setup')}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        setActiveModal('receiptPreview');
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-[#F4F7F5]"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      {t(lang, '৫৮মিমি রশিদ প্রিভিউ', '58mm receipt preview')}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        setActiveModal('pinSetup');
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-[#F4F7F5]"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      {t(lang, 'পিন পরিবর্তন', 'Change PIN')}
                    </button>

                    {onOpenSalesHistory && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreOpen(false);
                          onOpenSalesHistory();
                        }}
                        className="w-full px-3 py-2 flex items-center gap-2 hover:bg-[#F4F7F5] border-t border-[#EDF2F0]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {t(lang, 'অ্যাডমিন ERP / সেলস হিস্ট্রি', 'Admin ERP / Sales history')}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        onBack();
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-[#F4F7F5] border-t border-[#EDF2F0] text-[#064030] font-semibold"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      {t(lang, 'স্টোরফ্রন্টে ফিরুন', 'Back to storefront')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* F3: Fast Product Search & Category Browser Modal */}
      {activeModal === 'search' && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-[#C9D6D0] w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-[#D8E3DE] flex items-center gap-2">
              <Search className="w-4 h-4 text-[#0B6E52]" />
              <input
                ref={modalSearchRef}
                value={modalSearchText}
                onChange={(e) => setModalSearchText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && modalProducts.length > 0) {
                    addProductFefo(modalProducts[0]);
                    setModalSearchText('');
                  }
                }}
                placeholder={t(
                  lang,
                  'পণ্য খুঁজুন (নাম, SKU, বারকোড)...',
                  'Search product by name, SKU or barcode...'
                )}
                className="flex-1 text-sm focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1.5 rounded hover:bg-[#F4F7F5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-4 py-2 border-b border-[#EDF2F0] flex items-center gap-1.5 overflow-x-auto shrink-0 bg-[#F8FAF9]">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`px-2.5 py-1 text-xs font-semibold rounded whitespace-nowrap shrink-0 ${
                  categoryFilter === 'all'
                    ? 'bg-[#0B6E52] text-white'
                    : 'bg-white border border-[#D8E3DE] text-[#4C635A]'
                }`}
              >
                {t(lang, 'সব', 'All')}
              </button>
              {INITIAL_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategoryFilter(c.slug)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded whitespace-nowrap shrink-0 ${
                    categoryFilter === c.slug
                      ? 'bg-[#0B6E52] text-white'
                      : 'bg-white border border-[#D8E3DE] text-[#4C635A]'
                  }`}
                >
                  {lang === 'bn' ? c.bnName : c.name}
                </button>
              ))}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 content-start">
              {modalProducts.map((p) => {
                const { onlyExpired, displayQty, canAdd } = getProductBatchState(p);
                const price =
                  p.discountPrice && p.discountPrice < p.sellingPrice
                    ? p.discountPrice
                    : p.sellingPrice;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!canAdd}
                    onClick={() => addProductFefo(p)}
                    className={`border rounded-lg p-2.5 text-left flex flex-col justify-between min-h-[76px] transition-colors ${
                      !canAdd
                        ? 'border-[#E5ECE9] opacity-50 cursor-not-allowed'
                        : 'border-[#D8E3DE] hover:border-[#0B6E52] hover:bg-[#F7FBF9]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[#0F1F1A] line-clamp-2 leading-snug">
                      {lang === 'bn' ? p.bnName || p.name : p.name}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-1 tabular-nums">
                      <span className="font-bold text-[#0B6E52] text-sm">{formatBDT(price)}</span>
                      <span
                        className={`text-[10px] font-semibold ${
                          onlyExpired
                            ? 'text-[#B91C1C]'
                            : displayQty <= 0
                            ? 'text-[#9A5B00]'
                            : 'text-[#6E857C]'
                        }`}
                      >
                        {onlyExpired ? t(lang, 'মেয়াদ শেষ', 'EXP') : displayQty}
                      </span>
                    </div>
                  </button>
                );
              })}
              {modalProducts.length === 0 && (
                <div className="col-span-full py-12 text-center text-sm text-[#6E857C]">
                  {t(lang, 'কোনো পণ্য পাওয়া যায়নি।', 'No products match your search.')}
                </div>
              )}
            </div>

            <div className="px-4 py-2.5 border-t border-[#D8E3DE] bg-[#F8FAF9] flex items-center justify-between text-xs">
              <span className="text-[#4C635A] tabular-nums">
                {t(lang, `মোট আইটেম: ${lines.length}`, `Receipt items: ${lines.length}`)} ·{' '}
                <strong className="text-[#064030]">{formatBDT(grandTotal)}</strong>
              </span>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="px-4 py-1.5 font-semibold text-white bg-[#0B6E52] rounded"
              >
                {t(lang, 'সম্পন্ন', 'Done')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* F4: Quantity Numpad Modal */}
      {activeModal === 'quantity' && selectedLine && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-[#C9D6D0] w-full max-w-xs p-4 space-y-3 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#0F1F1A] truncate">
                  {lang === 'bn'
                    ? selectedLine.product.bnName || selectedLine.product.name
                    : selectedLine.product.name}
                </h3>
                <p className="text-xs text-[#6E857C] tabular-nums">
                  {formatBDT(selectedLine.unitPrice)} / {selectedLine.product.packSize || selectedLine.product.dosageForm || 'unit'}
                </p>
              </div>
              <button type="button" onClick={() => setActiveModal(null)}>
                <X className="w-4 h-4 text-[#6E857C]" />
              </button>
            </div>

            <input
              autoFocus
              value={qtyDraft}
              onChange={(e) => setQtyDraft(e.target.value.replace(/\D/g, ''))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  updateLineQty(selectedLineIdx, Number(qtyDraft) || 0);
                  setActiveModal(null);
                }
              }}
              className="w-full h-12 px-3 text-right text-2xl font-extrabold border border-[#C6D5CE] rounded bg-[#F8FAF9] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
            />

            <div className="grid grid-cols-3 gap-1.5 tabular-nums">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    if (key === 'C') setQtyDraft('');
                    else if (key === '⌫') setQtyDraft((d) => d.slice(0, -1));
                    else setQtyDraft((d) => (d === '0' ? key : `${d}${key}`).slice(0, 5));
                  }}
                  className="h-11 text-base font-bold bg-[#F4F7F5] hover:bg-[#E8F4EF] border border-[#D8E3DE] rounded"
                >
                  {key}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="h-10 text-xs font-semibold border border-[#D8E3DE] rounded"
              >
                {t(lang, 'বাতিল', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  updateLineQty(selectedLineIdx, Number(qtyDraft) || 0);
                  setActiveModal(null);
                }}
                className="h-10 text-xs font-bold text-white bg-[#0B6E52] hover:bg-[#095942] rounded"
              >
                {t(lang, 'প্রয়োগ করুন', 'Apply')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* F2: Discount Modal */}
      {activeModal === 'discount' && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-[#C9D6D0] w-full max-w-sm p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0F1F1A]">
                {t(lang, 'ছাড় / ডিসকাউন্ট (F2)', 'Discount (F2)')}
              </h3>
              <button type="button" onClick={() => setActiveModal(null)}>
                <X className="w-4 h-4 text-[#6E857C]" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDiscountMode('flat');
                  setAllowBelowCost(false);
                }}
                className={`h-9 text-xs font-bold rounded border ${
                  discountMode === 'flat'
                    ? 'bg-[#0B6E52] text-white border-[#0B6E52]'
                    : 'bg-[#F4F7F5] border-[#D8E3DE]'
                }`}
              >
                ৳ {t(lang, 'টাকা', 'Flat BDT')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDiscountMode('percent');
                  setAllowBelowCost(false);
                }}
                className={`h-9 text-xs font-bold rounded border ${
                  discountMode === 'percent'
                    ? 'bg-[#0B6E52] text-white border-[#0B6E52]'
                    : 'bg-[#F4F7F5] border-[#D8E3DE]'
                }`}
              >
                % {t(lang, 'শতাংশ', 'Percent')}
              </button>
            </div>

            <input
              autoFocus
              type="number"
              min={0}
              max={discountMode === 'percent' ? 100 : undefined}
              value={discountInput}
              onChange={(e) => {
                setDiscountInput(Math.max(0, Number(e.target.value) || 0));
                setAllowBelowCost(false);
              }}
              className="w-full h-11 px-3 text-right text-xl font-bold border border-[#C6D5CE] rounded tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
            />

            <div className="flex flex-wrap gap-1.5">
              {(discountMode === 'percent' ? [5, 10, 15, 20] : [10, 20, 50, 100]).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => {
                    setDiscountInput(v);
                    setAllowBelowCost(false);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold bg-[#F4F7F5] border border-[#D8E3DE] rounded hover:border-[#0B6E52] tabular-nums"
                >
                  {discountMode === 'percent' ? `${v}%` : `৳${v}`}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setDiscountInput(0);
                  setAllowBelowCost(false);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded ml-auto"
              >
                {t(lang, 'ছাড় বাদ', 'Clear')}
              </button>
            </div>

            <div className="bg-[#F8FAF9] border border-[#D8E3DE] rounded p-2.5 text-xs space-y-1 tabular-nums">
              <div className="flex justify-between">
                <span className="text-[#4C635A]">{t(lang, 'সাবটোটাল', 'Subtotal')}</span>
                <span className="font-semibold">{formatBDT(subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#B91C1C]">
                <span>{t(lang, 'ছাড়', 'Discount')}</span>
                <span className="font-semibold">-{formatBDT(discount)}</span>
              </div>
              <div className="flex justify-between text-sm font-extrabold text-[#064030] pt-1 border-t border-[#D8E3DE]">
                <span>{t(lang, 'মোট', 'Total')}</span>
                <span>{formatBDT(grandTotal)}</span>
              </div>
            </div>

            {isBelowCost && (
              <div className="p-2.5 rounded bg-[#FEF2F2] border border-[#FCA5A5] text-[#991B1B] text-xs space-y-1">
                <p className="font-semibold">
                  {t(
                    lang,
                    `কেনা দামের (${formatBDT(totalPurchaseCost)}) নিচে!`,
                    `Warning: Below cost (${formatBDT(totalPurchaseCost)})!`
                  )}
                </p>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowBelowCost}
                    onChange={(e) => setAllowBelowCost(e.target.checked)}
                  />
                  {t(lang, 'লোকসানে বিক্রির অনুমতি দিন', 'Allow below-cost sale')}
                </label>
              </div>
            )}

            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="w-full h-10 text-xs font-bold text-white bg-[#0B6E52] hover:bg-[#095942] rounded"
            >
              {t(lang, 'সম্পন্ন', 'Done')}
            </button>
          </div>
        </div>
      )}

      {/* Comment & Receipt Mobile Modal */}
      {activeModal === 'comment' && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-[#C9D6D0] w-full max-w-sm p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0F1F1A]">
                {t(lang, 'নোট ও রশিদ মোবাইল', 'Comment & receipt mobile')}
              </h3>
              <button type="button" onClick={() => setActiveModal(null)}>
                <X className="w-4 h-4 text-[#6E857C]" />
              </button>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#4C635A] block">
                {t(lang, 'WhatsApp / SMS মোবাইল (ঐচ্ছিক)', 'WhatsApp / SMS mobile (optional)')}
              </label>
              <input
                value={receiptPhoneInput}
                onChange={(e) => setReceiptPhoneInput(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full h-10 px-3 text-sm border border-[#C6D5CE] rounded focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#4C635A] block">
                {t(lang, 'অর্ডার নোট', 'Order comment')}
              </label>
              <textarea
                rows={3}
                value={orderComment}
                onChange={(e) => setOrderComment(e.target.value)}
                placeholder={t(lang, 'বিশেষ নোট লিখুন...', 'Add an optional note...')}
                className="w-full px-3 py-2 text-sm border border-[#C6D5CE] rounded focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
              />
            </div>
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="w-full h-10 text-xs font-bold text-white bg-[#0B6E52] rounded"
            >
              {t(lang, 'সংরক্ষণ করুন', 'Save')}
            </button>
          </div>
        </div>
      )}

      {/* Customer Picker & Quick Add New Customer Modal */}
      {activeModal === 'customer' && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-[#C9D6D0] w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-[#D8E3DE] flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[#0F1F1A]">
                {showAddCustForm
                  ? t(lang, 'নতুন গ্রাহক যুক্ত করুন', 'Add New Customer')
                  : t(lang, 'কাস্টমার নির্বাচন করুন', 'Select customer')}
              </h3>
              <div className="flex items-center gap-1.5">
                {onSaveCustomer && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewCustError('');
                      if (!showAddCustForm) {
                        const q = customerQuery.trim();
                        if (/^[0-9+\-\s]{5,}$/.test(q)) {
                          setNewCustPhone(q.replace(/\s/g, ''));
                        } else if (q) {
                          setNewCustName(q);
                        }
                      }
                      setShowAddCustForm((v) => !v);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors ${
                      showAddCustForm
                        ? 'bg-[#F4F7F5] text-[#273D35] border-[#C9D6D0]'
                        : 'bg-[#0B6E52] text-white border-[#0B6E52] hover:bg-[#095942]'
                    }`}
                  >
                    {showAddCustForm ? (
                      t(lang, 'তালিকা দেখুন', 'Back to list')
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5" />
                        {t(lang, 'নতুন গ্রাহক', 'New')}
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowAddCustForm(false);
                    setNewCustError('');
                    setActiveModal(null);
                  }}
                >
                  <X className="w-4 h-4 text-[#6E857C]" />
                </button>
              </div>
            </div>

            {showAddCustForm ? (
              <form
                className="p-4 space-y-3 overflow-y-auto"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!onSaveCustomer) return;
                  const cleanName = newCustName.trim();
                  const cleanPhone = newCustPhone.trim();
                  if (!cleanName || cleanPhone.replace(/\D/g, '').length < 6) {
                    setNewCustError(
                      t(
                        lang,
                        'গ্রাহকের নাম এবং সঠিক মোবাইল নম্বর দিন।',
                        'Please enter customer name and valid mobile number.'
                      )
                    );
                    return;
                  }
                  setNewCustSaving(true);
                  setNewCustError('');
                  try {
                    const openingDue = Math.max(0, Number(newCustOpeningDue) || 0);
                    const creditLimit = Math.max(0, Number(newCustCreditLimit) || 5000);
                    const created: Customer = {
                      id: `cust-${Date.now()}`,
                      name: cleanName,
                      phone: cleanPhone,
                      address: newCustAddress.trim(),
                      creditLimit,
                      dueBalance: openingDue,
                      totalPurchases: 0,
                      rating: newCustRating,
                      interestRatePercent: CUSTOMER_RATING_META[newCustRating].suggestedInterest,
                      totalInterestCharged: 0,
                      smsConsent: true,
                      whatsappConsent: true,
                    };
                    await onSaveCustomer(created, openingDue);
                    setCustomerId(created.id);
                    setReceiptPhoneInput(created.phone);
                    setNewCustName('');
                    setNewCustPhone('');
                    setNewCustAddress('');
                    setNewCustCreditLimit('5000');
                    setNewCustOpeningDue('0');
                    setNewCustRating('good');
                    setCustomerQuery('');
                    setShowAddCustForm(false);
                    setActiveModal(null);
                    setNotice(
                      t(
                        lang,
                        `${created.name} যুক্ত এবং বিলে সিলেক্ট করা হয়েছে।`,
                        `${created.name} added and selected for this bill.`
                      )
                    );
                  } catch (err) {
                    setNewCustError(
                      err instanceof Error
                        ? err.message
                        : t(lang, 'গ্রাহক সেভ করতে সমস্যা হয়েছে।', 'Could not save customer.')
                    );
                  } finally {
                    setNewCustSaving(false);
                  }
                }}
              >
                {newCustError && (
                  <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 rounded-lg">
                    {newCustError}
                  </p>
                )}
                <div>
                  <label className="block text-[11px] font-semibold text-[#4C635A] mb-1">
                    {t(lang, 'গ্রাহকের নাম *', 'Customer Name *')}
                  </label>
                  <input
                    autoFocus
                    value={newCustName}
                    onChange={(e) => setNewCustName(e.target.value)}
                    placeholder={t(lang, 'যেমন: মো. করিম', 'e.g. Md. Karim')}
                    className="w-full h-9 px-3 text-sm border border-[#C6D5CE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#4C635A] mb-1">
                    {t(lang, 'মোবাইল নম্বর *', 'Mobile Number *')}
                  </label>
                  <input
                    value={newCustPhone}
                    onChange={(e) => setNewCustPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full h-9 px-3 text-sm border border-[#C6D5CE] rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#4C635A] mb-1">
                    {t(lang, 'ঠিকানা (ঐচ্ছিক)', 'Address (Optional)')}
                  </label>
                  <input
                    value={newCustAddress}
                    onChange={(e) => setNewCustAddress(e.target.value)}
                    placeholder={t(lang, 'এলাকা / গ্রাম / রোড', 'Area / Village / Road')}
                    className="w-full h-9 px-3 text-sm border border-[#C6D5CE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#4C635A] mb-1">
                      {t(lang, 'বাকির সীমা (৳)', 'Credit Limit (৳)')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={newCustCreditLimit}
                      onChange={(e) => setNewCustCreditLimit(e.target.value)}
                      className="w-full h-9 px-3 text-sm border border-[#C6D5CE] rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#4C635A] mb-1">
                      {t(lang, 'পূর্বের বাকি (৳)', 'Opening Due (৳)')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={newCustOpeningDue}
                      onChange={(e) => setNewCustOpeningDue(e.target.value)}
                      className="w-full h-9 px-3 text-sm border border-[#C6D5CE] rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <span className="block text-[11px] font-semibold text-[#4C635A]">
                    {t(lang, 'লেনদেন প্রোফাইল (ইন্টারেস্ট হার)', 'Behavior Rating (Suggested Interest)')}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(['good', 'average', 'bad'] as CustomerRating[]).map((r) => {
                      const meta = CUSTOMER_RATING_META[r];
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setNewCustRating(r)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border ${
                            newCustRating === r ? meta.activeClass : meta.badgeClass
                          }`}
                        >
                          {t(lang, meta.labelBn, meta.labelEn)} ({meta.suggestedInterest}%)
                        </button>
                      );
                    })}
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={newCustSaving}
                  className="w-full h-10 inline-flex items-center justify-center gap-1.5 text-xs font-bold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942] disabled:opacity-50"
                >
                  <UserPlus className="w-4 h-4" />
                  {newCustSaving
                    ? t(lang, 'সংরক্ষণ হচ্ছে...', 'Saving...')
                    : t(lang, 'সেভ করে বিলে সিলেক্ট করুন', 'Save & Select Customer')}
                </button>
              </form>
            ) : (
              <>
                <div className="p-3 border-b border-[#EDF2F0]">
                  <input
                    autoFocus
                    value={customerQuery}
                    onChange={(e) => setCustomerQuery(e.target.value)}
                    placeholder={t(lang, 'নাম বা ফোন নম্বর লিখুন...', 'Search name or phone...')}
                    className="w-full h-9 px-3 text-sm border border-[#C6D5CE] rounded focus:outline-none focus:ring-2 focus:ring-[#0B6E52]"
                  />
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-[#EDF2F0]">
                  {filteredCustomers.map((c) => {
                    const active = c.id === customerId;
                    const rMeta = CUSTOMER_RATING_META[c.rating || 'good'];
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setCustomerId(c.id);
                          setReceiptPhoneInput(c.phone && c.phone !== '01700000000' ? c.phone : '');
                          setCustomerQuery('');
                          setActiveModal(null);
                        }}
                        className={`w-full px-4 py-2.5 flex items-center justify-between text-left text-xs transition-colors ${
                          active ? 'bg-[#E8F4EF]' : 'hover:bg-[#F7FBF9]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-1.5">
                            <p className="font-semibold text-[#0F1F1A] text-sm">{c.name}</p>
                            <span className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${rMeta.badgeClass}`}>
                              {t(lang, rMeta.labelBn, rMeta.labelEn)}
                            </span>
                          </div>
                          <p className="text-[#6E857C] tabular-nums">{c.phone}</p>
                        </div>
                        {c.dueBalance > 0 && (
                          <span className="font-bold text-[#9A5B00] tabular-nums">
                            {t(lang, 'বাকি', 'Due')}: {formatBDT(c.dueBalance)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {filteredCustomers.length === 0 && (
                    <div className="p-6 text-center space-y-2.5">
                      <p className="text-xs text-[#6E857C]">
                        {t(lang, 'এই নামে বা নম্বরে কোনো গ্রাহক পাওয়া যায়নি।', 'No matching customer found.')}
                      </p>
                      {onSaveCustomer && (
                        <button
                          type="button"
                          onClick={() => {
                            const q = customerQuery.trim();
                            if (/^[0-9+\-\s]{5,}$/.test(q)) {
                              setNewCustPhone(q.replace(/\s/g, ''));
                            } else {
                              setNewCustName(q);
                            }
                            setNewCustError('');
                            setShowAddCustForm(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
                        >
                          <UserPlus className="w-4 h-4" />
                          {t(lang, 'নতুন গ্রাহক হিসেবে যোগ করুন', 'Add as New Customer')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* F7: Transfer / Held Sales Modal */}
      {activeModal === 'transfer' && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-[#C9D6D0] w-full max-w-md max-h-[75vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-[#D8E3DE] flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0F1F1A]">
                {t(lang, 'হোল্ড করা বিলসমূহ (F7)', 'Saved / Held sales (F7)')}
              </h3>
              <button type="button" onClick={() => setActiveModal(null)}>
                <X className="w-4 h-4 text-[#6E857C]" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[#EDF2F0]">
              {heldSales.length === 0 ? (
                <div className="py-10 px-4 text-center text-sm text-[#6E857C]">
                  {t(lang, 'কোনো সংরক্ষিত বিল নেই।', 'No saved sales right now.')}
                </div>
              ) : (
                heldSales.map((h) => {
                  const total =
                    h.items.reduce((s, it) => s + it.qty * it.unitPrice, 0) - h.discount;
                  return (
                    <div
                      key={h.id}
                      className="px-4 py-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-bold text-[#0F1F1A] text-sm">{h.label}</p>
                        <p className="text-[#6E857C] tabular-nums">
                          {formatBDT(Math.max(0, total))}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleResumeSale(h)}
                          className="px-3 py-1.5 font-semibold text-white bg-[#0B6E52] rounded"
                        >
                          {t(lang, 'খুলুন', 'Resume')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setHeldSales((prev) => prev.filter((x) => x.id !== h.id))}
                          className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded"
                          aria-label="Delete held sale"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Cash Drawer / Today's Counter Summary Modal */}
      {activeModal === 'drawer' && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-[#C9D6D0] w-full max-w-sm p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0F1F1A]">
                {t(lang, 'আজকের ক্যাশ ড্রয়ার সারসংক্ষেপ', 'Today’s cash drawer summary')}
              </h3>
              <button type="button" onClick={() => setActiveModal(null)}>
                <X className="w-4 h-4 text-[#6E857C]" />
              </button>
            </div>
            <div className="space-y-2 text-sm tabular-nums">
              <div className="flex justify-between py-2 border-b border-[#EDF2F0]">
                <span className="text-[#4C635A]">{t(lang, 'মোট POS বিল', 'POS receipts')}</span>
                <span className="font-bold">{todayPosStats.count}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-[#EDF2F0]">
                <span className="text-[#4C635A]">{t(lang, 'নগদ বিক্রি', 'Cash sales')}</span>
                <span className="font-bold text-[#0B6E52]">
                  {formatBDT(todayPosStats.cashSales)}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-[#EDF2F0]">
                <span className="text-[#4C635A]">
                  {t(lang, 'অনলাইন / QR / কার্ড / বাকি', 'Non-cash / credit')}
                </span>
                <span className="font-bold">{formatBDT(todayPosStats.otherSales)}</span>
              </div>
              <div className="flex justify-between py-2 text-base font-extrabold text-[#064030]">
                <span>{t(lang, 'মোট বিক্রি', 'Total sales')}</span>
                <span>{formatBDT(todayPosStats.totalSales)}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="w-full h-10 text-xs font-bold text-white bg-[#0B6E52] rounded"
            >
              {t(lang, 'বন্ধ করুন', 'Close')}
            </button>
          </div>
        </div>
      )}

      {/* Refund / Recent POS Receipts Modal */}
      {activeModal === 'refund' && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-[#C9D6D0] w-full max-w-lg max-h-[80vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-[#D8E3DE] flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0F1F1A]">
                {t(lang, 'রিফান্ড ও সাম্প্রতিক রশিদ', 'Refund & recent receipts')}
              </h3>
              <button type="button" onClick={() => setActiveModal(null)}>
                <X className="w-4 h-4 text-[#6E857C]" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[#EDF2F0]">
              {recentPosOrders.length === 0 ? (
                <div className="py-10 px-4 text-center text-sm text-[#6E857C]">
                  {t(lang, 'সাম্প্রতিক কোনো POS রশিদ নেই।', 'No recent POS receipts found.')}
                </div>
              ) : (
                recentPosOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs tabular-nums"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[#0F1F1A]">{ord.orderNumber}</p>
                      <p className="text-[#6E857C] truncate">
                        {ord.customerName} · {formatDateDhaka(ord.createdAt)} ·{' '}
                        {formatPaymentLabel(ord.paymentMethod)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-bold text-[#064030]">{formatBDT(ord.grandTotal)}</p>
                      <p className="text-[11px] text-[#6E857C]">{ord.status}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="p-3 border-t border-[#D8E3DE] bg-[#F8FAF9] flex items-center justify-between gap-2">
              <span className="text-xs text-[#4C635A]">
                {t(
                  lang,
                  'পূর্ণ রিফান্ড ও স্টক ফেরতের জন্য সেলস হিস্ট্রি খুলুন।',
                  'Open Sales History for full refunds and stock return.'
                )}
              </span>
              {onOpenSalesHistory && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveModal(null);
                    onOpenSalesHistory();
                  }}
                  className="px-3 py-1.5 text-xs font-bold text-white bg-[#0B6E52] rounded whitespace-nowrap shrink-0"
                >
                  {t(lang, 'সেলস হিস্ট্রি', 'Sales history')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Void Order Inline Confirm */}
      {activeModal === 'void' && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-[#C9D6D0] w-full max-w-xs p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-[#0F1F1A]">
              {t(lang, 'বর্তমান বিল বাতিল করবেন?', 'Void current order?')}
            </h3>
            <p className="text-xs text-[#4C635A]">
              {t(
                lang,
                `${lines.length}টি পণ্য ও ${formatBDT(grandTotal)} মুছে যাবে।`,
                `This will clear ${lines.length} item(s) totaling ${formatBDT(grandTotal)}.`
              )}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="h-9 text-xs font-semibold border border-[#D8E3DE] rounded"
              >
                {t(lang, 'না', 'Keep')}
              </button>
              <button
                type="button"
                onClick={() => {
                  resetActiveOrder();
                  setActiveModal(null);
                  setNotice(t(lang, 'বিল বাতিল করা হয়েছে।', 'Order voided.'));
                }}
                className="h-9 text-xs font-bold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded"
              >
                {t(lang, 'হ্যাঁ, বাতিল', 'Void order')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 58mm Receipt Preview Modal */}
      {activeModal === 'receiptPreview' && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-[#D8E3DE] max-w-xs w-full p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold">{t(lang, '৫৮মিমি রশিদ প্রিভিউ', '58mm Receipt')}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReceiptLang(receiptLang === 'bn' ? 'en' : 'bn')}
                  className="text-xs px-2 py-1 bg-[#F4F7F5] rounded font-semibold"
                >
                  {receiptLang === 'bn' ? 'EN' : 'বাংলা'}
                </button>
                <button type="button" onClick={() => setActiveModal(null)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="bg-[#F4F7F5] rounded-lg py-2 overflow-y-auto max-h-[60vh]">
              <ThermalReceipt58
                settings={settings}
                order={previewOrder}
                lang={receiptLang}
                config={effectiveReceiptConfig}
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => printThermal58mm(effectiveReceiptConfig)}
                className="flex-1 py-2 text-xs font-semibold text-white bg-[#0B6E52] rounded"
              >
                {t(lang, '১-ক্লিক প্রিন্ট', 'Print 58mm')}
              </button>
              <button
                type="button"
                onClick={() => setActiveModal('printerSetup')}
                className="px-3 py-2 text-xs font-semibold border border-[#C9D6D0] rounded hover:bg-[#F4F7F5]"
              >
                {t(lang, 'সেটিংস', 'Setup')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Dedicated 58mm Printer, QR & Computer App Install Modal */}
      {activeModal === 'printerSetup' && (
        <PrinterSetupModal
          lang={lang}
          settings={settings}
          previewOrder={previewOrder}
          onClose={() => setActiveModal(null)}
          onSaveSettings={onSaveSettings}
          onApplied={(nextCfg, msg) => {
            setReceiptCfgRevision((r) => r + 1);
            setAutoPrint(nextCfg.autoPrintOnSale !== false);
            if (msg) setNotice(msg);
          }}
        />
      )}

      {/* Change PIN Modal */}
      {activeModal === 'pinSetup' && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-[#D8E3DE] max-w-xs w-full p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">{t(lang, '৪ সংখ্যার পিন পরিবর্তন', 'Change 4-digit PIN')}</h3>
              <button type="button" onClick={() => setActiveModal(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              autoFocus
              type="password"
              maxLength={4}
              value={newPinInput}
              onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="****"
              className="w-full h-10 px-3 text-center text-lg tracking-widest border border-[#C6D5CE] rounded"
            />
            <button
              type="button"
              disabled={newPinInput.length !== 4}
              onClick={() => {
                setSavedPin(newPinInput);
                try {
                  localStorage.setItem('rp_pos_pin_v1', newPinInput);
                } catch {
                  // ignore
                }
                setNewPinInput('');
                setActiveModal(null);
                setNotice(t(lang, 'পিন আপডেট হয়েছে।', 'PIN updated.'));
              }}
              className="w-full h-9 text-xs font-bold text-white bg-[#0B6E52] rounded disabled:opacity-40"
            >
              {t(lang, 'সংরক্ষণ করুন', 'Save PIN')}
            </button>
          </div>
        </div>
      )}

      {/* Post-Sale Digital Receipt Share & Print Modal */}
      {receiptModalOrder &&
        (() => {
          const orderVars = buildOrderTemplateVars(settings, receiptModalOrder, receiptLang);
          const defaultSms = renderMessageTemplate(
            resolveMessageTemplate(settings, 'pos_receipt', receiptLang, 'sms'),
            orderVars
          );
          const defaultWa = renderMessageTemplate(
            resolveMessageTemplate(settings, 'pos_receipt', receiptLang, 'whatsapp'),
            orderVars
          );
          const smsMsg = receiptSmsCustom !== null ? receiptSmsCustom : defaultSms;
          const waMsg = receiptWaCustom !== null ? receiptWaCustom : defaultWa;
          const activeMsg = receiptChannel === 'sms' ? smsMsg : waMsg;
          const smsStats = estimateSmsSegments(smsMsg);

          return (
            <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 no-print">
              <div className="bg-white rounded-xl border border-[#D8E3DE] max-w-md w-full p-5 space-y-3 shadow-2xl max-h-[92vh] overflow-y-auto">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-[#0B6E52]" />
                    <div>
                      <h3 className="font-bold text-base text-[#0F1F1A] leading-tight">
                        {receiptModalOrder.orderNumber}
                      </h3>
                      <p className="text-[11px] text-[#5B7269]">
                        {t(lang, 'রশিদ প্রিন্ট বা SMS / WhatsApp পাঠান', 'Print receipt or send via SMS / WhatsApp')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setReceiptLang((l) => (l === 'bn' ? 'en' : 'bn'));
                        setReceiptSmsCustom(null);
                        setReceiptWaCustom(null);
                      }}
                      className="text-[11px] px-2 py-1 bg-[#F4F7F5] border border-[#D8E3DE] rounded font-semibold hover:bg-[#E7F0EC]"
                    >
                      {receiptLang === 'bn' ? 'EN' : 'বাংলা'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReceiptModalOrder(null);
                        setReceiptSmsCustom(null);
                        setReceiptWaCustom(null);
                      }}
                    >
                      <X className="w-4 h-4 text-[#6E857C]" />
                    </button>
                  </div>
                </div>
                <div className="flex justify-between items-center text-sm bg-[#F4F7F5] rounded-lg px-3 py-2 tabular-nums">
                  <span className="font-semibold">
                    {formatPaymentLabel(receiptModalOrder.paymentMethod)}
                  </span>
                  <span className="text-lg font-bold text-[#064030]">
                    {formatBDT(receiptModalOrder.grandTotal)}
                  </span>
                </div>
                <input
                  value={modalPhone}
                  onChange={(e) => setModalPhone(e.target.value)}
                  placeholder="01XXXXXXXXX (WhatsApp / Google Messages)"
                  className="w-full px-3 py-2 text-sm border border-[#D8E3DE] rounded-lg font-mono"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setReceiptChannel('sms')}
                    className={`py-1.5 px-2.5 text-[11px] font-bold rounded-lg border transition-colors ${
                      receiptChannel === 'sms'
                        ? 'bg-[#EEF7F3] text-[#0B6E52] border-[#0B6E52]'
                        : 'bg-white text-[#4C635A] border-[#D8E3DE]'
                    }`}
                  >
                    {t(lang, `SMS ছোট (${smsStats.segments} SMS)`, `SMS Short (${smsStats.segments})`)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReceiptChannel('whatsapp')}
                    className={`py-1.5 px-2.5 text-[11px] font-bold rounded-lg border transition-colors ${
                      receiptChannel === 'whatsapp'
                        ? 'bg-[#DCFCE7] text-[#166534] border-[#15803D]'
                        : 'bg-white text-[#4C635A] border-[#D8E3DE]'
                    }`}
                  >
                    {t(lang, 'WhatsApp বিস্তারিত', 'WhatsApp Full')}
                  </button>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#5B7269]">
                    <span className="font-semibold">
                      {receiptChannel === 'sms'
                        ? t(lang, `সংক্ষিপ্ত SMS (${smsStats.chars} অক্ষর)`, `Short SMS (${smsStats.chars} chars)`)
                        : t(lang, 'WhatsApp বিস্তারিত রশিদ', 'Full WhatsApp receipt')}
                    </span>
                    {(receiptSmsCustom !== null || receiptWaCustom !== null) && (
                      <button
                        type="button"
                        onClick={() => {
                          setReceiptSmsCustom(null);
                          setReceiptWaCustom(null);
                        }}
                        className="inline-flex items-center gap-1 text-[#0B6E52] font-semibold hover:underline"
                      >
                        <RotateCcw className="w-3 h-3" />
                        {t(lang, 'রিসেট', 'Reset')}
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={receiptChannel === 'sms' ? 3 : 7}
                    value={activeMsg}
                    onChange={(e) => {
                      if (receiptChannel === 'sms') setReceiptSmsCustom(e.target.value);
                      else setReceiptWaCustom(e.target.value);
                    }}
                    className="w-full px-3 py-2 text-xs border border-[#D8E3DE] rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0B6E52]/25 focus:border-[#0B6E52]"
                  />
                </div>
                <ManualMessageActions
                  lang={lang}
                  phone={modalPhone}
                  message={activeMsg}
                  smsMessage={smsMsg}
                  whatsappMessage={waMsg}
                  compact
                  onAction={(channel, method, sentBody) => {
                    if (method === 'copy') return;
                    onSendReceiptLog?.({
                      channel,
                      recipientPhone: modalPhone.trim(),
                      recipientName: receiptModalOrder.customerName,
                      template: 'pos_receipt',
                      body: sentBody,
                      hasConsent: true,
                    }).catch(() => null);
                    if (method === 'google_messages_web') {
                      setNotice(
                        t(
                          lang,
                          'সংক্ষিপ্ত SMS কপি হয়েছে! Google Messages Web-এ পেস্ট করে Send করুন।',
                          'Short SMS copied! Paste in Google Messages Web and click Send.'
                        )
                      );
                    }
                  }}
                />
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => printThermal58mm(effectiveReceiptConfig)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold text-white bg-[#0B6E52] rounded-lg hover:bg-[#095942]"
                  >
                    <Printer className="w-4 h-4" /> {t(lang, 'প্রিন্ট 58mm', 'Print 58mm')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptModalOrder(null);
                      setReceiptSmsCustom(null);
                      setReceiptWaCustom(null);
                      searchInputRef.current?.focus();
                    }}
                    className="px-4 py-2.5 text-xs font-semibold border border-[#D8E3DE] rounded-lg hover:bg-[#F4F7F5]"
                  >
                    {t(lang, 'পরবর্তী বিল', 'Next Bill')}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {/* Fast Cashier PIN Lock Screen */}
      {isLocked && (
        <div className="fixed inset-0 z-[100] bg-[#064030] text-white flex items-center justify-center p-4 no-print">
          <div className="max-w-xs w-full bg-white text-[#0F1F1A] rounded-2xl p-6 space-y-4 shadow-2xl text-center">
            <div className="w-11 h-11 rounded-full bg-[#EEF7F3] text-[#0B6E52] flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold">{t(lang, 'POS লক করা আছে', 'POS Locked')}</h2>
              <p className="text-xs text-[#6E857C]">
                {t(lang, '৪ সংখ্যার পিন দিন (ডিফল্ট: 1234)', 'Enter 4-digit PIN (default: 1234)')}
              </p>
            </div>
            <div className="flex justify-center gap-3 py-1">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className={`w-3.5 h-3.5 rounded-full border-2 ${
                    i < pinEntry.length ? 'bg-[#0B6E52] border-[#0B6E52]' : 'border-[#C6D5CE]'
                  }`}
                />
              ))}
            </div>
            {pinError && <p className="text-xs font-semibold text-[#B91C1C]">{pinError}</p>}
            <div className="grid grid-cols-3 gap-2 tabular-nums">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    if (key === 'C') setPinEntry('');
                    else if (key === '⌫') setPinEntry((p) => p.slice(0, -1));
                    else handlePinDigit(key);
                  }}
                  className="py-3 text-lg font-bold bg-[#F4F7F5] hover:bg-[#EEF7F3] rounded-xl border border-[#E5ECE9]"
                >
                  {key}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Print-only exact 58mm target */}
      <div className="hidden thermal-receipt-58">
        <ThermalReceipt58
          settings={settings}
          order={previewOrder}
          lang={receiptLang}
          config={effectiveReceiptConfig}
        />
      </div>
    </div>
  );
}
