import type { Timestamp } from 'firebase/firestore';

export type AppView =
  | 'dashboard'
  | 'catalogue'
  | 'quotation'
  | 'upload'
  | 'images'
  | 'saved'
  | 'categories'
  | 'products'
  | 'settings';

export type BrandWorkspace = 'supreme' | 'apollo';

export type DiscountApplicationMode = 'category_only' | 'replace' | 'additional';
export type IndividualDiscountMode = 'none' | 'percent' | 'amount';
export type GstSupplyType = 'intra' | 'inter';
export type QuotationLayout = 'detailed' | 'simple';
export type QuotationStatus = 'draft' | 'final';

export interface Category {
  id: string;
  name: string;
  slug: string;
  defaultDiscountPercent: number;
  sortOrder: number;
  isActive: boolean;
  workspaceId?: BrandWorkspace;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Product {
  id: string;
  name: string;
  normalizedName: string;
  categoryId: string;
  categoryName: string;
  size: string;
  brand: string;
  code: string;
  mrp: number;
  purchaseRate: number;
  sellingRate: number;
  unit: string;
  imageId: string;
  imageUrl: string;
  isActive: boolean;
  workspaceId?: BrandWorkspace;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ProductImage {
  id: string;
  productId: string;
  filename: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ProductHistoryEntry {
  id: string;
  productId: string;
  productName: string;
  field: string;
  oldValue: string;
  newValue: string;
  source: 'manual' | 'import' | 'bulk_edit';
  changedBy: string;
  ownerId: string;
  createdAt?: Timestamp;
}

export interface QuotationDraftItem {
  id: string; // line item doc id
  productId: string;
  productName: string;
  categoryId: string;
  categoryName: string;
  size: string;
  brand: string;
  code: string;
  unit: string;
  imageId: string;
  imageUrl: string;
  quantity: number;
  baseRate: number;
  categoryDiscountPercent: number;
  individualDiscountMode: IndividualDiscountMode;
  individualDiscountValue: number;
  discountApplicationMode: DiscountApplicationMode;
  effectiveDiscountPercent: number;
  discountAmountPerUnit: number;
  finalRate: number;
  grossLineTotal: number;
  categoryDiscountLineTotal: number;
  individualDiscountLineTotal: number;
  discountLineTotal: number;
  lineTotal: number;
  sortOrder: number;
}

export interface QuotationRecord {
  id: string;
  quotationNumber: string;
  quotationDate: string;
  validity: string;
  reference: string;
  customerName: string;
  customerMobile: string;
  customerAddress: string;
  customerGstin: string;
  status: QuotationStatus;
  itemCount: number;
  totalQuantity: number;
  grossAmount: number;
  categoryDiscountTotal: number;
  individualDiscountTotal: number;
  totalDiscount: number;
  taxableAmount: number;
  gstApplicable: boolean;
  gstRate: number;
  gstInclusive: boolean;
  gstType: GstSupplyType;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalGstAmount: number;
  grandTotal: number;
  layout: QuotationLayout;
  notes: string;
  terms: string;
  categoryDiscounts: Record<string, number>;
  workspaceId?: BrandWorkspace;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BusinessSettings {
  businessName: string;
  addressLine1: string;
  addressLine2: string;
  phoneNumbers: string[];
  email: string;
  gstin: string;
  stateName: string;
  stateCode: string;
  quotePrefix: string;
  nextQuoteSeq: number;
  defaultValidity: string;
  defaultTerms: string;
  bankDetails: string;
  logoDataUrl: string;
  ownerId: string;
  updatedAt?: Timestamp;
}

export interface ImportLog {
  id: string;
  fileName: string;
  fileType: 'pdf' | 'xlsx' | 'xls' | 'csv' | 'image';
  totalRows: number;
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
  errorCount: number;
  summary: string;
  workspaceId?: BrandWorkspace;
  ownerId: string;
  createdAt?: Timestamp;
}

export interface AdminUser {
  uid: string;
  email: string;
  displayName: string;
  role: 'admin' | 'staff';
  addedBy: string;
  createdAt?: Timestamp;
}

export type DuplicateAction = 'add' | 'update' | 'skip';

export interface ParsedImportRow {
  tempId: string;
  name: string;
  categoryName: string;
  categoryId: string;
  size: string;
  brand: string;
  code: string;
  mrp: number;
  purchaseRate: number;
  sellingRate: number;
  unit: string;
  matchedProductId: string | null;
  matchedProductName: string | null;
  matchedSellingRate: number | null;
  action: DuplicateAction;
  issue?: string;
}

export interface QuotationTotals {
  itemCount: number;
  totalQuantity: number;
  grossAmount: number;
  categoryDiscountTotal: number;
  individualDiscountTotal: number;
  totalDiscount: number;
  netBeforeGst: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalGstAmount: number;
  grandTotal: number;
}
