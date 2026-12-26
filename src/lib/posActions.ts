import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  CartItem,
  ExpenseCategory,
  FIELD_LIMITS,
  HEX_COLOR_PATTERN,
  PaymentMethod,
  PaymentStatus,
  Product,
  ProductionStatus,
  SIZES,
  SizeKey,
  StaffMember,
  StockBySizeMap,
  StockMovementReason,
  StockMovementType,
  StoreSettings,
  Transaction,
  TransactionItem,
  UserRole,
} from '../types/pos';
import { createDefaultSettings, createStarterProducts } from './defaults';
import { db, handleFirestoreError, OperationType } from './firebase';
import { sanitizeText } from './format';

function normalizeStockMap(input: Partial<StockBySizeMap>): StockBySizeMap {
  return {
    S: Math.max(0, Math.min(100000, Math.round(Number(input.S || 0)))),
    M: Math.max(0, Math.min(100000, Math.round(Number(input.M || 0)))),
    L: Math.max(0, Math.min(100000, Math.round(Number(input.L || 0)))),
    XL: Math.max(0, Math.min(100000, Math.round(Number(input.XL || 0)))),
    XXL: Math.max(0, Math.min(100000, Math.round(Number(input.XXL || 0)))),
    '3XL': Math.max(0, Math.min(100000, Math.round(Number(input['3XL'] || 0)))),
  };
}

function normalizeColorHex(hex: string): string {
  const cleaned = hex.trim().toUpperCase();
  return HEX_COLOR_PATTERN.test(cleaned) ? cleaned : '#171717';
}

export async function seedStarterData(uid: string): Promise<void> {
  const batch = writeBatch(db);
  const settingsRef = doc(db, 'storeSettings', uid);
  const defaults = createDefaultSettings(uid);

  batch.set(settingsRef, {
    ownerId: uid,
    storeName: defaults.storeName,
    phone: defaults.phone,
    address: defaults.address,
    receiptFooter: defaults.receiptFooter,
    sablonTypes: defaults.sablonTypes,
    printSizes: defaults.printSizes,
    designFees: defaults.designFees,
    sizeSurcharges: defaults.sizeSurcharges,
    priceTiers: defaults.priceTiers,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 8 starter product variants (total batch = 9 docs, safely <= 10 docs)
  const starters = createStarterProducts(uid);
  for (const prod of starters) {
    const prodRef = doc(collection(db, 'products'));
    batch.set(prodRef, {
      ...prod,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'storeSettings & products');
  }
}

export async function saveStoreSettings(
  uid: string,
  settings: Omit<StoreSettings, 'ownerId' | 'createdAt' | 'updatedAt'>,
  isNew: boolean
): Promise<void> {
  const path = `storeSettings/${uid}`;
  const ref = doc(db, 'storeSettings', uid);
  const payload = {
    storeName: sanitizeText(settings.storeName || 'SablonKasir Konveksi', FIELD_LIMITS.storeName),
    phone: sanitizeText(settings.phone || '', FIELD_LIMITS.phone),
    address: sanitizeText(settings.address || '', FIELD_LIMITS.address),
    receiptFooter: sanitizeText(settings.receiptFooter || '', FIELD_LIMITS.receiptFooter),
    sablonTypes: settings.sablonTypes.slice(0, FIELD_LIMITS.maxSablonTypes).map((s) => ({
      id: sanitizeText(s.id, 32),
      name: sanitizeText(s.name, 60),
      price: Math.max(0, Math.round(Number(s.price || 0))),
      cost: Math.max(0, Math.round(Number(s.cost || 0))),
      description: sanitizeText(s.description || '', 120),
    })),
    printSizes: settings.printSizes.slice(0, FIELD_LIMITS.maxPrintSizes).map((p) => ({
      id: sanitizeText(p.id, 32),
      name: sanitizeText(p.name, 60),
      shortLabel: sanitizeText(p.shortLabel, 20),
      priceAdd: Math.max(0, Math.round(Number(p.priceAdd || 0))),
      costAdd: Math.max(0, Math.round(Number(p.costAdd || 0))),
      areaCode: p.areaCode,
    })),
    designFees: settings.designFees.slice(0, FIELD_LIMITS.maxDesignFees).map((d) => ({
      id: sanitizeText(d.id, 32),
      name: sanitizeText(d.name, 60),
      price: Math.max(0, Math.round(Number(d.price || 0))),
      cost: Math.max(0, Math.round(Number(d.cost || 0))),
    })),
    sizeSurcharges: {
      S: Math.max(0, Math.round(Number(settings.sizeSurcharges.S || 0))),
      M: Math.max(0, Math.round(Number(settings.sizeSurcharges.M || 0))),
      L: Math.max(0, Math.round(Number(settings.sizeSurcharges.L || 0))),
      XL: Math.max(0, Math.round(Number(settings.sizeSurcharges.XL || 0))),
      XXL: Math.max(0, Math.round(Number(settings.sizeSurcharges.XXL || 0))),
      '3XL': Math.max(0, Math.round(Number(settings.sizeSurcharges['3XL'] || 0))),
    },
    priceTiers: settings.priceTiers.slice(0, FIELD_LIMITS.maxPriceTiers).map((t) => ({
      id: sanitizeText(t.id, 32),
      name: sanitizeText(t.name, 40),
      discountPercent: Math.max(0, Math.min(80, Number(t.discountPercent || 0))),
      minQtyNote: sanitizeText(t.minQtyNote || '', 40),
    })),
  };

  try {
    if (isNew) {
      await setDoc(ref, {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export interface ProductInput {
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
}

export async function saveProduct(
  uid: string,
  input: ProductInput,
  existingId?: string
): Promise<string> {
  const cleanData = {
    skuPrefix: sanitizeText(input.skuPrefix || 'KAO', FIELD_LIMITS.skuPrefix).toUpperCase(),
    shirtType: sanitizeText(input.shirtType, FIELD_LIMITS.shirtType),
    colorName: sanitizeText(input.colorName, FIELD_LIMITS.colorName),
    colorHex: normalizeColorHex(input.colorHex),
    colorSurcharge: Math.max(0, Math.round(Number(input.colorSurcharge || 0))),
    basePrice: Math.max(0, Math.round(Number(input.basePrice || 0))),
    baseCost: Math.max(0, Math.round(Number(input.baseCost || 0))),
    stockBySize: normalizeStockMap(input.stockBySize),
    lowStockThreshold: Math.max(0, Math.min(10000, Math.round(Number(input.lowStockThreshold || 5)))),
    isActive: Boolean(input.isActive),
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'products', existingId), {
        ...cleanData,
        updatedAt: serverTimestamp(),
      });
      return existingId;
    } else {
      const ref = doc(collection(db, 'products'));
      await setDoc(ref, {
        ownerId: uid,
        ...cleanData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return ref.id;
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      existingId ? `products/${existingId}` : 'products'
    );
  }
}

export async function createProductWithInitialStock(
  uid: string,
  input: ProductInput,
  supplierName: string,
  referenceNo: string,
  recordAsExpense: boolean,
  paymentMethod: PaymentMethod
): Promise<string> {
  const batch = writeBatch(db);
  const prodRef = doc(collection(db, 'products'));
  const normalizedStock = normalizeStockMap(input.stockBySize);
  const cleanLabel = sanitizeText(`${input.shirtType} - ${input.colorName}`, FIELD_LIMITS.productLabel);
  const unitCost = Math.max(0, Math.round(Number(input.baseCost || 0)));

  batch.set(prodRef, {
    ownerId: uid,
    skuPrefix: sanitizeText(input.skuPrefix || 'KAO', FIELD_LIMITS.skuPrefix).toUpperCase(),
    shirtType: sanitizeText(input.shirtType, FIELD_LIMITS.shirtType),
    colorName: sanitizeText(input.colorName, FIELD_LIMITS.colorName),
    colorHex: normalizeColorHex(input.colorHex),
    colorSurcharge: Math.max(0, Math.round(Number(input.colorSurcharge || 0))),
    basePrice: Math.max(0, Math.round(Number(input.basePrice || 0))),
    baseCost: unitCost,
    stockBySize: normalizedStock,
    lowStockThreshold: Math.max(0, Math.min(10000, Math.round(Number(input.lowStockThreshold || 5)))),
    isActive: Boolean(input.isActive),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  let totalQty = 0;
  for (const size of SIZES) {
    const qty = normalizedStock[size];
    if (qty > 0) {
      totalQty += qty;
      const mvRef = doc(collection(db, 'stockMovements'));
      batch.set(mvRef, {
        ownerId: uid,
        productId: prodRef.id,
        productLabel: cleanLabel,
        size,
        type: 'in' as StockMovementType,
        reason: 'restock' as StockMovementReason,
        quantity: qty,
        delta: qty,
        stockAfter: qty,
        unitCost,
        totalValue: qty * unitCost,
        supplierName: sanitizeText(supplierName, FIELD_LIMITS.supplierName),
        referenceNo: sanitizeText(referenceNo, FIELD_LIMITS.referenceNo),
        notes: 'Stok awal varian baru',
        createdAt: serverTimestamp(),
      });
    }
  }

  if (recordAsExpense && totalQty > 0 && unitCost > 0) {
    const expRef = doc(collection(db, 'expenses'));
    batch.set(expRef, {
      ownerId: uid,
      category: 'bahan_baku' as ExpenseCategory,
      description: sanitizeText(`Restock awal: ${cleanLabel} (${totalQty} pcs)`, FIELD_LIMITS.expenseDesc),
      amount: totalQty * unitCost,
      paymentMethod,
      referenceNo: sanitizeText(referenceNo, FIELD_LIMITS.referenceNo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return prodRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products & stockMovements');
  }
}

export async function deleteProduct(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
  }
}

export interface RecordMovementParams {
  product: Product;
  entries: { size: SizeKey; quantity: number }[];
  type: StockMovementType;
  reason: StockMovementReason;
  unitCost: number;
  updateBaseCost: boolean;
  supplierName: string;
  referenceNo: string;
  notes: string;
  recordAsExpense: boolean;
  paymentMethod: PaymentMethod;
}

export async function recordStockMovement(uid: string, params: RecordMovementParams): Promise<void> {
  const validEntries = params.entries.filter((e) => e.quantity !== 0 && Number.isFinite(e.quantity));
  if (validEntries.length === 0) return;

  const batch = writeBatch(db);
  const nextStock: StockBySizeMap = normalizeStockMap(params.product.stockBySize);
  const cleanLabel = sanitizeText(
    `${params.product.shirtType} - ${params.product.colorName}`,
    FIELD_LIMITS.productLabel
  );
  const safeCost = Math.max(0, Math.round(Number(params.unitCost || params.product.baseCost)));
  let totalInQty = 0;

  for (const entry of validEntries) {
    const current = nextStock[entry.size] || 0;
    let delta = 0;
    let absQty = Math.abs(Math.round(entry.quantity));

    if (params.type === 'in') {
      delta = absQty;
      totalInQty += absQty;
    } else if (params.type === 'out') {
      delta = -Math.min(current, absQty);
      absQty = Math.abs(delta);
    } else {
      // adjustment: entry.quantity represents the new actual stock count
      const target = Math.max(0, Math.round(entry.quantity));
      delta = target - current;
      absQty = Math.abs(delta);
    }

    if (delta === 0 && params.type !== 'adjustment') continue;

    const stockAfter = Math.max(0, current + delta);
    nextStock[entry.size] = stockAfter;

    const mvRef = doc(collection(db, 'stockMovements'));
    batch.set(mvRef, {
      ownerId: uid,
      productId: params.product.id,
      productLabel: cleanLabel,
      size: entry.size,
      type: params.type,
      reason: params.reason,
      quantity: absQty,
      delta,
      stockAfter,
      unitCost: safeCost,
      totalValue: absQty * safeCost,
      supplierName: sanitizeText(params.supplierName, FIELD_LIMITS.supplierName),
      referenceNo: sanitizeText(params.referenceNo, FIELD_LIMITS.referenceNo),
      notes: sanitizeText(params.notes, FIELD_LIMITS.movementNotes),
      createdAt: serverTimestamp(),
    });
  }

  const productUpdate: Record<string, unknown> = {
    stockBySize: nextStock,
    updatedAt: serverTimestamp(),
  };
  if (params.type === 'in' && params.updateBaseCost && safeCost > 0) {
    productUpdate.baseCost = safeCost;
  }
  batch.update(doc(db, 'products', params.product.id), productUpdate);

  if (params.type === 'in' && params.recordAsExpense && totalInQty > 0 && safeCost > 0) {
    const expRef = doc(collection(db, 'expenses'));
    batch.set(expRef, {
      ownerId: uid,
      category: 'bahan_baku' as ExpenseCategory,
      description: sanitizeText(
        `Pembelian stok: ${cleanLabel} (${totalInQty} pcs)${params.supplierName ? ` - ${params.supplierName}` : ''}`,
        FIELD_LIMITS.expenseDesc
      ),
      amount: totalInQty * safeCost,
      paymentMethod: params.paymentMethod,
      referenceNo: sanitizeText(params.referenceNo, FIELD_LIMITS.referenceNo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'stockMovements & products');
  }
}

export interface CheckoutPayload {
  invoiceNo: string;
  customerName: string;
  customerPhone: string;
  cart: CartItem[];
  productsSnapshot: Product[];
  priceTier: string;
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  totalCost: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  amountPaid: number;
  changeAmount: number;
  notes: string;
}

export async function checkoutTransaction(
  uid: string,
  payload: CheckoutPayload
): Promise<Transaction> {
  const batch = writeBatch(db);
  const txRef = doc(collection(db, 'transactions'));

  // Strip client-only previewDataUrl before writing to Firestore
  const cleanItems: TransactionItem[] = payload.cart
    .slice(0, FIELD_LIMITS.maxTxItems)
    .map(({ previewDataUrl: _ignored, ...item }) => ({
      ...item,
      designFileName: sanitizeText(item.designFileName || '', 80),
      designNote: sanitizeText(item.designNote || '', 160),
    }));

  const grossProfit = Math.round(payload.totalAmount - payload.totalCost);
  const hasCustomSablon = cleanItems.some((i) => i.isCustomSablon);
  const initialProdStatus: ProductionStatus = hasCustomSablon ? 'antrian' : 'diambil';

  const txDocData = {
    ownerId: uid,
    invoiceNo: sanitizeText(payload.invoiceNo, 40),
    customerName: sanitizeText(payload.customerName || 'Pelanggan Umum', FIELD_LIMITS.customerName),
    customerPhone: sanitizeText(payload.customerPhone || '', FIELD_LIMITS.customerPhone),
    items: cleanItems,
    priceTier: sanitizeText(payload.priceTier || 'Eceran', FIELD_LIMITS.priceTier),
    subtotal: Math.max(0, Math.round(payload.subtotal)),
    discountAmount: Math.max(0, Math.round(payload.discountAmount)),
    totalAmount: Math.max(0, Math.round(payload.totalAmount)),
    totalCost: Math.max(0, Math.round(payload.totalCost)),
    grossProfit,
    paymentMethod: payload.paymentMethod,
    paymentStatus: payload.paymentStatus,
    amountPaid: Math.max(0, Math.round(payload.amountPaid)),
    changeAmount: Math.max(0, Math.round(payload.changeAmount)),
    productionStatus: initialProdStatus,
    notes: sanitizeText(payload.notes || '', FIELD_LIMITS.txNotes),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  batch.set(txRef, txDocData);

  // Track cumulative stock updates per productId so multiple lines of same product work cleanly
  const stockDraftByProduct = new Map<string, StockBySizeMap>();
  const productMap = new Map<string, Product>();
  for (const p of payload.productsSnapshot) {
    productMap.set(p.id, p);
  }

  for (const item of cleanItems) {
    const product = productMap.get(item.productId);
    if (!product) continue;

    let draft = stockDraftByProduct.get(product.id);
    if (!draft) {
      draft = normalizeStockMap(product.stockBySize);
      stockDraftByProduct.set(product.id, draft);
    }

    const currentStock = draft[item.size] || 0;
    const deducted = Math.min(currentStock, item.quantity);
    const stockAfter = Math.max(0, currentStock - item.quantity);
    draft[item.size] = stockAfter;

    const mvRef = doc(collection(db, 'stockMovements'));
    batch.set(mvRef, {
      ownerId: uid,
      productId: product.id,
      productLabel: sanitizeText(
        `${item.shirtType} - ${item.colorName}`,
        FIELD_LIMITS.productLabel
      ),
      size: item.size,
      type: 'out' as StockMovementType,
      reason: 'sale' as StockMovementReason,
      quantity: item.quantity,
      delta: -deducted,
      stockAfter,
      unitCost: Math.max(0, Math.round(item.shirtUnitCost)),
      totalValue: Math.max(0, Math.round(item.quantity * item.shirtUnitCost)),
      supplierName: '',
      referenceNo: txDocData.invoiceNo,
      notes: sanitizeText(
        item.isCustomSablon
          ? `Terjual (${item.sablonTypeName} ${item.printSizeName})`
          : 'Terjual (Kaos Polos)',
        FIELD_LIMITS.movementNotes
      ),
      createdAt: serverTimestamp(),
    });
  }

  for (const [productId, updatedStock] of stockDraftByProduct.entries()) {
    batch.update(doc(db, 'products', productId), {
      stockBySize: updatedStock,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return {
      id: txRef.id,
      ...txDocData,
      createdAt: undefined,
      updatedAt: undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'transactions & stockMovements');
  }
}

export async function updateTransactionStatus(
  txId: string,
  productionStatus: ProductionStatus,
  notes: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'transactions', txId), {
      productionStatus,
      notes: sanitizeText(notes, FIELD_LIMITS.txNotes),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `transactions/${txId}`);
  }
}

export async function settleDpPayment(
  txId: string,
  paymentMethod: PaymentMethod,
  totalAmount: number,
  notes: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'transactions', txId), {
      paymentStatus: 'paid' as PaymentStatus,
      paymentMethod,
      amountPaid: Math.max(0, Math.round(totalAmount)),
      changeAmount: 0,
      notes: sanitizeText(notes, FIELD_LIMITS.txNotes),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `transactions/${txId}`);
  }
}

export interface ExpenseInput {
  category: ExpenseCategory;
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNo: string;
}

export async function saveExpense(
  uid: string,
  input: ExpenseInput,
  existingId?: string
): Promise<void> {
  const clean = {
    category: input.category,
    description: sanitizeText(input.description, FIELD_LIMITS.expenseDesc),
    amount: Math.max(1, Math.round(Number(input.amount || 0))),
    paymentMethod: input.paymentMethod,
    referenceNo: sanitizeText(input.referenceNo || '', FIELD_LIMITS.referenceNo),
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'expenses', existingId), {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    } else {
      const ref = doc(collection(db, 'expenses'));
      await setDoc(ref, {
        ownerId: uid,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      existingId ? `expenses/${existingId}` : 'expenses'
    );
  }
}

export async function deleteExpense(expenseId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `expenses/${expenseId}`);
  }
}

export interface AddStaffInput {
  displayName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}

export async function addStaffMember(ownerId: string, input: AddStaffInput): Promise<void> {
  const cleanEmail = sanitizeText(input.email, 120).toLowerCase();
  const cleanName = sanitizeText(input.displayName, 80);
  try {
    const ref = doc(collection(db, 'staffMembers'));
    await setDoc(ref, {
      ownerId,
      email: cleanEmail,
      displayName: cleanName,
      role: input.role,
      isActive: Boolean(input.isActive),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'staffMembers');
  }
}

export interface UpdateStaffInput {
  ownerId: string;
  email: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
}

export async function updateStaffMember(
  staffId: string,
  input: UpdateStaffInput
): Promise<void> {
  const cleanName = sanitizeText(input.displayName, 80);
  try {
    await updateDoc(doc(db, 'staffMembers', staffId), {
      displayName: cleanName,
      role: input.role,
      isActive: Boolean(input.isActive),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `staffMembers/${staffId}`);
  }
}

export async function deleteStaffMember(staffId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staffMembers', staffId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `staffMembers/${staffId}`);
  }
}

export async function syncMemberBinding(memberUid: string, staff: StaffMember): Promise<void> {
  const cleanEmail = staff.email.trim().toLowerCase();
  const bindingRef = doc(db, 'memberBindings', memberUid);
  try {
    const snap = await getDoc(bindingRef);
    if (!snap.exists()) {
      await setDoc(bindingRef, {
        memberUid,
        ownerId: staff.ownerId,
        staffId: staff.id,
        email: cleanEmail,
        createdAt: serverTimestamp(),
      });
      return;
    }
    const current = snap.data();
    if (
      current.ownerId !== staff.ownerId ||
      current.staffId !== staff.id ||
      current.email !== cleanEmail
    ) {
      await updateDoc(bindingRef, {
        ownerId: staff.ownerId,
        staffId: staff.id,
        email: cleanEmail,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `memberBindings/${memberUid}`);
  }
}

