import {
  collection,
  deleteDoc,
  doc,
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
  generateValidDocId,
  sanitizeTransactionInput,
  type NewStickerTransaction,
  type StickerTransaction,
} from '../types/sticker';

const LOCAL_STORAGE_KEY = 'wigata_sticker_transactions_v1';
const COLLECTION_PATH = 'stickerTransactions';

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

export function subscribeCloudTransactions(
  uid: string,
  onData: (items: StickerTransaction[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const q = query(
    collection(db, COLLECTION_PATH),
    where('ownerId', '==', uid),
    limit(500),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const records: StickerTransaction[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const createdAtVal = data.createdAt;
        let createdIso = new Date().toISOString();
        if (createdAtVal instanceof Timestamp) {
          createdIso = createdAtVal.toDate().toISOString();
        } else if (typeof createdAtVal === 'string') {
          createdIso = createdAtVal;
        }
        return {
          id: docSnap.id,
          type: data.type === 'VINIL' ? 'VINIL' : 'CHROMO',
          kind: data.kind === 'MASUK' ? 'MASUK' : 'KELUAR',
          qty: typeof data.qty === 'number' ? data.qty : Number(data.qty) || 1,
          date: typeof data.date === 'string' ? data.date : new Date().toISOString().slice(0, 10),
          note: typeof data.note === 'string' ? data.note : '',
          shop: typeof data.shop === 'string' ? data.shop : '',
          created_at: createdIso,
          ownerId: typeof data.ownerId === 'string' ? data.ownerId : uid,
        };
      });
      onData(records);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTION_PATH);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createCloudTransaction(
  uid: string,
  input: NewStickerTransaction,
): Promise<string> {
  const clean = sanitizeTransactionInput(input);
  const docId = generateValidDocId('tx');
  const docRef = doc(db, COLLECTION_PATH, docId);

  try {
    await setDoc(docRef, {
      ownerId: uid,
      type: clean.type,
      kind: clean.kind,
      qty: clean.qty,
      date: clean.date,
      note: clean.note,
      shop: clean.shop,
      createdAt: serverTimestamp(),
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COLLECTION_PATH}/${docId}`);
  }
}

export async function deleteCloudTransaction(id: string): Promise<void> {
  const docRef = doc(db, COLLECTION_PATH, id);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLLECTION_PATH}/${id}`);
  }
}

export async function clearCloudTransactions(ids: string[]): Promise<void> {
  try {
    const chunkSize = 400;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const id of ids.slice(i, i + chunkSize)) {
        batch.delete(doc(db, COLLECTION_PATH, id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, COLLECTION_PATH);
  }
}
