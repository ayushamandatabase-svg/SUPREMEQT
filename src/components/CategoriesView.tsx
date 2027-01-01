import { useState } from 'react';
import { Download, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { createCategory, deleteCategory, updateCategory } from '../lib/db';
import { WORKSPACE_META } from '../lib/constants';
import { downloadSamplePriceListExcel } from '../lib/priceListParser';
import { ConfirmDialog } from './ui/ConfirmDialog';
import type { BrandWorkspace, Category, Product } from '../types';

export function CategoriesView({
  workspace,
  categories,
  products,
  ownerId,
  seeding,
  onSeedDefaults,
  onRefresh,
  onNotify,
}: {
  workspace: BrandWorkspace;
  categories: Category[];
  products: Product[];
  ownerId: string;
  seeding: boolean;
  onSeedDefaults: () => void;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const wsMeta = WORKSPACE_META[workspace];
  const [name, setName] = useState('');
  const [defaultDiscount, setDefaultDiscount] = useState('0');
  const [sortOrder, setSortOrder] = useState(String(categories.length + 1));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState(false);

  const resetForm = () => {
    setName('');
    setDefaultDiscount('0');
    setSortOrder(String(categories.length + 1));
    setEditingId(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const disc = Math.max(0, Math.min(100, Number(defaultDiscount) || 0));
      const order = Number(sortOrder) || 0;
      if (editingId) {
        await updateCategory(editingId, {
          name: name.trim(),
          defaultDiscountPercent: disc,
          sortOrder: order,
          isActive: true,
        });
        onNotify('success', 'Category updated.');
      } else {
        await createCategory({
          name: name.trim(),
          defaultDiscountPercent: disc,
          sortOrder: order,
          workspaceId: workspace,
          ownerId,
        });
        onNotify('success', `${wsMeta.name} category created.`);
      }
      resetForm();
      await onRefresh();
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Failed to save category.');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (cat: Category) => {
    setEditingId(cat.id);
    setName(cat.name);
    setDefaultDiscount(String(cat.defaultDiscountPercent || 0));
    setSortOrder(String(cat.sortOrder || 0));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const count = products.filter((p) => p.categoryId === deleteTarget.id).length;
    if (count > 0) {
      onNotify('error', `Cannot delete "${deleteTarget.name}" while ${count} products belong to it. Move or delete them first.`);
      setDeleteTarget(null);
      return;
    }
    setDeleting(true);
    try {
      await deleteCategory(deleteTarget.id);
      await onRefresh();
      onNotify('success', `Deleted "${deleteTarget.name}".`);
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Delete failed.');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-5 pb-12">
      <section className="bg-white border border-surface-border rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="text-xl font-bold text-ink">{wsMeta.name} Categories</h1>
            <p className="text-xs text-ink-muted">
              Organize {wsMeta.name} products and configure default discount percentages separately.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                downloadSamplePriceListExcel(workspace);
                onNotify('success', `Downloaded ${wsMeta.name}-Sample-Catalogue.xlsx`);
              }}
              className="min-h-[40px] px-3.5 rounded-xl border border-surface-border bg-white text-ink text-xs font-semibold hover:bg-surface-muted inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4 text-brand" />
              Sample Excel
            </button>
            <button
              type="button"
              disabled={seeding}
              onClick={onSeedDefaults}
              className="min-h-[40px] px-4 rounded-xl border border-brand-border bg-brand-tint text-brand text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              {seeding ? 'Adding...' : 'Ensure 11 Default Categories'}
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-5">
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Category Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., CPVC Pipes"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-surface-border bg-canvas text-sm"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Default Disc. (%)</label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={defaultDiscount}
              onChange={(e) => setDefaultDiscount(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-surface-border bg-canvas text-sm font-mono tabular-nums"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Order</label>
            <input
              type="number"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-surface-border bg-canvas text-sm font-mono tabular-nums"
            />
          </div>
          <div className="sm:col-span-2 flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-dark inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {editingId ? 'Save' : 'Add'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="min-h-[44px] px-3 rounded-xl border border-surface-border text-xs font-semibold text-ink-secondary cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="bg-white border border-surface-border rounded-2xl overflow-hidden">
        {categories.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">
            No categories yet. Click "Ensure 11 Default Categories" above or add one manually.
          </div>
        ) : (
          <div className="divide-y divide-surface-divider">
            {categories.map((cat) => {
              const count = products.filter((p) => p.categoryId === cat.id).length;
              return (
                <div key={cat.id} className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-ink truncate">{cat.name}</div>
                    <div className="text-xs text-ink-muted tabular-nums">
                      {count} products · Default disc: {cat.defaultDiscountPercent || 0}% · Order #{cat.sortOrder}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(cat)}
                      aria-label={`Edit ${cat.name}`}
                      className="min-h-[38px] min-w-[38px] rounded-xl border border-surface-border flex items-center justify-center text-ink-secondary hover:bg-surface-muted cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(cat)}
                      aria-label={`Delete ${cat.name}`}
                      className="min-h-[38px] min-w-[38px] rounded-xl border border-surface-border flex items-center justify-center text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name}"?`}
        description="Empty categories can be safely deleted. Categories that contain products must be emptied first."
        confirmLabel="Delete Category"
        destructive
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
