import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_BUSINESS_SETTINGS,
  DEFAULT_CATEGORY_NAMES,
  normalizeText,
  safeDocId,
  slugify,
} from './constants';
import type {
  AdminUser,
  BrandWorkspace,
  BusinessSettings,
  Category,
  ImportLog,
  Product,
  ProductHistoryEntry,
  ProductImage,
  QuotationDraftItem,
  QuotationRecord,
} from '../types';

function trunc(value: unknown, max: number): string {
  return String(value ?? '').trim().slice(0, max);
}

function nonNeg(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}

// ---------------------------------------------------------------------------
// Admin / Role Helpers
// ---------------------------------------------------------------------------
export async function fetchAdminRecord(uid: string): Promise<AdminUser | null> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: snap.id,
      email: String(d.email || ''),
      displayName: String(d.displayName || ''),
      role: d.role === 'admin' ? 'admin' : 'staff',
      addedBy: String(d.addedBy || ''),
      createdAt: d.createdAt,
    };
  } catch (error) {
    // Expected when non-authorized user checks their own record; return null safely.
    console.warn('Admin lookup note:', error);
    return null;
  }
}

export async function listAdmins(): Promise<AdminUser[]> {
  try {
    const q = query(collection(db, 'admins'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        uid: docSnap.id,
        email: String(d.email || ''),
        displayName: String(d.displayName || ''),
        role: d.role === 'admin' ? 'admin' : 'staff',
        addedBy: String(d.addedBy || ''),
        createdAt: d.createdAt,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admins');
  }
}

export async function addOrUpdateAdmin(params: {
  uid: string;
  email: string;
  displayName: string;
  role: 'admin' | 'staff';
  addedBy: string;
}): Promise<void> {
  const path = `admins/${params.uid}`;
  try {
    const ref = doc(db, 'admins', params.uid);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        email: trunc(params.email, 160),
        displayName: trunc(params.displayName, 120),
        role: params.role,
      });
    } else {
      await setDoc(ref, {
        email: trunc(params.email, 160),
        displayName: trunc(params.displayName, 120),
        role: params.role,
        addedBy: trunc(params.addedBy, 128),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeAdmin(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'admins', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `admins/${uid}`);
  }
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
export async function loadBusinessSettings(): Promise<BusinessSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'business'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      businessName: String(d.businessName || DEFAULT_BUSINESS_SETTINGS.businessName),
      addressLine1: String(d.addressLine1 ?? DEFAULT_BUSINESS_SETTINGS.addressLine1),
      addressLine2: String(d.addressLine2 ?? DEFAULT_BUSINESS_SETTINGS.addressLine2),
      phoneNumbers: Array.isArray(d.phoneNumbers)
        ? d.phoneNumbers.map(String).slice(0, 5)
        : DEFAULT_BUSINESS_SETTINGS.phoneNumbers,
      email: String(d.email ?? ''),
      gstin: String(d.gstin ?? ''),
      stateName: String(d.stateName ?? DEFAULT_BUSINESS_SETTINGS.stateName),
      stateCode: String(d.stateCode ?? DEFAULT_BUSINESS_SETTINGS.stateCode),
      quotePrefix: String(d.quotePrefix || DEFAULT_BUSINESS_SETTINGS.quotePrefix),
      nextQuoteSeq: Number(d.nextQuoteSeq) >= 1 ? Number(d.nextQuoteSeq) : 1,
      defaultValidity: String(d.defaultValidity ?? DEFAULT_BUSINESS_SETTINGS.defaultValidity),
      defaultTerms: String(d.defaultTerms ?? DEFAULT_BUSINESS_SETTINGS.defaultTerms),
      bankDetails: String(d.bankDetails ?? ''),
      logoDataUrl: String(d.logoDataUrl ?? ''),
      ownerId: String(d.ownerId || ''),
      updatedAt: d.updatedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/business');
  }
}

export async function saveBusinessSettings(
  data: Omit<BusinessSettings, 'ownerId' | 'updatedAt'>,
  ownerId: string,
  existsAlready: boolean,
): Promise<void> {
  const cleanPhones = data.phoneNumbers
    .map((p) => trunc(p, 24))
    .filter((p) => p.length > 0)
    .slice(0, 5);
  const payload = {
    businessName: trunc(data.businessName || DEFAULT_BUSINESS_SETTINGS.businessName, 120),
    addressLine1: trunc(data.addressLine1, 160),
    addressLine2: trunc(data.addressLine2, 160),
    phoneNumbers: cleanPhones,
    email: trunc(data.email, 120),
    gstin: trunc(data.gstin.toUpperCase(), 24),
    stateName: trunc(data.stateName, 80),
    stateCode: trunc(data.stateCode, 10),
    quotePrefix: trunc(data.quotePrefix || 'MDS', 24),
    nextQuoteSeq: Math.max(1, Math.floor(nonNeg(data.nextQuoteSeq))),
    defaultValidity: trunc(data.defaultValidity, 60),
    defaultTerms: trunc(data.defaultTerms, 1500),
    bankDetails: trunc(data.bankDetails, 600),
    logoDataUrl: trunc(data.logoDataUrl, 120000),
    updatedAt: serverTimestamp(),
  };
  try {
    const ref = doc(db, 'settings', 'business');
    if (existsAlready) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        ownerId: trunc(ownerId, 128),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/business');
  }
}

export async function incrementQuoteSequence(nextSeq: number): Promise<void> {
  try {
    await updateDoc(doc(db, 'settings', 'business'), {
      nextQuoteSeq: Math.max(1, Math.floor(nextSeq)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    // Non-fatal if settings doc doesn't exist yet
    console.warn('Could not advance quote sequence:', error);
  }
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------
export async function listCategories(): Promise<Category[]> {
  try {
    const q = query(collection(db, 'categories'), orderBy('sortOrder', 'asc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Category));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'categories');
  }
}

export async function seedDefaultCategories(
  ownerId: string,
  existing: Category[],
  workspaceId: BrandWorkspace = 'supreme',
): Promise<Category[]> {
  const existingSlugs = new Set(existing.map((c) => c.slug));
  const missing = DEFAULT_CATEGORY_NAMES.filter((name) => !existingSlugs.has(slugify(name)));
  if (missing.length === 0) return listCategories();

  try {
    const batch = writeBatch(db);
    let nextOrder = existing.length > 0 ? Math.max(...existing.map((c) => c.sortOrder || 0)) + 1 : 1;
    for (const name of missing) {
      const slug = slugify(name);
      const id = (workspaceId === 'apollo' ? `cat-apollo-${slug}` : `cat-${slug}`).slice(0, 128);
      batch.set(doc(db, 'categories', id), {
        name: trunc(name, 80),
        slug,
        defaultDiscountPercent: 0,
        sortOrder: nextOrder++,
        isActive: true,
        workspaceId,
        ownerId: trunc(ownerId, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return listCategories();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'categories');
  }
}

export async function createCategory(params: {
  name: string;
  defaultDiscountPercent: number;
  sortOrder: number;
  workspaceId?: BrandWorkspace;
  ownerId: string;
}): Promise<string> {
  const slug = slugify(params.name);
  const ws: BrandWorkspace = params.workspaceId === 'apollo' ? 'apollo' : 'supreme';
  const id = safeDocId(ws === 'apollo' ? `cat-apl-${slug.slice(0, 20)}` : `cat-${slug.slice(0, 24)}`);
  try {
    await setDoc(doc(db, 'categories', id), {
      name: trunc(params.name, 80),
      slug: trunc(slug, 90),
      defaultDiscountPercent: Math.min(100, nonNeg(params.defaultDiscountPercent)),
      sortOrder: Number.isFinite(params.sortOrder) ? params.sortOrder : 0,
      isActive: true,
      workspaceId: ws,
      ownerId: trunc(params.ownerId, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `categories/${id}`);
  }
}

export async function updateCategory(
  id: string,
  updates: {
    name: string;
    defaultDiscountPercent: number;
    sortOrder: number;
    isActive: boolean;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'categories', id), {
      name: trunc(updates.name, 80),
      slug: trunc(slugify(updates.name), 90),
      defaultDiscountPercent: Math.min(100, nonNeg(updates.defaultDiscountPercent)),
      sortOrder: Number.isFinite(updates.sortOrder) ? updates.sortOrder : 0,
      isActive: Boolean(updates.isActive),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `categories/${id}`);
  }
}

export async function deleteCategory(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `categories/${id}`);
  }
}

// ---------------------------------------------------------------------------
// Products & History
// ---------------------------------------------------------------------------
export async function listProducts(maxCount = 5000): Promise<Product[]> {
  try {
    const q = query(collection(db, 'products'), orderBy('name', 'asc'), limit(maxCount));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Product));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'products');
  }
}

export async function recordProductHistory(entry: {
  productId: string;
  productName: string;
  field: string;
  oldValue: string;
  newValue: string;
  source: 'manual' | 'import' | 'bulk_edit';
  changedBy: string;
  ownerId: string;
}): Promise<void> {
  const id = safeDocId('hist');
  try {
    await setDoc(doc(db, 'product_history', id), {
      productId: trunc(entry.productId, 128),
      productName: trunc(entry.productName, 180),
      field: trunc(entry.field, 40),
      oldValue: trunc(entry.oldValue, 200),
      newValue: trunc(entry.newValue, 200),
      source: entry.source,
      changedBy: trunc(entry.changedBy, 120),
      ownerId: trunc(entry.ownerId, 128),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('History log skipped:', error);
  }
}

export async function fetchProductHistory(productId: string): Promise<ProductHistoryEntry[]> {
  try {
    const q = query(
      collection(db, 'product_history'),
      where('productId', '==', productId),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as ProductHistoryEntry))
      .sort((a, b) => {
        const at = a.createdAt?.toMillis?.() ?? 0;
        const bt = b.createdAt?.toMillis?.() ?? 0;
        return bt - at;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'product_history');
  }
}

export async function createProduct(
  params: Omit<Product, 'id' | 'normalizedName' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const id = safeDocId('prod');
  const name = trunc(params.name, 180);
  try {
    await setDoc(doc(db, 'products', id), {
      name,
      normalizedName: trunc(normalizeText(`${name} ${params.size}`), 200) || trunc(normalizeText(name), 200),
      categoryId: trunc(params.categoryId, 128),
      categoryName: trunc(params.categoryName, 80),
      size: trunc(params.size, 80),
      brand: trunc(params.brand, 80),
      code: trunc(params.code, 80),
      mrp: nonNeg(params.mrp),
      purchaseRate: nonNeg(params.purchaseRate),
      sellingRate: nonNeg(params.sellingRate),
      unit: trunc(params.unit || 'PCS', 24).toUpperCase(),
      imageId: trunc(params.imageId, 128),
      imageUrl: trunc(params.imageUrl, 500),
      isActive: Boolean(params.isActive),
      workspaceId: params.workspaceId === 'apollo' ? 'apollo' : 'supreme',
      ownerId: trunc(params.ownerId, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `products/${id}`);
  }
}

export async function updateProduct(
  id: string,
  prev: Product,
  updates: Partial<Omit<Product, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>,
  source: 'manual' | 'import' | 'bulk_edit',
  changedBy: string,
  ownerId: string,
): Promise<void> {
  const nextName = trunc(updates.name ?? prev.name, 180);
  const nextSize = trunc(updates.size ?? prev.size, 80);
  const payload = {
    name: nextName,
    normalizedName: trunc(normalizeText(`${nextName} ${nextSize}`), 200) || trunc(normalizeText(nextName), 200),
    categoryId: trunc(updates.categoryId ?? prev.categoryId, 128),
    categoryName: trunc(updates.categoryName ?? prev.categoryName, 80),
    size: nextSize,
    brand: trunc(updates.brand ?? prev.brand, 80),
    code: trunc(updates.code ?? prev.code, 80),
    mrp: nonNeg(updates.mrp ?? prev.mrp),
    purchaseRate: nonNeg(updates.purchaseRate ?? prev.purchaseRate),
    sellingRate: nonNeg(updates.sellingRate ?? prev.sellingRate),
    unit: trunc((updates.unit ?? prev.unit) || 'PCS', 24).toUpperCase(),
    imageId: trunc(updates.imageId ?? prev.imageId, 128),
    imageUrl: trunc(updates.imageUrl ?? prev.imageUrl, 500),
    isActive: updates.isActive ?? prev.isActive,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'products', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `products/${id}`);
  }

  const trackFields: Array<keyof typeof payload> = ['name', 'categoryName', 'size', 'mrp', 'purchaseRate', 'sellingRate', 'isActive'];
  for (const field of trackFields) {
    const oldVal = String(prev[field as keyof Product] ?? '');
    const newVal = String(payload[field] ?? '');
    if (oldVal !== newVal) {
      await recordProductHistory({
        productId: id,
        productName: nextName,
        field,
        oldValue: oldVal,
        newValue: newVal,
        source,
        changedBy,
        ownerId,
      });
    }
  }
}

export async function deleteProduct(id: string, imageId?: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', id));
    if (imageId) {
      await deleteDoc(doc(db, 'product_images', imageId)).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${id}`);
  }
}

export async function bulkUpdateProductRates(
  changes: Array<{ product: Product; newSellingRate: number; newMrp?: number }>,
  changedBy: string,
  ownerId: string,
): Promise<number> {
  if (changes.length === 0) return 0;
  const CHUNK = 350;
  let updated = 0;

  try {
    for (let i = 0; i < changes.length; i += CHUNK) {
      const slice = changes.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (const ch of slice) {
        const ref = doc(db, 'products', ch.product.id);
        batch.update(ref, {
          name: ch.product.name,
          normalizedName: ch.product.normalizedName,
          categoryId: ch.product.categoryId,
          categoryName: ch.product.categoryName,
          size: ch.product.size,
          brand: ch.product.brand,
          code: ch.product.code,
          mrp: nonNeg(ch.newMrp ?? ch.product.mrp),
          purchaseRate: ch.product.purchaseRate,
          sellingRate: nonNeg(ch.newSellingRate),
          unit: ch.product.unit,
          imageId: ch.product.imageId,
          imageUrl: ch.product.imageUrl,
          isActive: ch.product.isActive,
          updatedAt: serverTimestamp(),
        });
        const hRef = doc(db, 'product_history', safeDocId('hist'));
        batch.set(hRef, {
          productId: ch.product.id,
          productName: ch.product.name,
          field: 'sellingRate',
          oldValue: String(ch.product.sellingRate),
          newValue: String(nonNeg(ch.newSellingRate)),
          source: 'bulk_edit',
          changedBy: trunc(changedBy, 120),
          ownerId: trunc(ownerId, 128),
          createdAt: serverTimestamp(),
        });
        updated++;
      }
      await batch.commit();
    }
    return updated;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products');
  }
}

export async function bulkImportProducts(params: {
  toAdd: Array<{
    name: string;
    categoryId: string;
    categoryName: string;
    size: string;
    brand: string;
    code: string;
    mrp: number;
    purchaseRate: number;
    sellingRate: number;
    unit: string;
  }>;
  toUpdate: Array<{
    existing: Product;
    name: string;
    categoryId: string;
    categoryName: string;
    size: string;
    brand: string;
    code: string;
    mrp: number;
    purchaseRate: number;
    sellingRate: number;
    unit: string;
  }>;
  ownerId: string;
  changedBy: string;
  workspaceId?: BrandWorkspace;
}): Promise<{ added: number; updated: number; errors: string[] }> {
  const errors: string[] = [];
  let added = 0;
  let updated = 0;
  const CHUNK = 300;
  const ws: BrandWorkspace = params.workspaceId === 'apollo' ? 'apollo' : 'supreme';

  // Commit additions in chunks
  for (let i = 0; i < params.toAdd.length; i += CHUNK) {
    const slice = params.toAdd.slice(i, i + CHUNK);
    try {
      const batch = writeBatch(db);
      for (const row of slice) {
        const id = safeDocId('prod');
        const name = trunc(row.name, 180);
        const size = trunc(row.size, 80);
        batch.set(doc(db, 'products', id), {
          name,
          normalizedName: trunc(normalizeText(`${name} ${size}`), 200) || trunc(normalizeText(name), 200),
          categoryId: trunc(row.categoryId, 128),
          categoryName: trunc(row.categoryName, 80),
          size,
          brand: trunc(row.brand, 80),
          code: trunc(row.code, 80),
          mrp: nonNeg(row.mrp),
          purchaseRate: nonNeg(row.purchaseRate),
          sellingRate: nonNeg(row.sellingRate),
          unit: trunc(row.unit || 'PCS', 24).toUpperCase(),
          imageId: '',
          imageUrl: '',
          isActive: true,
          workspaceId: ws,
          ownerId: trunc(params.ownerId, 128),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      added += slice.length;
    } catch (error) {
      errors.push(`Add batch ${Math.floor(i / CHUNK) + 1} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // Commit updates in chunks
  for (let i = 0; i < params.toUpdate.length; i += Math.floor(CHUNK / 2)) {
    const slice = params.toUpdate.slice(i, i + Math.floor(CHUNK / 2));
    try {
      const batch = writeBatch(db);
      for (const row of slice) {
        const name = trunc(row.name, 180);
        const size = trunc(row.size, 80);
        const nextSelling = nonNeg(row.sellingRate);
        batch.update(doc(db, 'products', row.existing.id), {
          name,
          normalizedName: trunc(normalizeText(`${name} ${size}`), 200) || trunc(normalizeText(name), 200),
          categoryId: trunc(row.categoryId, 128),
          categoryName: trunc(row.categoryName, 80),
          size,
          brand: trunc(row.brand || row.existing.brand, 80),
          code: trunc(row.code || row.existing.code, 80),
          mrp: nonNeg(row.mrp),
          purchaseRate: nonNeg(row.purchaseRate),
          sellingRate: nextSelling,
          unit: trunc(row.unit || row.existing.unit || 'PCS', 24).toUpperCase(),
          imageId: row.existing.imageId,
          imageUrl: row.existing.imageUrl,
          isActive: row.existing.isActive,
          updatedAt: serverTimestamp(),
        });

        if (row.existing.sellingRate !== nextSelling) {
          batch.set(doc(db, 'product_history', safeDocId('hist')), {
            productId: row.existing.id,
            productName: name,
            field: 'sellingRate',
            oldValue: String(row.existing.sellingRate),
            newValue: String(nextSelling),
            source: 'import',
            changedBy: trunc(params.changedBy, 120),
            ownerId: trunc(params.ownerId, 128),
            createdAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
      updated += slice.length;
    } catch (error) {
      errors.push(`Update batch ${Math.floor(i / Math.floor(CHUNK / 2)) + 1} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return { added, updated, errors };
}

// ---------------------------------------------------------------------------
// Product Images (Separate Collection)
// ---------------------------------------------------------------------------
export async function listProductImages(maxCount = 2000): Promise<Record<string, ProductImage>> {
  try {
    const q = query(collection(db, 'product_images'), limit(maxCount));
    const snap = await getDocs(q);
    const map: Record<string, ProductImage> = {};
    snap.docs.forEach((d) => {
      const data = d.data() as Omit<ProductImage, 'id'>;
      map[d.id] = { id: d.id, ...data };
    });
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'product_images');
  }
}

export async function saveProductImage(params: {
  product: Product;
  filename: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  ownerId: string;
}): Promise<string> {
  const imageId = params.product.imageId || safeDocId('img');
  const existingSnap = await getDoc(doc(db, 'product_images', imageId)).catch(() => null);
  try {
    const payload = {
      productId: params.product.id,
      filename: trunc(params.filename, 180),
      mimeType: params.mimeType,
      dataUrl: params.dataUrl,
      width: Math.max(0, Math.round(params.width)),
      height: Math.max(0, Math.round(params.height)),
      sizeBytes: Math.max(0, Math.round(params.sizeBytes)),
      updatedAt: serverTimestamp(),
    };
    if (existingSnap && existingSnap.exists()) {
      await updateDoc(doc(db, 'product_images', imageId), payload);
    } else {
      await setDoc(doc(db, 'product_images', imageId), {
        ...payload,
        ownerId: trunc(params.ownerId, 128),
        createdAt: serverTimestamp(),
      });
    }
    await updateDoc(doc(db, 'products', params.product.id), {
      imageId,
      imageUrl: '',
      updatedAt: serverTimestamp(),
    });
    return imageId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `product_images/${imageId}`);
  }
}

export async function deleteProductImage(product: Product): Promise<void> {
  try {
    if (product.imageId) {
      await deleteDoc(doc(db, 'product_images', product.imageId)).catch(() => {});
    }
    await updateDoc(doc(db, 'products', product.id), {
      imageId: '',
      imageUrl: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `product_images/${product.imageId}`);
  }
}

// ---------------------------------------------------------------------------
// Quotations & Subcollection Items
// ---------------------------------------------------------------------------
export async function listQuotations(maxCount = 500): Promise<QuotationRecord[]> {
  try {
    const q = query(collection(db, 'quotations'), orderBy('updatedAt', 'desc'), limit(maxCount));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as QuotationRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'quotations');
  }
}

export async function loadQuotationItems(quotationId: string): Promise<QuotationDraftItem[]> {
  try {
    const q = query(
      collection(db, 'quotations', quotationId, 'items'),
      orderBy('sortOrder', 'asc'),
      limit(500),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        productId: String(data.productId || ''),
        productName: String(data.productName || ''),
        categoryId: String(data.categoryId || ''),
        categoryName: String(data.categoryName || ''),
        size: String(data.size || ''),
        brand: String(data.brand || ''),
        code: String(data.code || ''),
        unit: String(data.unit || 'PCS'),
        imageId: String(data.imageId || ''),
        imageUrl: String(data.imageUrl || ''),
        quantity: Number(data.quantity) || 0,
        baseRate: Number(data.baseRate) || 0,
        categoryDiscountPercent: Number(data.categoryDiscountPercent) || 0,
        individualDiscountMode:
          data.individualDiscountMode === 'percent' || data.individualDiscountMode === 'amount'
            ? data.individualDiscountMode
            : 'none',
        individualDiscountValue: Number(data.individualDiscountValue) || 0,
        discountApplicationMode:
          data.discountApplicationMode === 'replace' || data.discountApplicationMode === 'additional'
            ? data.discountApplicationMode
            : 'category_only',
        effectiveDiscountPercent: Number(data.effectiveDiscountPercent) || 0,
        discountAmountPerUnit: Number(data.discountAmountPerUnit) || 0,
        finalRate: Number(data.finalRate) || 0,
        grossLineTotal: Number(data.grossLineTotal) || 0,
        categoryDiscountLineTotal: Number(data.categoryDiscountLineTotal) || 0,
        individualDiscountLineTotal: Number(data.individualDiscountLineTotal) || 0,
        discountLineTotal: Number(data.discountLineTotal) || 0,
        lineTotal: Number(data.lineTotal) || 0,
        sortOrder: Number(data.sortOrder) || 0,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `quotations/${quotationId}/items`);
  }
}

export async function saveQuotationWithItems(params: {
  quotationId: string | null;
  header: Omit<QuotationRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;
  items: QuotationDraftItem[];
  ownerId: string;
}): Promise<string> {
  const isNew = !params.quotationId;
  const qId = params.quotationId || safeDocId('quo');

  // Keep categoryDiscounts map bounded and numeric
  const cleanCatDiscounts: Record<string, number> = {};
  Object.entries(params.header.categoryDiscounts || {})
    .slice(0, 100)
    .forEach(([k, v]) => {
      if (k && Number.isFinite(Number(v))) {
        cleanCatDiscounts[k.slice(0, 80)] = Math.min(100, nonNeg(v));
      }
    });

  const headerPayload = {
    quotationNumber: trunc(params.header.quotationNumber, 60),
    quotationDate: trunc(params.header.quotationDate, 20),
    validity: trunc(params.header.validity, 60),
    reference: trunc(params.header.reference, 240),
    customerName: trunc(params.header.customerName, 140),
    customerMobile: trunc(params.header.customerMobile, 24),
    customerAddress: trunc(params.header.customerAddress, 320),
    customerGstin: trunc(params.header.customerGstin.toUpperCase(), 24),
    status: params.header.status === 'final' ? 'final' : 'draft',
    itemCount: nonNeg(params.header.itemCount),
    totalQuantity: nonNeg(params.header.totalQuantity),
    grossAmount: nonNeg(params.header.grossAmount),
    categoryDiscountTotal: nonNeg(params.header.categoryDiscountTotal),
    individualDiscountTotal: nonNeg(params.header.individualDiscountTotal),
    totalDiscount: nonNeg(params.header.totalDiscount),
    taxableAmount: nonNeg(params.header.taxableAmount),
    gstApplicable: Boolean(params.header.gstApplicable),
    gstRate: Math.min(100, nonNeg(params.header.gstRate)),
    gstInclusive: Boolean(params.header.gstInclusive),
    gstType: params.header.gstType === 'inter' ? 'inter' : 'intra',
    cgstAmount: nonNeg(params.header.cgstAmount),
    sgstAmount: nonNeg(params.header.sgstAmount),
    igstAmount: nonNeg(params.header.igstAmount),
    totalGstAmount: nonNeg(params.header.totalGstAmount),
    grandTotal: nonNeg(params.header.grandTotal),
    layout: params.header.layout === 'simple' ? 'simple' : 'detailed',
    notes: trunc(params.header.notes, 600),
    terms: trunc(params.header.terms, 1500),
    categoryDiscounts: cleanCatDiscounts,
    updatedAt: serverTimestamp(),
  };

  try {
    // 1. Write parent quotation first so security rule exists() passes for subcollection items
    const qRef = doc(db, 'quotations', qId);
    if (isNew) {
      await setDoc(qRef, {
        ...headerPayload,
        workspaceId: params.header.workspaceId === 'apollo' ? 'apollo' : 'supreme',
        ownerId: trunc(params.ownerId, 128),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(qRef, headerPayload);
    }

    // 2. Replace removed items cleanly and upsert current items in chunks
    const existingSnap = await getDocs(collection(db, 'quotations', qId, 'items'));
    const nextIds = new Set(params.items.map((item) => item.id));
    const toDelete = existingSnap.docs.filter((d) => !nextIds.has(d.id));
    const existingIdSet = new Set(existingSnap.docs.map((d) => d.id));

    const ops: Array<{ type: 'del'; id: string } | { type: 'set' | 'update'; item: QuotationDraftItem; index: number }> = [
      ...toDelete.map((d) => ({ type: 'del' as const, id: d.id })),
      ...params.items.map((item, idx) => ({
        type: existingIdSet.has(item.id) ? ('update' as const) : ('set' as const),
        item,
        index: idx,
      })),
    ];

    const CHUNK = 350;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + CHUNK)) {
        if (op.type === 'del') {
          batch.delete(doc(db, 'quotations', qId, 'items', op.id));
        } else {
          const item = op.item;
          const itemRef = doc(db, 'quotations', qId, 'items', item.id);
          const itemPayload = {
            productId: trunc(item.productId || 'custom', 128),
            productName: trunc(item.productName, 180),
            categoryId: trunc(item.categoryId || 'other', 128),
            categoryName: trunc(item.categoryName || 'Other Products', 80),
            size: trunc(item.size, 80),
            brand: trunc(item.brand, 80),
            code: trunc(item.code, 80),
            unit: trunc(item.unit || 'PCS', 24).toUpperCase(),
            imageId: trunc(item.imageId, 128),
            imageUrl: trunc(item.imageUrl, 500),
            quantity: nonNeg(item.quantity),
            baseRate: nonNeg(item.baseRate),
            categoryDiscountPercent: Math.min(100, nonNeg(item.categoryDiscountPercent)),
            individualDiscountMode: item.individualDiscountMode,
            individualDiscountValue: nonNeg(item.individualDiscountValue),
            discountApplicationMode: item.discountApplicationMode,
            effectiveDiscountPercent: Math.min(100, nonNeg(item.effectiveDiscountPercent)),
            discountAmountPerUnit: nonNeg(item.discountAmountPerUnit),
            finalRate: nonNeg(item.finalRate),
            grossLineTotal: nonNeg(item.grossLineTotal),
            categoryDiscountLineTotal: nonNeg(item.categoryDiscountLineTotal),
            individualDiscountLineTotal: nonNeg(item.individualDiscountLineTotal),
            discountLineTotal: nonNeg(item.discountLineTotal),
            lineTotal: nonNeg(item.lineTotal),
            sortOrder: op.index,
            updatedAt: serverTimestamp(),
          };
          if (op.type === 'set') {
            batch.set(itemRef, {
              ...itemPayload,
              ownerId: trunc(params.ownerId, 128),
              createdAt: serverTimestamp(),
            });
          } else {
            batch.update(itemRef, itemPayload);
          }
        }
      }
      await batch.commit();
    }

    return qId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `quotations/${qId}`);
  }
}

export async function deleteQuotation(quotationId: string): Promise<void> {
  try {
    const itemsSnap = await getDocs(collection(db, 'quotations', quotationId, 'items'));
    const batch = writeBatch(db);
    itemsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'quotations', quotationId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `quotations/${quotationId}`);
  }
}

// ---------------------------------------------------------------------------
// Import Logs
// ---------------------------------------------------------------------------
export async function listImportLogs(): Promise<ImportLog[]> {
  try {
    const q = query(collection(db, 'import_logs'), orderBy('createdAt', 'desc'), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as ImportLog));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'import_logs');
  }
}

export async function createImportLog(params: Omit<ImportLog, 'id' | 'createdAt'>): Promise<void> {
  const id = safeDocId('imp');
  try {
    await setDoc(doc(db, 'import_logs', id), {
      fileName: trunc(params.fileName, 180),
      fileType: params.fileType,
      totalRows: nonNeg(params.totalRows),
      addedCount: nonNeg(params.addedCount),
      updatedCount: nonNeg(params.updatedCount),
      skippedCount: nonNeg(params.skippedCount),
      errorCount: nonNeg(params.errorCount),
      summary: trunc(params.summary, 600),
      workspaceId: params.workspaceId === 'apollo' ? 'apollo' : 'supreme',
      ownerId: trunc(params.ownerId, 128),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Could not save import log:', error);
  }
}
