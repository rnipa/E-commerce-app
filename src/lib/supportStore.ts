import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  SupportMessage,
  SupportSenderType,
  SupportThread,
  SupportThreadStatus,
} from './types';

export function supportThreadIdForUid(uid: string): string {
  const safe = uid.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 110);
  return `t_${safe}`;
}

export function subscribeCustomerThread(
  threadId: string,
  onData: (thread: SupportThread | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'supportThreads', threadId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({ id: snap.id, ...(snap.data() as Omit<SupportThread, 'id'>) });
    },
    (err) => {
      onError?.(err);
    }
  );
}

export function subscribeSupportMessages(
  threadId: string,
  onData: (messages: SupportMessage[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'supportThreads', threadId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map(
        (d) => ({ id: d.id, ...(d.data() as Omit<SupportMessage, 'id'>) })
      );
      onData(rows);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export function subscribeAllSupportThreads(
  onData: (threads: SupportThread[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'supportThreads'),
    orderBy('updatedAt', 'desc'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map(
        (d) => ({ id: d.id, ...(d.data() as Omit<SupportThread, 'id'>) })
      );
      onData(rows);
    },
    (err) => {
      onError?.(err);
    }
  );
}

function clamp(str: string, max: number): string {
  const clean = str.trim();
  return clean.length > max ? clean.slice(0, max) : clean;
}

export async function ensureCustomerSupportThread(params: {
  threadId: string;
  customerUid: string;
  customerName: string;
  customerPhone?: string;
  authMethod?: 'google' | 'phone' | 'email' | 'guest';
  initialStatus?: 'bot' | 'waiting_agent';
  initialMessage?: string;
  initialSender?: 'customer' | 'bot';
}): Promise<SupportThread> {
  const ref = doc(db, 'supportThreads', params.threadId);
  const now = new Date().toISOString();
  const existing = await getDoc(ref);
  if (existing.exists()) {
    const data = existing.data() as Omit<SupportThread, 'id'>;
    return { id: existing.id, ...data };
  }

  const thread: Omit<SupportThread, 'id'> = {
    customerUid: params.customerUid,
    customerName: clamp(params.customerName || 'Customer', 120),
    ...(params.customerPhone ? { customerPhone: clamp(params.customerPhone, 40) } : {}),
    ...(params.authMethod ? { authMethod: params.authMethod } : {}),
    status: params.initialStatus || 'bot',
    lastMessage: clamp(params.initialMessage || 'Started support chat', 400),
    lastSender: params.initialSender || 'customer',
    unreadByAdmin: 0,
    unreadByCustomer: 0,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(ref, thread);
    return { id: params.threadId, ...thread };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `supportThreads/${params.threadId}`);
  }
}

export async function sendSupportMessage(params: {
  threadId: string;
  sender: SupportSenderType;
  senderName: string;
  text: string;
  nextStatus?: SupportThreadStatus;
  customerName?: string;
  customerPhone?: string;
  authMethod?: 'google' | 'phone' | 'email' | 'guest';
  incrementAdminUnread?: boolean;
  incrementCustomerUnread?: boolean;
}): Promise<void> {
  const cleanText = clamp(params.text, 1200);
  if (!cleanText) return;
  const now = new Date().toISOString();
  const msgId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const msgRef = doc(db, 'supportThreads', params.threadId, 'messages', msgId);
  const threadRef = doc(db, 'supportThreads', params.threadId);

  const msgPayload: Omit<SupportMessage, 'id'> = {
    sender: params.sender,
    senderName: clamp(params.senderName || params.sender, 120),
    text: cleanText,
    createdAt: now,
  };

  const patch: Record<string, unknown> = {
    lastMessage: clamp(cleanText, 400),
    lastSender: params.sender,
    updatedAt: now,
  };
  if (params.nextStatus) patch.status = params.nextStatus;
  if (params.customerName) patch.customerName = clamp(params.customerName, 120);
  if (params.customerPhone !== undefined && params.customerPhone.trim()) {
    patch.customerPhone = clamp(params.customerPhone, 40);
  }
  if (params.authMethod) patch.authMethod = params.authMethod;
  if (params.incrementAdminUnread) patch.unreadByAdmin = increment(1);
  if (params.incrementCustomerUnread) patch.unreadByCustomer = increment(1);

  try {
    const batch = writeBatch(db);
    batch.set(msgRef, msgPayload);
    batch.update(threadRef, patch);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `supportThreads/${params.threadId}/messages/${msgId}`);
  }
}

export async function markSupportThreadRead(
  threadId: string,
  reader: 'admin' | 'customer'
): Promise<void> {
  const ref = doc(db, 'supportThreads', threadId);
  try {
    await updateDoc(ref, {
      ...(reader === 'admin' ? { unreadByAdmin: 0 } : { unreadByCustomer: 0 }),
    });
  } catch {
    // Non-fatal UI polish read marker
  }
}

export async function updateSupportThreadStatus(
  threadId: string,
  status: SupportThreadStatus
): Promise<void> {
  const ref = doc(db, 'supportThreads', threadId);
  try {
    await updateDoc(ref, {
      status,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `supportThreads/${threadId}`);
  }
}

export async function deleteSupportThread(threadId: string): Promise<void> {
  try {
    const msgsSnap = await getDocs(
      query(collection(db, 'supportThreads', threadId, 'messages'), limit(200))
    );
    const batch = writeBatch(db);
    for (const d of msgsSnap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(db, 'supportThreads', threadId));
    await batch.commit();
  } catch {
    try {
      await deleteDoc(doc(db, 'supportThreads', threadId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `supportThreads/${threadId}`);
    }
  }
}
