import React, { useMemo, useState } from 'react';
import { CheckCircle2, Printer, Search, X } from 'lucide-react';
import {
  PAYMENT_METHOD_LABELS,
  PRODUCTION_STATUS_LABELS,
  PaymentMethod,
  ProductionStatus,
  Transaction,
} from '../types/pos';
import { formatDateTimeID, formatRupiah } from '../lib/format';
import { settleDpPayment, updateTransactionStatus } from '../lib/posActions';
import { formatUserFriendlyError } from '../lib/firebase';

interface TransactionsViewProps {
  transactions: Transaction[];
  isAdmin?: boolean;
  onViewReceipt: (tx: Transaction) => void;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  transactions,
  isAdmin = true,
  onViewReceipt,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'dp' | ProductionStatus>('all');
  const [settleTarget, setSettleTarget] = useState<Transaction | null>(null);
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('tunai');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (filter === 'dp' && tx.paymentStatus !== 'dp') return false;
      if (filter !== 'all' && filter !== 'dp' && tx.productionStatus !== filter) return false;
      if (!q) return true;
      return (
        tx.invoiceNo.toLowerCase().includes(q) ||
        tx.customerName.toLowerCase().includes(q) ||
        tx.customerPhone.toLowerCase().includes(q)
      );
    });
  }, [transactions, search, filter]);

  const handleStatusChange = async (tx: Transaction, nextStatus: ProductionStatus) => {
    if (tx.productionStatus === nextStatus) return;
    setBusyId(tx.id);
    setFeedback(null);
    try {
      await updateTransactionStatus(tx.id, nextStatus, tx.notes);
      setFeedback({
        type: 'success',
        message: `Status ${tx.invoiceNo} diubah ke ${PRODUCTION_STATUS_LABELS[nextStatus]}.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: formatUserFriendlyError(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleSettleDp = async () => {
    if (!settleTarget) return;
    setBusyId(settleTarget.id);
    setFeedback(null);
    try {
      await settleDpPayment(
        settleTarget.id,
        settleMethod,
        settleTarget.totalAmount,
        settleTarget.notes
      );
      setFeedback({
        type: 'success',
        message: `Pelunasan nota ${settleTarget.invoiceNo} berhasil dicatat.`,
      });
      setSettleTarget(null);
    } catch (err) {
      setFeedback({ type: 'error', message: formatUserFriendlyError(err) });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'all', label: 'Semua' },
              { key: 'dp', label: 'Belum Lunas (DP)' },
              { key: 'antrian', label: 'Antrian' },
              { key: 'proses', label: 'Proses Sablon' },
              { key: 'selesai', label: 'Selesai' },
              { key: 'diambil', label: 'Diambil' },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                filter === f.key
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari no. nota / pelanggan..."
            className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg w-56 focus:outline-none focus:border-blue-700"
          />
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

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-3 px-4 font-semibold">Nota & Waktu</th>
                <th className="py-3 px-4 font-semibold">Pelanggan</th>
                <th className="py-3 px-4 font-semibold">Ringkasan Item</th>
                <th className="py-3 px-4 font-semibold text-right">Total</th>
                <th className="py-3 px-4 font-semibold">Pembayaran</th>
                <th className="py-3 px-4 font-semibold">Status Produksi</th>
                <th className="py-3 px-4 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Belum ada transaksi yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => {
                  const totalQty = tx.items.reduce((s, i) => s + i.quantity, 0);
                  const isTerminal =
                    tx.productionStatus === 'diambil' || tx.productionStatus === 'batal';
                  const sisa = Math.max(0, tx.totalAmount - tx.amountPaid);

                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">{tx.invoiceNo}</div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500">
                          {formatDateTimeID(tx.createdAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{tx.customerName}</div>
                        <div className="text-[11px] text-slate-500">
                          {tx.customerPhone || tx.priceTier}
                        </div>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="text-slate-800 truncate">
                          {tx.items[0]?.shirtType} · {tx.items[0]?.colorName}
                          {tx.items.length > 1 ? ` (+${tx.items.length - 1} varian)` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {totalQty} pcs ·{' '}
                          {tx.items.some((i) => i.isCustomSablon) ? 'Custom Sablon' : 'Polos'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div className="font-semibold text-slate-900">
                          {formatRupiah(tx.totalAmount)}
                        </div>
                        {isAdmin && (
                          <div className="text-[11px] text-emerald-700">
                            Laba {formatRupiah(tx.grossProfit)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div
                          className={`font-medium ${
                            tx.paymentStatus === 'paid' ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {tx.paymentStatus === 'paid' ? 'Lunas' : `DP (${formatRupiah(sisa)} sisa)`}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {isTerminal ? (
                          <span
                            className={`font-medium ${
                              tx.productionStatus === 'diambil'
                                ? 'text-slate-700'
                                : 'text-red-600'
                            }`}
                          >
                            {PRODUCTION_STATUS_LABELS[tx.productionStatus]}
                          </span>
                        ) : (
                          <select
                            value={tx.productionStatus}
                            disabled={busyId === tx.id}
                            onChange={(e) =>
                              handleStatusChange(tx, e.target.value as ProductionStatus)
                            }
                            className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:border-blue-700"
                          >
                            <option value="antrian">Antrian</option>
                            <option value="proses">Proses Sablon</option>
                            <option value="selesai">Selesai</option>
                            <option value="diambil">Diambil (Tutup)</option>
                            <option value="batal">Batalkan</option>
                          </select>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {tx.paymentStatus === 'dp' && !isTerminal && (
                            <button
                              type="button"
                              onClick={() => {
                                setSettleTarget(tx);
                                setSettleMethod(tx.paymentMethod);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Lunasi
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onViewReceipt(tx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                          >
                            <Printer className="w-3 h-3" /> Struk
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

      {/* Modal Pelunasan DP */}
      {settleTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Pelunasan {settleTarget.invoiceNo}
              </h3>
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs space-y-1.5 bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="flex justify-between">
                <span className="text-slate-500">Total Tagihan</span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatRupiah(settleTarget.totalAmount)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Sudah DP</span>
                <span className="font-mono tabular-nums">
                  {formatRupiah(settleTarget.amountPaid)}
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-200 text-amber-800 font-semibold">
                <span>Sisa Dilunasi</span>
                <span className="font-mono tabular-nums">
                  {formatRupiah(settleTarget.totalAmount - settleTarget.amountPaid)}
                </span>
              </div>
            </div>
            <div className="space-y-1 text-xs">
              <label className="font-medium text-slate-700 block">Metode Pembayaran Pelunasan</label>
              <select
                value={settleMethod}
                onChange={(e) => setSettleMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSettleDp}
                disabled={busyId === settleTarget.id}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                {busyId === settleTarget.id ? 'Menyimpan...' : 'Konfirmasi Lunas'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
