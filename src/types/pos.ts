import type { Timestamp } from 'firebase/firestore';

export const SIZES = ['S', 'M', 'L', 'XL', 'XXL', '3XL'] as const;
export type SizeKey = (typeof SIZES)[number];

export type UserRole = 'admin' | 'kasir';
export type PaymentMethod = 'tunai' | 'qris' | 'transfer' | 'ewallet';
export type PaymentStatus = 'paid' | 'dp';
export type ProductionStatus = 'antrian' | 'proses' | 'selesai' | 'diambil' | 'batal';
export type StockMovementType = 'in' | 'out' | 'adjustment';
export type StockMovementReason = 'restock' | 'sale' | 'damaged' | 'return_supplier' | 'opname';
export type ExpenseCategory =
  | 'bahan_baku'
  | 'tinta_sablon'
  | 'listrik_air'
  | 'gaji_upah'
  | 'kemasan'
  | 'sewa'
  | 'promosi'
  | 'lainnya';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'ajiapri210814@gmail.com';

export interface StaffMember {
  id: string;
  ownerId: string;
  email: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const STAFF_ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  kasir: 'Kasir',
};

export const FIELD_LIMITS = {
  storeName: 100,
  phone: 30,
  address: 240,
  receiptFooter: 200,
  skuPrefix: 32,
  shirtType: 80,
  colorName: 40,
  customerName: 80,
  customerPhone: 30,
  priceTier: 40,
  txNotes: 300,
  productLabel: 120,
  supplierName: 80,
  referenceNo: 60,
  movementNotes: 240,
  expenseDesc: 160,
  maxSablonTypes: 20,
  maxPrintSizes: 20,
  maxDesignFees: 15,
  maxPriceTiers: 10,
  maxTxItems: 30,
} as const;

export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

export interface SablonTypeOption {
  id: string;
  name: string;
  price: number;
  cost: number;
  description: string;
}

export interface PrintSizeOption {
  id: string;
  name: string;
  shortLabel: string;
  priceAdd: number;
  costAdd: number;
  areaCode: 'logo' | 'a5' | 'a4' | 'a3' | 'a2';
}

export interface DesignFeeOption {
  id: string;
  name: string;
  price: number;
  cost: number;
}

export interface PriceTierOption {
  id: string;
  name: string;
  discountPercent: number;
  minQtyNote: string;
}

export type StockBySizeMap = Record<SizeKey, number>;
export type SizeSurchargesMap = Record<SizeKey, number>;

export interface StoreSettings {
  ownerId: string;
  storeName: string;
  phone: string;
  address: string;
  receiptFooter: string;
  sablonTypes: SablonTypeOption[];
  printSizes: PrintSizeOption[];
  designFees: DesignFeeOption[];
  sizeSurcharges: SizeSurchargesMap;
  priceTiers: PriceTierOption[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Product {
  id: string;
  ownerId: string;
  skuPrefix: string;
  shirtType: string;
  colorName: string;
  colorHex: string;
  colorSurcharge: number;
  basePrice: number;
  baseCost: number;
  stockBySize: StockBySizeMap;
  lowStockThreshold: number;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TransactionItem {
  lineId: string;
  productId: string;
  shirtType: string;
  colorName: string;
  colorHex: string;
  size: SizeKey;
  quantity: number;
  isCustomSablon: boolean;
  sablonTypeName: string;
  printSizeName: string;
  designFeeName: string;
  designFileName: string;
  designNote: string;
  shirtUnitPrice: number;
  shirtUnitCost: number;
  sablonUnitPrice: number;
  sablonUnitCost: number;
  designFeePrice: number;
  designFeeCost: number;
  unitPrice: number;
  unitCost: number;
  lineTotal: number;
  lineCost: number;
}

export interface Transaction {
  id: string;
  ownerId: string;
  invoiceNo: string;
  customerName: string;
  customerPhone: string;
  items: TransactionItem[];
  priceTier: string;
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  totalCost: number;
  grossProfit: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  amountPaid: number;
  changeAmount: number;
  productionStatus: ProductionStatus;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StockMovement {
  id: string;
  ownerId: string;
  productId: string;
  productLabel: string;
  size: SizeKey;
  type: StockMovementType;
  reason: StockMovementReason;
  quantity: number;
  delta: number;
  stockAfter: number;
  unitCost: number;
  totalValue: number;
  supplierName: string;
  referenceNo: string;
  notes: string;
  createdAt?: Timestamp;
}

export interface Expense {
  id: string;
  ownerId: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNo: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CartItem extends TransactionItem {
  previewDataUrl?: string;
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  tunai: 'Tunai',
  qris: 'QRIS',
  transfer: 'Transfer Bank',
  ewallet: 'E-Wallet',
};

export const PRODUCTION_STATUS_LABELS: Record<ProductionStatus, string> = {
  antrian: 'Antrian',
  proses: 'Proses Sablon',
  selesai: 'Selesai',
  diambil: 'Diambil',
  batal: 'Dibatalkan',
};

export const MOVEMENT_TYPE_LABELS: Record<StockMovementType, string> = {
  in: 'Barang Masuk',
  out: 'Barang Keluar',
  adjustment: 'Penyesuaian',
};

export const MOVEMENT_REASON_LABELS: Record<StockMovementReason, string> = {
  restock: 'Pembelian / Restock',
  sale: 'Penjualan Kasir',
  damaged: 'Cacat / Rusak Sablon',
  return_supplier: 'Retur Supplier',
  opname: 'Stok Opname',
};

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  bahan_baku: 'Bahan Baku Kaos',
  tinta_sablon: 'Tinta & Film DTF',
  listrik_air: 'Listrik & Internet',
  gaji_upah: 'Gaji & Upah Sablon',
  kemasan: 'Plastik & Kemasan',
  sewa: 'Sewa Tempat',
  promosi: 'Promosi & Iklan',
  lainnya: 'Operasional Lainnya',
};

export const PRESET_COLORS = [
  { name: 'Hitam Jet', hex: '#171717', surcharge: 0 },
  { name: 'Putih Bersih', hex: '#F8FAFC', surcharge: 0 },
  { name: 'Navy Tua', hex: '#1E293B', surcharge: 0 },
  { name: 'Merah Maroon', hex: '#7F1D1D', surcharge: 2000 },
  { name: 'Hijau Sage', hex: '#6B7F6E', surcharge: 3000 },
  { name: 'Biru Benhur', hex: '#1D4ED8', surcharge: 0 },
  { name: 'Abu Misty', hex: '#94A3B8', surcharge: 3000 },
  { name: 'Kuning Mustard', hex: '#CA8A04', surcharge: 2000 },
  { name: 'Cokelat Kopi', hex: '#5C4033', surcharge: 2000 },
  { name: 'Hijau Botol', hex: '#14532D', surcharge: 2000 },
  { name: 'Cream Khaki', hex: '#D6C7B2', surcharge: 3000 },
  { name: 'Merah Cabe', hex: '#DC2626', surcharge: 0 },
] as const;
