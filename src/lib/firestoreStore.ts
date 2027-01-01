import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_SETTINGS,
  INITIAL_ACCOUNTS,
  INITIAL_BATCHES,
  INITIAL_BRANDS,
  INITIAL_CATEGORIES,
  INITIAL_COUPONS,
  INITIAL_CUSTOMERS,
  INITIAL_DELIVERY_ZONES,
  INITIAL_GENERICS,
  INITIAL_PRODUCT_INTERNALS,
  INITIAL_PRODUCTS,
  INITIAL_SUPPLIERS,
} from './seedData';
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
  JournalEntry,
  MessageLog,
  Order,
  Product,
  ProductInternal,
  Purchase,
  ReturnRecord,
  StockMovement,
  Supplier,
} from './types';

export function pickFefoBatch(batches: Batch[], productId: string, neededQty: number): Batch | null {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
  const candidates = batches
    .filter(
      (b) =>
        b.productId === productId &&
        b.status === 'active' &&
        b.expiryDate >= today &&
        b.availableQty >= neededQty
    )
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  return candidates[0] || null;
}

export function getSellableBatches(batches: Batch[], productId: string): Batch[] {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
  return batches
    .filter((b) => b.productId === productId && b.status === 'active' && b.expiryDate >= today && b.availableQty > 0)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
}

export async function initializeStarterCatalogInFirestore(): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'settings', 'business'), {
      ...DEFAULT_SETTINGS,
      updatedAt: new Date().toISOString(),
    });
    for (const c of INITIAL_CATEGORIES) batch.set(doc(db, 'categories', c.id), c);
    for (const b of INITIAL_BRANDS) batch.set(doc(db, 'brands', b.id), b);
    for (const g of INITIAL_GENERICS) batch.set(doc(db, 'generics', g.id), g);
    for (const z of INITIAL_DELIVERY_ZONES) batch.set(doc(db, 'deliveryZones', z.id), z);
    for (const c of INITIAL_COUPONS) batch.set(doc(db, 'coupons', c.id), c);
    for (const p of INITIAL_PRODUCTS) batch.set(doc(db, 'products', p.id), p);
    for (const pi of INITIAL_PRODUCT_INTERNALS) batch.set(doc(db, 'productInternals', pi.productId), pi);
    for (const s of INITIAL_SUPPLIERS) batch.set(doc(db, 'suppliers', s.id), s);
    for (const bt of INITIAL_BATCHES) batch.set(doc(db, 'batches', bt.id), bt);
    for (const cu of INITIAL_CUSTOMERS) batch.set(doc(db, 'customers', cu.id), cu);
    for (const acc of INITIAL_ACCOUNTS) batch.set(doc(db, 'accounts', acc.id), acc);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/business');
  }
}

export async function loadPublicCatalog() {
  const safeGetList = async <T>(col: string, fallback: T[]): Promise<T[]> => {
    try {
      const snap = await getDocs(query(collection(db, col), limit(100)));
      if (snap.empty) return fallback;
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as object) } as T));
    } catch {
      return fallback;
    }
  };

  const [products, zones, coupons, settingsList] = await Promise.all([
    safeGetList<Product>('products', INITIAL_PRODUCTS),
    safeGetList<DeliveryZone>('deliveryZones', INITIAL_DELIVERY_ZONES),
    safeGetList<Coupon>('coupons', INITIAL_COUPONS),
    safeGetList<BusinessSettings & { id: string }>('settings', [{ id: 'business', ...DEFAULT_SETTINGS }]),
  ]);

  const settings = settingsList.find((s) => s.id === 'business') || DEFAULT_SETTINGS;
  return { products, zones, coupons, settings };
}

export async function loadCustomerOrders(uid: string): Promise<Order[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'orders'), where('customerUid', '==', uid), limit(50))
    );
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as object) } as Order))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'orders');
  }
}

export async function loadAdminErpSnapshot() {
  const fetchCol = async <T>(col: string): Promise<T[]> => {
    try {
      const snap = await getDocs(query(collection(db, col), limit(150)));
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as object) } as T));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, col);
    }
  };

  const [
    orders,
    batches,
    suppliers,
    purchases,
    customers,
    customerLedger,
    creditRequests,
    accounts,
    journalEntries,
    expenses,
    returns,
    messages,
    stockMovements,
    auditLogs,
    productInternals,
    cashMovements,
    cashClosings,
  ] = await Promise.all([
    fetchCol<Order>('orders'),
    fetchCol<Batch>('batches'),
    fetchCol<Supplier>('suppliers'),
    fetchCol<Purchase>('purchases'),
    fetchCol<Customer>('customers'),
    fetchCol<CustomerLedgerEntry>('customerLedger'),
    fetchCol<CreditRequest>('creditRequests'),
    fetchCol<Account>('accounts'),
    fetchCol<JournalEntry>('journalEntries'),
    fetchCol<Expense>('expenses'),
    fetchCol<ReturnRecord>('returns'),
    fetchCol<MessageLog>('messages'),
    fetchCol<StockMovement>('stockMovements'),
    fetchCol<AuditLog>('auditLogs'),
    fetchCol<ProductInternal & { id: string }>('productInternals'),
    fetchCol<CashMovement>('cashMovements').catch(() => [] as CashMovement[]),
    fetchCol<CashClosing>('cashClosings').catch(() => [] as CashClosing[]),
  ]);

  return {
    orders: orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    batches,
    suppliers,
    purchases,
    customers,
    customerLedger,
    creditRequests,
    accounts,
    journalEntries: journalEntries.sort((a, b) => b.date.localeCompare(a.date)),
    expenses,
    returns,
    messages,
    stockMovements: stockMovements.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    auditLogs: auditLogs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    productInternals,
    cashMovements: cashMovements.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    cashClosings: cashClosings.sort((a, b) => b.date.localeCompare(a.date)),
  };
}

export async function createOrderDoc(order: Order): Promise<void> {
  try {
    await setDoc(doc(db, 'orders', order.id), order);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `orders/${order.id}`);
  }
}

export async function saveDocSafe(col: string, id: string, data: Record<string, unknown>): Promise<void> {
  try {
    await setDoc(doc(db, col, id), data, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${col}/${id}`);
  }
}

export async function updateDocSafe(col: string, id: string, data: Record<string, unknown>): Promise<void> {
  try {
    await setDoc(doc(db, col, id), data, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${col}/${id}`);
  }
}

export async function deleteDocSafe(col: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, col, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${col}/${id}`);
  }
}

export async function postBalancedJournal(entry: JournalEntry): Promise<void> {
  const sumDr = Number(entry.lines.reduce((s, l) => s + (Number(l.debit) || 0), 0).toFixed(2));
  const sumCr = Number(entry.lines.reduce((s, l) => s + (Number(l.credit) || 0), 0).toFixed(2));
  if (Math.abs(sumDr - sumCr) > 0.01) {
    throw new Error(`Journal entry must balance. Debit (${sumDr}) != Credit (${sumCr}).`);
  }
  const normalized: JournalEntry = {
    ...entry,
    totalDebit: sumDr,
    totalCredit: sumCr,
    status: 'posted',
  };
  try {
    await setDoc(doc(db, 'journalEntries', normalized.id), normalized);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `journalEntries/${normalized.id}`);
  }
}
