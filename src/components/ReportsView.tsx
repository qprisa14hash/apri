import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Plus, Printer, Trash2, X } from 'lucide-react';
import {
  EXPENSE_CATEGORY_LABELS,
  Expense,
  ExpenseCategory,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  StoreSettings,
  Transaction,
} from '../types/pos';
import {
  exportToCsv,
  formatDateID,
  formatRupiah,
  getLocalDateKey,
  timestampToDate,
} from '../lib/format';
import { deleteExpense, saveExpense } from '../lib/posActions';
import { formatUserFriendlyError } from '../lib/firebase';

interface ReportsViewProps {
  uid: string;
  transactions: Transaction[];
  expenses: Expense[];
  settings: StoreSettings;
}

type PeriodKey = 'today' | '7d' | '30d' | 'month' | 'all';

export const ReportsView: React.FC<ReportsViewProps> = ({
  uid,
  transactions,
  expenses,
  settings,
}) => {
  const [period, setPeriod] = useState<PeriodKey>('30d');
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('tinta_sablon');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState<PaymentMethod>('tunai');
  const [expRef, setExpRef] = useState('');
  const [savingExpense, setSavingExpense] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null
  );

  const inPeriod = (date: Date): boolean => {
    if (period === 'all') return true;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (period === 'today') return date >= startOfToday;
    if (period === '7d') {
      const start = new Date(startOfToday);
      start.setDate(start.getDate() - 6);
      return date >= start;
    }
    if (period === '30d') {
      const start = new Date(startOfToday);
      start.setDate(start.getDate() - 29);
      return date >= start;
    }
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    return date >= startOfMonth;
  };

  const validTransactions = useMemo(
    () =>
      transactions.filter(
        (tx) => tx.productionStatus !== 'batal' && inPeriod(timestampToDate(tx.createdAt))
      ),
    [transactions, period]
  );

  const periodExpenses = useMemo(
    () => expenses.filter((ex) => inPeriod(timestampToDate(ex.createdAt))),
    [expenses, period]
  );

  // Automatic Financial P&L Calculations
  const metrics = useMemo(() => {
    let omzet = 0;
    let totalHpp = 0;
    let totalQtySold = 0;
    let cashReceived = 0;
    let outstandingDp = 0;

    const byPayment: Record<PaymentMethod, number> = {
      tunai: 0,
      qris: 0,
      transfer: 0,
      ewallet: 0,
    };
    const byShirtType = new Map<string, { name: string; qty: number; revenue: number; profit: number }>();
    const byDay = new Map<string, { dateKey: string; label: string; omzet: number; labaKotor: number }>();

    for (const tx of validTransactions) {
      omzet += tx.totalAmount;
      totalHpp += tx.totalCost;
      cashReceived += tx.paymentStatus === 'paid' ? tx.totalAmount : tx.amountPaid;
      if (tx.paymentStatus === 'dp') {
        outstandingDp += Math.max(0, tx.totalAmount - tx.amountPaid);
      }
      byPayment[tx.paymentMethod] += tx.paymentStatus === 'paid' ? tx.totalAmount : tx.amountPaid;

      const d = timestampToDate(tx.createdAt);
      const dayKey = getLocalDateKey(d);
      const dayLabel = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
      const dayEntry = byDay.get(dayKey) ?? { dateKey: dayKey, label: dayLabel, omzet: 0, labaKotor: 0 };
      dayEntry.omzet += tx.totalAmount;
      dayEntry.labaKotor += tx.grossProfit;
      byDay.set(dayKey, dayEntry);

      for (const item of tx.items) {
        totalQtySold += item.quantity;
        const curr = byShirtType.get(item.shirtType) ?? {
          name: item.shirtType,
          qty: 0,
          revenue: 0,
          profit: 0,
        };
        curr.qty += item.quantity;
        curr.revenue += item.lineTotal;
        curr.profit += item.lineTotal - item.lineCost;
        byShirtType.set(item.shirtType, curr);
      }
    }

    // Separate operating expenses from raw-material stock restocks so P&L doesn't double-count COGS
    let operatingExpenses = 0;
    let stockPurchases = 0;
    for (const ex of periodExpenses) {
      if (ex.category === 'bahan_baku') {
        stockPurchases += ex.amount;
      } else {
        operatingExpenses += ex.amount;
      }
    }

    const grossProfit = omzet - totalHpp;
    const netProfit = grossProfit - operatingExpenses;
    const netMarginPct = omzet > 0 ? ((netProfit / omzet) * 100).toFixed(1) : '0.0';
    const grossMarginPct = omzet > 0 ? ((grossProfit / omzet) * 100).toFixed(1) : '0.0';
    const netCashFlow = cashReceived - operatingExpenses - stockPurchases;

    const chartData = Array.from(byDay.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    const topProducts = Array.from(byShirtType.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    return {
      omzet,
      totalHpp,
      grossProfit,
      grossMarginPct,
      operatingExpenses,
      stockPurchases,
      netProfit,
      netMarginPct,
      totalQtySold,
      cashReceived,
      outstandingDp,
      netCashFlow,
      byPayment,
      chartData,
      topProducts,
    };
  }, [validTransactions, periodExpenses]);

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Math.round(Number(expAmount || 0));
    if (!expDesc.trim() || amountNum <= 0) {
      setFeedback({ type: 'error', message: 'Keterangan dan nominal biaya wajib diisi benar.' });
      return;
    }
    setSavingExpense(true);
    setFeedback(null);
    try {
      await saveExpense(uid, {
        category: expCategory,
        description: expDesc.trim(),
        amount: amountNum,
        paymentMethod: expMethod,
        referenceNo: expRef.trim(),
      });
      setShowExpenseModal(false);
      setExpDesc('');
      setExpAmount('');
      setExpRef('');
      setFeedback({ type: 'success', message: 'Biaya operasional berhasil dicatat.' });
    } catch (err) {
      setFeedback({ type: 'error', message: formatUserFriendlyError(err) });
    } finally {
      setSavingExpense(false);
    }
  };

  const handleDeleteExpense = async (ex: Expense) => {
    setFeedback(null);
    try {
      await deleteExpense(ex.id);
      setFeedback({ type: 'success', message: 'Catatan pengeluaran dihapus.' });
    } catch (err) {
      setFeedback({ type: 'error', message: formatUserFriendlyError(err) });
    }
  };

  const handleExportReportCsv = () => {
    exportToCsv(
      `laporan-keuangan-${period}-${getLocalDateKey(new Date())}.csv`,
      ['Tipe', 'Tanggal', 'Referensi / Kategori', 'Keterangan', 'Masuk (Rp)', 'HPP / Keluar (Rp)', 'Laba Kotor (Rp)'],
      [
        ...validTransactions.map((tx) => [
          'Penjualan',
          formatDateID(tx.createdAt),
          tx.invoiceNo,
          `${tx.customerName} (${tx.items.reduce((s, i) => s + i.quantity, 0)} pcs)`,
          tx.totalAmount,
          tx.totalCost,
          tx.grossProfit,
        ]),
        ...periodExpenses.map((ex) => [
          'Pengeluaran',
          formatDateID(ex.createdAt),
          EXPENSE_CATEGORY_LABELS[ex.category],
          ex.description,
          0,
          ex.amount,
          0,
        ]),
        [],
        ['RINGKASAN', '', 'Omzet Penjualan', '', metrics.omzet, '', ''],
        ['RINGKASAN', '', 'Total HPP (Kaos + Sablon)', '', '', metrics.totalHpp, ''],
        ['RINGKASAN', '', 'Laba Kotor', '', '', '', metrics.grossProfit],
        ['RINGKASAN', '', 'Beban Operasional', '', '', metrics.operatingExpenses, ''],
        ['RINGKASAN', '', 'Laba Bersih', '', '', '', metrics.netProfit],
      ]
    );
  };

  const PERIOD_LABELS: Record<PeriodKey, string> = {
    today: 'Hari Ini',
    '7d': '7 Hari',
    '30d': '30 Hari',
    month: 'Bulan Ini',
    all: 'Semua Waktu',
  };

  return (
    <div className="space-y-6 print-area">
      {/* Header Print Only */}
      <div className="print-only border-b border-slate-300 pb-3 mb-4">
        <h1 className="text-xl font-bold text-slate-900">{settings.storeName}</h1>
        <p className="text-xs text-slate-600">
          Laporan Keuangan Otomatis · Periode: {PERIOD_LABELS[period]} · Dicetak{' '}
          {formatDateID(new Date())}
        </p>
      </div>

      {/* Period Filter & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="inline-flex flex-wrap items-center p-1 bg-slate-200/70 rounded-lg">
          {(Object.keys(PERIOD_LABELS) as PeriodKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setPeriod(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                period === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {PERIOD_LABELS[key]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportReportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" /> Cetak
          </button>
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setShowExpenseModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" /> Catat Biaya Operasional
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs font-medium flex items-center justify-between no-print ${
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

      {/* 4 Primary P&L KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Total Omzet Penjualan</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatRupiah(metrics.omzet)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {validTransactions.length} nota · {metrics.totalQtySold} pcs terjual
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Total HPP (Kaos + Sablon)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatRupiah(metrics.totalHpp)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Dihitung otomatis dari modal per item
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Laba Kotor</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
            {formatRupiah(metrics.grossProfit)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            Margin kotor {metrics.grossMarginPct}%
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Laba Bersih (Setelah Beban)</p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              metrics.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatRupiah(metrics.netProfit)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            Beban ops {formatRupiah(metrics.operatingExpenses)} · Margin {metrics.netMarginPct}%
          </p>
        </div>
      </div>

      {/* Chart + Cashflow Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">
            Grafik Harian Omzet vs Laba Kotor
          </h3>
          {metrics.chartData.length === 0 ? (
            <div className="flex-1 min-h-[240px] flex items-center justify-center text-xs text-slate-500">
              Belum ada data transaksi pada periode {PERIOD_LABELS[period]}.
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.chartData} margin={{ top: 8, right: 8, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => `${Math.round(v / 1000)}rb`}
                  />
                  <Tooltip
                    formatter={(value: unknown) => formatRupiah(Number(value || 0))}
                    contentStyle={{
                      fontSize: '12px',
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="omzet" name="Omzet" fill="#1e3a8a" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="labaKotor" name="Laba Kotor" fill="#15803d" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
              Ringkasan Arus Kas
            </h3>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Kas Masuk (Lunas + DP)</span>
                <span className="font-mono tabular-nums font-medium text-emerald-700">
                  +{formatRupiah(metrics.cashReceived)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Piutang Sisa DP</span>
                <span className="font-mono tabular-nums text-amber-700">
                  {formatRupiah(metrics.outstandingDp)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Pembelian Stok Bahan</span>
                <span className="font-mono tabular-nums text-red-700">
                  -{formatRupiah(metrics.stockPurchases)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Beban Operasional</span>
                <span className="font-mono tabular-nums text-red-700">
                  -{formatRupiah(metrics.operatingExpenses)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 font-semibold text-slate-900">
                <span>Arus Kas Bersih</span>
                <span
                  className={`font-mono tabular-nums ${
                    metrics.netCashFlow >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {formatRupiah(metrics.netCashFlow)}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-100">
            <h4 className="text-xs font-semibold text-slate-800">Kas Masuk per Metode</h4>
            {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((method) => (
              <div key={method} className="flex justify-between text-xs">
                <span className="text-slate-500">{PAYMENT_METHOD_LABELS[method]}</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatRupiah(metrics.byPayment[method])}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Top Products + Expenses Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Jenis Kaos Terlaris</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-semibold">Jenis Kaos</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Qty</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Omzet</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {metrics.topProducts.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-8 text-center text-slate-500">
                      Belum ada penjualan.
                    </td>
                  </tr>
                ) : (
                  metrics.topProducts.map((tp) => (
                    <tr key={tp.name}>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{tp.name}</div>
                        <div className="text-[11px] font-mono tabular-nums text-emerald-700">
                          Laba {formatRupiah(tp.profit)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {tp.qty} pcs
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatRupiah(tp.revenue)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Catatan Pengeluaran & Pembelian Bahan
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {periodExpenses.length} catatan
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-semibold">Tanggal</th>
                  <th className="py-2.5 px-4 font-semibold">Kategori & Keterangan</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Nominal</th>
                  <th className="py-2.5 px-3 font-semibold text-right no-print">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {periodExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      Belum ada pengeluaran tercatat di periode ini.
                    </td>
                  </tr>
                ) : (
                  periodExpenses.map((ex) => (
                    <tr key={ex.id}>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap">
                        {formatDateID(ex.createdAt)}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{ex.description}</div>
                        <div className="text-[11px] text-slate-500">
                          {EXPENSE_CATEGORY_LABELS[ex.category]} ·{' '}
                          {PAYMENT_METHOD_LABELS[ex.paymentMethod]}
                          {ex.referenceNo ? ` · ${ex.referenceNo}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-red-700 whitespace-nowrap">
                        {formatRupiah(ex.amount)}
                      </td>
                      <td className="py-2.5 px-3 text-right no-print">
                        <button
                          type="button"
                          onClick={() => handleDeleteExpense(ex)}
                          className="p-1 text-slate-400 hover:text-red-600"
                          aria-label="Hapus pengeluaran"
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
          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500">
            Pembelian kategori Bahan Baku Kaos dicatat di Arus Kas agar tidak terhitung ganda
            dengan HPP di Laba Rugi.
          </div>
        </section>
      </div>

      {/* Modal Tambah Biaya Operasional */}
      {showExpenseModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <form
            onSubmit={handleSaveExpense}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">Catat Pengeluaran</h3>
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                className="p-1 text-slate-400 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              <div className="space-y-1">
                <label className="font-medium text-slate-700 block">Kategori Biaya</label>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {EXPENSE_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-medium text-slate-700 block">Keterangan</label>
                <input
                  type="text"
                  required
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  maxLength={160}
                  placeholder="Mis: Beli tinta plastisol hitam 1kg"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 block">Nominal (Rp)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-slate-700 block">Metode Bayar</label>
                  <select
                    value={expMethod}
                    onChange={(e) => setExpMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                      <option key={m} value={m}>
                        {PAYMENT_METHOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <label className="font-medium text-slate-700 block">No. Nota (Opsional)</label>
                <input
                  type="text"
                  value={expRef}
                  onChange={(e) => setExpRef(e.target.value)}
                  maxLength={60}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingExpense}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                {savingExpense ? 'Menyimpan...' : 'Simpan Biaya'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
