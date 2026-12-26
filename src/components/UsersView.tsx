import React, { useMemo, useState } from 'react';
import { Check, Copy, Eye, Plus, ShieldCheck, Trash2, UserCheck, X } from 'lucide-react';
import { STAFF_ROLE_LABELS, StaffMember, UserRole } from '../types/pos';
import { addStaffMember, deleteStaffMember, updateStaffMember } from '../lib/posActions';
import { formatUserFriendlyError } from '../lib/firebase';
import { formatDateID } from '../lib/format';

interface UsersViewProps {
  storeOwnerId: string;
  currentUserEmail: string;
  staffMembers: StaffMember[];
  onSwitchToCashierPreview: () => void;
}

export const UsersView: React.FC<UsersViewProps> = ({
  storeOwnerId,
  currentUserEmail,
  staffMembers,
  onSwitchToCashierPreview,
}) => {
  const [showModal, setShowModal] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('kasir');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null
  );

  const cashierLoginUrl = useMemo(() => {
    if (typeof window === 'undefined') return '?login=kasir';
    return `${window.location.origin}${window.location.pathname}?login=kasir`;
  }, []);

  const handleCopyCashierLink = async () => {
    try {
      await navigator.clipboard.writeText(cashierLoginUrl);
      setCopiedLink(true);
      setFeedback({
        type: 'success',
        message: 'Link login Kasir berhasil disalin. Kirimkan ke karyawan kasir Anda.',
      });
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setFeedback({
        type: 'error',
        message: `Salin manual link berikut: ${cashierLoginUrl}`,
      });
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!displayName.trim() || !cleanEmail || !cleanEmail.includes('@')) {
      setFeedback({ type: 'error', message: 'Nama dan email Google yang valid wajib diisi.' });
      return;
    }
    if (staffMembers.some((s) => s.email === cleanEmail)) {
      setFeedback({ type: 'error', message: 'Email tersebut sudah terdaftar sebagai pengguna.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      await addStaffMember(storeOwnerId, {
        displayName: displayName.trim(),
        email: cleanEmail,
        role,
        isActive: true,
      });
      setDisplayName('');
      setEmail('');
      setRole('kasir');
      setShowModal(false);
      setFeedback({
        type: 'success',
        message: `Akun ${STAFF_ROLE_LABELS[role]} (${cleanEmail}) berhasil ditambahkan.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: formatUserFriendlyError(err) });
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (member: StaffMember, nextRole: UserRole) => {
    if (member.role === nextRole) return;
    setBusyId(member.id);
    setFeedback(null);
    try {
      await updateStaffMember(member.id, {
        ownerId: member.ownerId,
        email: member.email,
        displayName: member.displayName,
        role: nextRole,
        isActive: member.isActive,
      });
      setFeedback({
        type: 'success',
        message: `Hak akses ${member.displayName} diubah menjadi ${STAFF_ROLE_LABELS[nextRole]}.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: formatUserFriendlyError(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (member: StaffMember) => {
    setBusyId(member.id);
    setFeedback(null);
    try {
      await updateStaffMember(member.id, {
        ownerId: member.ownerId,
        email: member.email,
        displayName: member.displayName,
        role: member.role,
        isActive: !member.isActive,
      });
      setFeedback({
        type: 'success',
        message: member.isActive
          ? `Akses ${member.displayName} dinonaktifkan.`
          : `Akses ${member.displayName} diaktifkan kembali.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: formatUserFriendlyError(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (member: StaffMember) => {
    setBusyId(member.id);
    setFeedback(null);
    try {
      await deleteStaffMember(member.id);
      setFeedback({
        type: 'success',
        message: `${member.displayName} dihapus dari daftar pengguna toko.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: formatUserFriendlyError(err) });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Manajemen User Admin & Kasir
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tambahkan akun Google karyawan agar mereka bisa login sesuai hak aksesnya.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyCashierLink}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Link Tersalin' : 'Salin Link Kasir'}</span>
          </button>
          <button
            type="button"
            onClick={onSwitchToCashierPreview}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Coba Tampilan Kasir</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setShowModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah User</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs font-medium flex items-center justify-between ${
            feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{feedback.message}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Tutup">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Role Summary Comparison */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-3.5">
          <div className="p-2 rounded-lg bg-slate-100 text-slate-800 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1 text-xs">
            <h3 className="font-semibold text-slate-900">Role Admin</h3>
            <p className="text-slate-600 leading-relaxed">
              Akses penuh: Kasir, ubah harga/HPP & tarif sablon DTF, catat barang masuk/opname,
              kelola transaksi, laporan keuangan & pengeluaran, ubah nama toko/background, serta
              kelola user Admin/Kasir.
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-3.5">
          <div className="p-2 rounded-lg bg-blue-50 text-blue-700 shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1 text-xs">
            <h3 className="font-semibold text-slate-900">Role Kasir</h3>
            <p className="text-slate-600 leading-relaxed">
              Fokus operasional kasir: buat transaksi & pilih Sablon DTF, cetak struk, ubah status
              produksi, lunasi DP, dan lihat ketersediaan stok. Tidak bisa melihat HPP, laba,
              laporan keuangan, atau mengubah harga.
            </p>
          </div>
        </div>
      </div>

      {/* Link Login Khusus Kasir */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-semibold text-slate-900">Link Login Khusus Kasir</p>
          <p className="text-[11px] font-mono text-slate-500 truncate">{cashierLoginUrl}</p>
        </div>
        <button
          type="button"
          onClick={handleCopyCashierLink}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
        >
          {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedLink ? 'Tersalin' : 'Salin Link'}</span>
        </button>
      </div>

      {/* Daftar Pengguna */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-3 px-4 font-semibold">Nama & Email Google</th>
                <th className="py-3 px-4 font-semibold">Role</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Ditambahkan</th>
                <th className="py-3 px-4 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {/* Primary Owner Row */}
              <tr className="bg-slate-50/40">
                <td className="py-3 px-4">
                  <div className="font-semibold text-slate-900">Pemilik Toko (Utama)</div>
                  <div className="text-[11px] font-mono text-slate-500">{currentUserEmail}</div>
                </td>
                <td className="py-3 px-4 font-semibold text-slate-900">Admin</td>
                <td className="py-3 px-4 text-emerald-700 font-medium">Aktif</td>
                <td className="py-3 px-4 text-slate-500">-</td>
                <td className="py-3 px-4 text-right text-[11px] text-slate-400">Akun Utama</td>
              </tr>

              {staffMembers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Belum ada user Kasir atau Admin tambahan. Klik Tambah User untuk mendaftarkan
                    email Google karyawan.
                  </td>
                </tr>
              ) : (
                staffMembers.map((member) => (
                  <tr key={member.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{member.displayName}</div>
                      <div className="text-[11px] font-mono text-slate-500">{member.email}</div>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={member.role}
                        disabled={busyId === member.id}
                        onChange={(e) => handleRoleChange(member, e.target.value as UserRole)}
                        className="px-2.5 py-1 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:border-blue-700"
                      >
                        <option value="kasir">Kasir</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        disabled={busyId === member.id}
                        onClick={() => handleToggleActive(member)}
                        className={`text-xs font-medium underline underline-offset-2 ${
                          member.isActive ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {member.isActive ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-slate-500">
                      {formatDateID(member.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={busyId === member.id}
                        onClick={() => handleDelete(member)}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                        aria-label="Hapus pengguna"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tambah User */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleAdd}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">Tambah User Baru</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-400 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              <div className="space-y-1">
                <label className="font-medium text-slate-700 block">Nama Karyawan</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Mis: Budi (Kasir Pagi)"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-slate-700 block">Email Akun Google</label>
                <input
                  type="email"
                  required
                  maxLength={120}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="kasir@gmail.com"
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-slate-700 block">Pilih Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-700"
                >
                  <option value="kasir">Kasir (Operasional POS, Stok Lihat, Transaksi)</option>
                  <option value="admin">Admin (Akses Penuh)</option>
                </select>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Setelah disimpan, karyawan tinggal membuka aplikasi ini dan klik{' '}
                <strong>Masuk dengan Google</strong> memakai email tersebut.
              </p>
            </div>
            <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                {saving ? 'Menyimpan...' : 'Simpan User'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
