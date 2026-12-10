import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  BLUEPRINT_LIMITS,
  computeShopStockSummary,
  generateValidDocId,
  OWNER_EMAIL,
  sanitizeTransactionInput,
  type AllowedEmployee,
  type NewStickerTransaction,
  type ShopStockSummary,
  type StickerTransaction,
} from '../types/sticker';

const LOCAL_STORAGE_KEY = 'wigata_sticker_transactions_v1';
const LIVE_STOCK_CACHE_KEY = 'wigata_live_stock_cache_v1';
const TRANSACTIONS_COLLECTION = 'stickerTransactions';
const SHOP_STOCK_COLLECTION = 'shopStock';
const SHOP_STOCK_DOC_ID = 'wigata';
const ALLOWED_EMPLOYEES_COLLECTION = 'allowedEmployees';

export function readLocalTransactions(): StickerTransaction[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StickerTransaction =>
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        (item.type === 'CHROMO' || item.type === 'VINIL') &&
        (item.kind === 'MASUK' || item.kind === 'KELUAR') &&
        typeof item.qty === 'number' &&
        typeof item.date === 'string',
    );
  } catch {
    return [];
  }
}

export function writeLocalTransactions(items: StickerTransaction[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota failures
  }
}

export function createLocalTransaction(input: NewStickerTransaction): StickerTransaction {
  const clean = sanitizeTransactionInput(input);
  const record: StickerTransaction = {
    id: generateValidDocId('local'),
    ...clean,
    created_at: new Date().toISOString(),
  };
  const current = readLocalTransactions();
  writeLocalTransactions([record, ...current]);
  return record;
}

export function deleteLocalTransaction(id: string): StickerTransaction[] {
  const next = readLocalTransactions().filter((tx) => tx.id !== id);
  writeLocalTransactions(next);
  return next;
}

export function clearLocalTransactions(): void {
  writeLocalTransactions([]);
}

export function readCachedLiveStock(): ShopStockSummary | null {
  try {
    const raw = localStorage.getItem(LIVE_STOCK_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ShopStockSummary;
    if (parsed && parsed.shopId === 'wigata') return parsed;
    return null;
  } catch {
    return null;
  }
}

function writeCachedLiveStock(summary: ShopStockSummary): void {
  try {
    localStorage.setItem(LIVE_STOCK_CACHE_KEY, JSON.stringify(summary));
  } catch {
    // ignore
  }
}

function parseTimestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') {
    return val;
  }
  return new Date().toISOString();
}

export function subscribeLiveShopStock(
  onData: (summary: ShopStockSummary | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const docRef = doc(db, SHOP_STOCK_COLLECTION, SHOP_STOCK_DOC_ID);
  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      const summary: ShopStockSummary = {
        shopId: 'wigata',
        chromoStock: Number(d.chromoStock) || 0,
        chromoMasuk: Number(d.chromoMasuk) || 0,
        chromoKeluar: Number(d.chromoKeluar) || 0,
        chromoLastDate: typeof d.chromoLastDate === 'string' ? d.chromoLastDate : '',
        chromoLastTime: typeof d.chromoLastTime === 'string' ? d.chromoLastTime : '',
        vinilStock: Number(d.vinilStock) || 0,
        vinilMasuk: Number(d.vinilMasuk) || 0,
        vinilKeluar: Number(d.vinilKeluar) || 0,
        vinilLastDate: typeof d.vinilLastDate === 'string' ? d.vinilLastDate : '',
        vinilLastTime: typeof d.vinilLastTime === 'string' ? d.vinilLastTime : '',
        todayDate: typeof d.todayDate === 'string' ? d.todayDate : '',
        todayChromo: Number(d.todayChromo) || 0,
        todayVinil: Number(d.todayVinil) || 0,
        weekChromo: Number(d.weekChromo) || 0,
        weekVinil: Number(d.weekVinil) || 0,
        monthChromo: Number(d.monthChromo) || 0,
        monthVinil: Number(d.monthVinil) || 0,
        updatedAtIso: parseTimestampToIso(d.updatedAt),
      };
      writeCachedLiveStock(summary);
      onData(summary);
    },
    (error) => {
      try {
        handleFirestoreError(
          error,
          OperationType.GET,
          `${SHOP_STOCK_COLLECTION}/${SHOP_STOCK_DOC_ID}`,
        );
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function publishLiveShopStock(transactions: StickerTransaction[]): Promise<void> {
  const summary = computeShopStockSummary(transactions);
  const docRef = doc(db, SHOP_STOCK_COLLECTION, SHOP_STOCK_DOC_ID);
  try {
    await setDoc(docRef, {
      shopId: 'wigata',
      chromoStock: Math.trunc(summary.chromoStock),
      chromoMasuk: Math.max(0, Math.trunc(summary.chromoMasuk)),
      chromoKeluar: Math.max(0, Math.trunc(summary.chromoKeluar)),
      chromoLastDate: summary.chromoLastDate.slice(0, 20),
      chromoLastTime: summary.chromoLastTime.slice(0, 20),
      vinilStock: Math.trunc(summary.vinilStock),
      vinilMasuk: Math.max(0, Math.trunc(summary.vinilMasuk)),
      vinilKeluar: Math.max(0, Math.trunc(summary.vinilKeluar)),
      vinilLastDate: summary.vinilLastDate.slice(0, 20),
      vinilLastTime: summary.vinilLastTime.slice(0, 20),
      todayDate: summary.todayDate,
      todayChromo: Math.max(0, Math.trunc(summary.todayChromo)),
      todayVinil: Math.max(0, Math.trunc(summary.todayVinil)),
      weekChromo: Math.max(0, Math.trunc(summary.weekChromo)),
      weekVinil: Math.max(0, Math.trunc(summary.weekVinil)),
      monthChromo: Math.max(0, Math.trunc(summary.monthChromo)),
      monthVinil: Math.max(0, Math.trunc(summary.monthVinil)),
      updatedAt: serverTimestamp(),
    });
    writeCachedLiveStock(summary);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `${SHOP_STOCK_COLLECTION}/${SHOP_STOCK_DOC_ID}`,
    );
  }
}

export async function checkEmployeeRole(
  email: string | null | undefined,
): Promise<'owner' | 'employee' | 'viewer'> {
  if (!email) return 'viewer';
  const normalized = email.trim().toLowerCase();
  if (normalized === OWNER_EMAIL) return 'owner';
  if (!BLUEPRINT_LIMITS.EMAIL_PATTERN.test(normalized)) return 'viewer';

  try {
    const snap = await getDoc(doc(db, ALLOWED_EMPLOYEES_COLLECTION, normalized));
    return snap.exists() ? 'employee' : 'viewer';
  } catch {
    return 'viewer';
  }
}

function mapDocToTransaction(
  id: string,
  data: Record<string, unknown>,
  fallbackOwnerId: string,
): StickerTransaction {
  return {
    id,
    type: data.type === 'VINIL' ? 'VINIL' : 'CHROMO',
    kind: data.kind === 'MASUK' ? 'MASUK' : 'KELUAR',
    qty: typeof data.qty === 'number' ? data.qty : Number(data.qty) || 1,
    date: typeof data.date === 'string' ? data.date : new Date().toISOString().slice(0, 10),
    note: typeof data.note === 'string' ? data.note : '',
    shop: typeof data.shop === 'string' ? data.shop : '',
    created_at: parseTimestampToIso(data.createdAt),
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : fallbackOwnerId,
    shopId: data.shopId === 'wigata' ? 'wigata' : undefined,
  };
}

export function subscribeTeamTransactions(
  uid: string,
  role: 'owner' | 'employee' | 'viewer',
  onData: (items: StickerTransaction[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const isTeam = role === 'owner' || role === 'employee';
  const unsubscribes: Unsubscribe[] = [];

  let shopDocs: StickerTransaction[] = [];
  let ownerDocs: StickerTransaction[] = [];

  const emitMerged = () => {
    const mergedMap = new Map<string, StickerTransaction>();
    for (const item of ownerDocs) mergedMap.set(item.id, item);
    for (const item of shopDocs) mergedMap.set(item.id, item);
    onData(Array.from(mergedMap.values()));
  };

  // Query own transactions
  const ownQuery = query(
    collection(db, TRANSACTIONS_COLLECTION),
    where('ownerId', '==', uid),
    limit(500),
  );
  unsubscribes.push(
    onSnapshot(
      ownQuery,
      (snapshot) => {
        ownerDocs = snapshot.docs.map((docSnap) =>
          mapDocToTransaction(docSnap.id, docSnap.data(), uid),
        );
        emitMerged();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, TRANSACTIONS_COLLECTION);
        } catch (wrapped) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      },
    ),
  );

  // If Owner or Approved Employee, also subscribe to shared Wigata team transactions
  if (isTeam) {
    const teamQuery = query(
      collection(db, TRANSACTIONS_COLLECTION),
      where('shopId', '==', 'wigata'),
      limit(500),
    );
    unsubscribes.push(
      onSnapshot(
        teamQuery,
        (snapshot) => {
          shopDocs = snapshot.docs.map((docSnap) =>
            mapDocToTransaction(docSnap.id, docSnap.data(), uid),
          );
          emitMerged();
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, TRANSACTIONS_COLLECTION);
          } catch (wrapped) {
            onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        },
      ),
    );
  }

  return () => {
    for (const unsub of unsubscribes) unsub();
  };
}

export async function createCloudTransaction(
  uid: string,
  input: NewStickerTransaction,
  isWigataTeam: boolean,
): Promise<string> {
  const clean = sanitizeTransactionInput(input);
  const docId = generateValidDocId('tx');
  const docRef = doc(db, TRANSACTIONS_COLLECTION, docId);

  const payload: Record<string, unknown> = {
    ownerId: uid,
    type: clean.type,
    kind: clean.kind,
    qty: clean.qty,
    date: clean.date,
    note: clean.note,
    shop: clean.shop,
    createdAt: serverTimestamp(),
  };

  if (isWigataTeam) {
    payload.shopId = 'wigata';
  }

  try {
    await setDoc(docRef, payload);
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${TRANSACTIONS_COLLECTION}/${docId}`);
  }
}

export async function deleteCloudTransaction(id: string): Promise<void> {
  const docRef = doc(db, TRANSACTIONS_COLLECTION, id);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${TRANSACTIONS_COLLECTION}/${id}`);
  }
}

export async function clearCloudTransactions(ids: string[]): Promise<void> {
  try {
    const chunkSize = 400;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const id of ids.slice(i, i + chunkSize)) {
        batch.delete(doc(db, TRANSACTIONS_COLLECTION, id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, TRANSACTIONS_COLLECTION);
  }
}

export function subscribeAllowedEmployees(
  ownerUid: string,
  onData: (employees: AllowedEmployee[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const q = query(
    collection(db, ALLOWED_EMPLOYEES_COLLECTION),
    where('addedBy', '==', ownerUid),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: AllowedEmployee[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          email: typeof d.email === 'string' ? d.email : docSnap.id,
          name: typeof d.name === 'string' ? d.name : 'Karyawan',
          addedBy: typeof d.addedBy === 'string' ? d.addedBy : ownerUid,
          createdAtIso: parseTimestampToIso(d.createdAt),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, ALLOWED_EMPLOYEES_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function addAllowedEmployee(
  ownerUid: string,
  rawEmail: string,
  rawName: string,
): Promise<void> {
  const email = rawEmail.trim().toLowerCase();
  if (!BLUEPRINT_LIMITS.EMAIL_PATTERN.test(email) || email.length > 128) {
    throw new Error('Format email Google tidak valid.');
  }
  const name = rawName.trim().slice(0, BLUEPRINT_LIMITS.EMPLOYEE_NAME_MAX_LENGTH) || 'Karyawan';

  try {
    await setDoc(doc(db, ALLOWED_EMPLOYEES_COLLECTION, email), {
      email,
      name,
      addedBy: ownerUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `${ALLOWED_EMPLOYEES_COLLECTION}/${email}`,
    );
  }
}

export async function removeAllowedEmployee(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  try {
    await deleteDoc(doc(db, ALLOWED_EMPLOYEES_COLLECTION, normalized));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `${ALLOWED_EMPLOYEES_COLLECTION}/${normalized}`,
    );
  }
}
