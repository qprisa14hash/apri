import React, { useState } from 'react';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { ArrowRight, BarChart3, Layers, PackageCheck, ShieldCheck, Shirt, UserCheck } from 'lucide-react';
import { auth, formatUserFriendlyError } from '../lib/firebase';
import { UserRole } from '../types/pos';

interface LoginViewProps {
  initialPortal?: UserRole;
  onSelectLoginIntent?: (portal: UserRole) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  initialPortal = 'kasir',
  onSelectLoginIntent,
}) => {
  const [portal, setPortal] = useState<UserRole>(initialPortal);
  const [cashierEmailHint, setCashierEmailHint] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const switchPortal = (next: UserRole) => {
    setPortal(next);
    setError('');
  };

  const handleSignIn = async (targetPortal: UserRole) => {
    setPortal(targetPortal);
    setLoading(true);
    setError('');
    try {
      onSelectLoginIntent?.(targetPortal);
      const provider = new GoogleAuthProvider();
      const params: Record<string, string> = { prompt: 'select_account' };
      const hint = cashierEmailHint.trim().toLowerCase();
      if (targetPortal === 'kasir' && hint && hint.includes('@')) {
        params.login_hint = hint;
      }
      provider.setCustomParameters(params);
      await signInWithPopup(auth, provider);
    } catch (err) {
      setError(formatUserFriendlyError(err));
    } finally {
      setLoading(false);
    }
  };

  const isCashierPortal = portal === 'kasir';

  return (
    <div className="min-h-screen bg-[#f6f7f9] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 py-6 flex items-center justify-between gap-4">
        <span className="text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          SablonKasir
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => switchPortal('kasir')}
            disabled={loading}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              isCashierPortal
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Login Kasir
          </button>
          <button
            type="button"
            onClick={() => switchPortal('admin')}
            disabled={loading}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              !isCashierPortal
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Login Admin
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-8 md:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start lg:items-center">
        {/* Left: Product value proposition */}
        <div className="lg:col-span-6 space-y-6">
          <h1
            className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12]"
            style={{ textWrap: 'balance' }}
          >
            Kasir, custom sablon, stok kaos, dan laporan keuangan dalam satu tempat.
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
            Dirancang khusus untuk UMKM kaos polos dan sablon DTF. Pemilik toko mengelola harga,
            stok masuk, dan laporan laba rugi lewat akun Admin, sementara karyawan langsung melayani
            transaksi lewat akun Kasir.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 pt-2 text-xs text-slate-600">
            <div className="flex items-start gap-2.5">
              <Shirt className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
              <span>Jenis kaos, warna & ukuran lengkap dengan harga otomatis.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Layers className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
              <span>Sablon DTF Logo, A5, A4, A3 & A2 dengan mockup depan/belakang/samping.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <PackageCheck className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
              <span>Stok otomatis terpotong saat checkout & riwayat barang masuk rapi.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <BarChart3 className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
              <span>Laporan omzet, HPP, pengeluaran, dan laba bersih khusus Admin.</span>
            </div>
          </div>
        </div>

        {/* Right: Dedicated Kasir / Admin Login Card */}
        <div className="lg:col-span-6 w-full max-w-md lg:ml-auto bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Role Switcher */}
          <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={() => switchPortal('kasir')}
              className={`flex items-center justify-center gap-2 py-3.5 px-4 text-xs font-semibold transition-colors border-b-2 ${
                isCashierPortal
                  ? 'bg-white text-emerald-800 border-emerald-700'
                  : 'text-slate-500 border-transparent hover:text-slate-800'
              }`}
            >
              <UserCheck className="w-4 h-4 shrink-0" />
              <span>Login Kasir</span>
            </button>
            <button
              type="button"
              onClick={() => switchPortal('admin')}
              className={`flex items-center justify-center gap-2 py-3.5 px-4 text-xs font-semibold transition-colors border-b-2 ${
                !isCashierPortal
                  ? 'bg-white text-slate-900 border-slate-900'
                  : 'text-slate-500 border-transparent hover:text-slate-800'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Login Admin</span>
            </button>
          </div>

          <div className="p-6 space-y-5">
            {isCashierPortal ? (
              <>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-semibold text-slate-900">Masuk sebagai Kasir</h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Akses khusus transaksi penjualan, pilihan sablon DTF, cetak struk, status
                    produksi, pelunasan DP, dan cek ketersediaan stok.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="cashier-email-hint"
                    className="text-xs font-medium text-slate-700 block"
                  >
                    Email Google Kasir (opsional)
                  </label>
                  <input
                    id="cashier-email-hint"
                    type="email"
                    value={cashierEmailHint}
                    onChange={(e) => setCashierEmailHint(e.target.value)}
                    placeholder="kasir@gmail.com"
                    maxLength={120}
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => handleSignIn('kasir')}
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-60"
                >
                  <span>
                    {loading ? 'Menghubungkan akun kasir...' : 'Masuk Kasir dengan Google'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="pt-4 border-t border-slate-100 space-y-1.5 text-[11px] text-slate-500 leading-relaxed">
                  <p className="font-semibold text-slate-700">Cara masuk kasir:</p>
                  <p>1. Pastikan email Google Anda sudah didaftarkan Admin di menu Pengguna.</p>
                  <p>2. Klik Masuk Kasir dengan Google dan pilih email kasir Anda.</p>
                  <p>3. Anda otomatis diarahkan ke layar kasir tanpa akses HPP atau laporan laba.</p>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-semibold text-slate-900">Masuk sebagai Admin</h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Akses penuh untuk mengelola katalog harga & HPP kaos, tarif sablon DTF, stok
                    masuk/opname, laporan keuangan otomatis, nama toko/background, dan akun kasir.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleSignIn('admin')}
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60"
                >
                  <span>
                    {loading ? 'Menghubungkan akun admin...' : 'Masuk Admin dengan Google'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="pt-4 border-t border-slate-100 space-y-1.5 text-[11px] text-slate-500 leading-relaxed">
                  <p className="font-semibold text-slate-700">Informasi akses:</p>
                  <p>
                    Gunakan akun Google pemilik toko atau akun Admin yang sudah didaftarkan pada
                    menu Pengguna.
                  </p>
                </div>
              </>
            )}

            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                {error}
              </p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
