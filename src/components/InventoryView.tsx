import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  MOVEMENT_REASON_LABELS,
  MOVEMENT_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  Product,
  SIZES,
  SizeKey,
  StockMovement,
  StockMovementReason,
  StockMovementType,
} from '../types/pos';
import {
  exportToCsv,
  formatDateTimeID,
  formatRupiah,
  getLocalDateKey,
  getTotalStock,
  timestampToDate,
} from '../lib/format';
import { recordStockMovement } from '../lib/posActions';
import { formatUserFriendlyError } from '../lib/firebase';

interface InventoryViewProps {
  uid: string;
  products: Product[];
  movements: StockMovement[];
  isAdmin?: boolean;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  uid,
  products,
  movements,
  isAdmin = true,
}) => {
  const [subTab, setSubTab] = useState<'stok' | 'riwayat'>('stok');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | StockMovementType>('all');
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null
  );

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState<StockMovementType>('in');
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [reason, setReason] = useState<StockMovementReason>('restock');
  const [sizeInputs, setSizeInputs] = useState<Record<SizeKey, string>>({
    S: '',
    M: '',
    L: '',
    XL: '',
    XXL: '',
    '3XL': '',
  });
  const [unitCost, setUnitCost] = useState<number>(0);
  const [updateBaseCost, setUpdateBaseCost] = useState<boolean>(false);
  const [supplierName, setSupplierName] = useState<string>('');
  const [referenceNo, setReferenceNo] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [recordAsExpense, setRecordAsExpense] = useState<boolean>(true);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('transfer');
  const [saving, setSaving] = useState<boolean>(false);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) ?? products[0] ?? null,
    [products, selectedProductId]
  );

  // KPIs
  const summary = useMemo(() => {
    const todayKey = getLocalDateKey(new Date());
    let totalUnits = 0;
    let totalAssetValue = 0;
    let lowStockSkuCount = 0;

    for (const p of products) {
      for (const sz of SIZES) {
        const qty = Number(p.stockBySize[sz] || 0);
        totalUnits += qty;
        totalAssetValue += qty * p.baseCost;
        if (qty <= p.lowStockThreshold) lowStockSkuCount += 1;
      }
    }

    let inToday = 0;
    let outToday = 0;
    for (const m of movements) {
      if (getLocalDateKey(timestampToDate(m.createdAt)) === todayKey) {
        if (m.delta > 0) inToday += m.delta;
        if (m.delta < 0) outToday += Math.abs(m.delta);
      }
    }

    return { totalUnits, totalAssetValue, lowStockSkuCount, inToday, outToday };
  }, [products, movements]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.shirtType.toLowerCase().includes(q) ||
        p.colorName.toLowerCase().includes(q) ||
        p.skuPrefix.toLowerCase().includes(q)
    );
  }, [products, search]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((m) => {
      if (typeFilter !== 'all' && m.type !== typeFilter) return false;
      if (!q) return true;
      return (
        m.productLabel.toLowerCase().includes(q) ||
        m.referenceNo.toLowerCase().includes(q) ||
        m.supplierName.toLowerCase().includes(q) ||
        m.notes.toLowerCase().includes(q)
      );
    });
  }, [movements, typeFilter, search]);

  const openMovementModal = (mode: StockMovementType, product?: Product) => {
    const target = product ?? products[0] ?? null;
    if (!target) return;
    setModalMode(mode);
    setSelectedProductId(target.id);
    setReason(mode === 'in' ? 'restock' : mode === 'out' ? 'damaged' : 'opname');
    setSizeInputs(
      mode === 'adjustment'
        ? {
            S: String(target.stockBySize.S || 0),
            M: String(target.stockBySize.M || 0),
            L: String(target.stockBySize.L || 0),
            XL: String(target.stockBySize.XL || 0),
            XXL: String(target.stockBySize.XXL || 0),
            '3XL': String(target.stockBySize['3XL'] || 0),
          }
        : { S: '', M: '', L: '', XL: '', XXL: '', '3XL': '' }
    );
    setUnitCost(target.baseCost);
    setUpdateBaseCost(false);
    setSupplierName('');
    setReferenceNo('');
    setNotes('');
    setRecordAsExpense(mode === 'in');
    setPaymentMethod('transfer');
    setFeedback(null);
    setShowModal(true);
  };

  const handleSubmitMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;

    const entries: { size: SizeKey; quantity: number }[] = [];
    for (const sz of SIZES) {
      const raw = sizeInputs[sz].trim();
      if (raw === '') continue;
      const num = Math.round(Number(raw));
      if (!Number.isFinite(num)) continue;
      if (modalMode === 'adjustment') {
        if (num !== selectedProduct.stockBySize[sz]) {
          entries.push({ size: sz, quantity: Math.max(0, num) });
        }
      } else if (num > 0) {
        entries.push({ size: sz, quantity: num });
      }
    }

    if (entries.length === 0) {
      setFeedback({ type: 'error', message: 'Isi jumlah minimal pada satu ukuran kaos.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      await recordStockMovement(uid, {
        product: selectedProduct,
        entries,
        type: modalMode,
        reason,
        unitCost,
        updateBaseCost,
        supplierName,
        referenceNo,
        notes,
        recordAsExpense: modalMode === 'in' && recordAsExpense,
        paymentMethod,
      });
      setShowModal(false);
      setFeedback({
        type: 'success',
        message:
          modalMode === 'in'
            ? `Barang masuk untuk ${selectedProduct.shirtType} ${selectedProduct.colorName} berhasil dicatat.`
            : `Perubahan stok ${selectedProduct.shirtType} ${selectedProduct.colorName} berhasil disimpan.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: formatUserFriendlyError(err) });
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    exportToCsv(
      `riwayat-stok-${getLocalDateKey(new Date())}.csv`,
      isAdmin
        ? [
            'Tanggal',
            'Jenis',
            'Alasan',
            'Produk',
            'Ukuran',
            'Jumlah',
            'Perubahan',
            'Stok Sesudah',
            'Harga Modal',
            'Total Nilai',
            'Supplier',
            'No. Referensi',
            'Catatan',
          ]
        : [
            'Tanggal',
            'Jenis',
            'Alasan',
            'Produk',
            'Ukuran',
            'Jumlah',
            'Perubahan',
            'Stok Sesudah',
            'Supplier',
            'No. Referensi',
            'Catatan',
          ],
      filteredMovements.map((m) =>
        isAdmin
          ? [
              formatDateTimeID(m.createdAt),
              MOVEMENT_TYPE_LABELS[m.type],
              MOVEMENT_REASON_LABELS[m.reason],
              m.productLabel,
              m.size,
              m.quantity,
              m.delta,
              m.stockAfter,
              m.unitCost,
              m.totalValue,
              m.supplierName,
              m.referenceNo,
              m.notes,
            ]
          : [
              formatDateTimeID(m.createdAt),
              MOVEMENT_TYPE_LABELS[m.type],
              MOVEMENT_REASON_LABELS[m.reason],
              m.productLabel,
              m.size,
              m.quantity,
              m.delta,
              m.stockAfter,
              m.supplierName,
              m.referenceNo,
              m.notes,
            ]
      )
    );
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className={`grid grid-cols-2 ${isAdmin ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-4`}>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Stok Kaos</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {summary.totalUnits.toLocaleString('id-ID')} pcs
          </p>
        </div>
        {isAdmin && (
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Nilai Aset Persediaan (HPP)</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatRupiah(summary.totalAssetValue)}
            </p>
          </div>
        )}
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Masuk / Keluar Hari Ini</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            <span className="text-emerald-700">+{summary.inToday}</span>
            <span className="text-slate-300 mx-1.5">/</span>
            <span className="text-red-700">-{summary.outToday}</span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">SKU Ukuran Menipis</p>
          <p className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {summary.lowStockSkuCount} SKU
          </p>
        </div>
      </div>

      {/* Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setSubTab('stok')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'stok' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Stok per Ukuran
            </button>
            <button
              type="button"
              onClick={() => setSubTab('riwayat')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'riwayat' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Riwayat Keluar Masuk ({movements.length})
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kaos, warna, nota..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg w-52 focus:outline-none focus:border-blue-700"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subTab === 'riwayat' && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => openMovementModal('out')}
                disabled={products.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <ArrowUpRight className="w-3.5 h-3.5 text-red-600" />
                <span>Barang Keluar / Opname</span>
              </button>
              <button
                type="button"
                onClick={() => openMovementModal('in')}
                disabled={products.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                <span>Catat Barang Masuk</span>
              </button>
            </>
          )}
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

      {subTab === 'stok' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-3 px-4 font-semibold">Varian Kaos</th>
                  {SIZES.map((sz) => (
                    <th key={sz} className="py-3 px-3 font-semibold text-right">
                      {sz}
                    </th>
                  ))}
                  <th className="py-3 px-4 font-semibold text-right">Total</th>
                  {isAdmin && <th className="py-3 px-4 font-semibold text-right">Aksi Cepat</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={isAdmin ? 9 : 8} className="py-10 text-center text-slate-500">
                      Tidak ada varian kaos ditemukan.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => {
                    const total = getTotalStock(p.stockBySize);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-4 h-4 rounded-sm border border-slate-300 shrink-0"
                              style={{ backgroundColor: p.colorHex }}
                            />
                            <div>
                              <div className="font-semibold text-slate-900">
                                {p.shirtType} · {p.colorName}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                {isAdmin
                                  ? `${p.skuPrefix} · Modal ${formatRupiah(p.baseCost)}`
                                  : p.skuPrefix}
                              </div>
                            </div>
                          </div>
                        </td>
                        {SIZES.map((sz) => {
                          const qty = Number(p.stockBySize[sz] || 0);
                          const isOut = qty === 0;
                          const isLow = qty > 0 && qty <= p.lowStockThreshold;
                          return (
                            <td
                              key={sz}
                              className={`py-3 px-3 text-right font-mono tabular-nums ${
                                isOut
                                  ? 'text-red-600 font-semibold'
                                  : isLow
                                    ? 'text-amber-700 font-semibold'
                                    : 'text-slate-800'
                              }`}
                            >
                              {qty}
                            </td>
                          );
                        })}
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                          {total}
                        </td>
                        {isAdmin && (
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openMovementModal('in', p)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 whitespace-nowrap"
                              >
                                <Plus className="w-3 h-3" /> Masuk
                              </button>
                              <button
                                type="button"
                                onClick={() => openMovementModal('adjustment', p)}
                                className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                              >
                                Opname
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500">
            Angka merah menandakan stok habis (0 pcs), angka kuning menandakan stok di bawah batas
            minimum.
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'in', 'out', 'adjustment'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  typeFilter === t
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t === 'all' ? 'Semua Mutasi' : MOVEMENT_TYPE_LABELS[t]}
              </button>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-3 px-4 font-semibold">Tanggal</th>
                    <th className="py-3 px-4 font-semibold">Jenis & Alasan</th>
                    <th className="py-3 px-4 font-semibold">Produk & Ukuran</th>
                    <th className="py-3 px-4 font-semibold text-right">Perubahan</th>
                    <th className="py-3 px-4 font-semibold text-right">Stok Akhir</th>
                    {isAdmin && <th className="py-3 px-4 font-semibold text-right">Nilai Modal</th>}
                    <th className="py-3 px-4 font-semibold">Ref / Supplier / Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMovements.length === 0 ? (
                    <tr>
                      <td colSpan={isAdmin ? 7 : 6} className="py-10 text-center text-slate-500">
                        Belum ada riwayat mutasi keluar-masuk barang.
                      </td>
                    </tr>
                  ) : (
                    filteredMovements.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-[11px] text-slate-600 whitespace-nowrap">
                          {formatDateTimeID(m.createdAt)}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              m.type === 'in'
                                ? 'text-emerald-700'
                                : m.type === 'out'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {MOVEMENT_TYPE_LABELS[m.type]}
                          </span>
                          <span className="text-slate-400 mx-1">·</span>
                          <span className="text-slate-600">{MOVEMENT_REASON_LABELS[m.reason]}</span>
                        </td>
                        <td className="py-2.5 px-4">
                          <span className="font-medium text-slate-900">{m.productLabel}</span>
                          <span className="text-slate-400 mx-1">·</span>
                          <span className="font-mono text-slate-700">{m.size}</span>
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${
                            m.delta > 0
                              ? 'text-emerald-700'
                              : m.delta < 0
                                ? 'text-red-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {m.delta > 0 ? `+${m.delta}` : m.delta}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                          {m.stockAfter}
                        </td>
                        {isAdmin && (
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                            {formatRupiah(m.totalValue)}
                          </td>
                        )}
                        <td className="py-2.5 px-4 text-slate-600 max-w-xs truncate">
                          {[m.referenceNo, m.supplierName, m.notes].filter(Boolean).join(' · ') || '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Record Stock In / Out / Adjustment */}
      {showModal && selectedProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitMovement}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                {modalMode === 'in'
                  ? 'Catat Barang Masuk (Restock)'
                  : modalMode === 'out'
                    ? 'Catat Barang Keluar Manual'
                    : 'Stok Opname / Penyesuaian'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-400 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="flex gap-1.5 p-1 bg-slate-100 rounded-lg">
                {(['in', 'out', 'adjustment'] as StockMovementType[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setModalMode(mode);
                      setReason(mode === 'in' ? 'restock' : mode === 'out' ? 'damaged' : 'opname');
                      if (mode === 'adjustment') {
                        setSizeInputs({
                          S: String(selectedProduct.stockBySize.S || 0),
                          M: String(selectedProduct.stockBySize.M || 0),
                          L: String(selectedProduct.stockBySize.L || 0),
                          XL: String(selectedProduct.stockBySize.XL || 0),
                          XXL: String(selectedProduct.stockBySize.XXL || 0),
                          '3XL': String(selectedProduct.stockBySize['3XL'] || 0),
                        });
                      } else {
                        setSizeInputs({ S: '', M: '', L: '', XL: '', XXL: '', '3XL': '' });
                      }
                    }}
                    className={`flex-1 py-1.5 rounded-md font-medium transition-colors ${
                      modalMode === mode ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {MOVEMENT_TYPE_LABELS[mode]}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 block">Pilih Varian Kaos</label>
                  <select
                    value={selectedProduct.id}
                    onChange={(e) => {
                      const p = products.find((item) => item.id === e.target.value);
                      if (!p) return;
                      setSelectedProductId(p.id);
                      setUnitCost(p.baseCost);
                      if (modalMode === 'adjustment') {
                        setSizeInputs({
                          S: String(p.stockBySize.S || 0),
                          M: String(p.stockBySize.M || 0),
                          L: String(p.stockBySize.L || 0),
                          XL: String(p.stockBySize.XL || 0),
                          XXL: String(p.stockBySize.XXL || 0),
                          '3XL': String(p.stockBySize['3XL'] || 0),
                        });
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.shirtType} - {p.colorName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-slate-700 block">Alasan Mutasi</label>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value as StockMovementReason)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {modalMode === 'in' && (
                      <option value="restock">Pembelian / Restock Supplier</option>
                    )}
                    {modalMode === 'out' && (
                      <>
                        <option value="damaged">Cacat / Rusak Sablon</option>
                        <option value="return_supplier">Retur ke Supplier</option>
                      </>
                    )}
                    {modalMode === 'adjustment' && <option value="opname">Stok Opname Fisik</option>}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="font-medium text-slate-700 block">
                  {modalMode === 'adjustment'
                    ? 'Masukkan Jumlah Stok Fisik Terbaru'
                    : modalMode === 'in'
                      ? 'Jumlah Barang Masuk per Ukuran'
                      : 'Jumlah Barang Keluar per Ukuran'}
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {SIZES.map((sz) => (
                    <div key={sz} className="space-y-1">
                      <div className="text-[11px] text-center text-slate-500">
                        <span className="font-semibold text-slate-700">{sz}</span> ({selectedProduct.stockBySize[sz] || 0})
                      </div>
                      <input
                        type="number"
                        min={0}
                        value={sizeInputs[sz]}
                        onChange={(e) =>
                          setSizeInputs((prev) => ({ ...prev, [sz]: e.target.value }))
                        }
                        placeholder="0"
                        className="w-full px-2 py-1.5 text-center font-mono tabular-nums border border-slate-200 rounded-lg"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {modalMode === 'in' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-medium text-slate-700 block">Harga Beli Modal / pcs (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      value={unitCost}
                      onChange={(e) => setUnitCost(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-slate-700 block">Nama Supplier</label>
                    <input
                      type="text"
                      value={supplierName}
                      onChange={(e) => setSupplierName(e.target.value)}
                      maxLength={80}
                      placeholder="Mis: Konveksi Bandung"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 block">No. Surat Jalan / Nota</label>
                  <input
                    type="text"
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    maxLength={60}
                    placeholder="Opsional"
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 block">Catatan</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    maxLength={200}
                    placeholder="Keterangan singkat"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {modalMode === 'in' && (
                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={updateBaseCost}
                      onChange={(e) => setUpdateBaseCost(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span className="text-slate-700">
                      Perbarui harga modal (HPP) produk menjadi {formatRupiah(unitCost)}
                    </span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recordAsExpense}
                      onChange={(e) => setRecordAsExpense(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span className="text-slate-700">
                      Catat pembelian stok ini ke Laporan Arus Kas / Bahan Baku
                    </span>
                  </label>
                  {recordAsExpense && (
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
                    >
                      {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                        <option key={m} value={m}>
                          Metode Bayar: {PAYMENT_METHOD_LABELS[m]}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-lg disabled:opacity-60 ${
                  modalMode === 'in'
                    ? 'bg-emerald-700 hover:bg-emerald-800'
                    : 'bg-slate-900 hover:bg-slate-800'
                }`}
              >
                {saving ? 'Menyimpan...' : 'Simpan Mutasi Stok'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
