import { useMemo, useRef, useState } from 'react';
import {
  Clock,
  Download,
  ImagePlus,
  Pencil,
  Percent,
  Plus,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from 'lucide-react';
import { formatINRCompact, round2 } from '../lib/calculations';
import { UNIT_OPTIONS, WORKSPACE_META, formatDisplayDate } from '../lib/constants';
import { downloadSamplePriceListExcel } from '../lib/priceListParser';
import { searchProducts } from '../lib/searchUtils';
import {
  bulkUpdateProductRates,
  createProduct,
  deleteProduct,
  deleteProductImage,
  fetchProductHistory,
  saveProductImage,
  updateProduct,
} from '../lib/db';
import { compressImageBlob } from '../lib/imageUtils';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { ProductThumb } from './ui/ProductThumb';
import type { BrandWorkspace, Category, Product, ProductHistoryEntry, ProductImage } from '../types';

export function ProductsManageView({
  workspace,
  categories,
  products,
  imagesById,
  ownerId,
  userEmail,
  onRefresh,
  onNotify,
}: {
  workspace: BrandWorkspace;
  categories: Category[];
  products: Product[];
  imagesById: Record<string, ProductImage>;
  ownerId: string;
  userEmail: string;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const wsMeta = WORKSPACE_META[workspace];
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);

  // Form fields
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [size, setSize] = useState('');
  const [brand, setBrand] = useState('');
  const [code, setCode] = useState('');
  const [mrp, setMrp] = useState('0');
  const [purchaseRate, setPurchaseRate] = useState('0');
  const [sellingRate, setSellingRate] = useState('0');
  const [unit, setUnit] = useState('PCS');
  const [isActive, setIsActive] = useState(true);

  // Bulk rate modal
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkCatId, setBulkCatId] = useState('all');
  const [bulkPercent, setBulkPercent] = useState('5');
  const [bulkBusy, setBulkBusy] = useState(false);

  // Delete & History
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [historyEntries, setHistoryEntries] = useState<ProductHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const filtered = useMemo(() => {
    const scoped =
      catFilter === 'all'
        ? products
        : products.filter((p) => p.categoryId === catFilter);
    return searchProducts(scoped, search);
  }, [products, catFilter, search]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setCategoryId(categories[0]?.id || '');
    setSize('');
    setBrand(wsMeta.name);
    setCode('');
    setMrp('0');
    setPurchaseRate('0');
    setSellingRate('0');
    setUnit('PCS');
    setIsActive(true);
    setShowForm(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setName(p.name);
    setCategoryId(p.categoryId);
    setSize(p.size);
    setBrand(p.brand);
    setCode(p.code);
    setMrp(String(p.mrp));
    setPurchaseRate(String(p.purchaseRate));
    setSellingRate(String(p.sellingRate));
    setUnit(p.unit || 'PCS');
    setIsActive(p.isActive);
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cat = categories.find((c) => c.id === categoryId) || categories[0];
    if (!cat) {
      onNotify('error', 'Please create a category first.');
      return;
    }
    if (!name.trim()) return;

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        categoryId: cat.id,
        categoryName: cat.name,
        size: size.trim(),
        brand: brand.trim(),
        code: code.trim(),
        mrp: Math.max(0, Number(mrp) || 0),
        purchaseRate: Math.max(0, Number(purchaseRate) || 0),
        sellingRate: Math.max(0, Number(sellingRate) || 0),
        unit: unit || 'PCS',
        isActive,
      };
      if (editing) {
        await updateProduct(editing.id, editing, payload, 'manual', userEmail, ownerId);
        onNotify('success', 'Product updated.');
      } else {
        await createProduct({
          ...payload,
          imageId: '',
          imageUrl: '',
          workspaceId: workspace,
          ownerId,
        });
        onNotify('success', `Product added to ${wsMeta.name} catalogue.`);
      }
      setShowForm(false);
      await onRefresh();
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadSingleImage = async (file: File | undefined, product: Product) => {
    if (!file) return;
    try {
      const compressed = await compressImageBlob(file, 360);
      await saveProductImage({
        product,
        filename: file.name,
        mimeType: compressed.mimeType,
        dataUrl: compressed.dataUrl,
        width: compressed.width,
        height: compressed.height,
        sizeBytes: compressed.sizeBytes,
        ownerId,
      });
      await onRefresh();
      onNotify('success', `Image updated for ${product.name}.`);
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Failed to upload image.');
    } finally {
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const handleToggleActive = async (p: Product) => {
    try {
      await updateProduct(p.id, p, { isActive: !p.isActive }, 'manual', userEmail, ownerId);
      await onRefresh();
      onNotify('success', `${p.name} ${p.isActive ? 'deactivated' : 'activated'}.`);
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Failed to update status.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteProduct(deleteTarget.id, deleteTarget.imageId);
      await onRefresh();
      onNotify('success', `Deleted "${deleteTarget.name}".`);
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Delete failed.');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const openHistory = async (p: Product) => {
    setHistoryProduct(p);
    setHistoryLoading(true);
    try {
      const list = await fetchProductHistory(p.id);
      setHistoryEntries(list);
    } catch {
      setHistoryEntries([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleBulkRateApply = async () => {
    const pct = Number(bulkPercent);
    if (!Number.isFinite(pct) || pct === 0) {
      onNotify('info', 'Enter a non-zero percentage (use negative value to decrease).');
      return;
    }
    const targets = products.filter((p) => bulkCatId === 'all' || p.categoryId === bulkCatId);
    if (targets.length === 0) {
      onNotify('info', 'No products match the selected category.');
      return;
    }
    setBulkBusy(true);
    try {
      const changes = targets.map((p) => ({
        product: p,
        newSellingRate: Math.max(0, round2(p.sellingRate * (1 + pct / 100))),
      }));
      const count = await bulkUpdateProductRates(changes, userEmail, ownerId);
      await onRefresh();
      setShowBulkModal(false);
      onNotify('success', `Adjusted rates by ${pct > 0 ? `+${pct}` : pct}% for ${count} products.`);
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Bulk update failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="space-y-4 pb-12">
      <section className="bg-white border border-surface-border rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-ink">Manage {wsMeta.name} Products</h1>
            <p className="text-xs text-ink-muted tabular-nums">{products.length} total {wsMeta.name} products</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                downloadSamplePriceListExcel(workspace);
                onNotify('success', `Downloaded ${wsMeta.name}-Sample-Catalogue.xlsx`);
              }}
              className="min-h-[42px] px-3.5 rounded-xl border border-surface-border bg-white text-ink text-xs font-semibold hover:bg-surface-muted inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4 text-brand" />
              Sample Excel
            </button>
            <button
              type="button"
              onClick={() => setShowBulkModal(true)}
              className="min-h-[42px] px-4 rounded-xl border border-surface-border bg-white text-ink text-xs font-semibold hover:bg-surface-muted inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Percent className="w-4 h-4 text-brand" />
              Bulk Edit Rates
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="min-h-[42px] px-4 rounded-xl bg-brand text-white text-xs font-semibold hover:bg-brand-dark inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Product
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search any order (e.g. 25 elbow, brand, code)..."
              className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-surface-border bg-canvas text-sm"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-xl border border-surface-border bg-canvas text-sm"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="bg-white border border-surface-border rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">
            No products found. Add a product manually or upload a price list.
          </div>
        ) : (
          <div className="divide-y divide-surface-divider">
            {filtered.slice(0, 150).map((p) => (
              <div key={p.id} className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${!p.isActive ? 'opacity-60 bg-canvas' : ''}`}>
                <div className="flex items-center gap-3 min-w-0">
                  <ProductThumb
                    imageId={p.imageId}
                    imageUrl={p.imageUrl}
                    imagesById={imagesById}
                    alt={p.name}
                    className="w-12 h-12"
                    iconClassName="w-5 h-5"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-ink truncate">
                      {p.name} {!p.isActive && <span className="text-xs font-normal text-[#B91C1C]">(Inactive)</span>}
                    </div>
                    <div className="text-xs text-ink-muted flex flex-wrap gap-x-1.5">
                      <span>{p.categoryName}</span>
                      {p.size && <><span>·</span><span>{p.size}</span></>}
                      {p.code && <><span>·</span><span className="font-mono">{p.code}</span></>}
                      <span>·</span>
                      <span className="font-mono font-semibold text-brand">{formatINRCompact(p.sellingRate)}/{p.unit}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 justify-end">
                  <button
                    type="button"
                    aria-label="Edit product"
                    onClick={() => openEdit(p)}
                    className="min-h-[38px] min-w-[38px] rounded-xl border border-surface-border flex items-center justify-center text-ink hover:bg-surface-muted cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Rate history"
                    onClick={() => openHistory(p)}
                    className="min-h-[38px] min-w-[38px] rounded-xl border border-surface-border flex items-center justify-center text-ink-secondary hover:bg-surface-muted cursor-pointer"
                  >
                    <Clock className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Toggle active status"
                    onClick={() => handleToggleActive(p)}
                    className="min-h-[38px] min-w-[38px] rounded-xl border border-surface-border flex items-center justify-center text-ink-secondary hover:bg-surface-muted cursor-pointer"
                  >
                    {p.isActive ? <ToggleRight className="w-5 h-5 text-brand" /> : <ToggleLeft className="w-5 h-5" />}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete product"
                    onClick={() => setDeleteTarget(p)}
                    className="min-h-[38px] min-w-[38px] rounded-xl border border-surface-border flex items-center justify-center text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add / Edit Product Modal */}
      {showForm && (
        <div className="fixed inset-0 z-[60] bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl border border-surface-border shadow-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-surface-border flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">{editing ? 'Edit Product' : 'Add New Product'}</h2>
              <button type="button" onClick={() => setShowForm(false)} className="p-1.5 rounded-lg hover:bg-surface-muted cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-3.5">
              {editing && (
                <div className="flex items-center gap-3 p-3 rounded-xl bg-canvas border border-surface-border">
                  <ProductThumb
                    imageId={editing.imageId}
                    imageUrl={editing.imageUrl}
                    imagesById={imagesById}
                    alt={editing.name}
                    className="w-14 h-14"
                  />
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => handleUploadSingleImage(e.target.files?.[0], editing)}
                    />
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className="min-h-[36px] px-3 rounded-lg bg-brand text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      {editing.imageId ? 'Replace Image' : 'Upload Image'}
                    </button>
                    {editing.imageId && (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteProductImage(editing);
                          setEditing({ ...editing, imageId: '', imageUrl: '' });
                          await onRefresh();
                        }}
                        className="min-h-[36px] px-3 rounded-lg border border-surface-border text-xs font-semibold text-[#B91C1C] cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">Product Name *</label>
                <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full min-h-[42px] px-3 rounded-xl border border-surface-border text-sm" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">Category *</label>
                  <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full min-h-[42px] px-3 rounded-xl border border-surface-border text-sm">
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">Size</label>
                  <input type="text" value={size} onChange={(e) => setSize(e.target.value)} placeholder="e.g., 25mm / 1 inch" className="w-full min-h-[42px] px-3 rounded-xl border border-surface-border text-sm" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">Brand</label>
                  <input type="text" value={brand} onChange={(e) => setBrand(e.target.value)} className="w-full min-h-[42px] px-3 rounded-xl border border-surface-border text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">Product Code</label>
                  <input type="text" value={code} onChange={(e) => setCode(e.target.value)} className="w-full min-h-[42px] px-3 rounded-xl border border-surface-border text-sm font-mono" />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">MRP (₹)</label>
                  <input type="number" min="0" step="0.01" value={mrp} onChange={(e) => setMrp(e.target.value)} className="w-full min-h-[42px] px-2.5 rounded-xl border border-surface-border text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">Purchase (₹)</label>
                  <input type="number" min="0" step="0.01" value={purchaseRate} onChange={(e) => setPurchaseRate(e.target.value)} className="w-full min-h-[42px] px-2.5 rounded-xl border border-surface-border text-sm font-mono tabular-nums" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-brand mb-1">Selling (₹) *</label>
                  <input type="number" min="0" step="0.01" required value={sellingRate} onChange={(e) => setSellingRate(e.target.value)} className="w-full min-h-[42px] px-2.5 rounded-xl border border-brand/50 text-sm font-mono font-bold tabular-nums" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">Unit</label>
                  <select value={unit} onChange={(e) => setUnit(e.target.value)} className="w-full min-h-[42px] px-2 rounded-xl border border-surface-border text-sm">
                    {UNIT_OPTIONS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
              </div>

              <div className="pt-2 flex gap-3">
                <button type="button" onClick={() => setShowForm(false)} className="flex-1 min-h-[46px] rounded-xl border border-surface-border text-sm font-semibold text-ink cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="flex-1 min-h-[46px] rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-dark cursor-pointer disabled:opacity-60">
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Rate Modal */}
      {showBulkModal && (
        <div className="fixed inset-0 z-[60] bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl border border-surface-border shadow-xl p-5 space-y-4">
            <h3 className="text-lg font-bold text-ink">Bulk Edit Selling Rates</h3>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Category</label>
              <select value={bulkCatId} onChange={(e) => setBulkCatId(e.target.value)} className="w-full min-h-[42px] px-3 rounded-xl border border-surface-border text-sm">
                <option value="all">All Categories ({products.length})</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({products.filter((p) => p.categoryId === c.id).length})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Percentage Change (%)</label>
              <input type="number" step="0.5" value={bulkPercent} onChange={(e) => setBulkPercent(e.target.value)} className="w-full min-h-[42px] px-3 rounded-xl border border-surface-border text-sm font-mono tabular-nums" />
              <p className="text-[11px] text-ink-muted mt-1">Use positive (e.g. 5) to increase or negative (e.g. -3) to decrease.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setShowBulkModal(false)} className="min-h-[44px] rounded-xl border border-surface-border text-sm font-semibold cursor-pointer">
                Cancel
              </button>
              <button type="button" disabled={bulkBusy} onClick={handleBulkRateApply} className="min-h-[44px] rounded-xl bg-brand text-white text-sm font-semibold cursor-pointer disabled:opacity-60">
                {bulkBusy ? 'Updating...' : 'Apply'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* History Modal */}
      {historyProduct && (
        <div className="fixed inset-0 z-[60] bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-surface-border shadow-xl max-h-[80vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-surface-border flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-ink truncate">Product History</h3>
                <p className="text-xs text-ink-muted truncate">{historyProduct.name}</p>
              </div>
              <button type="button" onClick={() => setHistoryProduct(null)} className="p-1.5 rounded-lg hover:bg-surface-muted cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1 space-y-2.5">
              {historyLoading ? (
                <p className="text-sm text-ink-muted text-center py-6">Loading history...</p>
              ) : historyEntries.length === 0 ? (
                <p className="text-sm text-ink-muted text-center py-6">No rate changes recorded yet.</p>
              ) : (
                historyEntries.map((h) => (
                  <div key={h.id} className="rounded-xl bg-canvas border border-surface-border p-3 text-xs">
                    <div className="flex justify-between gap-2 font-semibold text-ink">
                      <span className="capitalize">{h.field}</span>
                      <span className="text-ink-muted">{h.source}</span>
                    </div>
                    <div className="font-mono mt-1 text-ink-secondary">
                      {h.oldValue || '—'} → <span className="font-bold text-brand">{h.newValue || '—'}</span>
                    </div>
                    <div className="text-[11px] text-ink-muted mt-1">
                      {h.changedBy} · {h.createdAt?.toDate ? formatDisplayDate(h.createdAt.toDate().toISOString().slice(0, 10)) : 'Recent'}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name}"?`}
        description="This permanently removes the product from the catalogue. Existing saved quotations keep their original rate snapshots."
        confirmLabel="Delete Product"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
