import React, { useRef, useState } from 'react';
import { ImagePlus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { StoreSettings } from '../types/pos';
import { saveStoreSettings } from '../lib/posActions';
import { formatUserFriendlyError } from '../lib/firebase';
import {
  BG_PRESETS,
  BgThemeConfig,
  compressImageToDataUrl,
  DEFAULT_BG_THEME,
} from '../lib/theme';

interface StoreThemeModalProps {
  open: boolean;
  uid: string;
  settings: StoreSettings;
  hasSettingsDoc: boolean;
  bgTheme: BgThemeConfig;
  onChangeBgTheme: (next: BgThemeConfig) => void;
  onClose: () => void;
}

export const StoreThemeModal: React.FC<StoreThemeModalProps> = ({
  open,
  uid,
  settings,
  hasSettingsDoc,
  bgTheme,
  onChangeBgTheme,
  onClose,
}) => {
  const [storeName, setStoreName] = useState(settings.storeName);
  const [phone, setPhone] = useState(settings.phone);
  const [address, setAddress] = useState(settings.address);
  const [receiptFooter, setReceiptFooter] = useState(settings.receiptFooter);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const handleUploadBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setFeedback({ type: 'error', message: 'Ukuran foto maksimal 6 MB.' });
      return;
    }
    setFeedback(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, 1280);
      onChangeBgTheme({
        ...bgTheme,
        presetId: 'image',
        bgImageDataUrl: dataUrl,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal memuat gambar.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = storeName.trim();
    if (!cleanName) {
      setFeedback({ type: 'error', message: 'Nama toko wajib diisi.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      await saveStoreSettings(
        uid,
        {
          storeName: cleanName,
          phone: phone.trim(),
          address: address.trim(),
          receiptFooter: receiptFooter.trim(),
          sablonTypes: settings.sablonTypes,
          printSizes: settings.printSizes,
          designFees: settings.designFees,
          sizeSurcharges: settings.sizeSurcharges,
          priceTiers: settings.priceTiers,
        },
        !hasSettingsDoc
      );
      setFeedback({ type: 'success', message: 'Nama toko dan background berhasil disimpan.' });
      setTimeout(() => onClose(), 350);
    } catch (err) {
      setFeedback({ type: 'error', message: formatUserFriendlyError(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Ubah Nama Toko & Background
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            aria-label="Tutup pengaturan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* Nama Toko & Profil */}
          <div className="space-y-3">
            <h4 className="font-semibold text-slate-900">Identitas Toko</h4>
            <div className="space-y-1">
              <label className="font-medium text-slate-600 block">Nama Toko</label>
              <input
                type="text"
                required
                maxLength={100}
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="Mis: Berkah Sablon DTF"
                className="w-full px-3 py-2 text-sm font-medium border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-medium text-slate-600 block">No. WhatsApp / Telp</label>
                <input
                  type="text"
                  maxLength={30}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0812..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-slate-600 block">Alamat Singkat</label>
                <input
                  type="text"
                  maxLength={240}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Jl. ..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-medium text-slate-600 block">Catatan Footer Struk</label>
              <input
                type="text"
                maxLength={200}
                value={receiptFooter}
                onChange={(e) => setReceiptFooter(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          {/* Background Aplikasi */}
          <div className="space-y-3 pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <h4 className="font-semibold text-slate-900">Background Aplikasi</h4>
              <button
                type="button"
                onClick={() => onChangeBgTheme(DEFAULT_BG_THEME)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900"
              >
                <RotateCcw className="w-3 h-3" /> Reset Default
              </button>
            </div>

            {/* Preset Warna */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {BG_PRESETS.map((preset) => {
                const active =
                  !bgTheme.bgImageDataUrl && bgTheme.bgColor.toLowerCase() === preset.color.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onChangeBgTheme({
                        ...bgTheme,
                        presetId: preset.id,
                        bgColor: preset.color,
                        bgImageDataUrl: '',
                      })
                    }
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors ${
                      active
                        ? 'border-blue-700 bg-blue-50/70 font-semibold text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-sm shrink-0 border"
                      style={{
                        backgroundColor: preset.color,
                        borderColor: preset.swatchBorder,
                      }}
                    />
                    <span className="truncate text-[11px]">{preset.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Custom Color Picker */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <label className="font-medium text-slate-600">Warna Bebas (Custom)</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={bgTheme.bgColor}
                  onChange={(e) =>
                    onChangeBgTheme({
                      ...bgTheme,
                      presetId: 'custom',
                      bgColor: e.target.value,
                      bgImageDataUrl: '',
                    })
                  }
                  className="w-9 h-8 p-0.5 border border-slate-200 rounded-md cursor-pointer bg-white"
                  aria-label="Pilih warna background"
                />
                <span className="font-mono text-[11px] text-slate-600 uppercase w-16">
                  {bgTheme.bgColor}
                </span>
              </div>
            </div>

            {/* Upload Gambar Background */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleUploadBg}
                className="hidden"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{bgTheme.bgImageDataUrl ? 'Ganti Gambar Background' : 'Upload Gambar Background'}</span>
                </button>
                {bgTheme.bgImageDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeBgTheme({
                        ...bgTheme,
                        presetId: 'slate',
                        bgImageDataUrl: '',
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Hapus Gambar
                  </button>
                )}
              </div>

              {bgTheme.bgImageDataUrl && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>Lapisan Penyesuaian (Supaya Tulisan Tetap Jelas)</span>
                    <span className="font-mono tabular-nums">
                      {Math.round(bgTheme.overlayOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={85}
                    value={Math.round(bgTheme.overlayOpacity * 100)}
                    onChange={(e) =>
                      onChangeBgTheme({
                        ...bgTheme,
                        overlayOpacity: Number(e.target.value) / 100,
                      })
                    }
                    className="w-full accent-blue-700"
                  />
                </div>
              )}
              <p className="text-[11px] text-slate-500">
                Perubahan background langsung tampil di layar dan tersimpan otomatis di browser ini.
              </p>
            </div>
          </div>

          {feedback && (
            <div
              className={`px-3 py-2 rounded-lg border text-xs font-medium ${
                feedback.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {feedback.message}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
          >
            Tutup
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Nama Toko'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
