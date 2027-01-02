import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createLocalCache() {
  try {
    if (typeof window !== 'undefined' && 'indexedDB' in window) {
      return persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      });
    }
  } catch {
    // Fall back to in-memory cache if IndexedDB is blocked in a restricted iframe/browser context
  }
  return memoryLocalCache();
}

export const db = initializeFirestore(
  app,
  {
    experimentalForceLongPolling: true,
    experimentalLongPollingOptions: {
      timeoutSeconds: 20,
    },
    localCache: createLocalCache(),
  },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const OWNER_EMAIL = 'rasidulhasanifty@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  const probe = () => getDocFromServer(doc(db, 'test', 'connection'));
  try {
    await probe();
  } catch (error) {
    const isOfflineErr =
      error instanceof Error && error.message.toLowerCase().includes('the client is offline');
    if (!isOfflineErr) {
      // Any server-side response (e.g. permission-denied) confirms Firestore is reachable
      return;
    }
    // Wait briefly and retry once to avoid false alarms from transient proxy/reload latency
    await new Promise((resolve) => setTimeout(resolve, 2500));
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }
    try {
      await probe();
    } catch (retryError) {
      if (
        retryError instanceof Error &&
        retryError.message.toLowerCase().includes('the client is offline')
      ) {
        console.warn('Firestore backend temporarily unreachable; operating from local cache until connection resumes.');
      }
    }
  }
}

void testConnection();
