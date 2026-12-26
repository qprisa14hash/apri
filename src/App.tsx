import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  Eye,
  LogOut,
  Menu,
  Package,
  PackagePlus,
  Palette,
  ReceiptText,
  Settings2,
  ShieldCheck,
  Shirt,
  ShoppingCart,
  Users,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  formatUserFriendlyError,
  testConnection,
} from './lib/firebase';
import { createDefaultSettings } from './lib/defaults';
import { seedStarterData, syncMemberBinding } from './lib/posActions';
import { timestampToDate } from './lib/format';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  Expense,
  Product,
  STAFF_ROLE_LABELS,
  StaffMember,
  StockMovement,
  StoreSettings,
  Transaction,
  UserRole,
} from './types/pos';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { PosView } from './components/PosView';
import { CatalogView } from './components/CatalogView';
import { InventoryView } from './components/InventoryView';
import { TransactionsView } from './components/TransactionsView';
import { ReportsView } from './components/ReportsView';
import { UsersView } from './components/UsersView';
import { ReceiptModal } from './components/ReceiptModal';
import { StoreThemeModal } from './components/StoreThemeModal';
import {
  BgThemeConfig,
  DEFAULT_BG_THEME,
  isDarkColor,
  loadBgTheme,
  saveBgTheme,
} from './lib/theme';

type ViewKey = 'kasir' | 'katalog' | 'stok' | 'transaksi' | 'laporan' | 'pengguna';
type AccessState = 'resolving' | 'ready' | 'unregistered' | 'inactive' | 'error';

const NAV_ITEMS: {
  key: ViewKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}[] = [
  { key: 'kasir', label: 'Kasir', icon: ShoppingCart },
  { key: 'katalog', label: 'Katalog & Harga', icon: Shirt, adminOnly: true },
  { key: 'stok', label: 'Stok Barang', icon: Package },
  { key: 'transaksi', label: 'Transaksi', icon: ReceiptText },
  { key: 'laporan', label: 'Laporan Keuangan', icon: BarChart3, adminOnly: true },
  { key: 'pengguna', label: 'Pengguna', icon: Users, adminOnly: true },
];

const VIEW_TITLES: Record<ViewKey, string> = {
  kasir: 'Kasir & Custom Sablon',
  katalog: 'Katalog Kaos & Tarif Sablon',
  stok: 'Keluar Masuk Stok Barang',
  transaksi: 'Riwayat Transaksi & Produksi',
  laporan: 'Laporan Keuangan Otomatis',
  pengguna: 'Kelola User Admin & Kasir',
};

const LOGIN_INTENT_KEY = 'sablonkasir_login_intent';

function getInitialLoginPortal(): UserRole {
  if (typeof window === 'undefined') return 'kasir';
  const params = new URLSearchParams(window.location.search);
  const param = params.get('login')?.toLowerCase();
  if (param === 'admin') return 'admin';
  if (param === 'kasir' || window.location.hash.toLowerCase() === '#kasir') return 'kasir';
  return 'kasir';
}

function readStoredLoginIntent(): UserRole | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.sessionStorage.getItem(LOGIN_INTENT_KEY);
    return val === 'admin' || val === 'kasir' ? val : null;
  } catch {
    return null;
  }
}

function saveStoredLoginIntent(intent: UserRole | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (intent) window.sessionStorage.setItem(LOGIN_INTENT_KEY, intent);
    else window.sessionStorage.removeItem(LOGIN_INTENT_KEY);
  } catch {
    // Ignore storage errors
  }
}

function PosShell() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeView, setActiveView] = useState<ViewKey>('kasir');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Access control state (Admin vs Kasir)
  const [accessState, setAccessState] = useState<AccessState>('resolving');
  const [accessError, setAccessError] = useState('');
  const [storeOwnerId, setStoreOwnerId] = useState<string | null>(null);
  const [realRole, setRealRole] = useState<UserRole>('kasir');
  const [previewAsCashier, setPreviewAsCashier] = useState(false);
  const initialPortal = useMemo(() => getInitialLoginPortal(), []);

  // Firestore synced state
  const [settingsDoc, setSettingsDoc] = useState<StoreSettings | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([]);
  const [loadingCount, setLoadingCount] = useState(0);
  const [dataError, setDataError] = useState('');
  const [seeding, setSeeding] = useState(false);

  // Receipt & Store/Theme modal
  const [receiptTx, setReceiptTx] = useState<Transaction | null>(null);
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [bgTheme, setBgTheme] = useState<BgThemeConfig>(DEFAULT_BG_THEME);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setPreviewAsCashier(false);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Resolve storeOwnerId & RBAC role from staffMembers / bootstrapped admin
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setAccessState('resolving');
      setAccessError('');
      setStoreOwnerId(null);
      setRealRole('kasir');
      return;
    }

    let cancelled = false;
    const resolveAccess = async () => {
      setAccessState('resolving');
      setAccessError('');
      const email = (user.email ?? '').trim().toLowerCase();

      if (!email) {
        if (!cancelled) setAccessState('unregistered');
        return;
      }

      try {
        const snap = await getDocs(
          query(collection(db, 'staffMembers'), where('email', '==', email), limit(5))
        );
        const matches = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<StaffMember, 'id'>),
        }));
        const activeMatches = matches.filter((m) => m.isActive);
        const preferredMatch =
          activeMatches.find((m) => m.role === 'admin') ?? activeMatches[0] ?? null;

        const intent = readStoredLoginIntent();
        if (preferredMatch) {
          if (user.uid !== preferredMatch.ownerId) {
            await syncMemberBinding(user.uid, preferredMatch);
          }
          if (!cancelled) {
            setStoreOwnerId(preferredMatch.ownerId);
            setRealRole(preferredMatch.role);
            if (preferredMatch.role === 'admin' && intent === 'kasir') {
              setPreviewAsCashier(true);
              setActiveView('kasir');
            }
            saveStoredLoginIntent(null);
            setAccessState('ready');
          }
          return;
        }

        if (email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
          if (!cancelled) {
            setStoreOwnerId(user.uid);
            setRealRole('admin');
            if (intent === 'kasir') {
              setPreviewAsCashier(true);
              setActiveView('kasir');
            }
            saveStoredLoginIntent(null);
            setAccessState('ready');
          }
          return;
        }

        if (matches.length > 0) {
          if (!cancelled) setAccessState('inactive');
          return;
        }

        if (!cancelled) setAccessState('unregistered');
      } catch (err) {
        if (email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
          if (!cancelled) {
            setStoreOwnerId(user.uid);
            setRealRole('admin');
            if (readStoredLoginIntent() === 'kasir') {
              setPreviewAsCashier(true);
              setActiveView('kasir');
            }
            saveStoredLoginIntent(null);
            setAccessState('ready');
          }
          return;
        }
        if (!cancelled) {
          setAccessError(formatUserFriendlyError(err));
          setAccessState('error');
        }
      }
    };

    resolveAccess();
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const effectiveRole: UserRole = realRole === 'admin' && previewAsCashier ? 'kasir' : realRole;
  const isAdmin = effectiveRole === 'admin';

  // Ensure Kasir cannot remain on Admin-only views
  useEffect(() => {
    if (!isAdmin && (activeView === 'katalog' || activeView === 'laporan' || activeView === 'pengguna')) {
      setActiveView('kasir');
    }
  }, [isAdmin, activeView]);

  // Firestore listeners gated by storeOwnerId & realRole
  useEffect(() => {
    if (!authReady || !user || accessState !== 'ready' || !storeOwnerId) {
      setSettingsDoc(null);
      setProducts([]);
      setTransactions([]);
      setMovements([]);
      setExpenses([]);
      setStaffMembers([]);
      setLoadingCount(0);
      return;
    }

    setDataError('');
    const totalListeners = realRole === 'admin' ? 6 : 4;
    const loadedFlags = new Set<string>();
    const markLoaded = (name: string) => {
      loadedFlags.add(name);
      setLoadingCount(Math.max(0, totalListeners - loadedFlags.size));
    };
    setLoadingCount(totalListeners);

    const handleListenerError = (name: string, path: string, error: unknown) => {
      console.error(`Firestore listener error (${path}):`, error);
      setDataError(formatUserFriendlyError(error));
      markLoaded(name);
    };

    const unsubSettings = onSnapshot(
      doc(db, 'storeSettings', storeOwnerId),
      (snap) => {
        setSettingsDoc(snap.exists() ? (snap.data() as StoreSettings) : null);
        markLoaded('settings');
      },
      (error) => handleListenerError('settings', `storeSettings/${storeOwnerId}`, error)
    );

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), where('ownerId', '==', storeOwnerId), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }));
        list.sort(
          (a, b) => a.shirtType.localeCompare(b.shirtType) || a.colorName.localeCompare(b.colorName)
        );
        setProducts(list);
        markLoaded('products');
      },
      (error) => handleListenerError('products', 'products', error)
    );

    const unsubTransactions = onSnapshot(
      query(collection(db, 'transactions'), where('ownerId', '==', storeOwnerId), limit(250)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Transaction, 'id'>),
        }));
        list.sort(
          (a, b) => timestampToDate(b.createdAt).getTime() - timestampToDate(a.createdAt).getTime()
        );
        setTransactions(list);
        markLoaded('transactions');
      },
      (error) => handleListenerError('transactions', 'transactions', error)
    );

    const unsubMovements = onSnapshot(
      query(collection(db, 'stockMovements'), where('ownerId', '==', storeOwnerId), limit(300)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<StockMovement, 'id'>),
        }));
        list.sort(
          (a, b) => timestampToDate(b.createdAt).getTime() - timestampToDate(a.createdAt).getTime()
        );
        setMovements(list);
        markLoaded('movements');
      },
      (error) => handleListenerError('movements', 'stockMovements', error)
    );

    let unsubExpenses: (() => void) | undefined;
    let unsubStaff: (() => void) | undefined;

    if (realRole === 'admin') {
      unsubExpenses = onSnapshot(
        query(collection(db, 'expenses'), where('ownerId', '==', storeOwnerId), limit(200)),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Expense, 'id'>),
          }));
          list.sort(
            (a, b) => timestampToDate(b.createdAt).getTime() - timestampToDate(a.createdAt).getTime()
          );
          setExpenses(list);
          markLoaded('expenses');
        },
        (error) => handleListenerError('expenses', 'expenses', error)
      );

      unsubStaff = onSnapshot(
        query(collection(db, 'staffMembers'), where('ownerId', '==', storeOwnerId), limit(100)),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<StaffMember, 'id'>),
          }));
          list.sort((a, b) => a.displayName.localeCompare(b.displayName));
          setStaffMembers(list);
          markLoaded('staff');
        },
        (error) => handleListenerError('staff', 'staffMembers', error)
      );
    }

    return () => {
      unsubSettings();
      unsubProducts();
      unsubTransactions();
      unsubMovements();
      unsubExpenses?.();
      unsubStaff?.();
    };
  }, [authReady, user, accessState, storeOwnerId, realRole]);

  const effectiveSettings = useMemo(() => {
    const defaults = createDefaultSettings(storeOwnerId ?? 'guest');
    if (!settingsDoc) return defaults;
    const isLegacySablon =
      settingsDoc.sablonTypes.length !== 1 ||
      settingsDoc.sablonTypes[0]?.id !== 'dtf' ||
      !settingsDoc.printSizes.some((p) => p.areaCode === 'logo' || p.areaCode === 'a2');
    if (isLegacySablon) {
      return {
        ...settingsDoc,
        sablonTypes: defaults.sablonTypes,
        printSizes: defaults.printSizes,
      };
    }
    return settingsDoc;
  }, [settingsDoc, storeOwnerId]);

  useEffect(() => {
    setBgTheme(loadBgTheme(storeOwnerId));
  }, [storeOwnerId]);

  useEffect(() => {
    document.title = `${effectiveSettings.storeName || 'SablonKasir'} — POS Kaos & Sablon`;
  }, [effectiveSettings.storeName]);

  const handleChangeBgTheme = (next: BgThemeConfig) => {
    setBgTheme(next);
    saveBgTheme(storeOwnerId, next);
  };

  const darkCanvas = !bgTheme.bgImageDataUrl && isDarkColor(bgTheme.bgColor);

  const handleSeedStarter = async () => {
    if (!storeOwnerId || !isAdmin) return;
    setSeeding(true);
    setDataError('');
    try {
      await seedStarterData(storeOwnerId);
    } catch (err) {
      setDataError(formatUserFriendlyError(err));
    } finally {
      setSeeding(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center p-6">
        <p className="text-sm text-slate-600">Menyiapkan aplikasi kasir...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        initialPortal={initialPortal}
        onSelectLoginIntent={(portal) => {
          saveStoredLoginIntent(portal);
        }}
      />
    );
  }

  if (accessState === 'resolving') {
    return (
      <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center p-6">
        <p className="text-sm text-slate-600">Memeriksa hak akses akun...</p>
      </div>
    );
  }

  if (accessState === 'inactive' || accessState === 'unregistered' || accessState === 'error') {
    const title =
      accessState === 'inactive'
        ? 'Akses Akun Dinonaktifkan'
        : accessState === 'error'
          ? 'Gagal Memverifikasi Akses'
          : 'Akun Belum Terdaftar';
    const description =
      accessState === 'inactive'
        ? 'Akun Anda sedang dinonaktifkan oleh Admin toko. Hubungi Admin untuk mengaktifkan kembali akses.'
        : accessState === 'error'
          ? accessError || 'Terjadi kendala saat memeriksa hak akses akun Anda.'
          : 'Email Google ini belum terdaftar sebagai Admin atau Kasir pada toko ini. Minta Admin menambahkan email Anda melalui menu Pengguna.';

    return (
      <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md w-full space-y-5 text-center">
          <div className="space-y-2">
            <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
            <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
          </div>
          <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-800 break-all">
            {user.email || 'Tanpa email'}
          </div>
          <button
            type="button"
            onClick={() => {
              saveStoredLoginIntent(null);
              signOut(auth);
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar & Ganti Akun</span>
          </button>
        </div>
      </div>
    );
  }

  if (!storeOwnerId) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center p-6">
        <p className="text-sm text-slate-600">Menyiapkan data toko...</p>
      </div>
    );
  }

  const visibleNavItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);
  const isLoading = loadingCount > 0;
  const showStarterPrompt = isAdmin && !isLoading && products.length === 0 && !settingsDoc;

  const roleFooterLabel =
    realRole === 'admin' && previewAsCashier
      ? 'Mode Pratinjau Kasir'
      : STAFF_ROLE_LABELS[effectiveRole];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-5 h-16 flex items-center justify-between gap-2 border-b border-slate-200 shrink-0">
        <span className="text-base font-bold tracking-tight text-slate-900 truncate">
          {effectiveSettings.storeName || 'SablonKasir'}
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
          aria-label="Tutup menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setActiveView(item.key);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 shrink-0 space-y-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900 truncate">
            {effectiveSettings.storeName}
          </p>
          <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
          <p className="text-[11px] font-medium text-blue-800 mt-0.5 truncate">
            {roleFooterLabel}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          {realRole === 'admin' && previewAsCashier && (
            <button
              type="button"
              onClick={() => {
                setPreviewAsCashier(false);
                setMobileMenuOpen(false);
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Kembali ke Mode Admin</span>
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setShowThemeModal(true);
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/70 transition-colors"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Ubah Toko & BG</span>
            </button>
          )}
          {realRole === 'admin' && !previewAsCashier && (
            <button
              type="button"
              onClick={() => {
                setPreviewAsCashier(true);
                setActiveView('kasir');
                setMobileMenuOpen(false);
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Pratinjau Kasir</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              saveStoredLoginIntent(null);
              signOut(auth);
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="min-h-screen flex relative"
      style={{ backgroundColor: bgTheme.bgColor }}
    >
      {/* Uploaded Background Image Layer */}
      {bgTheme.bgImageDataUrl && (
        <div className="fixed inset-0 z-0 pointer-events-none no-print">
          <img
            src={bgTheme.bgImageDataUrl}
            alt="Background toko"
            className="w-full h-full object-cover"
          />
          <div
            className="absolute inset-0"
            style={{
              backgroundColor: `rgba(255, 255, 255, ${bgTheme.overlayOpacity})`,
            }}
          />
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 bg-white border-r border-slate-200 fixed inset-y-0 left-0 z-30 no-print">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 z-50">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0 relative z-10">
        <header className="h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
              {VIEW_TITLES[activeView]}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
              {roleFooterLabel} · {products.length} varian · {transactions.length} nota
            </span>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowThemeModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Palette className="w-3.5 h-3.5" />
                <span>Toko & BG</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {dataError && (
            <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium no-print">
              {dataError}
            </div>
          )}
          {darkCanvas && (
            <p className="sr-only">Mode latar belakang gelap aktif.</p>
          )}

          {showStarterPrompt && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-slate-900">
                  Mulai Cepat dengan Katalog Contoh Kaos & Sablon
                </h2>
                <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
                  Muat 8 varian kaos populer (Combed 30s, 24s, Oversize, Polo) beserta tarif
                  sablon DTF ukuran Logo, A5, A4, A3, dan A2 (sudah termasuk harga). Semua harga &
                  stok tetap bebas Anda ubah nanti.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSeedStarter}
                disabled={seeding}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <PackagePlus className="w-3.5 h-3.5" />
                <span>{seeding ? 'Memuat Katalog...' : 'Muat Katalog Awal'}</span>
              </button>
            </section>
          )}

          {isLoading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <p className="text-sm text-slate-500">Memuat data toko...</p>
            </div>
          ) : (
            <>
              {activeView === 'kasir' && (
                <PosView
                  uid={storeOwnerId}
                  products={products}
                  settings={effectiveSettings}
                  isAdmin={isAdmin}
                  onTransactionCreated={(tx) => setReceiptTx(tx)}
                  onGoToCatalog={() => setActiveView('katalog')}
                />
              )}
              {isAdmin && activeView === 'katalog' && (
                <CatalogView
                  uid={storeOwnerId}
                  products={products}
                  settings={effectiveSettings}
                  hasSettingsDoc={Boolean(settingsDoc)}
                  onOpenThemeSettings={() => setShowThemeModal(true)}
                />
              )}
              {activeView === 'stok' && (
                <InventoryView
                  uid={storeOwnerId}
                  products={products}
                  movements={movements}
                  isAdmin={isAdmin}
                />
              )}
              {activeView === 'transaksi' && (
                <TransactionsView
                  transactions={transactions}
                  isAdmin={isAdmin}
                  onViewReceipt={(tx) => setReceiptTx(tx)}
                />
              )}
              {isAdmin && activeView === 'laporan' && (
                <ReportsView
                  uid={storeOwnerId}
                  transactions={transactions}
                  expenses={expenses}
                  settings={effectiveSettings}
                />
              )}
              {isAdmin && activeView === 'pengguna' && (
                <UsersView
                  storeOwnerId={storeOwnerId}
                  currentUserEmail={user.email ?? ''}
                  staffMembers={staffMembers}
                  onSwitchToCashierPreview={() => {
                    setPreviewAsCashier(true);
                    setActiveView('kasir');
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>

      <ReceiptModal
        transaction={receiptTx}
        settings={effectiveSettings}
        onClose={() => setReceiptTx(null)}
      />

      {isAdmin && showThemeModal && (
        <StoreThemeModal
          key={`${storeOwnerId}-${effectiveSettings.storeName}`}
          open={showThemeModal}
          uid={storeOwnerId}
          settings={effectiveSettings}
          hasSettingsDoc={Boolean(settingsDoc)}
          bgTheme={bgTheme}
          onChangeBgTheme={handleChangeBgTheme}
          onClose={() => setShowThemeModal(false)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PosShell />
    </ErrorBoundary>
  );
}
