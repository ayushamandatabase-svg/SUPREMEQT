import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  FileText,
  Layers,
  MessageCircle,
  Minus,
  Percent,
  Plus,
  RotateCcw,
  Save,
  Search,
  Share2,
  Trash2,
} from 'lucide-react';
import {
  amountInIndianWords,
  calculateQuotationTotals,
  clampPercent,
  formatINR,
  formatINRCompact,
  recalcDraftItem,
} from '../lib/calculations';
import {
  GST_RATE_PRESETS,
  VALIDITY_OPTIONS,
  safeDocId,
} from '../lib/constants';
import {
  buildQuotationPdf,
  getQuotationPdfFilename,
  openWhatsAppChat,
  shareQuotationPdfNative,
} from '../lib/pdfGenerator';
import { incrementQuoteSequence, saveQuotationWithItems } from '../lib/db';
import { ProductThumb } from './ui/ProductThumb';
import {
  ItemDiscountModal,
  type ItemDiscountSelectionResult,
} from './ui/ItemDiscountModal';
import type {
  BusinessSettings,
  Category,
  DiscountApplicationMode,
  GstSupplyType,
  IndividualDiscountMode,
  Product,
  ProductImage,
  QuotationDraftItem,
  QuotationLayout,
  QuotationRecord,
} from '../types';

export interface QuotationDraftState {
  editingId: string | null;
  quotationNumber: string;
  quotationDate: string;
  validity: string;
  reference: string;
  customerName: string;
  customerMobile: string;
  customerAddress: string;
  customerGstin: string;
  notes: string;
  terms: string;
  categoryDiscounts: Record<string, number>;
  items: QuotationDraftItem[];
  gstApplicable: boolean;
  gstRate: number;
  gstInclusive: boolean;
  gstType: GstSupplyType;
  layout: QuotationLayout;
}

const STEPS = [
  { id: 1, label: 'Customer' },
  { id: 2, label: 'Products' },
  { id: 3, label: 'Item Disc.' },
  { id: 4, label: 'Category Disc.' },
  { id: 5, label: 'Summary & GST' },
] as const;

export function QuotationGeneratorView({
  draft,
  setDraft,
  categories,
  products,
  imagesById,
  settings,
  ownerId,
  askDiscountOnSelect,
  onToggleAskDiscount,
  onSaved,
  onNotify,
  onResetDraft,
}: {
  draft: QuotationDraftState;
  setDraft: React.Dispatch<React.SetStateAction<QuotationDraftState>>;
  categories: Category[];
  products: Product[];
  imagesById: Record<string, ProductImage>;
  settings: BusinessSettings;
  ownerId: string;
  askDiscountOnSelect: boolean;
  onToggleAskDiscount: () => void;
  onSaved: (saved: QuotationRecord) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onResetDraft: () => void;
}) {
  const [step, setStep] = useState<number>(draft.items.length > 0 ? 5 : 1);
  const [productSearch, setProductSearch] = useState('');
  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [popupProduct, setPopupProduct] = useState<Product | null>(null);
  const [customGstInput, setCustomGstInput] = useState(
    GST_RATE_PRESETS.includes(draft.gstRate) ? '' : String(draft.gstRate),
  );

  const activeProducts = useMemo(() => products.filter((p) => p.isActive), [products]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (selectedCatId !== 'all' && p.categoryId !== selectedCatId) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.size.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q)
      );
    });
  }, [activeProducts, selectedCatId, productSearch]);

  const selectedCounts = useMemo(() => {
    const map: Record<string, number> = {};
    draft.items.forEach((it) => {
      map[it.productId] = (map[it.productId] || 0) + it.quantity;
    });
    return map;
  }, [draft.items]);

  const usedCategories = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number; gross: number }>();
    draft.items.forEach((it) => {
      const existing = map.get(it.categoryId) || { id: it.categoryId, name: it.categoryName, count: 0, gross: 0 };
      existing.count += 1;
      existing.gross += it.grossLineTotal;
      map.set(it.categoryId, existing);
    });
    return Array.from(map.values());
  }, [draft.items]);

  const totals = useMemo(
    () =>
      calculateQuotationTotals(
        draft.items,
        draft.gstApplicable,
        draft.gstRate,
        draft.gstInclusive,
        draft.gstType,
      ),
    [draft.items, draft.gstApplicable, draft.gstRate, draft.gstInclusive, draft.gstType],
  );

  const applyProductWithDiscount = (product: Product, res: ItemDiscountSelectionResult) => {
    setDraft((prev) => {
      const catObj = categories.find((c) => c.id === product.categoryId);
      const catDisc =
        prev.categoryDiscounts[product.categoryId] ??
        catObj?.defaultDiscountPercent ??
        0;
      const idx = prev.items.findIndex((i) => i.productId === product.id);
      if (idx >= 0) {
        const nextItems = [...prev.items];
        nextItems[idx] = recalcDraftItem({
          ...nextItems[idx],
          quantity: res.quantity,
          baseRate: res.baseRate,
          individualDiscountMode: res.individualDiscountMode,
          individualDiscountValue: res.individualDiscountValue,
          discountApplicationMode: res.discountApplicationMode,
        });
        return { ...prev, items: nextItems };
      }

      const newItem = recalcDraftItem({
        id: safeDocId('qi'),
        productId: product.id,
        productName: product.name,
        categoryId: product.categoryId,
        categoryName: product.categoryName || catObj?.name || 'Other Products',
        size: product.size,
        brand: product.brand,
        code: product.code,
        unit: product.unit || 'PCS',
        imageId: product.imageId,
        imageUrl: product.imageUrl,
        quantity: res.quantity,
        baseRate: res.baseRate,
        categoryDiscountPercent: catDisc,
        individualDiscountMode: res.individualDiscountMode,
        individualDiscountValue: res.individualDiscountValue,
        discountApplicationMode: res.discountApplicationMode,
        effectiveDiscountPercent: 0,
        discountAmountPerUnit: 0,
        finalRate: res.baseRate,
        grossLineTotal: res.baseRate * res.quantity,
        categoryDiscountLineTotal: 0,
        individualDiscountLineTotal: 0,
        discountLineTotal: 0,
        lineTotal: res.baseRate * res.quantity,
        sortOrder: prev.items.length,
      });

      return {
        ...prev,
        categoryDiscounts: { ...prev.categoryDiscounts, [product.categoryId]: catDisc },
        items: [...prev.items, newItem],
      };
    });
    setPopupProduct(null);
  };

  const addProductToDraft = (product: Product) => {
    if (askDiscountOnSelect) {
      setPopupProduct(product);
      return;
    }
    setDraft((prev) => {
      const idx = prev.items.findIndex((i) => i.productId === product.id);
      if (idx >= 0) {
        const nextItems = [...prev.items];
        const curr = nextItems[idx];
        nextItems[idx] = recalcDraftItem({ ...curr, quantity: curr.quantity + 1 });
        return { ...prev, items: nextItems };
      }

      const catObj = categories.find((c) => c.id === product.categoryId);
      const catDisc =
        prev.categoryDiscounts[product.categoryId] ??
        catObj?.defaultDiscountPercent ??
        0;

      const newItem = recalcDraftItem({
        id: safeDocId('qi'),
        productId: product.id,
        productName: product.name,
        categoryId: product.categoryId,
        categoryName: product.categoryName || catObj?.name || 'Other Products',
        size: product.size,
        brand: product.brand,
        code: product.code,
        unit: product.unit || 'PCS',
        imageId: product.imageId,
        imageUrl: product.imageUrl,
        quantity: 1,
        baseRate: product.sellingRate,
        categoryDiscountPercent: catDisc,
        individualDiscountMode: 'none',
        individualDiscountValue: 0,
        discountApplicationMode: 'category_only',
        effectiveDiscountPercent: 0,
        discountAmountPerUnit: 0,
        finalRate: product.sellingRate,
        grossLineTotal: product.sellingRate,
        categoryDiscountLineTotal: 0,
        individualDiscountLineTotal: 0,
        discountLineTotal: 0,
        lineTotal: product.sellingRate,
        sortOrder: prev.items.length,
      });

      return {
        ...prev,
        categoryDiscounts: { ...prev.categoryDiscounts, [product.categoryId]: catDisc },
        items: [...prev.items, newItem],
      };
    });
  };

  const updateItem = (itemId: string, patch: Partial<QuotationDraftItem>) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.map((it) => {
        if (it.id !== itemId) return it;
        return recalcDraftItem({ ...it, ...patch });
      }),
    }));
  };

  const removeItem = (itemId: string) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.id !== itemId),
    }));
  };

  const applyCategoryDiscount = (catId: string, pctRaw: number) => {
    const pct = clampPercent(pctRaw);
    setDraft((prev) => ({
      ...prev,
      categoryDiscounts: { ...prev.categoryDiscounts, [catId]: pct },
      items: prev.items.map((it) => {
        if (it.categoryId !== catId) return it;
        return recalcDraftItem({
          ...it,
          categoryDiscountPercent: pct,
        });
      }),
    }));
  };

  const resetAllDiscounts = () => {
    setDraft((prev) => {
      const zeroCats: Record<string, number> = {};
      Object.keys(prev.categoryDiscounts).forEach((k) => {
        zeroCats[k] = 0;
      });
      return {
        ...prev,
        categoryDiscounts: zeroCats,
        items: prev.items.map((it) =>
          recalcDraftItem({
            ...it,
            categoryDiscountPercent: 0,
            individualDiscountMode: 'none',
            individualDiscountValue: 0,
            discountApplicationMode: 'category_only',
          }),
        ),
      };
    });
    onNotify('info', 'All category and individual discounts cleared.');
  };

  const buildRecordSnapshot = (status: 'draft' | 'final', id = draft.editingId || 'preview'): QuotationRecord => ({
    id,
    quotationNumber: draft.quotationNumber.trim() || 'DRAFT',
    quotationDate: draft.quotationDate,
    validity: draft.validity,
    reference: draft.reference,
    customerName: draft.customerName.trim() || 'Valued Customer',
    customerMobile: draft.customerMobile.trim(),
    customerAddress: draft.customerAddress.trim(),
    customerGstin: draft.customerGstin.trim().toUpperCase(),
    status,
    itemCount: totals.itemCount,
    totalQuantity: totals.totalQuantity,
    grossAmount: totals.grossAmount,
    categoryDiscountTotal: totals.categoryDiscountTotal,
    individualDiscountTotal: totals.individualDiscountTotal,
    totalDiscount: totals.totalDiscount,
    taxableAmount: totals.taxableAmount,
    gstApplicable: draft.gstApplicable,
    gstRate: draft.gstApplicable ? clampPercent(draft.gstRate) : 0,
    gstInclusive: draft.gstInclusive,
    gstType: draft.gstType,
    cgstAmount: totals.cgstAmount,
    sgstAmount: totals.sgstAmount,
    igstAmount: totals.igstAmount,
    totalGstAmount: totals.totalGstAmount,
    grandTotal: totals.grandTotal,
    layout: draft.layout,
    notes: draft.notes,
    terms: draft.terms,
    categoryDiscounts: draft.categoryDiscounts,
    ownerId,
  });

  const handleSave = async (status: 'draft' | 'final'): Promise<QuotationRecord | null> => {
    if (!draft.customerName.trim()) {
      onNotify('error', 'Please enter Customer Name in Step 1.');
      setStep(1);
      return null;
    }
    if (draft.items.length === 0) {
      onNotify('error', 'Please add at least one product in Step 2.');
      setStep(2);
      return null;
    }

    setSaving(true);
    try {
      const record = buildRecordSnapshot(status);
      const { id: _ignored, ownerId: _ignoredOwner, ...headerOnly } = record;
      const savedId = await saveQuotationWithItems({
        quotationId: draft.editingId,
        header: headerOnly,
        items: draft.items,
        ownerId,
      });

      if (!draft.editingId) {
        await incrementQuoteSequence((settings.nextQuoteSeq || 1) + 1);
      }

      const savedRecord: QuotationRecord = { ...record, id: savedId };
      setDraft((prev) => ({ ...prev, editingId: savedId }));
      await onSaved(savedRecord);
      onNotify('success', status === 'final' ? 'Quotation saved & finalized.' : 'Quotation draft saved.');
      return savedRecord;
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Failed to save quotation.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (draft.items.length === 0) {
      onNotify('error', 'Add at least one product before generating PDF.');
      return;
    }
    const saved = (await handleSave('final')) || buildRecordSnapshot('final');
    const doc = buildQuotationPdf({
      quotation: saved,
      items: draft.items,
      settings,
      imagesById,
      layout: draft.layout,
    });
    doc.save(getQuotationPdfFilename(saved.quotationNumber));
    onNotify('success', `Downloaded ${draft.layout === 'detailed' ? 'Detailed' : 'Simple'} PDF quotation.`);
  };

  const handleNativeShare = async () => {
    if (draft.items.length === 0) {
      onNotify('error', 'Add at least one product before sharing.');
      return;
    }
    setSharing(true);
    try {
      const saved = (await handleSave('final')) || buildRecordSnapshot('final');
      const result = await shareQuotationPdfNative({
        quotation: saved,
        items: draft.items,
        settings,
        imagesById,
        layout: draft.layout,
      });
      if (result === 'shared') {
        onNotify('success', 'Shared quotation PDF.');
      } else {
        onNotify('info', 'PDF downloaded. Attach it in WhatsApp (this browser does not support direct file sharing).');
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return;
      }
      onNotify('error', error instanceof Error ? error.message : 'Share failed.');
    } finally {
      setSharing(false);
    }
  };

  const handleWhatsAppDirect = async () => {
    if (draft.items.length === 0) {
      onNotify('error', 'Add at least one product before sending on WhatsApp.');
      return;
    }
    const saved = (await handleSave('final')) || buildRecordSnapshot('final');
    openWhatsAppChat(saved, settings);
  };

  return (
    <div className="space-y-4 pb-24">
      {/* Header & Step Bar */}
      <div className="bg-white border border-[#E5DFE0] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[#1D1618]">
              {draft.editingId ? `Edit Quotation ${draft.quotationNumber}` : 'New Quotation'}
            </h1>
            <p className="text-xs text-[#7C7073] font-mono tabular-nums">
              {draft.customerName || 'No customer yet'} · {draft.items.length} items · {formatINRCompact(totals.grandTotal)}
            </p>
          </div>
          <button
            type="button"
            onClick={onResetDraft}
            className="min-h-[36px] px-3 rounded-xl border border-[#E5DFE0] text-xs font-semibold text-[#584E51] hover:bg-[#F2EFEF] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            New Blank
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {STEPS.map((s) => {
            const active = step === s.id;
            const done = step > s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#6B1228] text-white'
                    : done
                      ? 'bg-[#F8E8EC] text-[#6B1228]'
                      : 'bg-[#F2EFEF] text-[#584E51]'
                }`}
              >
                <span className="font-mono text-[11px]">{s.id}.</span>
                {s.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* STEP 1: Customer Details */}
      {step === 1 && (
        <section className="bg-white border border-[#E5DFE0] rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold text-[#1D1618]">Step 1: Customer Details</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#584E51] mb-1">Customer / Party Name *</label>
              <input
                type="text"
                value={draft.customerName}
                onChange={(e) => setDraft((p) => ({ ...p, customerName: e.target.value }))}
                placeholder="Enter customer or firm name"
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#584E51] mb-1">Mobile Number (WhatsApp)</label>
              <input
                type="tel"
                inputMode="numeric"
                value={draft.customerMobile}
                onChange={(e) => setDraft((p) => ({ ...p, customerMobile: e.target.value }))}
                placeholder="10-digit mobile number"
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#584E51] mb-1">Customer GSTIN (optional)</label>
              <input
                type="text"
                value={draft.customerGstin}
                onChange={(e) => setDraft((p) => ({ ...p, customerGstin: e.target.value.toUpperCase() }))}
                placeholder="09AAAAA0000A1Z5"
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm font-mono uppercase"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#584E51] mb-1">Address</label>
              <textarea
                rows={2}
                value={draft.customerAddress}
                onChange={(e) => setDraft((p) => ({ ...p, customerAddress: e.target.value }))}
                placeholder="Site or billing address"
                className="w-full p-3.5 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#584E51] mb-1">Quotation Number</label>
              <input
                type="text"
                value={draft.quotationNumber}
                onChange={(e) => setDraft((p) => ({ ...p, quotationNumber: e.target.value }))}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm font-mono font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#584E51] mb-1">Quotation Date</label>
              <input
                type="date"
                value={draft.quotationDate}
                onChange={(e) => setDraft((p) => ({ ...p, quotationDate: e.target.value }))}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#584E51] mb-1">Validity</label>
              <select
                value={draft.validity}
                onChange={(e) => setDraft((p) => ({ ...p, validity: e.target.value }))}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm"
              >
                {VALIDITY_OPTIONS.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#584E51] mb-1">Reference / Remarks</label>
              <input
                type="text"
                value={draft.reference}
                onChange={(e) => setDraft((p) => ({ ...p, reference: e.target.value }))}
                placeholder="e.g., Site enquiry / Mr. Sharma"
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="min-h-[46px] px-6 rounded-xl bg-[#6B1228] text-white text-sm font-semibold hover:bg-[#520D1F] inline-flex items-center gap-2 cursor-pointer"
            >
              Next: Select Products
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* STEP 2: Select Products */}
      {step === 2 && (
        <section className="space-y-4">
          <div className="bg-white border border-[#E5DFE0] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#1D1618]">Step 2: Select Products</h2>
              <button
                type="button"
                onClick={onToggleAskDiscount}
                className={`min-h-[34px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  askDiscountOnSelect
                    ? 'bg-[#FDF5F7] border-[#6B1228] text-[#6B1228]'
                    : 'bg-[#FAF8F8] border-[#E5DFE0] text-[#584E51]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-full ${askDiscountOnSelect ? 'bg-[#6B1228]' : 'bg-[#B7ACAF]'}`}
                />
                Discount Popup: {askDiscountOnSelect ? 'On' : 'Off'}
              </button>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-[#7C7073] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search products by name, size, brand, or code..."
                className="w-full min-h-[46px] pl-10 pr-3 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm"
              />
            </div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedCatId('all')}
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCatId === 'all' ? 'bg-[#6B1228] text-white' : 'bg-[#F2EFEF] text-[#584E51]'
                }`}
              >
                All ({activeProducts.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCatId(cat.id)}
                  className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedCatId === cat.id ? 'bg-[#6B1228] text-white' : 'bg-[#F2EFEF] text-[#584E51]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="bg-white border border-[#E5DFE0] rounded-2xl p-8 text-center text-sm text-[#7C7073]">
              No active products match your search.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredProducts.slice(0, 120).map((product) => {
                const qtySelected = selectedCounts[product.id] || 0;
                const existingLine = draft.items.find((i) => i.productId === product.id);
                return (
                  <div
                    key={product.id}
                    className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 ${
                      qtySelected > 0 ? 'border-[#6B1228]/50 bg-[#FDF5F7]/60' : 'border-[#E5DFE0] bg-white'
                    }`}
                  >
                    <div className="flex gap-3">
                      <ProductThumb
                        imageId={product.imageId}
                        imageUrl={product.imageUrl}
                        imagesById={imagesById}
                        alt={product.name}
                        className="w-16 h-16"
                        iconClassName="w-6 h-6"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-[#1D1618] leading-snug line-clamp-2">
                          {product.name}
                        </div>
                        <div className="text-xs font-semibold text-[#6B1228] mt-0.5">
                          {[product.size, product.categoryName].filter(Boolean).join(' · ')}
                        </div>
                        <div className="text-sm font-mono font-bold tabular-nums text-[#1D1618] mt-1">
                          {formatINRCompact(product.sellingRate)}
                          <span className="text-[11px] font-sans font-normal text-[#7C7073]">/{product.unit}</span>
                        </div>
                      </div>
                    </div>

                    {existingLine ? (
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EFEAEA]">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              if (existingLine.quantity <= 1) removeItem(existingLine.id);
                              else updateItem(existingLine.id, { quantity: existingLine.quantity - 1 });
                            }}
                            className="w-10 h-10 rounded-xl border border-[#E5DFE0] bg-white flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={existingLine.quantity}
                            onChange={(e) => updateItem(existingLine.id, { quantity: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-14 h-10 rounded-xl border border-[#E5DFE0] bg-white text-center font-mono font-bold text-sm tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => updateItem(existingLine.id, { quantity: existingLine.quantity + 1 })}
                            className="w-10 h-10 rounded-xl bg-[#6B1228] text-white flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPopupProduct(product)}
                          className="min-h-[40px] px-2.5 rounded-xl border border-[#EBCAD3] bg-[#FDF5F7] text-[#6B1228] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Percent className="w-3.5 h-3.5" />
                          {existingLine.effectiveDiscountPercent > 0 ? `${existingLine.effectiveDiscountPercent}%` : 'Disc'}
                        </button>
                        <span className="text-xs font-mono font-bold text-[#6B1228] tabular-nums">
                          {formatINRCompact(existingLine.lineTotal)}
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addProductToDraft(product)}
                        className="w-full min-h-[42px] rounded-xl bg-[#6B1228] text-white text-xs font-semibold hover:bg-[#520D1F] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Add to Quotation
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Floating Summary Bar inside Step 2 */}
          {draft.items.length > 0 && (
            <div className="fixed bottom-20 md:bottom-6 left-4 right-4 z-30 flex justify-center pointer-events-none">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="pointer-events-auto max-w-md w-full min-h-[50px] px-5 rounded-2xl bg-[#6B1228] text-white shadow-xl flex items-center justify-between gap-3 cursor-pointer"
              >
                <span className="text-sm font-bold tabular-nums">
                  {draft.items.length} items · {formatINRCompact(totals.netBeforeGst)}
                </span>
                <span className="text-xs font-semibold bg-white/15 px-3 py-1.5 rounded-lg inline-flex items-center gap-1">
                  Apply Discounts
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>
            </div>
          )}
        </section>
      )}

      {/* STEP 3: Individual Item Discount */}
      {step === 3 && (
        <section className="space-y-4">
          <div className="bg-white border border-[#E5DFE0] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1D1618]">Step 3: Individual Item Discounts</h2>
              <p className="text-xs text-[#7C7073]">
                Choose either category discount only, replace category discount, or apply an additional discount on the net rate. Discounts are never double-counted.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={resetAllDiscounts}
                className="min-h-[38px] px-3 rounded-xl border border-[#E5DFE0] text-xs font-semibold text-[#584E51] hover:bg-[#F2EFEF] cursor-pointer"
              >
                Reset Discounts
              </button>
              <button
                type="button"
                onClick={() => setStep(4)}
                className="min-h-[38px] px-4 rounded-xl bg-[#6B1228] text-white text-xs font-semibold hover:bg-[#520D1F] inline-flex items-center gap-1.5 cursor-pointer"
              >
                Category Disc.
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {draft.items.length === 0 ? (
            <div className="bg-white border border-[#E5DFE0] rounded-2xl p-8 text-center">
              <p className="text-sm text-[#7C7073] mb-3">No items selected yet.</p>
              <button type="button" onClick={() => setStep(2)} className="min-h-[42px] px-5 rounded-xl bg-[#6B1228] text-white text-sm font-semibold cursor-pointer">
                Select Products
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {draft.items.map((item) => (
                <div key={item.id} className="bg-white border border-[#E5DFE0] rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex gap-3 min-w-0">
                      <ProductThumb
                        imageId={item.imageId}
                        imageUrl={item.imageUrl}
                        imagesById={imagesById}
                        alt={item.productName}
                        className="w-12 h-12"
                        iconClassName="w-5 h-5"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#1D1618] leading-snug">{item.productName}</div>
                        <div className="text-xs text-[#7C7073]">
                          {[item.size, item.categoryName].filter(Boolean).join(' · ')}
                          {item.categoryDiscountPercent > 0 && ` · Cat. Disc ${item.categoryDiscountPercent}%`}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Remove item"
                      onClick={() => removeItem(item.id)}
                      className="p-2 rounded-lg text-[#7C7073] hover:text-[#8E152B] hover:bg-[#FDF5F7] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#584E51] mb-1">Qty ({item.unit})</label>
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        value={item.quantity}
                        onChange={(e) => updateItem(item.id, { quantity: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-full min-h-[40px] px-2.5 rounded-xl border border-[#E5DFE0] text-sm font-mono font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#584E51] mb-1">Base Rate (₹)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.baseRate}
                        onChange={(e) => updateItem(item.id, { baseRate: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-full min-h-[40px] px-2.5 rounded-xl border border-[#E5DFE0] text-sm font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#584E51] mb-1">Discount Rule</label>
                      <select
                        value={item.discountApplicationMode}
                        onChange={(e) => {
                          const appMode = e.target.value as DiscountApplicationMode;
                          updateItem(item.id, {
                            discountApplicationMode: appMode,
                            individualDiscountMode:
                              appMode === 'category_only'
                                ? 'none'
                                : item.individualDiscountMode === 'none'
                                  ? 'percent'
                                  : item.individualDiscountMode,
                          });
                        }}
                        className="w-full min-h-[40px] px-2 rounded-xl border border-[#E5DFE0] text-xs font-semibold"
                      >
                        <option value="category_only">Category Only</option>
                        <option value="replace">Replace Cat.</option>
                        <option value="additional">Add on Net</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#584E51] mb-1">
                        Item Disc.
                      </label>
                      <div className="flex gap-1">
                        <select
                          disabled={item.discountApplicationMode === 'category_only'}
                          value={item.individualDiscountMode === 'none' ? 'percent' : item.individualDiscountMode}
                          onChange={(e) =>
                            updateItem(item.id, {
                              individualDiscountMode: e.target.value as IndividualDiscountMode,
                            })
                          }
                          className="min-h-[40px] px-1.5 rounded-xl border border-[#E5DFE0] text-xs font-mono disabled:opacity-40"
                        >
                          <option value="percent">%</option>
                          <option value="amount">₹</option>
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          disabled={item.discountApplicationMode === 'category_only'}
                          value={item.individualDiscountValue}
                          onChange={(e) =>
                            updateItem(item.id, {
                              individualDiscountValue: Math.max(0, Number(e.target.value) || 0),
                              individualDiscountMode:
                                item.individualDiscountMode === 'none' ? 'percent' : item.individualDiscountMode,
                            })
                          }
                          className="w-full min-h-[40px] px-2 rounded-xl border border-[#E5DFE0] text-sm font-mono tabular-nums disabled:opacity-40"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[#EFEAEA] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-[#584E51] tabular-nums">
                      Effective disc: <span className="font-mono font-bold text-[#6B1228]">{item.effectiveDiscountPercent}%</span>
                      <span className="mx-1.5">·</span>
                      Disc/unit: <span className="font-mono">{formatINRCompact(item.discountAmountPerUnit)}</span>
                      <span className="mx-1.5">·</span>
                      Final rate: <span className="font-mono font-bold text-[#1D1618]">{formatINRCompact(item.finalRate)}</span>
                    </div>
                    <div className="text-sm font-mono font-bold text-[#6B1228] tabular-nums">
                      {formatINR(item.lineTotal)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-between pt-2">
            <button type="button" onClick={() => setStep(2)} className="min-h-[44px] px-4 rounded-xl border border-[#E5DFE0] bg-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer">
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button type="button" onClick={() => setStep(4)} className="min-h-[44px] px-6 rounded-xl bg-[#6B1228] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer">
              Next: Category Discounts
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* STEP 4: Category-Wise Discount */}
      {step === 4 && (
        <section className="space-y-4">
          <div className="bg-white border border-[#E5DFE0] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#1D1618] inline-flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#6B1228]" />
                  Step 4: Category-Wise Discount
                </h2>
                <p className="text-xs text-[#7C7073] mt-0.5">
                  Set a discount % for an entire category. It updates every item in that category (items set to "Replace Cat." keep their individual override).
                </p>
              </div>
              <button
                type="button"
                onClick={resetAllDiscounts}
                className="min-h-[38px] px-3 rounded-xl border border-[#E5DFE0] text-xs font-semibold text-[#584E51] hover:bg-[#F2EFEF] cursor-pointer"
              >
                Reset All
              </button>
            </div>

            {usedCategories.length === 0 ? (
              <div className="text-sm text-[#7C7073] py-6 text-center">
                Select products in Step 2 to apply category discounts.
              </div>
            ) : (
              <div className="space-y-3">
                {usedCategories.map((uc) => {
                  const pct = draft.categoryDiscounts[uc.id] ?? 0;
                  return (
                    <div key={uc.id} className="rounded-2xl border border-[#E5DFE0] bg-[#FAF8F8] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-bold text-[#1D1618]">{uc.name}</div>
                        <div className="text-xs text-[#7C7073] tabular-nums">
                          {uc.count} selected {uc.count === 1 ? 'item' : 'items'} · Gross {formatINRCompact(uc.gross)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="relative w-28">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.5"
                            value={pct}
                            onChange={(e) => applyCategoryDiscount(uc.id, Number(e.target.value) || 0)}
                            className="w-full min-h-[42px] pl-3 pr-8 rounded-xl border border-[#E5DFE0] bg-white text-sm font-mono font-bold tabular-nums text-[#6B1228]"
                          />
                          <Percent className="w-3.5 h-3.5 text-[#7C7073] absolute right-2.5 top-1/2 -translate-y-1/2" />
                        </div>
                        <button
                          type="button"
                          onClick={() => applyCategoryDiscount(uc.id, 0)}
                          className="min-h-[42px] px-3 rounded-xl border border-[#E5DFE0] bg-white text-xs font-semibold text-[#584E51] cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-2 flex justify-between">
              <button type="button" onClick={() => setStep(3)} className="min-h-[44px] px-4 rounded-xl border border-[#E5DFE0] bg-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <button type="button" onClick={() => setStep(5)} className="min-h-[44px] px-6 rounded-xl bg-[#6B1228] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer">
                Next: Summary &amp; GST
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* STEP 5: Quotation Summary & Final Stage GST */}
      {step === 5 && (
        <section className="space-y-4">
          {/* Items Inline Summary */}
          <div className="bg-white border border-[#E5DFE0] rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#E5DFE0] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1D1618]">
                Quotation Items ({draft.items.length})
              </h2>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="text-xs font-semibold text-[#6B1228] hover:underline cursor-pointer"
              >
                + Add More
              </button>
            </div>

            {draft.items.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#7C7073]">
                No items in quotation yet.
              </div>
            ) : (
              <div className="divide-y divide-[#EFEAEA]">
                {draft.items.map((item) => (
                  <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex gap-3 min-w-0">
                      <ProductThumb
                        imageId={item.imageId}
                        imageUrl={item.imageUrl}
                        imagesById={imagesById}
                        alt={item.productName}
                        className="w-12 h-12"
                        iconClassName="w-5 h-5"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#1D1618] leading-snug">{item.productName}</div>
                        <div className="text-xs text-[#7C7073] tabular-nums">
                          {item.size ? `${item.size} · ` : ''}Rate {formatINRCompact(item.baseRate)}
                          {item.effectiveDiscountPercent > 0 ? ` · Disc ${item.effectiveDiscountPercent}%` : ''}
                          {' · '}Net {formatINRCompact(item.finalRate)}/{item.unit}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        aria-label="Quantity"
                        value={item.quantity}
                        onChange={(e) => updateItem(item.id, { quantity: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-16 min-h-[38px] px-2 rounded-lg border border-[#E5DFE0] text-center text-xs font-mono font-bold tabular-nums"
                      />
                      <div className="w-24 text-right font-mono font-bold text-sm text-[#6B1228] tabular-nums">
                        {formatINRCompact(item.lineTotal)}
                      </div>
                      <button
                        type="button"
                        aria-label="Edit discount"
                        onClick={() => setStep(3)}
                        className="p-2 rounded-lg border border-[#E5DFE0] text-[#584E51] hover:bg-[#F2EFEF] cursor-pointer"
                      >
                        <Percent className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Remove item"
                        onClick={() => removeItem(item.id)}
                        className="p-2 rounded-lg text-[#7C7073] hover:text-[#8E152B] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* FINAL STAGE GST SELECTION */}
          <div className="bg-white border border-[#E5DFE0] rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#1D1618]">Do you want to apply GST?</h3>
              <p className="text-xs text-[#7C7073] mt-0.5">
                GST selection is applied transparently at the final stage of your quotation.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDraft((p) => ({ ...p, gstApplicable: true }))}
                className={`min-h-[48px] px-4 rounded-xl border text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  draft.gstApplicable
                    ? 'bg-[#6B1228] border-[#6B1228] text-white'
                    : 'bg-white border-[#E5DFE0] text-[#1D1618] hover:bg-[#F2EFEF]'
                }`}
              >
                {draft.gstApplicable && <Check className="w-4 h-4" />}
                GST Applicable
              </button>
              <button
                type="button"
                onClick={() => setDraft((p) => ({ ...p, gstApplicable: false }))}
                className={`min-h-[48px] px-4 rounded-xl border text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  !draft.gstApplicable
                    ? 'bg-[#1D1618] border-[#1D1618] text-white'
                    : 'bg-white border-[#E5DFE0] text-[#1D1618] hover:bg-[#F2EFEF]'
                }`}
              >
                {!draft.gstApplicable && <Check className="w-4 h-4" />}
                GST Not Applicable
              </button>
            </div>

            {draft.gstApplicable && (
              <div className="space-y-4 pt-2 border-t border-[#EFEAEA]">
                <div>
                  <label className="block text-xs font-semibold text-[#584E51] mb-2">GST Rate</label>
                  <div className="flex flex-wrap items-center gap-2">
                    {GST_RATE_PRESETS.map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => {
                          setCustomGstInput('');
                          setDraft((p) => ({ ...p, gstRate: rate }));
                        }}
                        className={`min-h-[42px] px-4 rounded-xl border text-sm font-mono font-bold cursor-pointer ${
                          draft.gstRate === rate && !customGstInput
                            ? 'bg-[#F8E8EC] border-[#6B1228] text-[#6B1228]'
                            : 'bg-white border-[#E5DFE0] text-[#1D1618]'
                        }`}
                      >
                        {rate}%
                      </button>
                    ))}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        placeholder="Custom %"
                        value={customGstInput}
                        onChange={(e) => {
                          setCustomGstInput(e.target.value);
                          const val = Number(e.target.value);
                          if (Number.isFinite(val) && val >= 0 && val <= 100) {
                            setDraft((p) => ({ ...p, gstRate: val }));
                          }
                        }}
                        className="w-28 min-h-[42px] px-3 rounded-xl border border-[#E5DFE0] text-sm font-mono tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#584E51] mb-1.5">Price Basis</label>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2EFEF] rounded-xl">
                      <button
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, gstInclusive: false }))}
                        className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer ${
                          !draft.gstInclusive ? 'bg-white text-[#1D1618] shadow-sm' : 'text-[#584E51]'
                        }`}
                      >
                        GST Exclusive
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, gstInclusive: true }))}
                        className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer ${
                          draft.gstInclusive ? 'bg-white text-[#1D1618] shadow-sm' : 'text-[#584E51]'
                        }`}
                      >
                        GST Inclusive
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#584E51] mb-1.5">Supply Type</label>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2EFEF] rounded-xl">
                      <button
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, gstType: 'intra' }))}
                        className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer ${
                          draft.gstType === 'intra' ? 'bg-white text-[#1D1618] shadow-sm' : 'text-[#584E51]'
                        }`}
                      >
                        CGST + SGST
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, gstType: 'inter' }))}
                        className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer ${
                          draft.gstType === 'inter' ? 'bg-white text-[#1D1618] shadow-sm' : 'text-[#584E51]'
                        }`}
                      >
                        IGST
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Complete Financial Breakdown */}
          <div className="bg-white border border-[#E5DFE0] rounded-2xl p-5 space-y-2.5 text-sm">
            <h3 className="text-base font-bold text-[#1D1618] mb-3">Quotation Summary</h3>
            <div className="flex justify-between text-[#584E51]">
              <span>Total Items / Quantity</span>
              <span className="font-mono tabular-nums">{totals.itemCount} items · {totals.totalQuantity}</span>
            </div>
            <div className="flex justify-between text-[#584E51]">
              <span>Gross Amount</span>
              <span className="font-mono tabular-nums">{formatINR(totals.grossAmount)}</span>
            </div>
            {totals.categoryDiscountTotal > 0 && (
              <div className="flex justify-between text-[#6B1228]">
                <span>Category-wise Discount</span>
                <span className="font-mono tabular-nums">- {formatINR(totals.categoryDiscountTotal)}</span>
              </div>
            )}
            {totals.individualDiscountTotal > 0 && (
              <div className="flex justify-between text-[#6B1228]">
                <span>Individual Discounts</span>
                <span className="font-mono tabular-nums">- {formatINR(totals.individualDiscountTotal)}</span>
              </div>
            )}
            {totals.totalDiscount > 0 && (
              <div className="flex justify-between font-semibold text-[#1D1618] pt-1 border-t border-[#EFEAEA]">
                <span>Total Discount</span>
                <span className="font-mono tabular-nums">- {formatINR(totals.totalDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between font-semibold text-[#1D1618]">
              <span>Taxable Amount</span>
              <span className="font-mono tabular-nums">{formatINR(totals.taxableAmount)}</span>
            </div>

            {draft.gstApplicable && totals.totalGstAmount > 0 && (
              draft.gstType === 'intra' ? (
                <>
                  <div className="flex justify-between text-[#584E51]">
                    <span>CGST ({draft.gstRate / 2}%)</span>
                    <span className="font-mono tabular-nums">{formatINR(totals.cgstAmount)}</span>
                  </div>
                  <div className="flex justify-between text-[#584E51]">
                    <span>SGST ({draft.gstRate / 2}%)</span>
                    <span className="font-mono tabular-nums">{formatINR(totals.sgstAmount)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between text-[#584E51]">
                  <span>IGST ({draft.gstRate}%)</span>
                  <span className="font-mono tabular-nums">{formatINR(totals.igstAmount)}</span>
                </div>
              )
            )}

            <div className="flex justify-between items-center pt-3 mt-2 border-t-2 border-[#6B1228]/20">
              <span className="text-base font-extrabold text-[#1D1618]">Grand Total</span>
              <span className="text-2xl font-extrabold font-mono tabular-nums text-[#6B1228]">
                {formatINR(totals.grandTotal)}
              </span>
            </div>
            <p className="text-xs text-[#7C7073] pt-1">
              {amountInIndianWords(totals.grandTotal)}
            </p>
          </div>

          {/* Notes & Terms */}
          <div className="bg-white border border-[#E5DFE0] rounded-2xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#584E51] mb-1">Remarks / Delivery Note</label>
              <textarea
                rows={3}
                value={draft.notes}
                onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
                placeholder="Optional note printed on quotation..."
                className="w-full p-3 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#584E51] mb-1">Terms &amp; Conditions</label>
              <textarea
                rows={3}
                value={draft.terms}
                onChange={(e) => setDraft((p) => ({ ...p, terms: e.target.value }))}
                className="w-full p-3 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-xs"
              />
            </div>
          </div>

          {/* PDF Layout & Export Actions */}
          <div className="bg-white border border-[#E5DFE0] rounded-2xl p-5 space-y-4">
            <div>
              <div className="text-xs font-semibold text-[#584E51] mb-2">PDF Quotation Layout</div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, layout: 'detailed' }))}
                  className={`min-h-[46px] px-3 rounded-xl border text-left cursor-pointer ${
                    draft.layout === 'detailed'
                      ? 'bg-[#FDF5F7] border-[#6B1228] text-[#6B1228]'
                      : 'bg-white border-[#E5DFE0] text-[#1D1618]'
                  }`}
                >
                  <div className="text-xs font-bold inline-flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    Detailed Quotation
                  </div>
                  <div className="text-[11px] text-[#7C7073]">Includes product photos</div>
                </button>
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, layout: 'simple' }))}
                  className={`min-h-[46px] px-3 rounded-xl border text-left cursor-pointer ${
                    draft.layout === 'simple'
                      ? 'bg-[#FDF5F7] border-[#6B1228] text-[#6B1228]'
                      : 'bg-white border-[#E5DFE0] text-[#1D1618]'
                  }`}
                >
                  <div className="text-xs font-bold">Simple Quotation</div>
                  <div className="text-[11px] text-[#7C7073]">Clean table, no photos</div>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave('draft')}
                className="min-h-[48px] px-4 rounded-xl border border-[#E5DFE0] bg-white text-[#1D1618] text-sm font-semibold hover:bg-[#F2EFEF] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Quotation'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleDownloadPdf}
                className="min-h-[48px] px-4 rounded-xl bg-[#1D1618] text-white text-sm font-semibold hover:bg-[#35292D] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                Download PDF
              </button>
              <button
                type="button"
                disabled={sharing || saving}
                onClick={handleNativeShare}
                className="min-h-[48px] px-4 rounded-xl bg-[#6B1228] text-white text-sm font-semibold hover:bg-[#520D1F] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Share2 className="w-4 h-4" />
                {sharing ? 'Preparing...' : 'Share PDF File'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleWhatsAppDirect}
                className="min-h-[48px] px-4 rounded-xl border border-[#6B1228] bg-[#FDF5F7] text-[#6B1228] text-sm font-semibold hover:bg-[#F8E8EC] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <MessageCircle className="w-4 h-4" />
                WhatsApp Chat
              </button>
            </div>
          </div>
        </section>
      )}

      <ItemDiscountModal
        open={Boolean(popupProduct)}
        product={popupProduct}
        existingItem={
          popupProduct ? draft.items.find((i) => i.productId === popupProduct.id) || null : null
        }
        categoryDiscountPercent={
          popupProduct
            ? draft.categoryDiscounts[popupProduct.categoryId] ??
              categories.find((c) => c.id === popupProduct.categoryId)?.defaultDiscountPercent ??
              0
            : 0
        }
        imagesById={imagesById}
        onConfirm={(res) => {
          if (popupProduct) applyProductWithDiscount(popupProduct, res);
        }}
        onCancel={() => setPopupProduct(null)}
      />
    </div>
  );
}
