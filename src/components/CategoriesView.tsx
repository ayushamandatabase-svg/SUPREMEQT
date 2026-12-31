import { useState } from 'react';
import { Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { createCategory, deleteCategory, updateCategory } from '../lib/db';
import { ConfirmDialog } from './ui/ConfirmDialog';
import type { Category, Product } from '../types';

export function CategoriesView({
  categories,
  products,
  ownerId,
  seeding,
  onSeedDefaults,
  onRefresh,
  onNotify,
}: {
  categories: Category[];
  products: Product[];
  ownerId: string;
  seeding: boolean;
  onSeedDefaults: () => void;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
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
          ownerId,
        });
        onNotify('success', 'Category created.');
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
      <section className="bg-white border border-[#E5DFE0] rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="text-xl font-bold text-[#1D1618]">Manage Categories</h1>
            <p className="text-xs text-[#7C7073]">
              Organize products and configure optional default discount percentages per category.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={onSeedDefaults}
            className="min-h-[40px] px-4 rounded-xl border border-[#EBCAD3] bg-[#FDF5F7] text-[#6B1228] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            {seeding ? 'Adding...' : 'Ensure 11 Default Categories'}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-5">
            <label className="block text-xs font-semibold text-[#584E51] mb-1">Category Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., CPVC Pipes"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-[#584E51] mb-1">Default Disc. (%)</label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={defaultDiscount}
              onChange={(e) => setDefaultDiscount(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm font-mono tabular-nums"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#584E51] mb-1">Order</label>
            <input
              type="number"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm font-mono tabular-nums"
            />
          </div>
          <div className="sm:col-span-2 flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#6B1228] text-white text-sm font-semibold hover:bg-[#520D1F] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {editingId ? 'Save' : 'Add'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="min-h-[44px] px-3 rounded-xl border border-[#E5DFE0] text-xs font-semibold text-[#584E51] cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="bg-white border border-[#E5DFE0] rounded-2xl overflow-hidden">
        {categories.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#7C7073]">
            No categories yet. Click "Ensure 11 Default Categories" above or add one manually.
          </div>
        ) : (
          <div className="divide-y divide-[#EFEAEA]">
            {categories.map((cat) => {
              const count = products.filter((p) => p.categoryId === cat.id).length;
              return (
                <div key={cat.id} className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#1D1618] truncate">{cat.name}</div>
                    <div className="text-xs text-[#7C7073] tabular-nums">
                      {count} products · Default disc: {cat.defaultDiscountPercent || 0}% · Order #{cat.sortOrder}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(cat)}
                      aria-label={`Edit ${cat.name}`}
                      className="min-h-[38px] min-w-[38px] rounded-xl border border-[#E5DFE0] flex items-center justify-center text-[#584E51] hover:bg-[#F2EFEF] cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(cat)}
                      aria-label={`Delete ${cat.name}`}
                      className="min-h-[38px] min-w-[38px] rounded-xl border border-[#E5DFE0] flex items-center justify-center text-[#8E152B] hover:bg-[#FDF5F7] cursor-pointer"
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
