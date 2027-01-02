import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { AdminErpView } from './components/AdminErpView';
import { AndroidOverview } from './components/AndroidOverview';
import { CartDrawer } from './components/CartDrawer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PosView, type PosPaymentType } from './components/PosView';
import { StorefrontView } from './components/StorefrontView';
import { auth, googleProvider, OWNER_EMAIL } from './lib/firebase';
import {
  readCachedCatalog,
  readCachedLanguage,
  writeCachedCatalog,
  writeCachedLanguage,
} from './lib/cacheStore';
import { computeOverdueInterestBatch, INTEREST_MIN_BALANCE, todayDhakaIso } from './lib/creditInterest';
import {
  createOrderDoc,
  deleteDocSafe,
  initializeStarterCatalogInFirestore,
  loadAdminErpSnapshot,
  loadCustomerOrders,
  loadPublicCatalog,
  postBalancedJournal,
  saveDocSafe,
  updateDocSafe,
} from './lib/firestoreStore';
import type { BatchPurchasePayload, BatchPurchaseResult } from './lib/invoiceMatch';
import {
  DEFAULT_SETTINGS,
  INITIAL_ACCOUNTS,
  INITIAL_BATCHES,
  INITIAL_COUPONS,
  INITIAL_CUSTOMERS,
  INITIAL_DELIVERY_ZONES,
  INITIAL_PRODUCT_INTERNALS,
  INITIAL_PRODUCTS,
  INITIAL_SUPPLIERS,
} from './lib/seedData';
import type {
  Account,
  AppWorkspace,
  AuditLog,
  Batch,
  BusinessSettings,
  CartItem,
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
  Product,
  ProductInternal,
  Purchase,
  ReturnRecord,
  StockMovement,
  Supplier,
} from './lib/types';

export default function App() {
  const [isCustomerApp] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromQuery = params.get('app') === 'customer' || params.get('mode') === 'customer';
      const fromUa = navigator.userAgent.includes('RubaiyaCustomerApp');
      if (fromQuery || fromUa) {
        sessionStorage.setItem('rp_customer_only_app', '1');
        return true;
      }
      return sessionStorage.getItem('rp_customer_only_app') === '1';
    } catch {
      return false;
    }
  });
  const [cachedSnapshot] = useState(() => readCachedCatalog());
  const [workspace, setWorkspace] = useState<AppWorkspace>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('app') === 'customer' || /RubaiyaCustomerApp/i.test(navigator.userAgent)) {
        return 'storefront';
      }
      if (params.get('pos') === '1' || params.get('workspace') === 'pos') {
        return 'pos';
      }
    } catch {
      // ignore
    }
    return 'storefront';
  });
  const [lang, setLang] = useState<Language>(() => readCachedLanguage());
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [, setAuthRevision] = useState(0);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Public catalog state (instant 0ms hydration from cached real data when available)
  const [settings, setSettings] = useState<BusinessSettings>(
    () => cachedSnapshot?.settings || DEFAULT_SETTINGS
  );
  const [products, setProducts] = useState<Product[]>(
    () => (cachedSnapshot?.products.length ? cachedSnapshot.products : INITIAL_PRODUCTS)
  );
  const [zones, setZones] = useState<DeliveryZone[]>(
    () => (cachedSnapshot?.zones.length ? cachedSnapshot.zones : INITIAL_DELIVERY_ZONES)
  );
  const [coupons, setCoupons] = useState<Coupon[]>(
    () => (cachedSnapshot?.coupons.length ? cachedSnapshot.coupons : INITIAL_COUPONS)
  );
  const [integrations, setIntegrations] = useState<IntegrationState[]>([]);
  const [catalogLoading, setCatalogLoading] = useState<boolean>(!cachedSnapshot);

  // Cart persistence
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem('rp_cart_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [customerOrders, setCustomerOrders] = useState<Order[]>([]);

  // Admin ERP state
  const [productInternals, setProductInternals] = useState<ProductInternal[]>(INITIAL_PRODUCT_INTERNALS);
  const [batches, setBatches] = useState<Batch[]>(INITIAL_BATCHES);
  const [suppliers, setSuppliers] = useState<Supplier[]>(INITIAL_SUPPLIERS);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>(INITIAL_CUSTOMERS);
  const [customerLedger, setCustomerLedger] = useState<CustomerLedgerEntry[]>([]);
  const [creditRequests, setCreditRequests] = useState<CreditRequest[]>([]);
  const [accounts, setAccounts] = useState<Account[]>(INITIAL_ACCOUNTS);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [cashMovements, setCashMovements] = useState<CashMovement[]>([]);
  const [cashClosings, setCashClosings] = useState<CashClosing[]>([]);
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [messages, setMessages] = useState<MessageLog[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const isAdmin = Boolean(user && user.emailVerified && user.email === OWNER_EMAIL);

  useEffect(() => {
    localStorage.setItem('rp_cart_v1', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    writeCachedLanguage(lang);
  }, [lang]);

  useEffect(() => {
    if (settings.primaryColor && /^#[0-9a-fA-F]{6}$/.test(settings.primaryColor)) {
      document.documentElement.style.setProperty('--color-pharmacy-700', settings.primaryColor);
    }
  }, [settings.primaryColor]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const fetchPublicCatalog = () => {
    if (!readCachedCatalog()) setCatalogLoading(true);
    loadPublicCatalog()
      .then((res) => {
        setProducts(res.products);
        setZones(res.zones);
        setCoupons(res.coupons);
        setSettings(res.settings);
        writeCachedCatalog({
          products: res.products,
          zones: res.zones,
          coupons: res.coupons,
          settings: res.settings,
        });
      })
      .finally(() => setCatalogLoading(false));
  };

  useEffect(() => {
    fetchPublicCatalog();
    fetch('/api/config/integrations')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.integrations) setIntegrations(d.integrations);
      })
      .catch(() => null);
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      setCustomerOrders([]);
      return;
    }
    loadCustomerOrders(user.uid).then(setCustomerOrders).catch(() => null);
    if (user.emailVerified && user.email === OWNER_EMAIL) {
      loadAdminErpSnapshot()
        .then((snap) => {
          if (snap.batches.length) setBatches(snap.batches);
          if (snap.suppliers.length) setSuppliers(snap.suppliers);
          if (snap.customers.length) {
            setCustomers(snap.customers);
            // Automatically apply monthly overdue interest (>500 BDT for 30+ days) once per cycle
            const plan = computeOverdueInterestBatch(snap.customers, todayDhakaIso());
            if (plan.chargedCustomerCount > 0) {
              const updatedMap = new Map(plan.updatedCustomers.map((c) => [c.id, c]));
              const merged = snap.customers.map((c) => updatedMap.get(c.id) || c);
              setCustomers(merged);
              setCustomerLedger((prev) => [...plan.newLedgerEntries, ...prev]);
              setJournalEntries((prev) => [...plan.newJournals, ...prev]);
              Promise.all([
                ...plan.updatedCustomers.map((c) =>
                  saveDocSafe('customers', c.id, c as unknown as Record<string, unknown>)
                ),
                ...plan.newLedgerEntries.map((e) =>
                  saveDocSafe('customerLedger', e.id, e as unknown as Record<string, unknown>)
                ),
                ...plan.newJournals.map((je) => postBalancedJournal(je)),
              ]).catch(() => null);
            }
          }
          if (snap.accounts.length) setAccounts(snap.accounts);
          setPurchases(snap.purchases);
          setOrders(snap.orders);
          setCustomerLedger((prev) => {
            const existingIds = new Set(prev.map((x) => x.id));
            return [...prev, ...snap.customerLedger.filter((x) => !existingIds.has(x.id))];
          });
          setCreditRequests(snap.creditRequests);
          setJournalEntries((prev) => {
            const existingIds = new Set(prev.map((x) => x.id));
            return [...prev, ...snap.journalEntries.filter((x) => !existingIds.has(x.id))];
          });
          setExpenses(snap.expenses);
          setCashMovements(snap.cashMovements || []);
          setCashClosings(snap.cashClosings || []);
          setReturns(snap.returns);
          setMessages(snap.messages);
          setStockMovements(snap.stockMovements);
          setAuditLogs(snap.auditLogs);
          if (snap.productInternals.length) setProductInternals(snap.productInternals);
        })
        .catch(() => null);
    }
  }, [authReady, user]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Sign in failed:', err);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleAddToCart = (product: Product, qty = 1) => {
    const sellable = Math.max(0, product.availableStock - product.reservedStock);
    if (sellable <= 0) return;
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id);
      if (idx >= 0) {
        const nextQty = Math.min(sellable, prev[idx].qty + qty);
        return prev.map((i, k) => (k === idx ? { ...i, qty: nextQty } : i));
      }
      return [...prev, { product, qty: Math.min(sellable, qty) }];
    });
    setCartOpen(true);
  };

  const handleUpdateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => {
          const maxQty = Math.max(0, i.product.availableStock - i.product.reservedStock);
          if (i.product.id !== productId) return i;
          return { ...i, qty: Math.min(maxQty, i.qty + delta) };
        })
        .filter((i) => i.qty > 0)
    );
  };

  const recordAudit = async (action: string, entity: string, details: string, entityId?: string) => {
    if (!isAdmin || !user?.email) return;
    const entry: AuditLog = {
      id: `aud-${Date.now()}`,
      actorEmail: user.email,
      action,
      entity,
      entityId,
      details,
      createdAt: new Date().toISOString(),
    };
    await saveDocSafe('auditLogs', entry.id, entry as unknown as Record<string, unknown>);
    setAuditLogs((prev) => [entry, ...prev]);
  };

  const handleSaveCustomer = async (cust: Customer, openingDue = 0) => {
    const today = todayDhakaIso();
    const normalized: Customer = {
      ...cust,
      dueOver500Since:
        cust.dueBalance > INTEREST_MIN_BALANCE
          ? (cust.dueOver500Since || today)
          : '',
      lastInterestAppliedAt:
        cust.dueBalance > INTEREST_MIN_BALANCE
          ? (cust.lastInterestAppliedAt || '')
          : '',
    };
    await saveDocSafe('customers', normalized.id, normalized as unknown as Record<string, unknown>);
    setCustomers((prev) => [normalized, ...prev.filter((c) => c.id !== normalized.id)]);
    if (openingDue > 0) {
      const entry: CustomerLedgerEntry = {
        id: `led-open-${Date.now()}`,
        customerId: normalized.id,
        date: normalized.dueOver500Since || today,
        type: 'opening',
        reference: `OPEN-${String(Date.now()).slice(-4)}`,
        debit: openingDue,
        credit: 0,
        runningBalance: normalized.dueBalance,
        note: 'Opening due balance',
      };
      await saveDocSafe('customerLedger', entry.id, entry as unknown as Record<string, unknown>);
      setCustomerLedger((prev) => [entry, ...prev]);
    }
    await recordAudit(
      'SAVE_CUSTOMER',
      'customers',
      `${normalized.name} (${normalized.phone}, interest=${normalized.interestRatePercent || 0}%)`,
      normalized.id
    );
  };

  const handleSendMessage = async (msg: {
    channel: 'sms' | 'whatsapp';
    recipientPhone: string;
    recipientName: string;
    template: string;
    body: string;
    hasConsent: boolean;
  }) => {
    let status: MessageLog['status'] = 'not_connected';
    try {
      const res = await fetch('/api/messaging/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(msg),
      });
      if (res.ok) status = 'queued';
      else status = 'not_connected';
    } catch {
      status = 'not_connected';
    }
    const log: MessageLog = {
      id: `msg-${Date.now()}`,
      channel: msg.channel,
      recipientPhone: msg.recipientPhone,
      recipientName: msg.recipientName,
      template: msg.template,
      body: msg.body,
      status,
      createdAt: new Date().toISOString(),
    };
    await saveDocSafe('messages', log.id, log as unknown as Record<string, unknown>);
    setMessages((prev) => [log, ...prev]);
  };

  const handlePosCompleteSale = async (payload: {
    items: { product: Product; batchId: string; batchNumber: string; qty: number; unitPrice: number }[];
    discount: number;
    customerId: string;
    customerPhoneOverride?: string;
    paymentType: PosPaymentType;
    paymentRef?: string;
    paidAmount: number;
    changeAmount: number;
  }): Promise<Order | null> => {
    if (!isAdmin || !user) return null;
    const subtotal = payload.items.reduce((s, it) => s + it.qty * it.unitPrice, 0);
    const grandTotal = Math.max(0, subtotal - payload.discount);
    const cust = customers.find((c) => c.id === payload.customerId) || customers[0];
    const orderNumber = `POS-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
    const orderId = `pos-${Date.now()}`;
    const isCredit = payload.paymentType === 'credit_request';

    const order: Order = {
      id: orderId,
      orderNumber,
      customerUid: user.uid,
      customerName: cust?.name || 'Walk-in Customer',
      customerPhone: payload.customerPhoneOverride || cust?.phone || '01700000000',
      channel: 'pos',
      status: isCredit ? 'Pending' : 'Delivered',
      deliveryMethod: 'store_pickup',
      paymentMethod: payload.paymentType === 'credit_request' ? 'cod' : payload.paymentType,
      paymentStatus: isCredit ? 'pending' : 'paid',
      ...(payload.paymentRef ? { paymentRef: payload.paymentRef } : {}),
      paidAmount: payload.paidAmount,
      changeAmount: payload.changeAmount,
      items: payload.items.map((it) => ({
        productId: it.product.id,
        name: it.product.name,
        bnName: it.product.bnName,
        batchNumber: it.batchNumber,
        qty: it.qty,
        unitPrice: it.unitPrice,
        lineTotal: it.qty * it.unitPrice,
      })),
      subtotal,
      couponDiscount: payload.discount,
      deliveryCharge: 0,
      grandTotal,
      createdAt: new Date().toISOString(),
    };

    await createOrderDoc(order);
    setOrders((prev) => [order, ...prev]);

    if (isCredit) {
      const req: CreditRequest = {
        id: `cred-${Date.now()}`,
        customerId: cust.id,
        customerName: cust.name,
        requestedBy: user.email || 'pos',
        amount: grandTotal,
        orderRef: orderNumber,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      await saveDocSafe('creditRequests', req.id, req as unknown as Record<string, unknown>);
      setCreditRequests((prev) => [req, ...prev]);
      return order;
    }

    // Deduct batch and central product stock (upsert full record so unseeded starter items never fail or lose fields)
    for (const it of payload.items) {
      const b = batches.find((x) => x.id === it.batchId);
      if (b) {
        const nextQty = Math.max(0, b.availableQty - it.qty);
        const updatedBatch: Batch = { ...b, availableQty: nextQty, status: nextQty === 0 ? 'depleted' : b.status };
        await saveDocSafe('batches', b.id, updatedBatch as unknown as Record<string, unknown>);
        setBatches((prev) => prev.map((x) => (x.id === b.id ? updatedBatch : x)));
      }
      const nextStock = Math.max(0, it.product.availableStock - it.qty);
      const updatedProd: Product = { ...it.product, availableStock: nextStock };
      await saveDocSafe('products', it.product.id, updatedProd as unknown as Record<string, unknown>);
      setProducts((prev) => prev.map((x) => (x.id === it.product.id ? updatedProd : x)));
    }

    // Track customer total purchases
    if (cust && cust.id !== 'cust-1') {
      const updatedCust: Customer = { ...cust, totalPurchases: cust.totalPurchases + grandTotal };
      await saveDocSafe('customers', cust.id, updatedCust as unknown as Record<string, unknown>);
      setCustomers((prev) => prev.map((c) => (c.id === cust.id ? updatedCust : c)));
    }

    const debitAccCode = payload.paymentType === 'cash' ? '1010' : '1030';
    const debitAccName = payload.paymentType === 'cash' ? 'Cash on Hand' : 'Gateway Clearing Receivable';
    const methodLabel = payload.paymentType.toUpperCase();

    // Post balanced double-entry journal
    await postBalancedJournal({
      id: `je-${Date.now()}`,
      entryNumber: `JE-POS-${String(Date.now()).slice(-5)}`,
      date: new Date().toISOString().slice(0, 10),
      description: `POS ${methodLabel} Sale ${orderNumber}${payload.paymentRef ? ` (${payload.paymentRef})` : ''}`,
      channel: 'pos',
      referenceId: orderId,
      lines: [
        { accountCode: debitAccCode, accountName: debitAccName, debit: grandTotal, credit: 0 },
        { accountCode: '4010', accountName: 'Sales Revenue — Physical POS', debit: 0, credit: grandTotal },
      ],
      totalDebit: grandTotal,
      totalCredit: grandTotal,
      status: 'posted',
    });

    await recordAudit('POS_SALE', 'orders', `Completed ${methodLabel} sale ${orderNumber} (${grandTotal} BDT)`, orderId);
    return order;
  };

  return (
    <ErrorBoundary>
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm no-print">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      {workspace === 'storefront' && (
        <>
          <StorefrontView
            lang={lang}
            onChangeLang={setLang}
            settings={settings}
            products={products}
            zones={zones}
            coupons={coupons}
            cart={cart}
            appliedCoupon={appliedCoupon}
            customerOrders={customerOrders}
            integrations={integrations}
            user={user}
            isAdmin={isAdmin}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onAuthChanged={() => {
              setUser(auth.currentUser);
              setAuthRevision((v) => v + 1);
            }}
            onAddToCart={handleAddToCart}
            onOpenCart={() => setCartOpen(true)}
            onOrderCreated={(ord) => {
              setCustomerOrders((prev) => [ord, ...prev]);
              setCart([]);
              setAppliedCoupon(null);
            }}
            customerOnlyApp={isCustomerApp}
            catalogLoading={catalogLoading}
            onRetryCatalog={fetchPublicCatalog}
            onSwitchWorkspace={(next) => {
              if (!isCustomerApp) setWorkspace(next);
            }}
          />
          <CartDrawer
            open={cartOpen}
            lang={lang}
            items={cart}
            coupons={coupons}
            appliedCoupon={appliedCoupon}
            onApplyCoupon={setAppliedCoupon}
            onUpdateQty={handleUpdateQty}
            onRemove={(id) => setCart((prev) => prev.filter((i) => i.product.id !== id))}
            onClose={() => setCartOpen(false)}
            onCheckout={() => {
              setCartOpen(false);
              setWorkspace('storefront');
              // Checkout is accessed via button inside StorefrontView — pass simple state by keeping checkout inside StorefrontView
              window.scrollTo({ top: 0, behavior: 'smooth' });
              const ev = new CustomEvent('rp-open-checkout');
              window.dispatchEvent(ev);
            }}
          />
        </>
      )}

      {!isCustomerApp && workspace === 'pos' && (
        <PosView
          lang={lang}
          settings={settings}
          products={products}
          productInternals={productInternals}
          batches={batches}
          customers={customers}
          orders={orders}
          isAdmin={isAdmin}
          onSignIn={handleSignIn}
          onBack={() => setWorkspace('storefront')}
          onOpenSalesHistory={() => setWorkspace('admin')}
          onSendReceiptLog={handleSendMessage}
          onSaveCustomer={handleSaveCustomer}
          onSaveSettings={async (next) => {
            await saveDocSafe('settings', 'business', next as unknown as Record<string, unknown>);
            setSettings(next);
            writeCachedCatalog({ products, zones, coupons, settings: next });
            await recordAudit('UPDATE_SETTINGS', 'settings', 'Updated 58mm printer & receipt settings', 'business');
          }}
          onCompleteSale={handlePosCompleteSale}
        />
      )}

      {!isCustomerApp && workspace === 'android' && (
        <AndroidOverview lang={lang} onBack={() => setWorkspace('storefront')} />
      )}

      {!isCustomerApp && workspace === 'admin' && (
        <AdminErpView
          lang={lang}
          isAdmin={isAdmin}
          userEmail={user?.email}
          settings={settings}
          products={products}
          productInternals={productInternals}
          batches={batches}
          suppliers={suppliers}
          purchases={purchases}
          orders={orders}
          customers={customers}
          customerLedger={customerLedger}
          creditRequests={creditRequests}
          coupons={coupons}
          zones={zones}
          accounts={accounts}
          journalEntries={journalEntries}
          expenses={expenses}
          cashMovements={cashMovements}
          cashClosings={cashClosings}
          returns={returns}
          messages={messages}
          stockMovements={stockMovements}
          auditLogs={auditLogs}
          integrations={integrations}
          onSignIn={handleSignIn}
          onBack={() => setWorkspace('storefront')}
          onOpenPos={() => setWorkspace('pos')}
          onSeedStarterData={async () => {
            await initializeStarterCatalogInFirestore();
            setProducts(INITIAL_PRODUCTS);
            setBatches(INITIAL_BATCHES);
            setSuppliers(INITIAL_SUPPLIERS);
            setCustomers(INITIAL_CUSTOMERS);
            setAccounts(INITIAL_ACCOUNTS);
            setZones(INITIAL_DELIVERY_ZONES);
            setCoupons(INITIAL_COUPONS);
            setProductInternals(INITIAL_PRODUCT_INTERNALS);
          }}
          onSaveProduct={async (product, internal) => {
            await saveDocSafe('products', product.id, product as unknown as Record<string, unknown>);
            setProducts((prev) => [product, ...prev.filter((p) => p.id !== product.id)]);
            if (internal) {
              await saveDocSafe('productInternals', product.id, internal as unknown as Record<string, unknown>);
              setProductInternals((prev) => [internal, ...prev.filter((pi) => pi.productId !== product.id)]);
            }
            await recordAudit('SAVE_PRODUCT', 'products', product.name, product.id);
          }}
          onDeleteProduct={async (productId) => {
            await deleteDocSafe('products', productId);
            await deleteDocSafe('productInternals', productId).catch(() => null);
            setProducts((prev) => prev.filter((p) => p.id !== productId));
            setProductInternals((prev) => prev.filter((pi) => pi.productId !== productId));
            setCart((prev) => prev.filter((i) => i.product.id !== productId));
            await recordAudit('DELETE_PRODUCT', 'products', `Deleted product ${productId}`, productId);
          }}
          onDeleteAllProducts={async () => {
            const ids = products.map((p) => p.id);
            await Promise.all(
              ids.flatMap((id) => [
                deleteDocSafe('products', id),
                deleteDocSafe('productInternals', id).catch(() => null),
              ])
            );
            setProducts([]);
            setProductInternals([]);
            setCart([]);
            await recordAudit('DELETE_ALL_PRODUCTS', 'products', `Deleted all ${ids.length} products`, 'bulk');
          }}
          onSaveBatch={async (batch) => {
            await saveDocSafe('batches', batch.id, batch as unknown as Record<string, unknown>);
            setBatches((prev) => [batch, ...prev]);
            await recordAudit('SAVE_BATCH', 'batches', `${batch.batchNumber} (${batch.availableQty})`, batch.id);
          }}
          onAdjustStock={async (product, newStock, reason) => {
            const delta = newStock - product.availableStock;
            const updatedProd: Product = { ...product, availableStock: newStock };
            await saveDocSafe('products', product.id, updatedProd as unknown as Record<string, unknown>);
            setProducts((prev) => prev.map((p) => (p.id === product.id ? updatedProd : p)));
            const movement: StockMovement = {
              id: `sm-adj-${Date.now()}`,
              productId: product.id,
              productName: product.name,
              type: 'adjustment',
              qtyChange: delta,
              balanceAfter: newStock,
              channel: 'admin',
              referenceId: reason,
              createdAt: new Date().toISOString(),
            };
            await saveDocSafe('stockMovements', movement.id, movement as unknown as Record<string, unknown>);
            setStockMovements((prev) => [movement, ...prev]);
            await recordAudit('ADJUST_STOCK', 'products', `${product.name}: ${product.availableStock} -> ${newStock} (${reason})`, product.id);
          }}
          onRefreshStock={async () => {
            const [pub, snap] = await Promise.all([loadPublicCatalog(), loadAdminErpSnapshot()]);
            setProducts(pub.products);
            if (snap.batches.length) setBatches(snap.batches);
            if (snap.productInternals.length) setProductInternals(snap.productInternals);
            setStockMovements(snap.stockMovements);
          }}
          onUpdateOrder={async (orderId, patch) => {
            await updateDocSafe('orders', orderId, { ...patch, updatedAt: new Date().toISOString() });
            setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, ...patch } : o)));
            await recordAudit('UPDATE_ORDER', 'orders', JSON.stringify(patch), orderId);
          }}
          onDeleteOrder={async (order, restoreStock) => {
            await deleteDocSafe('orders', order.id);
            setOrders((prev) => prev.filter((o) => o.id !== order.id));
            setCustomerOrders((prev) => prev.filter((o) => o.id !== order.id));
            if (restoreStock && order.status !== 'Cancelled' && order.status !== 'Returned' && order.paymentStatus === 'paid') {
              const ts = Date.now();
              const updatedProds = new Map<string, Product>();
              for (const it of order.items) {
                const p = updatedProds.get(it.productId) || products.find((x) => x.id === it.productId);
                if (!p) continue;
                const nextStock = p.availableStock + it.qty;
                const nextProd: Product = { ...p, availableStock: nextStock };
                updatedProds.set(p.id, nextProd);
                await saveDocSafe('products', p.id, nextProd as unknown as Record<string, unknown>);
                const movement: StockMovement = {
                  id: `sm-del-${ts}-${it.productId}`,
                  productId: p.id,
                  productName: p.name,
                  batchNumber: it.batchNumber,
                  type: 'return',
                  qtyChange: it.qty,
                  balanceAfter: nextStock,
                  channel: 'admin',
                  referenceId: order.orderNumber,
                  createdAt: new Date().toISOString(),
                };
                await saveDocSafe('stockMovements', movement.id, movement as unknown as Record<string, unknown>);
                setStockMovements((prev) => [movement, ...prev]);
              }
              if (updatedProds.size > 0) {
                setProducts((prev) => prev.map((p) => updatedProds.get(p.id) || p));
              }
            }
            await recordAudit('DELETE_ORDER', 'orders', `Deleted ${order.orderNumber} (${order.grandTotal} BDT, restoreStock=${restoreStock})`, order.id);
          }}
          onRefundOrder={async (order, reason) => {
            if (order.status === 'Returned' || order.paymentStatus === 'refunded') return;
            const today = todayDhakaIso();
            const ts = Date.now();
            const patch: Partial<Order> = {
              status: 'Returned',
              paymentStatus: 'refunded',
              updatedAt: new Date().toISOString(),
            };
            await updateDocSafe('orders', order.id, patch as Record<string, unknown>);
            setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, ...patch } : o)));
            setCustomerOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, ...patch } : o)));

            // Restore product stock on refund
            const updatedProds = new Map<string, Product>();
            for (const it of order.items) {
              const p = updatedProds.get(it.productId) || products.find((x) => x.id === it.productId);
              if (!p) continue;
              const nextStock = p.availableStock + it.qty;
              const nextProd: Product = { ...p, availableStock: nextStock };
              updatedProds.set(p.id, nextProd);
              await saveDocSafe('products', p.id, nextProd as unknown as Record<string, unknown>);
              const movement: StockMovement = {
                id: `sm-ref-${ts}-${it.productId}`,
                productId: p.id,
                productName: p.name,
                batchNumber: it.batchNumber,
                type: 'return',
                qtyChange: it.qty,
                balanceAfter: nextStock,
                channel: order.channel,
                referenceId: order.orderNumber,
                createdAt: new Date().toISOString(),
              };
              await saveDocSafe('stockMovements', movement.id, movement as unknown as Record<string, unknown>);
              setStockMovements((prev) => [movement, ...prev]);
            }
            if (updatedProds.size > 0) {
              setProducts((prev) => prev.map((p) => updatedProds.get(p.id) || p));
            }

            const retRec: ReturnRecord = {
              id: `ret-${ts}`,
              returnNumber: `REF-${String(ts).slice(-6)}`,
              orderNumber: order.orderNumber,
              channel: order.channel,
              customerName: order.customerName,
              refundAmount: order.grandTotal,
              reason: reason.trim() || 'Customer refund',
              status: 'processed',
              date: today,
            };
            await saveDocSafe('returns', retRec.id, retRec as unknown as Record<string, unknown>);
            setReturns((prev) => [retRec, ...prev]);

            if (order.paymentStatus === 'paid' && order.grandTotal > 0) {
              const revCode = order.channel === 'pos' ? '4010' : order.channel === 'web' ? '4020' : '4030';
              const revName =
                order.channel === 'pos'
                  ? 'Sales Revenue — Physical POS'
                  : order.channel === 'web'
                    ? 'Sales Revenue — Online Website'
                    : 'Sales Revenue — Android App';
              const creditCode = order.paymentMethod === 'cash' ? '1010' : '1030';
              const creditName = order.paymentMethod === 'cash' ? 'Cash on Hand' : 'Gateway Clearing Receivable';
              const je: JournalEntry = {
                id: `je-ref-${ts}`,
                entryNumber: `JE-REF-${String(ts).slice(-5)}`,
                date: today,
                description: `Refund ${order.orderNumber} (${retRec.reason})`,
                channel: order.channel,
                referenceId: order.id,
                lines: [
                  { accountCode: revCode, accountName: revName, debit: order.grandTotal, credit: 0 },
                  { accountCode: creditCode, accountName: creditName, debit: 0, credit: order.grandTotal },
                ],
                totalDebit: order.grandTotal,
                totalCredit: order.grandTotal,
                status: 'posted',
              };
              await postBalancedJournal(je);
              setJournalEntries((prev) => [je, ...prev]);
            }

            await recordAudit('REFUND_ORDER', 'orders', `Refunded ${order.orderNumber} (${order.grandTotal} BDT) — ${retRec.reason}`, order.id);
          }}
          onRefreshSales={async () => {
            const snap = await loadAdminErpSnapshot();
            setOrders(snap.orders);
            setReturns(snap.returns);
            if (snap.customers.length) setCustomers(snap.customers);
          }}
          onDecideCredit={async (req, approve) => {
            await updateDocSafe('creditRequests', req.id, { status: approve ? 'approved' : 'rejected' });
            setCreditRequests((prev) => prev.map((r) => (r.id === req.id ? { ...r, status: approve ? 'approved' : 'rejected' } : r)));
            if (approve) {
              const cust = customers.find((c) => c.id === req.customerId);
              if (cust) {
                const today = todayDhakaIso();
                const nextBal = Number((cust.dueBalance + req.amount).toFixed(2));
                const nextOverSince =
                  nextBal > INTEREST_MIN_BALANCE ? (cust.dueOver500Since || today) : undefined;
                const updatedCust: Customer = {
                  ...cust,
                  dueBalance: nextBal,
                  ...(nextOverSince ? { dueOver500Since: nextOverSince } : {}),
                };
                await saveDocSafe('customers', cust.id, updatedCust as unknown as Record<string, unknown>);
                setCustomers((prev) => prev.map((c) => (c.id === cust.id ? updatedCust : c)));
                const ledgerEntry: CustomerLedgerEntry = {
                  id: `led-${Date.now()}`,
                  customerId: cust.id,
                  date: today,
                  type: 'sale',
                  reference: req.orderRef,
                  debit: req.amount,
                  credit: 0,
                  runningBalance: nextBal,
                };
                await saveDocSafe('customerLedger', ledgerEntry.id, ledgerEntry as unknown as Record<string, unknown>);
                setCustomerLedger((prev) => [ledgerEntry, ...prev]);
              }
            }
          }}
          onCollectDue={async (cust, amount) => {
            const today = todayDhakaIso();
            const nextBal = Number(Math.max(0, cust.dueBalance - amount).toFixed(2));
            const clearedThreshold = nextBal <= INTEREST_MIN_BALANCE;
            const updatedCust: Customer = {
              ...cust,
              dueBalance: nextBal,
              lastPaymentDate: today,
              // Any payment resets the 30-day grace clock starting from the payment date!
              dueOver500Since: clearedThreshold ? '' : today,
              lastInterestAppliedAt: '',
            };
            await saveDocSafe('customers', cust.id, updatedCust as unknown as Record<string, unknown>);
            setCustomers((prev) => prev.map((c) => (c.id === cust.id ? updatedCust : c)));
            const entry: CustomerLedgerEntry = {
              id: `led-${Date.now()}`,
              customerId: cust.id,
              date: today,
              type: 'payment',
              reference: `PMT-${String(Date.now()).slice(-5)}`,
              debit: 0,
              credit: amount,
              runningBalance: nextBal,
              note: clearedThreshold
                ? 'বাকি ৳৫০০ বা তার নিচে নেমে যাওয়ায় ইন্টারেস্ট বন্ধ'
                : 'আংশিক পরিশোধ — আজ থেকে নতুন ৩০ দিনের মেয়াদ শুরু',
            };
            await saveDocSafe('customerLedger', entry.id, entry as unknown as Record<string, unknown>);
            setCustomerLedger((prev) => [entry, ...prev]);
            await recordAudit('COLLECT_DUE', 'customers', `${cust.name} paid ${amount} BDT (bal: ${nextBal}, clock reset to ${today})`, cust.id);
          }}
          onWaiveInterest={async (cust, amount, reason, resetGracePeriod) => {
            const today = todayDhakaIso();
            const waiveAmt = Number(Math.min(cust.dueBalance, Math.max(0, amount)).toFixed(2));
            if (waiveAmt <= 0 && !resetGracePeriod) return;
            const nextBal = Number(Math.max(0, cust.dueBalance - waiveAmt).toFixed(2));
            const clearedThreshold = nextBal <= INTEREST_MIN_BALANCE;
            const updatedCust: Customer = {
              ...cust,
              dueBalance: nextBal,
              interestWaivedAmount: Number(((cust.interestWaivedAmount || 0) + waiveAmt).toFixed(2)),
              ...(resetGracePeriod || clearedThreshold
                ? {
                    dueOver500Since: clearedThreshold ? '' : today,
                    lastInterestAppliedAt: '',
                  }
                : {}),
            };
            await saveDocSafe('customers', cust.id, updatedCust as unknown as Record<string, unknown>);
            setCustomers((prev) => prev.map((c) => (c.id === cust.id ? updatedCust : c)));
            const ts = Date.now();
            if (waiveAmt > 0) {
              const entry: CustomerLedgerEntry = {
                id: `led-waive-${ts}`,
                customerId: cust.id,
                ...(cust.uid ? { customerUid: cust.uid } : {}),
                date: today,
                type: 'waiver',
                reference: `WVE-${String(ts).slice(-5)}`,
                debit: 0,
                credit: waiveAmt,
                runningBalance: nextBal,
                note: `ইন্টারেস্ট মুকুব: ${reason.trim() || 'মালিক কর্তৃক মওকুফ'}${resetGracePeriod && !clearedThreshold ? ' (নতুন ৩০ দিন সময়)' : ''}`,
              };
              await saveDocSafe('customerLedger', entry.id, entry as unknown as Record<string, unknown>);
              setCustomerLedger((prev) => [entry, ...prev]);
              const je: JournalEntry = {
                id: `je-wve-${cust.id}-${ts}`,
                entryNumber: `JE-WVE-${String(ts).slice(-5)}`,
                date: today,
                description: `Interest Waiver — ${cust.name} (${reason.trim() || 'Owner waiver'})`,
                channel: 'general',
                referenceId: cust.id,
                lines: [
                  { accountCode: '4050', accountName: 'Interest Income (Overdue Credit)', debit: waiveAmt, credit: 0 },
                  { accountCode: '1020', accountName: 'Accounts Receivable (Customer Due)', debit: 0, credit: waiveAmt },
                ],
                totalDebit: waiveAmt,
                totalCredit: waiveAmt,
                status: 'posted',
              };
              await postBalancedJournal(je);
              setJournalEntries((prev) => [je, ...prev]);
            }
            await recordAudit(
              'WAIVE_INTEREST',
              'customers',
              `Waived ${waiveAmt} BDT interest for ${cust.name} (${reason.trim() || 'Owner waiver'})${resetGracePeriod ? ' + reset 30-day clock' : ''}`,
              cust.id
            );
          }}
          onDeleteCustomer={async (customerId) => {
            const target = customers.find((c) => c.id === customerId);
            await deleteDocSafe('customers', customerId);
            setCustomers((prev) => prev.filter((c) => c.id !== customerId));
            await recordAudit(
              'DELETE_CUSTOMER',
              'customers',
              `Deleted customer ${target ? `${target.name} (${target.phone}, due=${target.dueBalance})` : customerId}`,
              customerId
            );
          }}
          onSaveCustomer={handleSaveCustomer}
          onRunInterestCheck={async () => {
            const plan = computeOverdueInterestBatch(customers, todayDhakaIso());
            if (plan.chargedCustomerCount === 0) {
              return { chargedCustomerCount: 0, totalInterestAdded: 0 };
            }
            const updatedMap = new Map(plan.updatedCustomers.map((c) => [c.id, c]));
            setCustomers((prev) => prev.map((c) => updatedMap.get(c.id) || c));
            setCustomerLedger((prev) => [...plan.newLedgerEntries, ...prev]);
            setJournalEntries((prev) => [...plan.newJournals, ...prev]);
            await Promise.all([
              ...plan.updatedCustomers.map((c) =>
                saveDocSafe('customers', c.id, c as unknown as Record<string, unknown>)
              ),
              ...plan.newLedgerEntries.map((e) =>
                saveDocSafe('customerLedger', e.id, e as unknown as Record<string, unknown>)
              ),
              ...plan.newJournals.map((je) => postBalancedJournal(je)),
            ]);
            await recordAudit(
              'AUTO_INTEREST_RUN',
              'customers',
              `Applied ${plan.totalInterestAdded} BDT interest to ${plan.chargedCustomerCount} overdue customer(s)`,
              'batch'
            );
            return {
              chargedCustomerCount: plan.chargedCustomerCount,
              totalInterestAdded: plan.totalInterestAdded,
            };
          }}
          onSaveSupplier={async (sup) => {
            await saveDocSafe('suppliers', sup.id, sup as unknown as Record<string, unknown>);
            setSuppliers((prev) => [sup, ...prev.filter((s) => s.id !== sup.id)]);
            await recordAudit('SAVE_SUPPLIER', 'suppliers', sup.name, sup.id);
          }}
          onDeleteSupplier={async (supplierId) => {
            await deleteDocSafe('suppliers', supplierId);
            setSuppliers((prev) => prev.filter((s) => s.id !== supplierId));
            await recordAudit('DELETE_SUPPLIER', 'suppliers', `Deleted supplier ${supplierId}`, supplierId);
          }}
          onRecordPurchase={async (payload) => {
            const sup = suppliers.find((s) => s.id === payload.supplierId);
            const prod = products.find((p) => p.id === payload.productId);
            if (!sup || !prod || payload.qty <= 0 || payload.unitCost <= 0) return;

            const today = payload.date || new Date().toISOString().slice(0, 10);
            const totalAmount = Number((payload.qty * payload.unitCost).toFixed(2));
            const paidAmount = Math.min(totalAmount, Math.max(0, Number(payload.paidAmount) || 0));
            const dueAmount = Math.max(0, Number((totalAmount - paidAmount).toFixed(2)));
            const ts = Date.now();
            const batchId = `batch-${ts}`;
            const purchaseId = `pur-${ts}`;
            const invoiceNumber = payload.invoiceNumber.trim() || `PUR-${String(ts).slice(-6)}`;

            const newBatch: Batch = {
              id: batchId,
              productId: prod.id,
              productName: prod.name,
              batchNumber: payload.batchNumber.trim() || `B-${String(ts).slice(-5)}`,
              supplierId: sup.id,
              purchaseDate: today,
              mfgDate: today,
              expiryDate: payload.expiryDate,
              purchasePrice: payload.unitCost,
              sellingPrice: prod.sellingPrice,
              initialQty: payload.qty,
              availableQty: payload.qty,
              status: 'active',
            };

            const nextStock = prod.availableStock + payload.qty;
            const nextPayable = Number((sup.payableBalance + dueAmount).toFixed(2));
            const updatedInternal: ProductInternal = {
              productId: prod.id,
              purchasePrice: payload.unitCost,
              supplierId: sup.id,
              supplierName: sup.name,
              updatedAt: new Date().toISOString(),
            };

            const newPurchase: Purchase = {
              id: purchaseId,
              invoiceNumber,
              supplierId: sup.id,
              supplierName: sup.name,
              type: 'invoice',
              totalAmount,
              paidAmount,
              dueAmount,
              status: dueAmount === 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'due',
              date: today,
              productId: prod.id,
              productName: prod.name,
              batchId,
              batchNumber: newBatch.batchNumber,
              expiryDate: payload.expiryDate,
              qty: payload.qty,
              unitCost: payload.unitCost,
              returned: false,
            };

            const movement: StockMovement = {
              id: `sm-${ts}`,
              productId: prod.id,
              productName: prod.name,
              batchNumber: newBatch.batchNumber,
              type: 'purchase',
              qtyChange: payload.qty,
              balanceAfter: nextStock,
              channel: 'admin',
              referenceId: invoiceNumber,
              createdAt: new Date().toISOString(),
            };

            const updatedProduct: Product = { ...prod, availableStock: nextStock };
            const updatedSupplier: Supplier = { ...sup, payableBalance: nextPayable };

            await Promise.all([
              saveDocSafe('batches', batchId, newBatch as unknown as Record<string, unknown>),
              saveDocSafe('products', prod.id, updatedProduct as unknown as Record<string, unknown>),
              saveDocSafe('productInternals', prod.id, updatedInternal as unknown as Record<string, unknown>),
              saveDocSafe('suppliers', sup.id, updatedSupplier as unknown as Record<string, unknown>),
              saveDocSafe('purchases', purchaseId, newPurchase as unknown as Record<string, unknown>),
              saveDocSafe('stockMovements', movement.id, movement as unknown as Record<string, unknown>),
            ]);

            setBatches((prev) => [newBatch, ...prev]);
            setProducts((prev) => prev.map((p) => (p.id === prod.id ? updatedProduct : p)));
            setProductInternals((prev) => [updatedInternal, ...prev.filter((pi) => pi.productId !== prod.id)]);
            setSuppliers((prev) => prev.map((s) => (s.id === sup.id ? updatedSupplier : s)));
            setPurchases((prev) => [newPurchase, ...prev]);
            setStockMovements((prev) => [movement, ...prev]);

            const journalLines = [
              { accountCode: '1200', accountName: 'Inventory Asset', debit: totalAmount, credit: 0 },
              ...(paidAmount > 0 ? [{ accountCode: '1010', accountName: 'Cash on Hand', debit: 0, credit: paidAmount }] : []),
              ...(dueAmount > 0 ? [{ accountCode: '2010', accountName: 'Accounts Payable (Suppliers)', debit: 0, credit: dueAmount }] : []),
            ];
            const je: JournalEntry = {
              id: `je-pur-${ts}`,
              entryNumber: `JE-PUR-${String(ts).slice(-5)}`,
              date: today,
              description: `Purchase ${invoiceNumber} — ${sup.name} (${prod.name} x${payload.qty})`,
              channel: 'general',
              referenceId: purchaseId,
              lines: journalLines,
              totalDebit: totalAmount,
              totalCredit: totalAmount,
              status: 'posted',
            };
            await postBalancedJournal(je);
            setJournalEntries((prev) => [je, ...prev]);
            await recordAudit('RECORD_PURCHASE', 'purchases', `${invoiceNumber}: ${prod.name} x${payload.qty} (${totalAmount} BDT)`, purchaseId);
          }}
          onRecordBatchPurchase={async (payload: BatchPurchasePayload): Promise<BatchPurchaseResult> => {
            const ts = Date.now();
            const today = payload.date || todayDhakaIso();
            const invoiceNumber = payload.invoiceNumber.trim() || `INV-${String(ts).slice(-6)}`;

            // Resolve or create supplier once so payableBalance updates cumulatively
            let sup: Supplier | undefined;
            let createdSupplier = false;
            if (payload.supplierId) {
              sup = suppliers.find((s) => s.id === payload.supplierId);
            }
            if (!sup && payload.newSupplier?.name.trim()) {
              sup = {
                id: `sup-${ts}`,
                name: payload.newSupplier.name.trim(),
                phone: payload.newSupplier.phone.trim() || 'N/A',
                email: payload.newSupplier.email?.trim() || '',
                address: payload.newSupplier.address?.trim() || '',
                payableBalance: 0,
              };
              createdSupplier = true;
            }
            if (!sup) {
              throw new Error('Supplier is required to record this invoice.');
            }

            const validItems = payload.items.filter((it) => it.qty > 0 && it.unitCost > 0);
            if (validItems.length === 0) {
              throw new Error('At least one valid item with positive qty and cost is required.');
            }

            const totalAmount = Number(
              validItems.reduce((sum, it) => sum + Number((it.qty * it.unitCost).toFixed(2)), 0).toFixed(2)
            );
            const paidAmount = Math.min(totalAmount, Math.max(0, Number(payload.paidAmount) || 0));
            const dueAmount = Math.max(0, Number((totalAmount - paidAmount).toFixed(2)));

            const newBatches: Batch[] = [];
            const newPurchases: Purchase[] = [];
            const newMovements: StockMovement[] = [];
            const updatedProductsMap = new Map<string, Product>();
            const createdProductsList: Product[] = [];
            const updatedInternalsMap = new Map<string, ProductInternal>();
            const writeOps: Promise<unknown>[] = [];

            let remainingPaid = paidAmount;
            let createdProducts = 0;

            validItems.forEach((it, idx) => {
              const lineTotal = Number((it.qty * it.unitCost).toFixed(2));
              const isLast = idx === validItems.length - 1;
              const linePaid = isLast
                ? Number(Math.min(lineTotal, Math.max(0, remainingPaid)).toFixed(2))
                : totalAmount > 0
                  ? Number(Math.min(lineTotal, (lineTotal / totalAmount) * paidAmount).toFixed(2))
                  : 0;
              remainingPaid = Math.max(0, Number((remainingPaid - linePaid).toFixed(2)));
              const lineDue = Math.max(0, Number((lineTotal - linePaid).toFixed(2)));

              let prod: Product | undefined;
              if (it.existingProductId) {
                prod = updatedProductsMap.get(it.existingProductId) || products.find((p) => p.id === it.existingProductId);
              }

              let isNewProd = false;
              if (!prod && it.newProduct?.name.trim()) {
                isNewProd = true;
                createdProducts += 1;
                const np = it.newProduct;
                const prodId = `prod-${ts}-${idx}`;
                const skuBase = np.name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 5) || 'MED';
                const newSelling = np.sellingPrice > 0 ? np.sellingPrice : Number((it.unitCost * 1.15).toFixed(2));
                prod = {
                  id: prodId,
                  name: np.name.trim(),
                  bnName: (np.bnName || np.name).trim(),
                  brand: np.name.trim().split(' ')[0] || np.name.trim(),
                  generic: np.generic?.trim() || '',
                  category: np.category || 'medicines',
                  manufacturer: np.manufacturer?.trim() || sup!.name,
                  strength: np.strength?.trim() || '',
                  dosageForm: np.dosageForm?.trim() || 'Tablet',
                  packSize: np.packSize?.trim() || '',
                  barcode: `89${String(ts).slice(-8)}${String(idx).padStart(2, '0')}`,
                  sku: `${skuBase}-${String(ts).slice(-4)}${idx}`,
                  imageUrl: '',
                  description: '',
                  bnDescription: '',
                  sellingPrice: newSelling,
                  availableStock: 0,
                  reservedStock: 0,
                  reorderLevel: 10,
                  rxRequired: false,
                  featured: false,
                  bestSeller: false,
                  newArrival: true,
                  onlineVisible: true,
                };
              }

              if (!prod) return;

              const nextStock = prod.availableStock + it.qty;
              const nextSellingPrice =
                it.newSellingPrice && it.newSellingPrice > 0 ? it.newSellingPrice : prod.sellingPrice;
              const updatedProd: Product = {
                ...prod,
                availableStock: nextStock,
                sellingPrice: nextSellingPrice,
              };
              updatedProductsMap.set(updatedProd.id, updatedProd);
              if (isNewProd) {
                createdProductsList.push(updatedProd);
              }

              const batchId = `batch-${ts}-${idx}`;
              const purchaseId = `pur-${ts}-${idx}`;
              const batchNumber = it.batchNumber.trim() || `B-${String(ts).slice(-5)}-${idx + 1}`;
              const newBatch: Batch = {
                id: batchId,
                productId: updatedProd.id,
                productName: updatedProd.name,
                batchNumber,
                supplierId: sup!.id,
                purchaseDate: today,
                mfgDate: today,
                expiryDate: it.expiryDate,
                purchasePrice: it.unitCost,
                sellingPrice: nextSellingPrice,
                initialQty: it.qty,
                availableQty: it.qty,
                status: 'active',
              };
              newBatches.push(newBatch);

              const updatedInternal: ProductInternal = {
                productId: updatedProd.id,
                purchasePrice: it.unitCost,
                supplierId: sup!.id,
                supplierName: sup!.name,
                updatedAt: new Date().toISOString(),
              };
              updatedInternalsMap.set(updatedProd.id, updatedInternal);

              const newPurchase: Purchase = {
                id: purchaseId,
                invoiceNumber,
                supplierId: sup!.id,
                supplierName: sup!.name,
                type: 'invoice',
                totalAmount: lineTotal,
                paidAmount: linePaid,
                dueAmount: lineDue,
                status: lineDue === 0 ? 'paid' : linePaid > 0 ? 'partial' : 'due',
                date: today,
                productId: updatedProd.id,
                productName: updatedProd.name,
                batchId,
                batchNumber,
                expiryDate: it.expiryDate,
                qty: it.qty,
                unitCost: it.unitCost,
                returned: false,
              };
              newPurchases.push(newPurchase);

              const movement: StockMovement = {
                id: `sm-${ts}-${idx}`,
                productId: updatedProd.id,
                productName: updatedProd.name,
                batchNumber,
                type: 'purchase',
                qtyChange: it.qty,
                balanceAfter: nextStock,
                channel: 'admin',
                referenceId: invoiceNumber,
                createdAt: new Date().toISOString(),
              };
              newMovements.push(movement);

              writeOps.push(
                saveDocSafe('batches', batchId, newBatch as unknown as Record<string, unknown>),
                saveDocSafe('purchases', purchaseId, newPurchase as unknown as Record<string, unknown>),
                saveDocSafe('stockMovements', movement.id, movement as unknown as Record<string, unknown>)
              );
            });

            if (newPurchases.length === 0) {
              throw new Error('No valid products were processed from this invoice.');
            }

            updatedProductsMap.forEach((p) => {
              writeOps.push(saveDocSafe('products', p.id, p as unknown as Record<string, unknown>));
            });
            updatedInternalsMap.forEach((pi) => {
              writeOps.push(saveDocSafe('productInternals', pi.productId, pi as unknown as Record<string, unknown>));
            });

            const updatedSupplier: Supplier = {
              ...sup,
              payableBalance: Number((sup.payableBalance + dueAmount).toFixed(2)),
            };
            writeOps.push(saveDocSafe('suppliers', updatedSupplier.id, updatedSupplier as unknown as Record<string, unknown>));

            const journalLines = [
              { accountCode: '1200', accountName: 'Inventory Asset', debit: totalAmount, credit: 0 },
              ...(paidAmount > 0 ? [{ accountCode: '1010', accountName: 'Cash on Hand', debit: 0, credit: paidAmount }] : []),
              ...(dueAmount > 0 ? [{ accountCode: '2010', accountName: 'Accounts Payable (Suppliers)', debit: 0, credit: dueAmount }] : []),
            ];
            const je: JournalEntry = {
              id: `je-pur-inv-${ts}`,
              entryNumber: `JE-PUR-${String(ts).slice(-5)}`,
              date: today,
              description: `Invoice ${invoiceNumber} — ${updatedSupplier.name} (${newPurchases.length} item(s))`,
              channel: 'general',
              referenceId: invoiceNumber,
              lines: journalLines,
              totalDebit: totalAmount,
              totalCredit: totalAmount,
              status: 'posted',
            };

            await Promise.all([...writeOps, postBalancedJournal(je)]);

            setBatches((prev) => [...newBatches, ...prev]);
            setPurchases((prev) => [...newPurchases, ...prev]);
            setStockMovements((prev) => [...newMovements, ...prev]);
            setSuppliers((prev) => [updatedSupplier, ...prev.filter((s) => s.id !== updatedSupplier.id)]);
            setProductInternals((prev) => {
              const ids = new Set(updatedInternalsMap.keys());
              return [...Array.from(updatedInternalsMap.values()), ...prev.filter((pi) => !ids.has(pi.productId))];
            });
            setProducts((prev) => {
              const next = prev.map((p) => updatedProductsMap.get(p.id) || p);
              const existingIds = new Set(prev.map((p) => p.id));
              const newlyAdded = createdProductsList
                .filter((p) => !existingIds.has(p.id))
                .map((p) => updatedProductsMap.get(p.id) || p);
              return [...newlyAdded, ...next];
            });
            setJournalEntries((prev) => [je, ...prev]);

            await recordAudit(
              'RECORD_PURCHASE_INVOICE',
              'purchases',
              `Scanned invoice ${invoiceNumber}: ${newPurchases.length} items, ${createdProducts} new products, total=${totalAmount} BDT, due=${dueAmount} BDT`,
              invoiceNumber
            );

            return {
              itemCount: newPurchases.length,
              createdProducts,
              createdSupplier,
              totalAmount,
              paidAmount,
              dueAmount,
              invoiceNumber,
            };
          }}
          onReturnPurchase={async (pur) => {
            if (pur.returned || pur.type !== 'invoice') return;
            const today = new Date().toISOString().slice(0, 10);
            const ts = Date.now();
            const returnId = `pret-${ts}`;
            const returnRec: Purchase = {
              id: returnId,
              invoiceNumber: `RET-${pur.invoiceNumber}`,
              supplierId: pur.supplierId,
              supplierName: pur.supplierName,
              type: 'return',
              totalAmount: pur.totalAmount,
              paidAmount: pur.paidAmount,
              dueAmount: pur.dueAmount,
              status: 'returned',
              date: today,
              productId: pur.productId,
              productName: pur.productName,
              batchId: pur.batchId,
              batchNumber: pur.batchNumber,
              qty: pur.qty,
              unitCost: pur.unitCost,
              returned: true,
              returnDate: today,
            };

            const ops: Promise<unknown>[] = [
              updateDocSafe('purchases', pur.id, { returned: true, status: 'returned', returnDate: today }),
              saveDocSafe('purchases', returnId, returnRec as unknown as Record<string, unknown>),
            ];

            if (pur.batchId && pur.qty) {
              const b = batches.find((x) => x.id === pur.batchId);
              if (b) {
                const nextQty = Math.max(0, b.availableQty - pur.qty);
                const updatedBatch: Batch = { ...b, availableQty: nextQty, status: nextQty === 0 ? 'depleted' : b.status };
                ops.push(saveDocSafe('batches', b.id, updatedBatch as unknown as Record<string, unknown>));
                setBatches((prev) => prev.map((x) => (x.id === b.id ? updatedBatch : x)));
              }
            }

            if (pur.productId && pur.qty) {
              const p = products.find((x) => x.id === pur.productId);
              if (p) {
                const nextStock = Math.max(0, p.availableStock - pur.qty);
                const updatedProduct: Product = { ...p, availableStock: nextStock };
                ops.push(saveDocSafe('products', p.id, updatedProduct as unknown as Record<string, unknown>));
                setProducts((prev) => prev.map((x) => (x.id === p.id ? updatedProduct : x)));
                const movement: StockMovement = {
                  id: `sm-ret-${ts}`,
                  productId: p.id,
                  productName: p.name,
                  batchNumber: pur.batchNumber,
                  type: 'return',
                  qtyChange: -pur.qty,
                  balanceAfter: nextStock,
                  channel: 'admin',
                  referenceId: returnRec.invoiceNumber,
                  createdAt: new Date().toISOString(),
                };
                ops.push(saveDocSafe('stockMovements', movement.id, movement as unknown as Record<string, unknown>));
                setStockMovements((prev) => [movement, ...prev]);
              }
            }

            const sup = suppliers.find((s) => s.id === pur.supplierId);
            if (sup && pur.dueAmount > 0) {
              const nextPayable = Math.max(0, Number((sup.payableBalance - pur.dueAmount).toFixed(2)));
              const updatedSup: Supplier = { ...sup, payableBalance: nextPayable };
              ops.push(saveDocSafe('suppliers', sup.id, updatedSup as unknown as Record<string, unknown>));
              setSuppliers((prev) => prev.map((s) => (s.id === sup.id ? updatedSup : s)));
            }

            await Promise.all(ops);
            setPurchases((prev) => [
              returnRec,
              ...prev.map((x) => (x.id === pur.id ? { ...x, returned: true, status: 'returned', returnDate: today } : x)),
            ]);

            const je: JournalEntry = {
              id: `je-pret-${ts}`,
              entryNumber: `JE-RET-${String(ts).slice(-5)}`,
              date: today,
              description: `Purchase Return ${returnRec.invoiceNumber} — ${pur.supplierName}`,
              channel: 'general',
              referenceId: returnId,
              lines: [
                ...(pur.dueAmount > 0 ? [{ accountCode: '2010', accountName: 'Accounts Payable (Suppliers)', debit: pur.dueAmount, credit: 0 }] : []),
                ...(pur.paidAmount > 0 ? [{ accountCode: '1010', accountName: 'Cash on Hand', debit: pur.paidAmount, credit: 0 }] : []),
                { accountCode: '1200', accountName: 'Inventory Asset', debit: 0, credit: pur.totalAmount },
              ],
              totalDebit: pur.totalAmount,
              totalCredit: pur.totalAmount,
              status: 'posted',
            };
            await postBalancedJournal(je);
            setJournalEntries((prev) => [je, ...prev]);
            await recordAudit('RETURN_PURCHASE', 'purchases', `Returned ${pur.invoiceNumber} (${pur.totalAmount} BDT)`, returnId);
          }}
          onSaveCoupon={async (cpn) => {
            await saveDocSafe('coupons', cpn.id, cpn as unknown as Record<string, unknown>);
            setCoupons((prev) => [cpn, ...prev]);
          }}
          onSaveSettings={async (next) => {
            await saveDocSafe('settings', 'business', next as unknown as Record<string, unknown>);
            setSettings(next);
            writeCachedCatalog({ products, zones, coupons, settings: next });
            await recordAudit('UPDATE_SETTINGS', 'settings', 'Updated business & layout settings', 'business');
          }}
          onPostJournal={async (entry) => {
            await postBalancedJournal(entry);
            setJournalEntries((prev) => [entry, ...prev]);
            await recordAudit('POST_JOURNAL', 'journalEntries', `${entry.entryNumber} (${entry.totalDebit} BDT)`, entry.id);
          }}
          onSaveExpense={async (exp) => {
            await saveDocSafe('expenses', exp.id, exp as unknown as Record<string, unknown>);
            setExpenses((prev) => [exp, ...prev]);
          }}
          onSaveCashMovement={async (mv) => {
            await saveDocSafe('cashMovements', mv.id, mv as unknown as Record<string, unknown>);
            setCashMovements((prev) => [mv, ...prev.filter((x) => x.id !== mv.id)]);
            await recordAudit('CASH_MOVEMENT', 'cashMovements', `${mv.direction.toUpperCase()} ${mv.counterparty} (${mv.amount} BDT)`, mv.id);
          }}
          onDeleteCashMovement={async (id) => {
            await deleteDocSafe('cashMovements', id);
            setCashMovements((prev) => prev.filter((x) => x.id !== id));
            await recordAudit('DELETE_CASH_MOVEMENT', 'cashMovements', `Deleted ${id}`, id);
          }}
          onSaveCashClosing={async (cls) => {
            await saveDocSafe('cashClosings', cls.id, cls as unknown as Record<string, unknown>);
            setCashClosings((prev) => [cls, ...prev.filter((x) => x.id !== cls.id)]);
            await recordAudit('CASH_CLOSING', 'cashClosings', `${cls.date} (${cls.status}, var: ${cls.difference} BDT)`, cls.id);
          }}
          onSendMessage={handleSendMessage}
        />
      )}
    </ErrorBoundary>
  );
}
