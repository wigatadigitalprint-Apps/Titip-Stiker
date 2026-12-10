/**
 * Security Rules Verification Spec for StickerTransaction
 * Maps the 12 "Dirty Dozen" adversarial payloads defined in security_spec.md
 * against the Firestore rules in firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'create' | 'get' | 'list' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing (ownerId mismatch)',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      ownerId: 'victim_uid',
      type: 'CHROMO',
      kind: 'MASUK',
      qty: 10,
      date: '2026-12-10',
      note: '',
      shop: 'Percetakan A',
      createdAt: 'SERVER_TIMESTAMP',
    },
  },
  {
    id: 2,
    name: 'Unverified Email Spoofing',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      authToken: { email_verified: false },
      ownerId: 'attacker_uid',
      type: 'CHROMO',
      kind: 'MASUK',
      qty: 10,
      date: '2026-12-10',
      note: '',
      shop: '',
      createdAt: 'SERVER_TIMESTAMP',
    },
  },
  {
    id: 3,
    name: 'Shadow Field Injection',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      ownerId: 'attacker_uid',
      type: 'VINIL',
      kind: 'KELUAR',
      qty: 1,
      date: '2026-12-10',
      note: 'Order',
      shop: '',
      createdAt: 'SERVER_TIMESTAMP',
      isAdmin: true,
    },
  },
  {
    id: 4,
    name: 'Missing Required Field (shop omitted)',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      ownerId: 'attacker_uid',
      type: 'CHROMO',
      kind: 'KELUAR',
      qty: 1,
      date: '2026-12-10',
      note: '',
      createdAt: 'SERVER_TIMESTAMP',
    },
  },
  {
    id: 5,
    name: 'Invalid Sticker Type Enum',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      ownerId: 'attacker_uid',
      type: 'HVS',
      kind: 'MASUK',
      qty: 5,
      date: '2026-12-10',
      note: '',
      shop: '',
      createdAt: 'SERVER_TIMESTAMP',
    },
  },
  {
    id: 6,
    name: 'Invalid Direction Enum',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      ownerId: 'attacker_uid',
      type: 'CHROMO',
      kind: 'ADJUST',
      qty: 5,
      date: '2026-12-10',
      note: '',
      shop: '',
      createdAt: 'SERVER_TIMESTAMP',
    },
  },
  {
    id: 7,
    name: 'Zero/Negative/Float Quantity',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      ownerId: 'attacker_uid',
      type: 'CHROMO',
      kind: 'MASUK',
      qty: 0,
      date: '2026-12-10',
      note: '',
      shop: '',
      createdAt: 'SERVER_TIMESTAMP',
    },
  },
  {
    id: 8,
    name: 'Malformed Date String',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      ownerId: 'attacker_uid',
      type: 'VINIL',
      kind: 'KELUAR',
      qty: 2,
      date: '10-12-2026',
      note: '',
      shop: '',
      createdAt: 'SERVER_TIMESTAMP',
    },
  },
  {
    id: 9,
    name: 'Oversized Note String (>200 chars)',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      ownerId: 'attacker_uid',
      type: 'VINIL',
      kind: 'KELUAR',
      qty: 2,
      date: '2026-12-10',
      note: 'x'.repeat(201),
      shop: '',
      createdAt: 'SERVER_TIMESTAMP',
    },
  },
  {
    id: 10,
    name: 'Client-Forged Timestamp',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      ownerId: 'attacker_uid',
      type: 'CHROMO',
      kind: 'MASUK',
      qty: 10,
      date: '2026-12-10',
      note: '',
      shop: '',
      createdAt: '2026-01-01T00:00:00Z',
    },
  },
  {
    id: 11,
    name: 'ID Poisoning (invalid document ID)',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      documentId: 'bad$id!with.invalid@chars',
    },
  },
  {
    id: 12,
    name: 'Cross-User List / Immutable Update Attempt',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: {
      qty: 999,
    },
  },
];
