import React, { useState } from 'react';
import { Edit2, Palette, Plus, Save, Trash2, X } from 'lucide-react';
import {
  PRESET_COLORS,
  PrintSizeOption,
  Product,
  SIZES,
  StockBySizeMap,
  StoreSettings,
} from '../types/pos';
import { createEmptyStockMap } from '../lib/defaults';
import { formatRupiah, getTotalStock } from '../lib/format';
import {
  createProductWithInitialStock,
  deleteProduct,
  saveProduct,
  saveStoreSettings,
} from '../lib/posActions';
import { formatUserFriendlyError } from '../lib/firebase';

interface CatalogViewProps {
  uid: string;
  products: Product[];
  settings: StoreSettings;
  hasSettingsDoc: boolean;
  onOpenThemeSettings?: () => void;
}

export const CatalogView: React.FC<CatalogViewProps> = ({
  uid,
  products,
  settings,
  hasSettingsDoc,
  onOpenThemeSettings,
}) => {
  const [tab, setTab] = useState<'kaos' | 'sablon'>('kaos');
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null
  );

  // Product modal state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [skuPrefix, setSkuPrefix] = useState('');
  const [shirtType, setShirtType] = useState('Cotton Combed 30s');
  const [colorName, setColorName] = useState('Hitam Jet');
  const [colorHex, setColorHex] = useState('#171717');
  const [colorSurcharge, setColorSurcharge] = useState(0);
  const [basePrice, setBasePrice] = useState(55000);
  const [baseCost, setBaseCost] = useState(34000);
  const [lowStockThreshold, setLowStockThreshold] = useState(5);
  const [isActive, setIsActive] = useState(true);
  const [stockBySize, setStockBySize] = useState<StockBySizeMap>(createEmptyStockMap());
  const [recordInitialExpense, setRecordInitialExpense] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);

  // Sablon & Store Settings draft
  const [draftSettings, setDraftSettings] = useState<StoreSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);

  const openNewProduct = () => {
    setEditingProduct(null);
    setSkuPrefix('');
    setShirtType('Cotton Combed 30s');
    setColorName('Hitam Jet');
    setColorHex('#171717');
    setColorSurcharge(0);
    setBasePrice(55000);
    setBaseCost(34000);
    setLowStockThreshold(5);
    setIsActive(true);
    setStockBySize(createEmptyStockMap());
    setRecordInitialExpense(false);
    setShowProductModal(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setSkuPrefix(p.skuPrefix);
    setShirtType(p.shirtType);
    setColorName(p.colorName);
    setColorHex(p.colorHex);
    setColorSurcharge(p.colorSurcharge);
    setBasePrice(p.basePrice);
    setBaseCost(p.baseCost);
    setLowStockThreshold(p.lowStockThreshold);
    setIsActive(p.isActive);
    setStockBySize({ ...p.stockBySize });
    setRecordInitialExpense(false);
    setShowProductModal(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!shirtType.trim() || !colorName.trim()) {
      setFeedback({ type: 'error', message: 'Jenis kaos dan nama warna wajib diisi.' });
      return;
    }

    const autoSku =
      skuPrefix.trim() ||
      `${shirtType.slice(0, 3).toUpperCase().replace(/[^A-Z0-9]/g, 'K')}-${colorName
        .slice(0, 3)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, 'W')}`;

    setSavingProduct(true);
    try {
      const payload = {
        skuPrefix: autoSku,
        shirtType: shirtType.trim(),
        colorName: colorName.trim(),
        colorHex,
        colorSurcharge,
        basePrice,
        baseCost,
        stockBySize,
        lowStockThreshold,
        isActive,
      };
      if (editingProduct) {
        await saveProduct(uid, payload, editingProduct.id);
        setFeedback({ type: 'success', message: 'Varian kaos berhasil diperbarui.' });
      } else {
        const hasInitialStock = getTotalStock(stockBySize) > 0;
        if (hasInitialStock) {
          await createProductWithInitialStock(
            uid,
            payload,
            'Input Katalog',
            '',
            recordInitialExpense,
            'tunai'
          );
        } else {
          await saveProduct(uid, payload);
        }
        setFeedback({ type: 'success', message: 'Varian kaos baru berhasil ditambahkan.' });
      }
      setShowProductModal(false);
    } catch (err) {
      setFeedback({ type: 'error', message: formatUserFriendlyError(err) });
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    setFeedback(null);
    try {
      await deleteProduct(p.id);
      setFeedback({
        type: 'success',
        message: `${p.shirtType} - ${p.colorName} dihapus dari katalog.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: formatUserFriendlyError(err) });
    }
  };

  const handleSaveSettings = async () => {
    setFeedback(null);
    setSavingSettings(true);
    try {
      await saveStoreSettings(
        uid,
        {
          storeName: draftSettings.storeName,
          phone: draftSettings.phone,
          address: draftSettings.address,
          receiptFooter: draftSettings.receiptFooter,
          sablonTypes: draftSettings.sablonTypes,
          printSizes: draftSettings.printSizes,
          designFees: draftSettings.designFees,
          sizeSurcharges: draftSettings.sizeSurcharges,
          priceTiers: draftSettings.priceTiers,
        },
        !hasSettingsDoc
      );
      setFeedback({ type: 'success', message: 'Tarif sablon dan profil toko berhasil disimpan.' });
    } catch (err) {
      setFeedback({ type: 'error', message: formatUserFriendlyError(err) });
    } finally {
      setSavingSettings(false);
    }
  };

  const updatePrintSize = (idx: number, patch: Partial<PrintSizeOption>) => {
    setDraftSettings((prev) => ({
      ...prev,
      printSizes: prev.printSizes.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setTab('kaos');
              setFeedback(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'kaos' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Kaos, Warna & Harga ({products.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setDraftSettings(settings);
              setTab('sablon');
              setFeedback(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'sablon'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tarif Sablon & Profil Toko
          </button>
        </div>

        {tab === 'kaos' ? (
          <button
            type="button"
            onClick={openNewProduct}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Varian Kaos</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSaveSettings}
            disabled={savingSettings}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4" />
            <span>{savingSettings ? 'Menyimpan...' : 'Simpan Semua Tarif'}</span>
          </button>
        )}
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
          <button type="button" onClick={() => setFeedback(null)} aria-label="Tutup pesan">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {tab === 'kaos' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-3 px-4 font-semibold">Jenis Kaos & SKU</th>
                  <th className="py-3 px-4 font-semibold">Warna</th>
                  <th className="py-3 px-4 font-semibold text-right">Harga Jual</th>
                  <th className="py-3 px-4 font-semibold text-right">HPP / Modal</th>
                  <th className="py-3 px-4 font-semibold text-right">Margin</th>
                  <th className="py-3 px-4 font-semibold text-right">Stok Total</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      Belum ada varian kaos. Klik Tambah Varian Kaos untuk mulai mengisi katalog.
                    </td>
                  </tr>
                ) : (
                  products.map((p) => {
                    const effectivePrice = p.basePrice + p.colorSurcharge;
                    const margin = effectivePrice - p.baseCost;
                    const totalStock = getTotalStock(p.stockBySize);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{p.shirtType}</div>
                          <div className="text-[11px] font-mono text-slate-500">{p.skuPrefix}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-4 h-4 rounded-sm border border-slate-300 shrink-0"
                              style={{ backgroundColor: p.colorHex }}
                            />
                            <span className="text-slate-800">{p.colorName}</span>
                            {p.colorSurcharge > 0 && (
                              <span className="text-[11px] font-mono tabular-nums text-blue-700">
                                +{formatRupiah(p.colorSurcharge)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatRupiah(effectivePrice)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                          {formatRupiah(p.baseCost)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 font-medium">
                          {formatRupiah(margin)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                          {totalStock} pcs
                        </td>
                        <td className="py-3 px-4">
                          <span className={p.isActive ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                            {p.isActive ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditProduct(p)}
                              className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors"
                              aria-label="Edit produk"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(p)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                              aria-label="Hapus produk"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Profil Toko */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Profil Toko & Struk
              </h3>
              {onOpenThemeSettings && (
                <button
                  type="button"
                  onClick={onOpenThemeSettings}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/70 transition-colors"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>Ubah Background</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600">Nama Usaha / Toko</label>
                <input
                  type="text"
                  value={draftSettings.storeName}
                  onChange={(e) => setDraftSettings({ ...draftSettings, storeName: e.target.value })}
                  maxLength={100}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600">Nomor WhatsApp / Telepon</label>
                <input
                  type="text"
                  value={draftSettings.phone}
                  onChange={(e) => setDraftSettings({ ...draftSettings, phone: e.target.value })}
                  maxLength={30}
                  placeholder="0812..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600">Alamat Toko</label>
                <input
                  type="text"
                  value={draftSettings.address}
                  onChange={(e) => setDraftSettings({ ...draftSettings, address: e.target.value })}
                  maxLength={240}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600">Catatan Bawah Struk</label>
                <input
                  type="text"
                  value={draftSettings.receiptFooter}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, receiptFooter: e.target.value })
                  }
                  maxLength={200}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
            </div>
          </section>

          {/* Tarif Sablon DTF (Logo, A5, A4, A3, A2) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="border-b border-slate-100 pb-2.5">
                <h3 className="text-sm font-semibold text-slate-900">
                  Harga Sablon DTF per Ukuran (All-in)
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Harga jual & modal HPP untuk masing-masing ukuran cetak Logo, A5, A4, A3, dan A2.
                </p>
              </div>
              <div className="space-y-2.5">
                <div className="grid grid-cols-12 gap-2 text-[11px] font-medium text-slate-500 px-1">
                  <span className="col-span-2">Label</span>
                  <span className="col-span-4">Ukuran / Dimensi</span>
                  <span className="col-span-3 text-right">Harga Jual (Rp)</span>
                  <span className="col-span-3 text-right">Modal HPP (Rp)</span>
                </div>
                {draftSettings.printSizes.map((ps, idx) => (
                  <div key={ps.id} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={ps.shortLabel}
                      onChange={(e) => updatePrintSize(idx, { shortLabel: e.target.value })}
                      className="col-span-2 px-2.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      value={ps.name}
                      onChange={(e) => updatePrintSize(idx, { name: e.target.value })}
                      className="col-span-4 px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                    <input
                      type="number"
                      min={0}
                      value={ps.priceAdd}
                      onChange={(e) =>
                        updatePrintSize(idx, { priceAdd: Number(e.target.value) || 0 })
                      }
                      className="col-span-3 px-2.5 py-2 text-xs text-right font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                    <input
                      type="number"
                      min={0}
                      value={ps.costAdd}
                      onChange={(e) =>
                        updatePrintSize(idx, { costAdd: Number(e.target.value) || 0 })
                      }
                      className="col-span-3 px-2.5 py-2 text-xs text-right font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                ))}
              </div>
            </section>

            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2.5">
                Tambahan Harga per Ukuran Kaos & Tier Grosir
              </h3>
              <div className="grid grid-cols-3 gap-2.5">
                {SIZES.map((sz) => (
                  <div key={sz} className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-600">+{sz} (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      value={draftSettings.sizeSurcharges[sz]}
                      onChange={(e) =>
                        setDraftSettings((prev) => ({
                          ...prev,
                          sizeSurcharges: {
                            ...prev.sizeSurcharges,
                            [sz]: Number(e.target.value) || 0,
                          },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                ))}
              </div>
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <span className="text-xs font-medium text-slate-700 block">
                  Diskon Tingkat Harga (%)
                </span>
                {draftSettings.priceTiers.map((tier, idx) => (
                  <div key={tier.id} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={tier.name}
                      onChange={(e) =>
                        setDraftSettings((prev) => ({
                          ...prev,
                          priceTiers: prev.priceTiers.map((t, i) =>
                            i === idx ? { ...t, name: e.target.value } : t
                          ),
                        }))
                      }
                      className="col-span-5 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    />
                    <input
                      type="number"
                      min={0}
                      max={80}
                      value={tier.discountPercent}
                      onChange={(e) =>
                        setDraftSettings((prev) => ({
                          ...prev,
                          priceTiers: prev.priceTiers.map((t, i) =>
                            i === idx ? { ...t, discountPercent: Number(e.target.value) || 0 } : t
                          ),
                        }))
                      }
                      className="col-span-3 px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      value={tier.minQtyNote}
                      onChange={(e) =>
                        setDraftSettings((prev) => ({
                          ...prev,
                          priceTiers: prev.priceTiers.map((t, i) =>
                            i === idx ? { ...t, minQtyNote: e.target.value } : t
                          ),
                        }))
                      }
                      placeholder="1 - 5 pcs"
                      className="col-span-4 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    />
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Modal Add/Edit Product */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProduct}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingProduct ? 'Edit Varian Kaos' : 'Tambah Varian Kaos Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="p-1 text-slate-400 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="font-medium text-slate-700 block">Jenis Kaos</label>
                  <input
                    type="text"
                    required
                    value={shirtType}
                    onChange={(e) => setShirtType(e.target.value)}
                    placeholder="Cotton Combed 30s"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 block">Kode SKU</label>
                  <input
                    type="text"
                    value={skuPrefix}
                    onChange={(e) => setSkuPrefix(e.target.value)}
                    placeholder="C30-BLK"
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="font-medium text-slate-700 block">Pilih Warna Cepat</label>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => {
                        setColorName(c.name);
                        setColorHex(c.hex);
                        setColorSurcharge(c.surcharge);
                      }}
                      className="inline-flex items-center gap-1.5 px-2 py-1 border border-slate-200 rounded-md hover:bg-slate-50"
                    >
                      <span
                        className="w-3 h-3 rounded-sm border border-slate-300"
                        style={{ backgroundColor: c.hex }}
                      />
                      <span className="text-[11px]">{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 block">Nama Warna</label>
                  <input
                    type="text"
                    required
                    value={colorName}
                    onChange={(e) => setColorName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 block">Kode Hex</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={colorHex}
                      onChange={(e) => setColorHex(e.target.value)}
                      className="w-9 h-9 p-0.5 border border-slate-200 rounded-lg cursor-pointer"
                    />
                    <input
                      type="text"
                      value={colorHex}
                      onChange={(e) => setColorHex(e.target.value)}
                      className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 block">Tambahan Warna (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    value={colorSurcharge}
                    onChange={(e) => setColorSurcharge(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 block">Harga Jual Polos (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={basePrice}
                    onChange={(e) => setBasePrice(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 block">Harga Modal / HPP (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={baseCost}
                    onChange={(e) => setBaseCost(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 block">Batas Stok Menipis</label>
                  <input
                    type="number"
                    min={0}
                    value={lowStockThreshold}
                    onChange={(e) => setLowStockThreshold(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <label className="font-medium text-slate-700 block">
                  {editingProduct ? 'Jumlah Stok per Ukuran' : 'Stok Awal per Ukuran'}
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {SIZES.map((sz) => (
                    <div key={sz} className="space-y-1">
                      <label className="text-[11px] text-slate-500 block text-center">{sz}</label>
                      <input
                        type="number"
                        min={0}
                        value={stockBySize[sz]}
                        onChange={(e) =>
                          setStockBySize((prev) => ({
                            ...prev,
                            [sz]: Math.max(0, Math.round(Number(e.target.value) || 0)),
                          }))
                        }
                        className="w-full px-2 py-1.5 text-center font-mono tabular-nums border border-slate-200 rounded-lg"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span className="text-slate-700">Tampilkan aktif di Kasir</span>
                </label>

                {!editingProduct && (
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recordInitialExpense}
                      onChange={(e) => setRecordInitialExpense(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span className="text-slate-700">Catat stok awal sebagai pengeluaran bahan</span>
                  </label>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingProduct}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                {savingProduct ? 'Menyimpan...' : editingProduct ? 'Simpan Perubahan' : 'Simpan Kaos'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
