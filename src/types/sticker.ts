export type StickerType = 'CHROMO' | 'VINIL';
export type TransactionKind = 'MASUK' | 'KELUAR';

export interface StickerTransaction {
  id: string;
  type: StickerType;
  kind: TransactionKind;
  qty: number;
  date: string; // YYYY-MM-DD
  note: string;
  shop: string;
  created_at: string; // ISO string
  ownerId?: string;
}

export interface NewStickerTransaction {
  type: StickerType;
  kind: TransactionKind;
  qty: number;
  date: string;
  note: string;
  shop: string;
}

export const BLUEPRINT_LIMITS = {
  NOTE_MAX_LENGTH: 200,
  SHOP_MAX_LENGTH: 120,
  QTY_MIN: 1,
  QTY_MAX: 1_000_000,
  DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
} as const;

export function sanitizeTransactionInput(input: NewStickerTransaction): NewStickerTransaction {
  const safeQty = Math.min(
    BLUEPRINT_LIMITS.QTY_MAX,
    Math.max(BLUEPRINT_LIMITS.QTY_MIN, Math.trunc(Number(input.qty) || 1)),
  );
  const safeDate = BLUEPRINT_LIMITS.DATE_PATTERN.test(input.date)
    ? input.date
    : new Date().toISOString().slice(0, 10);

  return {
    type: input.type === 'VINIL' ? 'VINIL' : 'CHROMO',
    kind: input.kind === 'MASUK' ? 'MASUK' : 'KELUAR',
    qty: safeQty,
    date: safeDate,
    note: (input.note || '').trim().slice(0, BLUEPRINT_LIMITS.NOTE_MAX_LENGTH),
    shop: (input.shop || '').trim().slice(0, BLUEPRINT_LIMITS.SHOP_MAX_LENGTH),
  };
}

export function generateValidDocId(prefix = 'tx'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'tx';
  const rand = Math.random().toString(36).slice(2, 10);
  return `${cleanPrefix}_${Date.now()}_${rand}`.slice(0, 128);
}
