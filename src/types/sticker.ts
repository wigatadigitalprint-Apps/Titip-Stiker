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
  shopId?: 'wigata';
}

export interface NewStickerTransaction {
  type: StickerType;
  kind: TransactionKind;
  qty: number;
  date: string;
  note: string;
  shop: string;
}

export interface ShopStockSummary {
  shopId: 'wigata';
  chromoStock: number;
  chromoMasuk: number;
  chromoKeluar: number;
  chromoLastDate: string;
  chromoLastTime: string;
  vinilStock: number;
  vinilMasuk: number;
  vinilKeluar: number;
  vinilLastDate: string;
  vinilLastTime: string;
  todayDate: string;
  todayChromo: number;
  todayVinil: number;
  weekChromo: number;
  weekVinil: number;
  monthChromo: number;
  monthVinil: number;
  updatedAtIso: string;
}

export interface AllowedEmployee {
  email: string;
  name: string;
  addedBy: string;
  createdAtIso: string;
}

export const OWNER_EMAIL = 'wigatadigitalprint@gmail.com';

export const BLUEPRINT_LIMITS = {
  NOTE_MAX_LENGTH: 200,
  SHOP_MAX_LENGTH: 120,
  EMPLOYEE_NAME_MAX_LENGTH: 80,
  QTY_MIN: 1,
  QTY_MAX: 1_000_000,
  DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  EMAIL_PATTERN: /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/,
} as const;

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMondayOfWeek(refDate: Date): Date {
  const d = new Date(refDate);
  const dayOffset = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dayOffset);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function sanitizeTransactionInput(input: NewStickerTransaction): NewStickerTransaction {
  const safeQty = Math.min(
    BLUEPRINT_LIMITS.QTY_MAX,
    Math.max(BLUEPRINT_LIMITS.QTY_MIN, Math.trunc(Number(input.qty) || 1)),
  );
  const safeDate = BLUEPRINT_LIMITS.DATE_PATTERN.test(input.date)
    ? input.date
    : getTodayIsoDate();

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

export function computeShopStockSummary(transactions: StickerTransaction[]): ShopStockSummary {
  const stats = {
    CHROMO: { stock: 0, masuk: 0, keluar: 0, last: null as StickerTransaction | null },
    VINIL: { stock: 0, masuk: 0, keluar: 0, last: null as StickerTransaction | null },
  };

  const chronological = [...transactions].sort((a, b) =>
    `${a.date} ${a.created_at}`.localeCompare(`${b.date} ${b.created_at}`),
  );

  for (const tx of chronological) {
    if (tx.kind === 'MASUK') {
      stats[tx.type].masuk += tx.qty;
      stats[tx.type].stock += tx.qty;
    } else {
      stats[tx.type].keluar += tx.qty;
      stats[tx.type].stock -= tx.qty;
      stats[tx.type].last = tx;
    }
  }

  const now = new Date();
  const todayIso = getTodayIsoDate();
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const weekStart = getMondayOfWeek(now);

  const sumFor = (type: StickerType, minDate: Date | null, currentMonthOnly: boolean) =>
    transactions
      .filter((tx) => {
        if (tx.type !== type || tx.kind !== 'KELUAR') return false;
        const d = new Date(`${tx.date}T12:00:00`);
        if (minDate && d < minDate) return false;
        if (
          currentMonthOnly &&
          (d.getMonth() !== now.getMonth() || d.getFullYear() !== now.getFullYear())
        ) {
          return false;
        }
        return true;
      })
      .reduce((acc, tx) => acc + tx.qty, 0);

  const formatTime = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  };

  return {
    shopId: 'wigata',
    chromoStock: stats.CHROMO.stock,
    chromoMasuk: stats.CHROMO.masuk,
    chromoKeluar: stats.CHROMO.keluar,
    chromoLastDate: stats.CHROMO.last?.date || '',
    chromoLastTime: formatTime(stats.CHROMO.last?.created_at),
    vinilStock: stats.VINIL.stock,
    vinilMasuk: stats.VINIL.masuk,
    vinilKeluar: stats.VINIL.keluar,
    vinilLastDate: stats.VINIL.last?.date || '',
    vinilLastTime: formatTime(stats.VINIL.last?.created_at),
    todayDate: todayIso,
    todayChromo: sumFor('CHROMO', todayStart, false),
    todayVinil: sumFor('VINIL', todayStart, false),
    weekChromo: sumFor('CHROMO', weekStart, false),
    weekVinil: sumFor('VINIL', weekStart, false),
    monthChromo: sumFor('CHROMO', null, true),
    monthVinil: sumFor('VINIL', null, true),
    updatedAtIso: new Date().toISOString(),
  };
}
