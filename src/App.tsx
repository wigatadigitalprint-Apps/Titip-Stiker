import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  Eraser,
  LogIn,
  LogOut,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  Radio,
  Share2,
  ShieldCheck,
  Store,
  Trash2,
  TrendingDown,
  TrendingUp,
  UploadCloud,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { auth, firebaseProjectId, googleProvider } from './lib/firebase';
import {
  addAllowedEmployee,
  checkEmployeeRole,
  clearCloudTransactions,
  clearLocalTransactions,
  createCloudTransaction,
  createLocalTransaction,
  deleteCloudTransaction,
  deleteLocalTransaction,
  publishLiveShopStock,
  readCachedLiveStock,
  readLocalTransactions,
  removeAllowedEmployee,
  subscribeAllowedEmployees,
  subscribeLiveShopStock,
  subscribeTeamTransactions,
} from './services/stickerStorage';
import {
  BLUEPRINT_LIMITS,
  computeShopStockSummary,
  getTodayIsoDate,
  type AllowedEmployee,
  type NewStickerTransaction,
  type ShopStockSummary,
  type StickerTransaction,
  type StickerType,
} from './types/sticker';

type UsageTarget = StickerType | 'KEDUANYA';
type FilterType = 'SEMUA' | StickerType;
type FilterKind = 'SEMUA' | 'MASUK' | 'KELUAR';
type UserRole = 'owner' | 'employee' | 'viewer';

interface SaveStatus {
  saved: number;
  remaining: number;
  error: string | null;
  reloadError: string | null;
}

const formatDateId = (dateStr: string) => {
  if (!dateStr) return '';
  const parsed = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

const formatTimeId = (isoStr: string) => {
  if (!isoStr) return '';
  const parsed = new Date(isoStr);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
};

function summariesDiffer(a: ShopStockSummary, b: ShopStockSummary | null): boolean {
  if (!b) return true;
  return (
    a.chromoStock !== b.chromoStock ||
    a.chromoMasuk !== b.chromoMasuk ||
    a.chromoKeluar !== b.chromoKeluar ||
    a.chromoLastDate !== b.chromoLastDate ||
    a.chromoLastTime !== b.chromoLastTime ||
    a.vinilStock !== b.vinilStock ||
    a.vinilMasuk !== b.vinilMasuk ||
    a.vinilKeluar !== b.vinilKeluar ||
    a.vinilLastDate !== b.vinilLastDate ||
    a.vinilLastTime !== b.vinilLastTime ||
    a.todayDate !== b.todayDate ||
    a.todayChromo !== b.todayChromo ||
    a.todayVinil !== b.todayVinil ||
    a.weekChromo !== b.weekChromo ||
    a.weekVinil !== b.weekVinil ||
    a.monthChromo !== b.monthChromo ||
    a.monthVinil !== b.monthVinil
  );
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole>('viewer');
  const [roleReady, setRoleReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const [domainCopied, setDomainCopied] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  // Realtime live stock board (/shopStock/wigata) visible to all employees without login
  const [liveStock, setLiveStock] = useState<ShopStockSummary | null>(() => readCachedLiveStock());
  const [liveStockLoaded, setLiveStockLoaded] = useState(false);
  const [liveStockError, setLiveStockError] = useState<string | null>(null);

  // Mode toggle when not logged in as team member: view live shop stock vs local offline scratchpad
  const [useLocalDraftMode, setUseLocalDraftMode] = useState(false);

  // Team / local transactions
  const [transactions, setTransactions] = useState<StickerTransaction[]>(() => readLocalTransactions());
  const [transactionsLoaded, setTransactionsLoaded] = useState(false);
  const [localPendingCount, setLocalPendingCount] = useState<number>(
    () => readLocalTransactions().length,
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus | null>(null);

  // Owner employee access management
  const [employees, setEmployees] = useState<AllowedEmployee[]>([]);
  const [newEmpEmail, setNewEmpEmail] = useState('');
  const [newEmpName, setNewEmpName] = useState('');
  const [empBusy, setEmpBusy] = useState(false);
  const [empMessage, setEmpMessage] = useState<{ text: string; isError: boolean } | null>(null);

  // Form: Pemakaian Harian
  const [usageTarget, setUsageTarget] = useState<UsageTarget>('KEDUANYA');
  const [usageQty, setUsageQty] = useState<number>(1);
  const [usageDate, setUsageDate] = useState<string>(getTodayIsoDate);
  const [usageNote, setUsageNote] = useState<string>('');

  // Form: Tambah Titipan
  const [depositType, setDepositType] = useState<StickerType>('CHROMO');
  const [depositQty, setDepositQty] = useState<number>(10);
  const [depositDate, setDepositDate] = useState<string>(getTodayIsoDate);
  const [depositShop, setDepositShop] = useState<string>('');

  // Filters & Modals
  const [filterType, setFilterType] = useState<FilterType>('SEMUA');
  const [filterKind, setFilterKind] = useState<FilterKind>('SEMUA');
  const [deleteTarget, setDeleteTarget] = useState<StickerTransaction | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);

  // Kalkulator Rencana Cetak
  const [planChromo, setPlanChromo] = useState<number>(1);
  const [planVinil, setPlanVinil] = useState<number>(1);
  const [planDays, setPlanDays] = useState<number>(7);

  // Feedback copy
  const [copyMessage, setCopyMessage] = useState<string>('');
  const [linkCopied, setLinkCopied] = useState(false);
  const copyTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isWigataTeam = !!user && (role === 'owner' || role === 'employee');

  // 1. Always subscribe to realtime live shop stock (/shopStock/wigata)
  useEffect(() => {
    const unsubscribe = subscribeLiveShopStock(
      (summary) => {
        setLiveStock(summary);
        setLiveStockLoaded(true);
        setLiveStockError(null);
      },
      (err) => {
        setLiveStockError(err.message);
        setLiveStockLoaded(true);
      },
    );
    return unsubscribe;
  }, []);

  // 2. Track Firebase Auth state & role
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      setRoleReady(false);

      if (!currentUser) {
        setRole('viewer');
        setRoleReady(true);
        return;
      }

      const resolvedRole = await checkEmployeeRole(currentUser.email);
      setRole(resolvedRole);
      setRoleReady(true);
    });
    return unsubscribe;
  }, []);

  // 3. Subscribe to transactions when team member or local mode
  useEffect(() => {
    if (!authReady || !roleReady) return;

    if (!isWigataTeam) {
      const localItems = readLocalTransactions();
      setTransactions(localItems);
      setLocalPendingCount(localItems.length);
      setTransactionsLoaded(true);
      setLoadError(null);
      return;
    }

    setTransactionsLoaded(false);
    setLoadError(null);
    setLocalPendingCount(readLocalTransactions().length);

    const unsubscribe = subscribeTeamTransactions(
      user.uid,
      role,
      (cloudItems) => {
        setTransactions(cloudItems);
        setTransactionsLoaded(true);
        setLoadError(null);
      },
      (err) => {
        setLoadError(err.message);
        setTransactionsLoaded(true);
      },
    );

    return unsubscribe;
  }, [authReady, roleReady, isWigataTeam, user, role]);

  // 4. Subscribe to allowedEmployees list when Owner is logged in
  useEffect(() => {
    if (!user || role !== 'owner') {
      setEmployees([]);
      return;
    }

    const unsubscribe = subscribeAllowedEmployees(
      user.uid,
      (list) => setEmployees(list),
      () => {},
    );
    return unsubscribe;
  }, [user, role]);

  // 5. Auto-publish live stock summary to /shopStock/wigata when team transactions change
  const computedTeamSummary = useMemo(
    () => computeShopStockSummary(transactions),
    [transactions],
  );

  useEffect(() => {
    if (!isWigataTeam || !transactionsLoaded || !liveStockLoaded) return;
    if (summariesDiffer(computedTeamSummary, liveStock)) {
      void publishLiveShopStock(transactions).catch((err) => {
        console.error('Failed to sync live stock board:', err);
      });
    }
  }, [
    isWigataTeam,
    transactionsLoaded,
    liveStockLoaded,
    computedTeamSummary,
    liveStock,
    transactions,
  ]);

  // Determine which stock numbers to display on the main dashboard:
  // - If team member or local draft mode: use computedTeamSummary
  // - Otherwise (Employee live view): use liveStock from Firestore (or zeros if not yet initialized)
  const showInteractiveLedger = isWigataTeam || useLocalDraftMode;
  const activeSummary: ShopStockSummary = useMemo(() => {
    if (showInteractiveLedger) {
      return computedTeamSummary;
    }
    if (liveStock) {
      return liveStock;
    }
    return computeShopStockSummary([]);
  }, [showInteractiveLedger, computedTeamSummary, liveStock]);

  const balanceById = useMemo(() => {
    const map = new Map<string, number>();
    const running: Record<StickerType, number> = { CHROMO: 0, VINIL: 0 };
    const chronological = [...transactions].sort((a, b) =>
      `${a.date} ${a.created_at}`.localeCompare(`${b.date} ${b.created_at}`),
    );

    for (const tx of chronological) {
      running[tx.type] += tx.kind === 'MASUK' ? tx.qty : -tx.qty;
      map.set(tx.id, running[tx.type]);
    }
    return map;
  }, [transactions]);

  const sortedDesc = useMemo(
    () =>
      [...transactions].sort((a, b) =>
        `${b.date} ${b.created_at}`.localeCompare(`${a.date} ${a.created_at}`),
      ),
    [transactions],
  );

  const filteredTransactions = useMemo(
    () =>
      sortedDesc.filter(
        (tx) =>
          (filterType === 'SEMUA' || tx.type === filterType) &&
          (filterKind === 'SEMUA' || tx.kind === filterKind),
      ),
    [sortedDesc, filterType, filterKind],
  );

  const insufficientStock =
    (usageTarget === 'CHROMO' && usageQty > activeSummary.chromoStock) ||
    (usageTarget === 'VINIL' && usageQty > activeSummary.vinilStock) ||
    (usageTarget === 'KEDUANYA' &&
      (usageQty > activeSummary.chromoStock || usageQty > activeSummary.vinilStock));

  async function saveBatch(items: NewStickerTransaction[]): Promise<boolean> {
    setBusy(true);
    setSaveStatus(null);
    setCopyMessage('');

    let saved = 0;
    let error: string | null = null;

    try {
      for (const item of items) {
        if (isWigataTeam && user) {
          await createCloudTransaction(user.uid, item, true);
        } else {
          createLocalTransaction(item);
        }
        saved += 1;
      }

      if (!isWigataTeam) {
        const latest = readLocalTransactions();
        setTransactions(latest);
        setLocalPendingCount(latest.length);
      }
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }

    setSaveStatus({
      saved,
      remaining: items.length - saved,
      error,
      reloadError: null,
    });
    setBusy(false);
    return error === null;
  }

  async function handleGoogleLogin() {
    setAuthBusy(true);
    setAuthError(null);
    setUnauthorizedDomain(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setUseLocalDraftMode(false);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      const message = err instanceof Error ? err.message : 'Gagal masuk dengan akun Google.';
      if (code === 'auth/unauthorized-domain' || message.includes('auth/unauthorized-domain')) {
        const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
        setUnauthorizedDomain(currentHost);
        setAuthError(
          `Domain "${currentHost}" belum masuk daftar Authorized Domains di Firebase Authentication.`,
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Popup login diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.');
      } else if (code === 'auth/popup-closed-by-user') {
        setAuthError('Login dibatalkan sebelum selesai.');
      } else {
        setAuthError(message);
      }
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOut(auth);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Gagal keluar akun.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSyncLocalToCloud() {
    if (!user || !isWigataTeam) return;
    const localItems = readLocalTransactions();
    if (localItems.length === 0) return;

    setBusy(true);
    setSaveStatus(null);
    let saved = 0;
    let error: string | null = null;

    try {
      for (const item of localItems) {
        await createCloudTransaction(
          user.uid,
          {
            type: item.type,
            kind: item.kind,
            qty: item.qty,
            date: item.date,
            note: item.note,
            shop: item.shop,
          },
          true,
        );
        saved += 1;
      }
      clearLocalTransactions();
      setLocalPendingCount(0);
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }

    setSaveStatus({
      saved,
      remaining: localItems.length - saved,
      error,
      reloadError: null,
    });
    setBusy(false);
  }

  async function handleUsageSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!usageDate || usageQty < 1) {
      setSaveStatus({
        saved: 0,
        remaining: 1,
        error: 'Jumlah pemakaian minimal 1.',
        reloadError: null,
      });
      return;
    }

    if (insufficientStock) {
      setSaveStatus({
        saved: 0,
        remaining: 1,
        error: 'Stok tidak cukup, bro. Tambah titipan dulu.',
        reloadError: null,
      });
      return;
    }

    const items: NewStickerTransaction[] =
      usageTarget === 'KEDUANYA'
        ? [
            {
              type: 'CHROMO',
              kind: 'KELUAR',
              qty: usageQty,
              date: usageDate,
              note: usageNote.trim(),
              shop: '',
            },
            {
              type: 'VINIL',
              kind: 'KELUAR',
              qty: usageQty,
              date: usageDate,
              note: usageNote.trim(),
              shop: '',
            },
          ]
        : [
            {
              type: usageTarget,
              kind: 'KELUAR',
              qty: usageQty,
              date: usageDate,
              note: usageNote.trim(),
              shop: '',
            },
          ];

    const ok = await saveBatch(items);
    if (ok) {
      setUsageNote('');
    }
  }

  async function handleDepositSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!depositDate || depositQty < 1) {
      setSaveStatus({
        saved: 0,
        remaining: 1,
        error: 'Jumlah titipan minimal 1.',
        reloadError: null,
      });
      return;
    }

    const ok = await saveBatch([
      {
        type: depositType,
        kind: 'MASUK',
        qty: depositQty,
        date: depositDate,
        note: '',
        shop: depositShop.trim(),
      },
    ]);
    if (ok) {
      setDepositShop('');
    }
  }

  async function handleQuickDaily() {
    if (activeSummary.chromoStock < 1 || activeSummary.vinilStock < 1) {
      setSaveStatus({
        saved: 0,
        remaining: 2,
        error: 'Stok Chromo atau Vinil kurang dari 1. Tambah titipan dulu.',
        reloadError: null,
      });
      return;
    }

    const today = getTodayIsoDate();
    await saveBatch([
      {
        type: 'CHROMO',
        kind: 'KELUAR',
        qty: 1,
        date: today,
        note: 'Pemakaian harian',
        shop: '',
      },
      {
        type: 'VINIL',
        kind: 'KELUAR',
        qty: 1,
        date: today,
        note: 'Pemakaian harian',
        shop: '',
      },
    ]);
  }

  async function handleDeleteOne(id: string) {
    setBusy(true);
    setSaveStatus(null);
    try {
      if (isWigataTeam) {
        await deleteCloudTransaction(id);
      } else {
        const next = deleteLocalTransaction(id);
        setTransactions(next);
        setLocalPendingCount(next.length);
      }
      setDeleteTarget(null);
    } catch (err) {
      setSaveStatus({
        saved: 0,
        remaining: 0,
        error: err instanceof Error ? err.message : String(err),
        reloadError: null,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleResetAll() {
    setBusy(true);
    setShowResetModal(false);
    setSaveStatus(null);
    let error: string | null = null;

    try {
      if (isWigataTeam) {
        await clearCloudTransactions(transactions.map((t) => t.id));
      } else {
        clearLocalTransactions();
        setTransactions([]);
        setLocalPendingCount(0);
      }
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }

    setSaveStatus({
      saved: 0,
      remaining: 0,
      error,
      reloadError: null,
    });
    setBusy(false);
  }

  async function handleAddEmployee(e: React.FormEvent) {
    e.preventDefault();
    if (!user || role !== 'owner') return;
    setEmpBusy(true);
    setEmpMessage(null);
    try {
      await addAllowedEmployee(user.uid, newEmpEmail, newEmpName);
      setNewEmpEmail('');
      setNewEmpName('');
      setEmpMessage({ text: 'Email karyawan berhasil ditambahkan.', isError: false });
    } catch (err) {
      setEmpMessage({
        text: err instanceof Error ? err.message : 'Gagal menambahkan karyawan.',
        isError: true,
      });
    } finally {
      setEmpBusy(false);
    }
  }

  async function handleRemoveEmployee(email: string) {
    setEmpBusy(true);
    setEmpMessage(null);
    try {
      await removeAllowedEmployee(email);
      setEmpMessage({ text: `Akses ${email} dihapus.`, isError: false });
    } catch (err) {
      setEmpMessage({
        text: err instanceof Error ? err.message : 'Gagal menghapus karyawan.',
        isError: true,
      });
    } finally {
      setEmpBusy(false);
    }
  }

  function handleExportCsv() {
    const rows = [
      ['Tanggal', 'Jenis', 'Transaksi', 'Jumlah', 'Sisa Setelah', 'Percetakan', 'Catatan'],
      ...sortedDesc.map((tx) => [
        tx.date,
        tx.type,
        tx.kind === 'MASUK' ? 'Titip Masuk' : 'Pakai',
        String(tx.qty),
        String(balanceById.get(tx.id) ?? ''),
        tx.shop,
        tx.note.replaceAll('\n', ' '),
      ]),
    ];

    const csvContent =
      '\uFEFF' +
      rows
        .map((cols) => cols.map((val) => `"${val.replaceAll('"', '""')}"`).join(','))
        .join('\n');

    const url = URL.createObjectURL(new Blob([csvContent], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `riwayat-stok-stiker-${getTodayIsoDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copyText(text: string): Promise<boolean> {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fallback below
    }
    if (copyTextareaRef.current) {
      copyTextareaRef.current.value = text;
      copyTextareaRef.current.select();
      return document.execCommand('copy');
    }
    return false;
  }

  async function handleCopyWa() {
    const summaryText = `REKAP STOK TITIPAN — WIGATA DIGITAL PRINT
Chromo: sisa ${activeSummary.chromoStock} | masuk ${activeSummary.chromoMasuk} | terpakai ${activeSummary.chromoKeluar}
Vinil: sisa ${activeSummary.vinilStock} | masuk ${activeSummary.vinilMasuk} | terpakai ${activeSummary.vinilKeluar}
Pemakaian hari ini: Chromo ${activeSummary.todayChromo}, Vinil ${activeSummary.todayVinil}`;

    const ok = await copyText(summaryText);
    if (ok) {
      setCopyMessage('Rekap tersalin. Tinggal tempel di WA.');
    }
  }

  async function handleShareEmployeeLink() {
    const url = window.location.origin;
    const ok = await copyText(url);
    if (ok) {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 3000);
    }
  }

  const getProgressPercent = (stock: number, masuk: number) =>
    masuk ? Math.max(0, Math.min(100, (stock / masuk) * 100)) : 0;

  const getStockColorClass = (stock: number) =>
    stock < 5 ? 'text-red-600' : stock < 10 ? 'text-amber-600' : 'text-slate-900';

  const isLoadingScreen = showInteractiveLedger ? !transactionsLoaded : !liveStockLoaded;

  const stockCardsData = [
    {
      type: 'CHROMO' as const,
      isChromo: true,
      stock: activeSummary.chromoStock,
      masuk: activeSummary.chromoMasuk,
      keluar: activeSummary.chromoKeluar,
      lastDate: activeSummary.chromoLastDate,
      lastTime: activeSummary.chromoLastTime,
    },
    {
      type: 'VINIL' as const,
      isChromo: false,
      stock: activeSummary.vinilStock,
      masuk: activeSummary.vinilMasuk,
      keluar: activeSummary.vinilKeluar,
      lastDate: activeSummary.vinilLastDate,
      lastTime: activeSummary.vinilLastTime,
    },
  ];

  return (
    <div className="min-h-screen bg-[#f4f6fb] text-[#172033]">
      {/* Top Bar Contract: Brand wordmark — Nav links — Primary action */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
          <a
            href="#stok"
            className="text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 sm:text-lg"
          >
            Stok Titipan Stiker
          </a>

          <nav
            aria-label="Navigasi utama"
            className="hidden items-center gap-6 text-sm font-semibold text-slate-600 md:flex"
          >
            <a
              href="#stok"
              className="transition-colors hover:text-slate-900 hover:underline whitespace-nowrap shrink-0"
            >
              Stok Realtime
            </a>
            {showInteractiveLedger && (
              <>
                <a
                  href="#input-harian"
                  className="transition-colors hover:text-slate-900 hover:underline whitespace-nowrap shrink-0"
                >
                  Input Harian
                </a>
                <a
                  href="#riwayat"
                  className="transition-colors hover:text-slate-900 hover:underline whitespace-nowrap shrink-0"
                >
                  Riwayat
                </a>
              </>
            )}
            <a
              href="#rencana"
              className="transition-colors hover:text-slate-900 hover:underline whitespace-nowrap shrink-0"
            >
              Rencana Cetak
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-20 pt-5 sm:px-6">
        {/* Shop Identity, Realtime Status & Auth Bar */}
        <section className="mb-5 flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <p className="text-xs font-extrabold tracking-wider text-blue-700">
                WIGATA DIGITAL PRINT
              </p>
              {!useLocalDraftMode && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                    <Radio size={13} />
                    <span>
                      Stok Realtime
                      {liveStock?.updatedAtIso ? ` (${formatTimeId(liveStock.updatedAtIso)})` : ''}
                    </span>
                  </span>
                </>
              )}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1">
                <MapPin size={13} className="text-slate-400" />
                Jl. Pekaja Sokaraja
              </span>
              <span aria-hidden="true">·</span>
              <a
                href="https://wa.me/6282323403108"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline"
              >
                <MessageCircle size={13} />
                WA 082323403108
              </a>
              {user && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-blue-700">
                    <Cloud size={13} />
                    {role === 'owner'
                      ? `Admin (${user.email})`
                      : role === 'employee'
                        ? `Karyawan (${user.email})`
                        : `Tamu (${user.email})`}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleShareEmployeeLink}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Share2 size={14} />
              <span>{linkCopied ? 'Link Tersalin!' : 'Salin Link Cek Stok'}</span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                disabled={authBusy}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <LogOut size={14} />
                <span>Keluar</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={authBusy}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <LogIn size={14} />
                <span>{authBusy ? 'Menghubungkan…' : 'Login Admin / Karyawan'}</span>
              </button>
            )}
          </div>
        </section>

        {authError && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900">
            <div className="font-bold">Gagal autentikasi Google: {authError}</div>
            {unauthorizedDomain && (
              <div className="mt-2.5 space-y-2 rounded-lg border border-red-200 bg-white/90 p-3 text-xs text-slate-700">
                <p>
                  Domain yang dibuka sekarang:{' '}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-slate-900">
                    {unauthorizedDomain}
                  </code>
                </p>
                <ol className="list-decimal space-y-1 pl-4">
                  <li>
                    Buka{' '}
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/settings`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-blue-700 underline hover:text-blue-900"
                    >
                      Firebase Console &rarr; Authentication &rarr; Settings &rarr; Authorized domains
                    </a>
                    .
                  </li>
                  <li>
                    Klik <strong>Add domain</strong>, lalu tempel domain di atas dan simpan.
                  </li>
                  <li>Kembali ke halaman ini lalu klik <strong>Login Admin / Karyawan</strong> lagi.</li>
                </ol>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyText(unauthorizedDomain);
                    if (ok) {
                      setDomainCopied(true);
                      setTimeout(() => setDomainCopied(false), 2500);
                    }
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
                >
                  <Copy size={13} />
                  <span>{domainCopied ? 'Domain Tersalin!' : 'Salin Domain Ini'}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Notice if logged-in Google user is not owner or approved employee */}
        {user && roleReady && role === 'viewer' && (
          <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            Akun <strong>{user.email}</strong> belum terdaftar sebagai karyawan yang bisa menginput
            pemakaian. Anda tetap bisa memantau jumlah stok Wigata secara realtime di bawah, atau
            minta admin (<strong>wigatadigitalprint@gmail.com</strong>) menambahkan email Anda.
          </div>
        )}

        {/* Notice if live stock board has not yet been initialized by Owner */}
        {!showInteractiveLedger && liveStockLoaded && !liveStock && !liveStockError && (
          <div className="mb-5 flex flex-col justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-4 sm:flex-row sm:items-center">
            <div className="text-sm text-slate-800">
              Papan stok realtime Wigata belum diaktifkan oleh Admin. Silakan login menggunakan akun
              admin <strong>wigatadigitalprint@gmail.com</strong> agar stok otomatis tampil
              realtime di HP seluruh karyawan.
            </div>
            <button
              type="button"
              onClick={() => setUseLocalDraftMode(true)}
              className="min-h-[40px] rounded-xl border border-blue-300 bg-white px-3.5 py-2 text-xs font-bold text-blue-800 hover:bg-blue-100 whitespace-nowrap shrink-0"
            >
              Coba Mode Lokal
            </button>
          </div>
        )}

        {useLocalDraftMode && !isWigataTeam && (
          <div className="mb-5 flex flex-col justify-between gap-3 rounded-2xl border border-slate-300 bg-slate-100 p-4 sm:flex-row sm:items-center">
            <div className="text-sm text-slate-800">
              Sedang berada di <strong>Mode Catatan Lokal</strong> (hanya tersimpan di HP ini, tidak
              mengubah stok realtime Wigata).
            </div>
            <button
              type="button"
              onClick={() => setUseLocalDraftMode(false)}
              className="min-h-[40px] rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Kembali ke Stok Realtime Wigata
            </button>
          </div>
        )}

        {isWigataTeam && localPendingCount > 0 && (
          <div className="mb-5 flex flex-col justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-4 sm:flex-row sm:items-center">
            <div className="text-sm text-slate-800">
              Ada <strong className="num">{localPendingCount}</strong> catatan transaksi lokal di
              perangkat ini. Pindahkan ke Cloud Wigata agar langsung tersinkron ke semua HP
              karyawan?
            </div>
            <button
              type="button"
              onClick={handleSyncLocalToCloud}
              disabled={busy}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <UploadCloud size={15} />
              Upload ke Cloud Sekarang
            </button>
          </div>
        )}

        {(loadError || liveStockError) && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Data belum bisa dimuat: {loadError || liveStockError}. Coba muat ulang halaman.
          </div>
        )}

        {isLoadingScreen ? (
          <div className="grid gap-4 md:grid-cols-2" aria-busy="true">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="h-72 animate-pulse rounded-3xl bg-white p-5 ring-1 ring-slate-200"
              />
            ))}
          </div>
        ) : (
          <>
            {/* Section 1: Live Stock Cards (Visible to ALL employees + owner in real time) */}
            <section id="stok" className="grid gap-4 md:grid-cols-2">
              {stockCardsData.map((card) => {
                const pct = getProgressPercent(card.stock, card.masuk);
                const statusLabel =
                  card.stock < 5
                    ? 'Stok Kritis'
                    : card.stock < 10
                      ? 'Stok Menipis'
                      : 'Stok Aman';

                return (
                  <article
                    key={card.type}
                    className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200"
                  >
                    <div
                      className={`flex items-start justify-between px-5 pb-4 pt-5 text-white ${
                        card.isChromo ? 'bg-blue-600' : 'bg-orange-500'
                      }`}
                    >
                      <div>
                        <p className="text-xs font-extrabold tracking-[0.18em]">{card.type}</p>
                        <p className="mt-1 text-sm text-white/90">Stok Titipan Tersisa</p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                        {card.stock < 10 ? (
                          <AlertTriangle size={14} />
                        ) : (
                          <CheckCircle2 size={14} />
                        )}
                        {statusLabel}
                      </span>
                    </div>

                    <div className="p-5">
                      <p
                        className={`num text-6xl font-bold leading-none sm:text-7xl ${getStockColorClass(
                          card.stock,
                        )}`}
                      >
                        {card.stock}
                      </p>

                      <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${
                            card.isChromo ? 'bg-blue-600' : 'bg-orange-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <p className="mt-2 text-xs text-slate-500">
                        Sisa <span className="num font-semibold">{Math.round(pct)}%</span> dari total
                        titipan
                      </p>

                      <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                        <div>
                          <p className="text-xs text-slate-500">Total Dititipkan</p>
                          <p className="num mt-1 text-2xl font-bold text-slate-900">{card.masuk}</p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Total Terpakai</p>
                          <p className="num mt-1 text-2xl font-bold text-slate-900">
                            {card.keluar}
                          </p>
                        </div>
                      </div>

                      <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
                        <CalendarDays size={14} className="shrink-0" />
                        <span>
                          Terakhir dipakai:{' '}
                          <strong className="text-slate-800">
                            {card.lastDate
                              ? `${formatDateId(card.lastDate)}${
                                  card.lastTime ? ` · ${card.lastTime}` : ''
                                }`
                              : 'Belum ada'}
                          </strong>
                        </span>
                      </p>

                      {card.stock < 10 && (
                        <p
                          className={`mt-3 flex items-center gap-2 rounded-xl p-3 text-sm font-bold ${
                            card.stock < 5
                              ? 'bg-red-50 text-red-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          <AlertTriangle size={18} className="shrink-0" />
                          <span>
                            {card.stock < 5 ? 'Segera titip lagi!' : 'Stok mulai menipis, bro.'}
                          </span>
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>

            {/* Employee Live Summary & Quick Actions when in View-Only Employee Mode */}
            {!showInteractiveLedger && (
              <section className="mt-5 grid gap-5 lg:grid-cols-5">
                <div className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 lg:col-span-3">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Ringkasan Pemakaian Wigata
                    </h2>
                    <span className="text-xs font-bold text-emerald-700">Live Realtime</span>
                  </div>

                  <div className="mt-4 space-y-2.5 text-sm">
                    {(
                      [
                        ['Hari ini', activeSummary.todayChromo, activeSummary.todayVinil],
                        ['Minggu ini', activeSummary.weekChromo, activeSummary.weekVinil],
                        ['Bulan ini', activeSummary.monthChromo, activeSummary.monthVinil],
                      ] as const
                    ).map(([label, chromoCount, vinilCount]) => (
                      <div
                        key={label}
                        className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3.5"
                      >
                        <span className="font-bold text-slate-700">{label}</span>
                        <span className="num text-slate-700">
                          <strong className="text-blue-700">{chromoCount}</strong> Chromo ·{' '}
                          <strong className="text-orange-600">{vinilCount}</strong> Vinil
                        </span>
                      </div>
                    ))}
                  </div>

                  <textarea
                    ref={copyTextareaRef}
                    aria-label="Rekap untuk disalin"
                    className="sr-only"
                    readOnly
                  />

                  <button
                    type="button"
                    onClick={handleCopyWa}
                    className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-800 transition-colors hover:bg-slate-50"
                  >
                    <Copy size={16} />
                    <span>Salin Rekap Stok untuk WA</span>
                  </button>

                  {copyMessage && (
                    <p className="mt-2 text-center text-xs font-bold text-emerald-700">
                      {copyMessage}
                    </p>
                  )}
                </div>

                <div className="rounded-3xl bg-slate-900 p-5 text-white shadow-lg sm:p-6 lg:col-span-2">
                  <h2 className="text-lg font-extrabold">Akses Input Pemakaian</h2>
                  <p className="mt-2 text-sm text-slate-300">
                    Karyawan bisa langsung cek sisa stok di atas secara realtime tanpa perlu login.
                    Untuk mencatat pemakaian harian atau menambah titipan, login dengan akun Google
                    yang terdaftar.
                  </p>
                  <div className="mt-5 space-y-2.5">
                    {!user && (
                      <button
                        type="button"
                        onClick={handleGoogleLogin}
                        disabled={authBusy}
                        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-300 disabled:opacity-50"
                      >
                        <LogIn size={16} />
                        <span>{authBusy ? 'Menghubungkan…' : 'Login Google (Admin / Karyawan)'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setUseLocalDraftMode(true)}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-white/25 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-white/10"
                    >
                      Buka Catatan Lokal (Offline Pribadi)
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Full Interactive Controls for Owner, Approved Employees, or Local Draft Mode */}
            {showInteractiveLedger && (
              <>
                <section id="input-harian" className="mt-5 grid gap-5 lg:grid-cols-5">
                  {/* Input Pemakaian Harian */}
                  <div className="rounded-3xl bg-slate-900 p-5 text-white shadow-lg sm:p-6 lg:col-span-3">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-xl font-extrabold">Input Pemakaian Harian</h2>
                      <span className="text-xs font-semibold text-amber-300">
                        Paling Sering Dipakai
                      </span>
                    </div>

                    <form onSubmit={handleUsageSubmit} className="mt-5 space-y-4">
                      <div className="grid grid-cols-3 gap-2">
                        {(['CHROMO', 'VINIL', 'KEDUANYA'] as const).map((target) => (
                          <button
                            key={target}
                            type="button"
                            onClick={() => setUsageTarget(target)}
                            className={`min-h-[44px] rounded-xl px-2 py-2.5 text-xs font-extrabold transition-colors sm:text-sm ${
                              usageTarget === target
                                ? 'bg-white text-slate-900'
                                : 'bg-white/10 text-white hover:bg-white/20'
                            }`}
                          >
                            {target === 'KEDUANYA' ? 'Keduanya' : target}
                          </button>
                        ))}
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <label className="block">
                          <span className="mb-2 block text-sm font-bold">Jumlah</span>
                          <span className="flex items-stretch">
                            <button
                              type="button"
                              aria-label="Kurangi jumlah"
                              onClick={() => setUsageQty((q) => Math.max(1, q - 1))}
                              className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-l-xl bg-white/15 px-4 text-xl font-bold transition-colors hover:bg-white/25"
                            >
                              <Minus size={18} />
                            </button>
                            <input
                              type="number"
                              min={BLUEPRINT_LIMITS.QTY_MIN}
                              max={BLUEPRINT_LIMITS.QTY_MAX}
                              value={usageQty}
                              onChange={(e) =>
                                setUsageQty(
                                  Math.min(
                                    BLUEPRINT_LIMITS.QTY_MAX,
                                    Math.max(1, Math.trunc(Number(e.target.value)) || 1),
                                  ),
                                )
                              }
                              className="num w-full border-y border-white/20 bg-transparent px-3 py-2.5 text-center text-2xl font-bold outline-none"
                            />
                            <button
                              type="button"
                              aria-label="Tambah jumlah"
                              onClick={() =>
                                setUsageQty((q) => Math.min(BLUEPRINT_LIMITS.QTY_MAX, q + 1))
                              }
                              className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-r-xl bg-white/15 px-4 text-xl font-bold transition-colors hover:bg-white/25"
                            >
                              <Plus size={18} />
                            </button>
                          </span>
                        </label>

                        <label className="block">
                          <span className="mb-2 block text-sm font-bold">Tanggal</span>
                          <input
                            type="date"
                            value={usageDate}
                            onChange={(e) => setUsageDate(e.target.value)}
                            className="field min-h-[48px] !border-white/20 !bg-white/10 !text-white [color-scheme:dark]"
                          />
                        </label>
                      </div>

                      <label className="block">
                        <span className="mb-2 block text-sm font-bold">Catatan (opsional)</span>
                        <input
                          type="text"
                          maxLength={BLUEPRINT_LIMITS.NOTE_MAX_LENGTH}
                          value={usageNote}
                          onChange={(e) => setUsageNote(e.target.value)}
                          placeholder="Misal: Cetak banner / order customer"
                          className="field !border-white/20 !bg-white/10 !text-white placeholder:text-white/50"
                        />
                      </label>

                      {insufficientStock && (
                        <p className="flex items-center gap-2 rounded-xl bg-red-500/20 p-3 text-sm font-bold text-red-100">
                          <AlertTriangle size={18} className="shrink-0" />
                          <span>
                            Stok tidak cukup. Cek sisa Chromo {activeSummary.chromoStock} / Vinil{' '}
                            {activeSummary.vinilStock}.
                          </span>
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={busy}
                        className="min-h-[52px] w-full rounded-2xl bg-amber-400 px-4 py-3.5 text-sm font-extrabold text-slate-950 shadow transition-colors hover:bg-amber-300 disabled:opacity-50 sm:text-base"
                      >
                        SIMPAN PEMAKAIAN — KURANGI STOK
                      </button>

                      <button
                        type="button"
                        onClick={handleQuickDaily}
                        disabled={busy}
                        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-white/25 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-white/10 disabled:opacity-50"
                      >
                        <Zap size={16} className="text-amber-300" />
                        <span>Pakai 1 Chromo + 1 Vinil (Harian)</span>
                      </button>
                    </form>
                  </div>

                  {/* Right Column: Tambah Titipan + Ringkasan Pemakaian */}
                  <div className="space-y-5 lg:col-span-2">
                    <div className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
                      <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
                        <Store size={20} />
                        <span>Tambah Titipan / Restock</span>
                      </h2>

                      <form onSubmit={handleDepositSubmit} className="mt-4 space-y-3">
                        <div className="grid grid-cols-2 gap-2">
                          {(['CHROMO', 'VINIL'] as const).map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setDepositType(t)}
                              className={`min-h-[44px] rounded-xl px-3 py-2.5 text-sm font-extrabold transition-colors ${
                                depositType === t
                                  ? t === 'CHROMO'
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-orange-500 text-white'
                                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                              }`}
                            >
                              {t}
                            </button>
                          ))}
                        </div>

                        <label className="block text-sm font-bold text-slate-800">
                          <span>Jumlah dititipkan</span>
                          <input
                            type="number"
                            min={BLUEPRINT_LIMITS.QTY_MIN}
                            max={BLUEPRINT_LIMITS.QTY_MAX}
                            value={depositQty}
                            onChange={(e) =>
                              setDepositQty(
                                Math.min(
                                  BLUEPRINT_LIMITS.QTY_MAX,
                                  Math.max(1, Math.trunc(Number(e.target.value)) || 1),
                                ),
                              )
                            }
                            className="field num mt-1"
                          />
                        </label>

                        <label className="block text-sm font-bold text-slate-800">
                          <span>Tanggal titip</span>
                          <input
                            type="date"
                            value={depositDate}
                            onChange={(e) => setDepositDate(e.target.value)}
                            className="field mt-1"
                          />
                        </label>

                        <label className="block text-sm font-bold text-slate-800">
                          <span>Nama percetakan tempat titip</span>
                          <input
                            type="text"
                            maxLength={BLUEPRINT_LIMITS.SHOP_MAX_LENGTH}
                            value={depositShop}
                            onChange={(e) => setDepositShop(e.target.value)}
                            placeholder="Nama percetakan"
                            className="field mt-1"
                          />
                        </label>

                        <button
                          type="submit"
                          disabled={busy}
                          className="min-h-[46px] w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-extrabold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                        >
                          Tambah Titipan
                        </button>
                      </form>
                    </div>

                    <div className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
                      <h2 className="text-lg font-extrabold text-slate-900">Ringkasan Pemakaian</h2>

                      <div className="mt-3 space-y-2 text-sm">
                        {(
                          [
                            ['Hari ini', activeSummary.todayChromo, activeSummary.todayVinil],
                            ['Minggu ini', activeSummary.weekChromo, activeSummary.weekVinil],
                            ['Bulan ini', activeSummary.monthChromo, activeSummary.monthVinil],
                          ] as const
                        ).map(([label, c, v]) => (
                          <div
                            key={label}
                            className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-3"
                          >
                            <span className="font-bold text-slate-700">{label}</span>
                            <span className="num text-slate-700">
                              <strong className="text-blue-700">{c}</strong> Chromo ·{' '}
                              <strong className="text-orange-600">{v}</strong> Vinil
                            </span>
                          </div>
                        ))}
                      </div>

                      <textarea
                        ref={copyTextareaRef}
                        aria-label="Rekap untuk disalin"
                        className="sr-only"
                        readOnly
                      />

                      <button
                        type="button"
                        onClick={handleCopyWa}
                        className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-800 transition-colors hover:bg-slate-50"
                      >
                        <Copy size={16} />
                        <span>Salin Rekap untuk WA</span>
                      </button>

                      {copyMessage && (
                        <p className="mt-2 text-center text-xs font-bold text-emerald-700">
                          {copyMessage}
                        </p>
                      )}
                    </div>
                  </div>
                </section>

                {/* Feedback Status Banner */}
                {saveStatus && (
                  <div
                    role="status"
                    className={`mt-5 rounded-2xl border p-4 text-sm font-semibold ${
                      saveStatus.error
                        ? 'border-red-200 bg-red-50 text-red-800'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    Tersimpan: <span className="num">{saveStatus.saved}</span> · Sisa belum
                    tersimpan: <span className="num">{saveStatus.remaining}</span>
                    {saveStatus.error ? ` · ${saveStatus.error}` : ' · Berhasil disimpan, bro.'}
                  </div>
                )}

                {/* Section 3: Riwayat Transaksi */}
                <section
                  id="riwayat"
                  className="mt-6 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-xl font-extrabold text-slate-900">Riwayat Transaksi</h2>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      disabled={transactions.length === 0}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Download size={16} />
                      <span>Export CSV</span>
                    </button>
                  </div>

                  {/* Interactive Filter Controls */}
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                      {(['SEMUA', 'CHROMO', 'VINIL'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setFilterType(t)}
                          className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                            filterType === t
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {t === 'SEMUA' ? 'Semua Jenis' : t}
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                      {(['SEMUA', 'MASUK', 'KELUAR'] as const).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setFilterKind(k)}
                          className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                            filterKind === k
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {k === 'SEMUA' ? 'Semua Transaksi' : k === 'MASUK' ? 'Masuk' : 'Keluar'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {transactions.length === 0 ? (
                    <div className="mt-6 rounded-2xl border border-dashed border-slate-300 p-8 text-center">
                      <p className="text-lg font-bold text-slate-900">
                        Belum ada titipan, tambah dulu bro.
                      </p>
                      <p className="mt-1 text-sm text-slate-500">
                        Stok awal Chromo 0 dan Vinil 0.
                      </p>
                    </div>
                  ) : filteredTransactions.length === 0 ? (
                    <p className="mt-6 py-4 text-center text-sm text-slate-500">
                      Tidak ada transaksi untuk filter ini.
                    </p>
                  ) : (
                    <>
                      {/* Mobile Card List (< md) */}
                      <div className="mt-4 divide-y divide-slate-100 md:hidden">
                        {filteredTransactions.map((tx) => {
                          const isMasuk = tx.kind === 'MASUK';
                          const isChromo = tx.type === 'CHROMO';
                          return (
                            <div key={tx.id} className="py-3.5">
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <div className="flex items-center gap-2 text-xs">
                                    <span className="font-bold text-slate-900">
                                      {formatDateId(tx.date)}
                                    </span>
                                    <span aria-hidden="true" className="text-slate-300">
                                      ·
                                    </span>
                                    <span
                                      className={`font-extrabold ${
                                        isChromo ? 'text-blue-700' : 'text-orange-600'
                                      }`}
                                    >
                                      {tx.type}
                                    </span>
                                    <span aria-hidden="true" className="text-slate-300">
                                      ·
                                    </span>
                                    <span
                                      className={`inline-flex items-center gap-1 font-bold ${
                                        isMasuk ? 'text-emerald-700' : 'text-red-600'
                                      }`}
                                    >
                                      {isMasuk ? (
                                        <TrendingUp size={13} />
                                      ) : (
                                        <TrendingDown size={13} />
                                      )}
                                      {isMasuk ? 'Titip Masuk' : 'Pakai'}
                                    </span>
                                  </div>
                                  {(tx.note || tx.shop) && (
                                    <p className="mt-1 text-sm text-slate-700 [overflow-wrap:anywhere]">
                                      {tx.note || tx.shop}
                                    </p>
                                  )}
                                  <p className="mt-1 text-xs text-slate-500">
                                    Sisa setelah:{' '}
                                    <span className="num font-bold text-slate-800">
                                      {balanceById.get(tx.id)}
                                    </span>
                                  </p>
                                </div>

                                <div className="flex flex-col items-end gap-2 shrink-0">
                                  <span
                                    className={`num text-base font-extrabold ${
                                      isMasuk ? 'text-emerald-700' : 'text-red-600'
                                    }`}
                                  >
                                    {isMasuk ? '+' : '-'}
                                    {tx.qty}
                                  </span>
                                  {(role === 'owner' || !isWigataTeam || tx.ownerId === user?.uid) && (
                                    <button
                                      type="button"
                                      onClick={() => setDeleteTarget(tx)}
                                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-600 hover:bg-red-100"
                                    >
                                      <Trash2 size={14} />
                                      <span>Hapus</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop Table (>= md) */}
                      <div className="mt-4 hidden overflow-x-auto md:block">
                        <table className="w-full min-w-[720px] text-left text-sm">
                          <thead className="border-b border-slate-200 text-xs text-slate-500">
                            <tr>
                              <th className="py-3 pr-3 font-bold">Tanggal</th>
                              <th className="py-3 pr-3 font-bold">Jenis</th>
                              <th className="py-3 pr-3 font-bold">Transaksi</th>
                              <th className="py-3 pr-3 text-right font-bold">Jumlah</th>
                              <th className="py-3 pr-3 text-right font-bold">Sisa Setelah</th>
                              <th className="py-3 pr-3 font-bold">Catatan / Percetakan</th>
                              <th className="py-3 font-bold">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredTransactions.map((tx) => {
                              const isMasuk = tx.kind === 'MASUK';
                              const isChromo = tx.type === 'CHROMO';
                              const canDelete =
                                role === 'owner' || !isWigataTeam || tx.ownerId === user?.uid;
                              return (
                                <tr key={tx.id} className="hover:bg-slate-50/70">
                                  <td className="py-3 pr-3 font-semibold text-slate-900">
                                    {formatDateId(tx.date)}
                                  </td>
                                  <td className="py-3 pr-3">
                                    <span
                                      className={`text-xs font-extrabold ${
                                        isChromo ? 'text-blue-700' : 'text-orange-600'
                                      }`}
                                    >
                                      {tx.type}
                                    </span>
                                  </td>
                                  <td className="py-3 pr-3">
                                    <span
                                      className={`inline-flex items-center gap-1 font-bold ${
                                        isMasuk ? 'text-emerald-700' : 'text-red-600'
                                      }`}
                                    >
                                      {isMasuk ? (
                                        <TrendingUp size={15} />
                                      ) : (
                                        <TrendingDown size={15} />
                                      )}
                                      <span>{isMasuk ? 'Titip Masuk' : 'Pakai'}</span>
                                    </span>
                                  </td>
                                  <td
                                    className={`num py-3 pr-3 text-right font-bold ${
                                      isMasuk ? 'text-emerald-700' : 'text-red-600'
                                    }`}
                                  >
                                    {isMasuk ? '+' : '-'}
                                    {tx.qty}
                                  </td>
                                  <td className="num py-3 pr-3 text-right font-bold text-slate-900">
                                    {balanceById.get(tx.id)}
                                  </td>
                                  <td className="max-w-[240px] py-3 pr-3 [overflow-wrap:anywhere]">
                                    <span className="block text-slate-800">{tx.note || '—'}</span>
                                    {tx.shop && (
                                      <span className="text-xs text-slate-500">{tx.shop}</span>
                                    )}
                                  </td>
                                  <td className="py-3">
                                    {canDelete ? (
                                      <button
                                        type="button"
                                        onClick={() => setDeleteTarget(tx)}
                                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-600 transition-colors hover:bg-red-100"
                                      >
                                        <Trash2 size={14} />
                                        <span>Hapus</span>
                                      </button>
                                    ) : (
                                      <span className="text-xs text-slate-400">—</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}

                  {transactions.length > 0 && (role === 'owner' || !isWigataTeam) && (
                    <button
                      type="button"
                      onClick={() => setShowResetModal(true)}
                      className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-bold text-red-700 transition-colors hover:bg-red-100"
                    >
                      <Eraser size={16} />
                      <span>Reset / Hapus Semua Riwayat</span>
                    </button>
                  )}
                </section>
              </>
            )}

            {/* Section 4: Kalkulator Rencana Cetak (Visible to all employees + owner) */}
            <section
              id="rencana"
              className="mt-6 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6"
            >
              <h2 className="text-xl font-extrabold text-slate-900">Kalkulator Rencana Cetak</h2>
              <p className="mt-1 text-sm text-slate-500">
                Hitung stok cukup untuk berapa hari lagi.
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <label className="block text-sm font-bold text-slate-800">
                  <span>Rencana Chromo / hari</span>
                  <input
                    type="number"
                    min={0}
                    value={planChromo}
                    onChange={(e) => setPlanChromo(Math.max(0, Number(e.target.value) || 0))}
                    className="field num mt-1"
                  />
                </label>

                <label className="block text-sm font-bold text-slate-800">
                  <span>Rencana Vinil / hari</span>
                  <input
                    type="number"
                    min={0}
                    value={planVinil}
                    onChange={(e) => setPlanVinil(Math.max(0, Number(e.target.value) || 0))}
                    className="field num mt-1"
                  />
                </label>

                <label className="block text-sm font-bold text-slate-800">
                  <span>Target (hari)</span>
                  <input
                    type="number"
                    min={1}
                    value={planDays}
                    onChange={(e) => setPlanDays(Math.max(1, Number(e.target.value) || 1))}
                    className="field num mt-1"
                  />
                </label>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {(['CHROMO', 'VINIL'] as const).map((type) => {
                  const perDay = type === 'CHROMO' ? planChromo : planVinil;
                  const stockVal =
                    type === 'CHROMO' ? activeSummary.chromoStock : activeSummary.vinilStock;
                  const daysLeft = perDay ? Math.floor(stockVal / perDay) : 999;
                  const deficit = Math.max(0, perDay * planDays - stockVal);

                  return (
                    <div key={type} className="rounded-2xl bg-slate-50 p-4">
                      <p className="font-extrabold text-slate-900">{type}</p>
                      <p className="num mt-2 text-3xl font-bold text-slate-900">
                        {perDay ? `${daysLeft} hari` : 'Tidak terbatas'}
                      </p>
                      <p className="mt-1 text-sm text-slate-600">
                        Stok <span className="num font-semibold">{stockVal}</span> · Butuh{' '}
                        <span className="num font-semibold">{perDay * planDays}</span> untuk{' '}
                        <span className="num font-semibold">{planDays}</span> hari ·{' '}
                        {deficit ? (
                          <span className="font-bold text-red-600">Kurang {deficit}</span>
                        ) : (
                          <span className="font-bold text-emerald-700">Cukup, bro!</span>
                        )}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Section 5: Owner Employee Management Panel */}
            {role === 'owner' && (
              <section className="mt-6 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
                      <Users size={20} />
                      <span>Kelola Akses Karyawan Wigata</span>
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Semua karyawan sudah bisa cek stok realtime tanpa login. Tambahkan email
                      Google di sini jika karyawan boleh ikut mencatat pemakaian harian dari HP.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700">
                    <ShieldCheck size={15} />
                    Khusus Admin
                  </span>
                </div>

                <form onSubmit={handleAddEmployee} className="mt-4 grid gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.EMPLOYEE_NAME_MAX_LENGTH}
                    value={newEmpName}
                    onChange={(e) => setNewEmpName(e.target.value)}
                    placeholder="Nama Karyawan (misal: Budi)"
                    className="field"
                  />
                  <input
                    type="email"
                    required
                    maxLength={128}
                    value={newEmpEmail}
                    onChange={(e) => setNewEmpEmail(e.target.value)}
                    placeholder="Email Google karyawan (@gmail.com)"
                    className="field"
                  />
                  <button
                    type="submit"
                    disabled={empBusy}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
                  >
                    <UserPlus size={16} />
                    <span>Tambah Karyawan</span>
                  </button>
                </form>

                {empMessage && (
                  <p
                    className={`mt-3 text-xs font-bold ${
                      empMessage.isError ? 'text-red-600' : 'text-emerald-700'
                    }`}
                  >
                    {empMessage.text}
                  </p>
                )}

                {employees.length > 0 && (
                  <div className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-200">
                    {employees.map((emp) => (
                      <div
                        key={emp.email}
                        className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900">{emp.name}</p>
                          <p className="truncate text-xs text-slate-500">{emp.email}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveEmployee(emp.email)}
                          disabled={empBusy}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-100 disabled:opacity-50 shrink-0"
                        >
                          <Trash2 size={14} />
                          <span>Hapus Akses</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {/* Modal Hapus 1 Transaksi */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 p-4 pt-[max(1rem,var(--safe-area-inset-top))] backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex min-h-full items-center justify-center">
            <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
              <h2 className="text-xl font-extrabold text-slate-900">Hapus transaksi ini?</h2>
              <p className="mt-2 text-sm text-slate-600 [overflow-wrap:anywhere]">
                {deleteTarget.type} · {deleteTarget.kind === 'MASUK' ? 'Titip Masuk' : 'Pakai'} ·{' '}
                {deleteTarget.qty} · {formatDateId(deleteTarget.date)}
              </p>
              <p className="mt-3 text-sm text-slate-700">
                Stok akan dihitung ulang dan otomatis tersinkron ke semua perangkat.
              </p>
              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="min-h-[44px] flex-1 rounded-xl bg-slate-100 py-3 text-sm font-bold text-slate-800 hover:bg-slate-200"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteOne(deleteTarget.id)}
                  disabled={busy}
                  className="min-h-[44px] flex-1 rounded-xl bg-red-600 py-3 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  Ya, Hapus
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Reset Semua */}
      {showResetModal && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 p-4 pt-[max(1rem,var(--safe-area-inset-top))] backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex min-h-full items-center justify-center">
            <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
              <h2 className="text-xl font-extrabold text-slate-900">Reset semua riwayat?</h2>
              <p className="mt-2 text-sm text-slate-600">
                Semua transaksi dan stok akan kembali ke 0. Tindakan ini tidak bisa dibatalkan.
              </p>
              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowResetModal(false)}
                  className="min-h-[44px] flex-1 rounded-xl bg-slate-100 py-3 text-sm font-bold text-slate-800 hover:bg-slate-200"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleResetAll}
                  disabled={busy}
                  className="min-h-[44px] flex-1 rounded-xl bg-red-600 py-3 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  Ya, Reset Semua
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
