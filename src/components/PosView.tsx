import React, { useMemo, useRef, useState } from 'react';
import {
  ImagePlus,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  CartItem,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  PaymentStatus,
  Product,
  SIZES,
  SizeKey,
  StoreSettings,
  Transaction,
} from '../types/pos';
import { formatRupiah, generateInvoiceNo, getTotalStock } from '../lib/format';
import { checkoutTransaction } from '../lib/posActions';
import { formatUserFriendlyError } from '../lib/firebase';
import { TShirtMockup, MockupSide } from './TShirtMockup';

interface PosViewProps {
  uid: string;
  products: Product[];
  settings: StoreSettings;
  isAdmin?: boolean;
  onTransactionCreated: (tx: Transaction) => void;
  onGoToCatalog: () => void;
}

export const PosView: React.FC<PosViewProps> = ({
  uid,
  products,
  settings,
  isAdmin = true,
  onTransactionCreated,
  onGoToCatalog,
}) => {
  const activeProducts = useMemo(() => products.filter((p) => p.isActive), [products]);

  const shirtTypes = useMemo(() => {
    const map = new Map<string, { shirtType: string; minPrice: number; totalStock: number }>();
    for (const p of activeProducts) {
      const stock = getTotalStock(p.stockBySize);
      const existing = map.get(p.shirtType);
      if (!existing) {
        map.set(p.shirtType, { shirtType: p.shirtType, minPrice: p.basePrice, totalStock: stock });
      } else {
        existing.minPrice = Math.min(existing.minPrice, p.basePrice);
        existing.totalStock += stock;
      }
    }
    return Array.from(map.values());
  }, [activeProducts]);

  const [selectedShirtType, setSelectedShirtType] = useState<string>(shirtTypes[0]?.shirtType ?? '');

  // Keep selected shirt type valid when catalog updates
  const effectiveShirtType = useMemo(() => {
    if (shirtTypes.some((s) => s.shirtType === selectedShirtType)) return selectedShirtType;
    return shirtTypes[0]?.shirtType ?? '';
  }, [shirtTypes, selectedShirtType]);

  const colorVariants = useMemo(
    () => activeProducts.filter((p) => p.shirtType === effectiveShirtType),
    [activeProducts, effectiveShirtType]
  );

  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const selectedProduct = useMemo(() => {
    const found = colorVariants.find((p) => p.id === selectedProductId);
    return found ?? colorVariants[0] ?? null;
  }, [colorVariants, selectedProductId]);

  const [selectedSize, setSelectedSize] = useState<SizeKey>('L');
  const [quantity, setQuantity] = useState<number>(1);
  const [isCustomSablon, setIsCustomSablon] = useState<boolean>(false);
  const [printSide, setPrintSide] = useState<MockupSide>('front');
  const [selectedPrintSizeId, setSelectedPrintSizeId] = useState<string>(
    settings.printSizes.find((s) => s.id === 'a4')?.id ?? settings.printSizes[0]?.id ?? ''
  );
  const [selectedDesignFeeId, setSelectedDesignFeeId] = useState<string>(
    settings.designFees[0]?.id ?? ''
  );
  const [designNote, setDesignNote] = useState<string>('');
  const [designFileName, setDesignFileName] = useState<string>('');
  const [previewDataUrl, setPreviewDataUrl] = useState<string | undefined>(undefined);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Cart & checkout state
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState<string>('Pelanggan Umum');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [selectedTierId, setSelectedTierId] = useState<string>(
    settings.priceTiers[0]?.id ?? 'eceran'
  );
  const [manualDiscount, setManualDiscount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('tunai');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('paid');
  const [cashReceived, setCashReceived] = useState<string>('');
  const [txNotes, setTxNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'info'; message: string } | null>(
    null
  );

  const selectedSablon = settings.sablonTypes[0];
  const selectedPrintSize = useMemo(
    () =>
      settings.printSizes.find((s) => s.id === selectedPrintSizeId) ?? settings.printSizes[0],
    [settings.printSizes, selectedPrintSizeId]
  );
  const selectedDesignFee = useMemo(
    () =>
      settings.designFees.find((d) => d.id === selectedDesignFeeId) ?? settings.designFees[0],
    [settings.designFees, selectedDesignFeeId]
  );
  const selectedTier = useMemo(
    () => settings.priceTiers.find((t) => t.id === selectedTierId) ?? settings.priceTiers[0],
    [settings.priceTiers, selectedTierId]
  );

  // Compute remaining stock considering items already in cart for the same variant + size
  const reservedInCart = useMemo(() => {
    if (!selectedProduct) return 0;
    return cart
      .filter((c) => c.productId === selectedProduct.id && c.size === selectedSize)
      .reduce((sum, c) => sum + c.quantity, 0);
  }, [cart, selectedProduct, selectedSize]);

  const rawAvailableStock = selectedProduct ? Number(selectedProduct.stockBySize[selectedSize] || 0) : 0;
  const availableStock = Math.max(0, rawAvailableStock - reservedInCart);

  // Live itemized price calculation
  const sizeSurcharge = Number(settings.sizeSurcharges[selectedSize] || 0);
  const shirtUnitPrice = selectedProduct
    ? selectedProduct.basePrice + selectedProduct.colorSurcharge + sizeSurcharge
    : 0;
  const shirtUnitCost = selectedProduct ? selectedProduct.baseCost : 0;

  const sablonUnitPrice = isCustomSablon ? (selectedPrintSize?.priceAdd || 0) : 0;
  const sablonUnitCost = isCustomSablon ? (selectedPrintSize?.costAdd || 0) : 0;

  const designFeePrice = isCustomSablon && selectedDesignFee ? selectedDesignFee.price : 0;
  const designFeeCost = isCustomSablon && selectedDesignFee ? selectedDesignFee.cost : 0;

  const unitPrice = shirtUnitPrice + sablonUnitPrice + designFeePrice;
  const unitCost = shirtUnitCost + sablonUnitCost + designFeeCost;
  const previewLineTotal = unitPrice * quantity;

  // Cart totals
  const subtotal = useMemo(() => cart.reduce((sum, item) => sum + item.lineTotal, 0), [cart]);
  const totalCost = useMemo(() => cart.reduce((sum, item) => sum + item.lineCost, 0), [cart]);
  const tierDiscountAmount = useMemo(() => {
    const pct = selectedTier?.discountPercent || 0;
    return Math.round((subtotal * pct) / 100);
  }, [subtotal, selectedTier]);
  const discountAmount = Math.min(subtotal, Math.max(0, tierDiscountAmount + Math.round(manualDiscount || 0)));
  const totalAmount = Math.max(0, subtotal - discountAmount);
  const estimatedGrossProfit = totalAmount - totalCost;
  const totalQtyInCart = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);

  const parsedPaid =
    paymentStatus === 'dp'
      ? Math.min(totalAmount, Math.max(0, Math.round(Number(cashReceived || 0))))
      : paymentMethod === 'tunai'
        ? cashReceived === ''
          ? totalAmount
          : Math.max(0, Math.round(Number(cashReceived || 0)))
        : totalAmount;

  const changeAmount =
    paymentStatus === 'paid' && paymentMethod === 'tunai'
      ? Math.max(0, parsedPaid - totalAmount)
      : 0;
  const sisaDp = paymentStatus === 'dp' ? Math.max(0, totalAmount - parsedPaid) : 0;

  const handleDesignUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setFeedback({ type: 'error', message: 'Ukuran gambar pratinjau maksimal 4 MB.' });
      return;
    }
    setDesignFileName(file.name.slice(0, 80));
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPreviewDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const clearDesignFile = () => {
    setDesignFileName('');
    setPreviewDataUrl(undefined);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAddToCart = () => {
    setFeedback(null);
    if (!selectedProduct) return;
    if (quantity <= 0) {
      setFeedback({ type: 'error', message: 'Jumlah harus minimal 1 pcs.' });
      return;
    }
    if (quantity > availableStock) {
      setFeedback({
        type: 'error',
        message: `Stok ${selectedProduct.shirtType} ${selectedProduct.colorName} ukuran ${selectedSize} tersisa ${availableStock} pcs.`,
      });
      return;
    }
    if (cart.length >= 30) {
      setFeedback({ type: 'error', message: 'Maksimal 30 baris item per satu nota transaksi.' });
      return;
    }

    const lineId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newItem: CartItem = {
      lineId,
      productId: selectedProduct.id,
      shirtType: selectedProduct.shirtType,
      colorName: selectedProduct.colorName,
      colorHex: selectedProduct.colorHex,
      size: selectedSize,
      quantity,
      isCustomSablon,
      sablonTypeName: isCustomSablon ? selectedSablon?.name || 'Sablon DTF' : '-',
      printSizeName: isCustomSablon
        ? `${selectedPrintSize?.shortLabel || selectedPrintSize?.name || '-'} (${
            printSide === 'back' ? 'Belakang' : printSide === 'side' ? 'Samping/Lengan' : 'Depan'
          })`
        : '-',
      designFeeName: isCustomSablon ? selectedDesignFee?.name || 'Gratis' : '-',
      designFileName: isCustomSablon ? designFileName : '',
      designNote: isCustomSablon ? designNote.trim() : '',
      shirtUnitPrice,
      shirtUnitCost,
      sablonUnitPrice,
      sablonUnitCost,
      designFeePrice,
      designFeeCost,
      unitPrice,
      unitCost,
      lineTotal: unitPrice * quantity,
      lineCost: unitCost * quantity,
      previewDataUrl: isCustomSablon ? previewDataUrl : undefined,
    };

    setCart((prev) => [...prev, newItem]);
    setQuantity(1);
    setFeedback({
      type: 'info',
      message: `${selectedProduct.shirtType} ${selectedProduct.colorName} (${selectedSize}) x${quantity} ditambahkan.`,
    });
  };

  const updateCartQty = (lineId: string, delta: number) => {
    setFeedback(null);
    setCart((prev) =>
      prev.map((item) => {
        if (item.lineId !== lineId) return item;
        const nextQty = item.quantity + delta;
        if (nextQty < 1) return item;

        // Validate against live stock
        const product = products.find((p) => p.id === item.productId);
        const maxStock = product ? Number(product.stockBySize[item.size] || 0) : 9999;
        const otherQty = prev
          .filter((o) => o.lineId !== lineId && o.productId === item.productId && o.size === item.size)
          .reduce((sum, o) => sum + o.quantity, 0);
        if (nextQty + otherQty > maxStock) {
          setFeedback({
            type: 'error',
            message: `Stok ${item.colorName} ukuran ${item.size} tidak mencukupi (tersedia ${maxStock} pcs).`,
          });
          return item;
        }
        return {
          ...item,
          quantity: nextQty,
          lineTotal: item.unitPrice * nextQty,
          lineCost: item.unitCost * nextQty,
        };
      })
    );
  };

  const removeFromCart = (lineId: string) => {
    setCart((prev) => prev.filter((item) => item.lineId !== lineId));
  };

  const handleCheckout = async () => {
    setFeedback(null);
    if (cart.length === 0) {
      setFeedback({ type: 'error', message: 'Keranjang masih kosong.' });
      return;
    }
    if (paymentStatus === 'paid' && paymentMethod === 'tunai' && parsedPaid < totalAmount) {
      setFeedback({
        type: 'error',
        message: 'Nominal uang diterima kurang dari total tagihan.',
      });
      return;
    }
    if (paymentStatus === 'dp' && parsedPaid <= 0) {
      setFeedback({
        type: 'error',
        message: 'Masukkan nominal uang muka (DP) yang dibayarkan.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const tx = await checkoutTransaction(uid, {
        invoiceNo: generateInvoiceNo(),
        customerName: customerName.trim() || 'Pelanggan Umum',
        customerPhone: customerPhone.trim(),
        cart,
        productsSnapshot: products,
        priceTier: selectedTier?.name || 'Eceran',
        subtotal,
        discountAmount,
        totalAmount,
        totalCost,
        paymentMethod,
        paymentStatus,
        amountPaid: parsedPaid,
        changeAmount,
        notes: txNotes.trim(),
      });

      setCart([]);
      setCustomerName('Pelanggan Umum');
      setCustomerPhone('');
      setManualDiscount(0);
      setCashReceived('');
      setTxNotes('');
      clearDesignFile();
      setDesignNote('');
      onTransactionCreated(tx);
    } catch (err) {
      setFeedback({ type: 'error', message: formatUserFriendlyError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  if (activeProducts.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-lg mx-auto my-8">
        <h2 className="text-lg font-semibold text-slate-900">Belum Ada Produk Kaos Aktif</h2>
        <p className="text-sm text-slate-600 mt-2">
          {isAdmin
            ? 'Tambahkan jenis kaos, warna, harga, dan stok di menu Katalog & Harga sebelum memulai transaksi kasir.'
            : 'Hubungi Admin toko untuk menambahkan katalog produk kaos sebelum memulai transaksi kasir.'}
        </p>
        {isAdmin && (
          <button
            type="button"
            onClick={onGoToCatalog}
            className="mt-5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
          >
            Buka Katalog & Harga
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left/Center: Unified Shirt + Custom Sablon Builder */}
      <div className="xl:col-span-8 space-y-6">
        {/* Step 1: Jenis Kaos + Warna + Ukuran + Harga */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">
              1. Pilih Jenis Kaos, Warna & Ukuran
            </h2>
            {selectedProduct && (
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                SKU {selectedProduct.skuPrefix}-{selectedSize} · Stok {availableStock} pcs
              </span>
            )}
          </div>

          {/* Jenis Kaos with integrated base price */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-600 block">Jenis Bahan Kaos</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {shirtTypes.map((st) => {
                const isActive = st.shirtType === effectiveShirtType;
                return (
                  <button
                    key={st.shirtType}
                    type="button"
                    onClick={() => {
                      setSelectedShirtType(st.shirtType);
                      const first = activeProducts.find((p) => p.shirtType === st.shirtType);
                      if (first) setSelectedProductId(first.id);
                    }}
                    className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                      isActive
                        ? 'border-blue-700 bg-blue-50/70 text-slate-900'
                        : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                    }`}
                  >
                    <div className="text-sm font-semibold truncate">{st.shirtType}</div>
                    <div className="mt-0.5 flex items-center justify-between text-xs text-slate-500 tabular-nums font-mono">
                      <span className={isActive ? 'text-blue-800 font-medium' : ''}>
                        {formatRupiah(st.minPrice)}
                      </span>
                      <span>{st.totalStock} pcs</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Warna Kaos Swatches + price surcharge */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-600 block">
              Warna Kaos{' '}
              {selectedProduct && (
                <span className="text-slate-900 font-semibold">
                  · {selectedProduct.colorName}
                  {selectedProduct.colorSurcharge > 0
                    ? ` (+${formatRupiah(selectedProduct.colorSurcharge)})`
                    : ''}
                </span>
              )}
            </label>
            <div className="flex flex-wrap gap-2">
              {colorVariants.map((variant) => {
                const isSelected = selectedProduct?.id === variant.id;
                const stock = getTotalStock(variant.stockBySize);
                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => setSelectedProductId(variant.id)}
                    className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs transition-colors whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'border-blue-700 bg-blue-50/70 text-slate-900 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-sm border border-slate-300 shrink-0"
                      style={{ backgroundColor: variant.colorHex }}
                    />
                    <span>{variant.colorName}</span>
                    {variant.colorSurcharge > 0 && (
                      <span className="text-slate-500 font-mono tabular-nums">
                        +{Math.round(variant.colorSurcharge / 1000)}rb
                      </span>
                    )}
                    <span className="text-slate-400 font-mono tabular-nums">({stock})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ukuran Kaos + size surcharge + live stock */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-600 block">Ukuran & Stok Tersedia</label>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {SIZES.map((sz) => {
                const raw = selectedProduct ? Number(selectedProduct.stockBySize[sz] || 0) : 0;
                const inCart = selectedProduct
                  ? cart
                      .filter((c) => c.productId === selectedProduct.id && c.size === sz)
                      .reduce((sum, c) => sum + c.quantity, 0)
                  : 0;
                const avail = Math.max(0, raw - inCart);
                const add = Number(settings.sizeSurcharges[sz] || 0);
                const isSelected = selectedSize === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSelectedSize(sz)}
                    className={`px-2 py-2.5 rounded-lg border text-center transition-colors ${
                      isSelected
                        ? 'border-blue-700 bg-blue-50/70 text-slate-900'
                        : avail === 0
                          ? 'border-slate-200 bg-slate-50 text-slate-400'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-sm font-semibold">{sz}</div>
                    <div
                      className={`text-[11px] font-mono tabular-nums ${
                        avail === 0 ? 'text-red-600' : 'text-slate-500'
                      }`}
                    >
                      {avail} pcs
                    </div>
                    {add > 0 && (
                      <div className="text-[10px] font-mono tabular-nums text-blue-700">
                        +{Math.round(add / 1000)}rb
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Step 2: Custom Desain Sablon DTF + Live Mockup + Price Breakdown */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">
              2. Pilihan Sablon DTF & Custom Desain
            </h2>
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setIsCustomSablon(false)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  !isCustomSablon
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Kaos Polos
              </button>
              <button
                type="button"
                onClick={() => setIsCustomSablon(true)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  isCustomSablon
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sablon DTF
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Mockup Previews: Depan, Belakang & Samping (Logo Lengan) */}
            <div className="lg:col-span-5 space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <TShirtMockup
                  view="front"
                  colorHex={selectedProduct?.colorHex || '#171717'}
                  colorName={selectedProduct?.colorName || '-'}
                  isCustomSablon={isCustomSablon}
                  isActiveSide={printSide === 'front'}
                  onSelect={isCustomSablon ? () => setPrintSide('front') : undefined}
                  areaCode={selectedPrintSize?.areaCode}
                  previewDataUrl={isCustomSablon && printSide === 'front' ? previewDataUrl : undefined}
                  designText={designNote}
                  sablonLabel={
                    isCustomSablon && selectedPrintSize
                      ? `DTF · ${selectedPrintSize.shortLabel}`
                      : undefined
                  }
                />
                <TShirtMockup
                  view="back"
                  colorHex={selectedProduct?.colorHex || '#171717'}
                  colorName={selectedProduct?.colorName || '-'}
                  isCustomSablon={isCustomSablon}
                  isActiveSide={printSide === 'back'}
                  onSelect={isCustomSablon ? () => setPrintSide('back') : undefined}
                  areaCode={selectedPrintSize?.areaCode}
                  previewDataUrl={isCustomSablon && printSide === 'back' ? previewDataUrl : undefined}
                  designText={designNote}
                  sablonLabel={
                    isCustomSablon && selectedPrintSize
                      ? `DTF · ${selectedPrintSize.shortLabel}`
                      : undefined
                  }
                />
              </div>

              <TShirtMockup
                view="side"
                compact
                colorHex={selectedProduct?.colorHex || '#171717'}
                colorName={selectedProduct?.colorName || '-'}
                isCustomSablon={isCustomSablon}
                isActiveSide={printSide === 'side'}
                onSelect={isCustomSablon ? () => setPrintSide('side') : undefined}
                areaCode="logo"
                previewDataUrl={isCustomSablon && printSide === 'side' ? previewDataUrl : undefined}
                designText={designNote}
                sablonLabel={
                  isCustomSablon && selectedPrintSize
                    ? `Logo Lengan · ${selectedPrintSize.shortLabel}`
                    : undefined
                }
              />

              <div className="flex items-center justify-between text-[11px] text-slate-600 px-0.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-3 h-3 rounded-sm border border-slate-300 shrink-0"
                    style={{ backgroundColor: selectedProduct?.colorHex || '#171717' }}
                  />
                  <span className="truncate font-medium text-slate-800">
                    {selectedProduct?.colorName || '-'}
                  </span>
                </div>
                {isCustomSablon && (
                  <span className="text-slate-500 shrink-0">
                    Klik mockup untuk pindah sisi
                  </span>
                )}
              </div>

              {isCustomSablon && (
                <div className="space-y-2 pt-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleDesignUpload}
                    className="hidden"
                  />
                  {!designFileName ? (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Upload Preview Desain</span>
                    </button>
                  ) : (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg">
                      <span className="truncate text-slate-700">{designFileName}</span>
                      <button
                        type="button"
                        onClick={clearDesignFile}
                        className="text-slate-400 hover:text-red-600 shrink-0"
                        aria-label="Hapus preview desain"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500">
                    Gambar hanya untuk preview kasir; nama file disimpan pada nota.
                  </p>
                </div>
              )}
            </div>

            {/* Sablon Options & Pricing */}
            <div className="lg:col-span-7 space-y-4">
              {isCustomSablon ? (
                <>
                  {/* Ukuran Sablon DTF (All-in Price) */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <label className="text-xs font-medium text-slate-600 block">
                        Pilih Ukuran Sablon DTF (Sudah Termasuk Harga)
                      </label>
                      {selectedProduct && selectedPrintSize && (
                        <span className="text-[11px] font-mono tabular-nums text-slate-500">
                          Kaos + DTF {selectedPrintSize.shortLabel} ={' '}
                          <strong className="text-slate-900">
                            {formatRupiah(shirtUnitPrice + selectedPrintSize.priceAdd)}
                          </strong>
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {settings.printSizes.map((ps) => {
                        const active = selectedPrintSize?.id === ps.id;
                        return (
                          <button
                            key={ps.id}
                            type="button"
                            onClick={() => setSelectedPrintSizeId(ps.id)}
                            className={`text-left px-3.5 py-3 rounded-lg border transition-colors ${
                              active
                                ? 'border-blue-700 bg-blue-50/70'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-slate-900">
                                {ps.shortLabel}
                              </span>
                              <span className="text-xs font-mono tabular-nums font-semibold text-blue-700 shrink-0">
                                {formatRupiah(ps.priceAdd)}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                              {ps.name}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Jasa Desain Custom */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-600 block">
                        Opsi Jasa Desain
                      </label>
                      <select
                        value={selectedDesignFee?.id || ''}
                        onChange={(e) => setSelectedDesignFeeId(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                      >
                        {settings.designFees.map((df) => (
                          <option key={df.id} value={df.id}>
                            {df.name} {df.price > 0 ? `(+${formatRupiah(df.price)})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-600 block">
                        Catatan / Teks Desain
                      </label>
                      <input
                        type="text"
                        value={designNote}
                        onChange={(e) => setDesignNote(e.target.value)}
                        maxLength={120}
                        placeholder="Mis: Logo dada kiri"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="py-4 px-4 bg-slate-50 border border-slate-200/80 rounded-lg">
                  <p className="text-sm font-medium text-slate-800">Mode Kaos Polos Dipilih</p>
                  <p className="text-xs text-slate-600 mt-1">
                    Klik tab <span className="font-semibold text-blue-700">Sablon DTF</span> di
                    atas untuk menambahkan cetak DTF ukuran Logo, A5, A4, A3, atau A2 (sudah
                    termasuk harga).
                  </p>
                </div>
              )}

              {/* Live Itemized Price Summary + Add to Cart */}
              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 block">Harga Kaos</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {formatRupiah(shirtUnitPrice)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">
                      {isCustomSablon && selectedPrintSize
                        ? `Sablon DTF (${selectedPrintSize.shortLabel})`
                        : 'Sablon DTF'}
                    </span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {formatRupiah(sablonUnitPrice)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Jasa Desain</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {formatRupiah(designFeePrice)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Harga Satuan</span>
                    <span className="font-mono tabular-nums font-bold text-blue-700">
                      {formatRupiah(unitPrice)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium text-slate-600">Jumlah</span>
                    <div className="inline-flex items-center border border-slate-200 rounded-lg bg-white">
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-l-lg"
                        aria-label="Kurangi jumlah"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, availableStock)}
                        value={quantity}
                        onChange={(e) => setQuantity(Math.max(1, Math.round(Number(e.target.value) || 1)))}
                        className="w-14 text-center text-sm font-mono tabular-nums font-semibold text-slate-900 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => q + 1)}
                        className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-r-lg"
                        aria-label="Tambah jumlah"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddToCart}
                    disabled={!selectedProduct || availableStock === 0}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>
                      Tambah · {formatRupiah(previewLineTotal)}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {feedback && (
          <div
            className={`px-4 py-2.5 rounded-lg border text-xs font-medium flex items-center justify-between ${
              feedback.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-blue-50 border-blue-200 text-blue-800'
            }`}
          >
            <span>{feedback.message}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="ml-3 opacity-70 hover:opacity-100"
              aria-label="Tutup pesan"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Right: Cart & Checkout */}
      <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl flex flex-col xl:sticky xl:top-20">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">Keranjang Pesanan</h2>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {totalQtyInCart} pcs
          </span>
        </div>

        {/* Cart items */}
        <div className="p-5 max-h-[300px] overflow-y-auto divide-y divide-slate-100">
          {cart.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6 leading-relaxed">
              Pilih kaos di sebelah kiri lalu klik Tambah untuk mengisi keranjang kasir.
            </p>
          ) : (
            cart.map((item) => (
              <div key={item.lineId} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {item.shirtType} · {item.colorName} ({item.size})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {item.isCustomSablon
                        ? `${item.sablonTypeName} / ${item.printSizeName}`
                        : 'Kaos Polos'}
                    </p>
                    {item.isCustomSablon && (item.designNote || item.designFileName) && (
                      <p className="text-[10px] text-slate-500 truncate">
                        {item.designFileName}
                        {item.designFileName && item.designNote ? ' · ' : ''}
                        {item.designNote}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFromCart(item.lineId)}
                    className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                    aria-label="Hapus item"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center border border-slate-200 rounded-md">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.lineId, -1)}
                      className="px-1.5 py-1 text-slate-600 hover:bg-slate-50"
                      aria-label="Kurangi"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="px-2 text-xs font-mono tabular-nums font-medium">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.lineId, 1)}
                      className="px-1.5 py-1 text-slate-600 hover:bg-slate-50"
                      aria-label="Tambah"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                    {formatRupiah(item.lineTotal)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Customer & Payment Form */}
        <div className="p-5 border-t border-slate-200 space-y-4 bg-slate-50/50 rounded-b-xl">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-slate-600 block">Nama Pelanggan</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                maxLength={80}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-slate-600 block">No. WA (Opsional)</label>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                maxLength={30}
                placeholder="08..."
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-slate-600 block">Tier Harga</label>
              <select
                value={selectedTierId}
                onChange={(e) => setSelectedTierId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              >
                {settings.priceTiers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.discountPercent > 0 ? `(-${t.discountPercent}%)` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-slate-600 block">Diskon Tambahan (Rp)</label>
              <input
                type="number"
                min={0}
                value={manualDiscount || ''}
                onChange={(e) => setManualDiscount(Math.max(0, Number(e.target.value) || 0))}
                placeholder="0"
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          {/* Payment Method & Status */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-600">Pembayaran</span>
              <div className="inline-flex p-0.5 bg-slate-200/70 rounded-md text-[11px]">
                <button
                  type="button"
                  onClick={() => setPaymentStatus('paid')}
                  className={`px-2 py-0.5 rounded font-medium ${
                    paymentStatus === 'paid' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Lunas
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentStatus('dp')}
                  className={`px-2 py-0.5 rounded font-medium ${
                    paymentStatus === 'dp' ? 'bg-white text-amber-800 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  DP
                </button>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  className={`py-1.5 text-[11px] font-medium rounded-lg border transition-colors ${
                    paymentMethod === method
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {method === 'transfer' ? 'Transfer' : PAYMENT_METHOD_LABELS[method]}
                </button>
              ))}
            </div>
          </div>

          {/* Cash input for Tunai or DP */}
          {(paymentMethod === 'tunai' || paymentStatus === 'dp') && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-slate-600 block">
                {paymentStatus === 'dp' ? 'Nominal DP Dibayar (Rp)' : 'Uang Diterima (Rp)'}
              </label>
              <input
                type="number"
                min={0}
                value={cashReceived}
                onChange={(e) => setCashReceived(e.target.value)}
                placeholder={paymentStatus === 'dp' ? 'Mis: 100000' : String(totalAmount)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              />
              {paymentStatus === 'paid' && paymentMethod === 'tunai' && totalAmount > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {[totalAmount, Math.ceil(totalAmount / 50000) * 50000, Math.ceil(totalAmount / 100000) * 100000]
                    .filter((v, idx, arr) => v >= totalAmount && arr.indexOf(v) === idx)
                    .map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCashReceived(String(preset))}
                        className="px-2 py-1 text-[11px] font-mono tabular-nums bg-white border border-slate-200 rounded text-slate-700 hover:bg-slate-100"
                      >
                        {preset === totalAmount ? 'Uang Pas' : formatRupiah(preset)}
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          <input
            type="text"
            value={txNotes}
            onChange={(e) => setTxNotes(e.target.value)}
            maxLength={240}
            placeholder="Catatan pesanan (mis: deadline Jumat)"
            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
          />

          {/* Totals summary */}
          <div className="pt-2 border-t border-slate-200 space-y-1 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">{formatRupiah(subtotal)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Diskon ({selectedTier?.name})</span>
                <span className="font-mono tabular-nums">-{formatRupiah(discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold text-slate-900 pt-1">
              <span>Total</span>
              <span className="font-mono tabular-nums">{formatRupiah(totalAmount)}</span>
            </div>
            {paymentStatus === 'paid' && paymentMethod === 'tunai' && parsedPaid >= totalAmount && totalAmount > 0 && (
              <div className="flex justify-between text-slate-700">
                <span>Kembalian</span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatRupiah(changeAmount)}
                </span>
              </div>
            )}
            {paymentStatus === 'dp' && totalAmount > 0 && (
              <div className="flex justify-between text-amber-800">
                <span>Sisa Tagihan</span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatRupiah(sisaDp)}
                </span>
              </div>
            )}
            {isAdmin && totalAmount > 0 && (
              <div className="flex justify-between text-[11px] text-slate-500 pt-0.5">
                <span>Est. Laba Kotor</span>
                <span className="font-mono tabular-nums">{formatRupiah(estimatedGrossProfit)}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleCheckout}
            disabled={cart.length === 0 || submitting}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? 'Menyimpan Transaksi...' : 'Bayar & Cetak Struk'}
          </button>
        </div>
      </aside>
    </div>
  );
};
