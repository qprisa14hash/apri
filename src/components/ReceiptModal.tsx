import React from 'react';
import { Printer, X } from 'lucide-react';
import {
  PAYMENT_METHOD_LABELS,
  PRODUCTION_STATUS_LABELS,
  StoreSettings,
  Transaction,
} from '../types/pos';
import { formatDateTimeID, formatRupiah } from '../lib/format';

interface ReceiptModalProps {
  transaction: Transaction | null;
  settings: StoreSettings;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ transaction, settings, onClose }) => {
  if (!transaction) return null;

  const sisaTagihan = Math.max(0, transaction.totalAmount - transaction.amountPaid);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print-backdrop">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md max-h-[92vh] flex flex-col overflow-hidden print-area">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 no-print">
          <h3 className="text-sm font-semibold text-slate-900">Struk Transaksi</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
            aria-label="Tutup struk"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 font-mono text-xs text-slate-800 space-y-4">
          {/* Header Toko */}
          <div className="text-center border-b border-dashed border-slate-300 pb-3">
            <p className="text-base font-bold text-slate-900 font-sans">
              {settings.storeName || 'SablonKasir Konveksi'}
            </p>
            {settings.address && <p className="text-[11px] text-slate-600 mt-0.5">{settings.address}</p>}
            {settings.phone && <p className="text-[11px] text-slate-600">Telp/WA: {settings.phone}</p>}
          </div>

          {/* Info Nota */}
          <div className="space-y-1 border-b border-dashed border-slate-300 pb-3 text-[11px]">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">No. Nota</span>
              <span className="font-semibold text-slate-900">{transaction.invoiceNo}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Tanggal</span>
              <span>{formatDateTimeID(transaction.createdAt)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Pelanggan</span>
              <span className="text-right">
                {transaction.customerName}
                {transaction.customerPhone ? ` (${transaction.customerPhone})` : ''}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Tier Harga</span>
              <span>{transaction.priceTier}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Status</span>
              <span>
                {transaction.paymentStatus === 'paid' ? 'Lunas' : 'DP / Belum Lunas'} ·{' '}
                {PRODUCTION_STATUS_LABELS[transaction.productionStatus]}
              </span>
            </div>
          </div>

          {/* Item List */}
          <div className="space-y-2.5 border-b border-dashed border-slate-300 pb-3">
            {transaction.items.map((item) => (
              <div key={item.lineId} className="space-y-0.5">
                <div className="flex justify-between gap-2 font-semibold text-slate-900">
                  <span className="font-sans text-xs">
                    {item.shirtType} · {item.colorName} ({item.size})
                  </span>
                  <span className="tabular-nums shrink-0">{formatRupiah(item.lineTotal)}</span>
                </div>
                <div className="flex justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    {item.quantity} x {formatRupiah(item.unitPrice)}
                  </span>
                  <span>
                    {item.isCustomSablon
                      ? `${item.sablonTypeName} / ${item.printSizeName}`
                      : 'Polos'}
                  </span>
                </div>
                {item.isCustomSablon && (item.designFeePrice > 0 || item.designNote || item.designFileName) && (
                  <p className="text-[10px] text-slate-500">
                    {item.designFeeName}
                    {item.designFileName ? ` · File: ${item.designFileName}` : ''}
                    {item.designNote ? ` · ${item.designNote}` : ''}
                  </p>
                )}
              </div>
            ))}
          </div>

          {/* Totals */}
          <div className="space-y-1 text-[11px] border-b border-dashed border-slate-300 pb-3">
            <div className="flex justify-between">
              <span className="text-slate-500">Subtotal</span>
              <span className="tabular-nums">{formatRupiah(transaction.subtotal)}</span>
            </div>
            {transaction.discountAmount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Diskon</span>
                <span className="tabular-nums">-{formatRupiah(transaction.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-bold text-slate-900 pt-1">
              <span>TOTAL</span>
              <span className="tabular-nums">{formatRupiah(transaction.totalAmount)}</span>
            </div>
            <div className="flex justify-between pt-1">
              <span className="text-slate-500">
                Bayar ({PAYMENT_METHOD_LABELS[transaction.paymentMethod]})
              </span>
              <span className="tabular-nums">{formatRupiah(transaction.amountPaid)}</span>
            </div>
            {transaction.paymentStatus === 'dp' && sisaTagihan > 0 ? (
              <div className="flex justify-between text-amber-700 font-semibold">
                <span>Sisa Tagihan</span>
                <span className="tabular-nums">{formatRupiah(sisaTagihan)}</span>
              </div>
            ) : (
              <div className="flex justify-between">
                <span className="text-slate-500">Kembali</span>
                <span className="tabular-nums">{formatRupiah(transaction.changeAmount)}</span>
              </div>
            )}
          </div>

          {transaction.notes && (
            <p className="text-[11px] text-slate-600">Catatan: {transaction.notes}</p>
          )}

          <p className="text-center text-[11px] text-slate-500 leading-relaxed font-sans">
            {settings.receiptFooter || 'Terima kasih atas pesanan Anda.'}
          </p>
        </div>

        <div className="flex items-center gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Struk</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
