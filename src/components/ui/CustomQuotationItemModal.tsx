import { useEffect, useState } from 'react';
import { PackagePlus, X } from 'lucide-react';
import { formatINR, formatINRCompact, round2 } from '../../lib/calculations';
import { UNIT_OPTIONS, WORKSPACE_META } from '../../lib/constants';
import type { BrandWorkspace, Category, IndividualDiscountMode } from '../../types';

export interface CustomQuotationItemInput {
  name: string;
  size: string;
  brand: string;
  code: string;
  categoryId: string; // 'custom' or real category id
  categoryName: string;
  unit: string;
  quantity: number;
  baseRate: number;
  discountMode: IndividualDiscountMode;
  discountValue: number;
  saveToCatalogue: boolean;
}

export function CustomQuotationItemModal({
  open,
  workspace,
  categories,
  saving,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  workspace: BrandWorkspace;
  categories: Category[];
  saving?: boolean;
  onConfirm: (data: CustomQuotationItemInput) => Promise<void> | void;
  onCancel: () => void;
}) {
  const wsMeta = WORKSPACE_META[workspace];
  const [name, setName] = useState('');
  const [size, setSize] = useState('');
  const [brand, setBrand] = useState(wsMeta.name);
  const [code, setCode] = useState('');
  const [categoryId, setCategoryId] = useState('custom');
  const [unit, setUnit] = useState('PCS');
  const [qtyStr, setQtyStr] = useState('1');
  const [rateStr, setRateStr] = useState('');
  const [discMode, setDiscMode] = useState<IndividualDiscountMode>('none');
  const [discStr, setDiscStr] = useState('');
  const [saveToCatalogue, setSaveToCatalogue] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName('');
    setSize('');
    setBrand(wsMeta.name);
    setCode('');
    setCategoryId('custom');
    setUnit('PCS');
    setQtyStr('1');
    setRateStr('');
    setDiscMode('none');
    setDiscStr('');
    setSaveToCatalogue(false);
    setError('');
  }, [open, wsMeta.name]);

  if (!open) return null;

  const qty = Math.max(0.01, Number(qtyStr) || 0);
  const rate = Math.max(0, Number(rateStr) || 0);
  const discVal = discMode === 'none' ? 0 : Math.max(0, Number(discStr) || 0);
  const discPerUnit =
    discMode === 'percent'
      ? round2((rate * Math.min(100, discVal)) / 100)
      : discMode === 'amount'
        ? Math.min(rate, round2(discVal))
        : 0;
  const finalRate = Math.max(0, round2(rate - discPerUnit));
  const lineTotal = round2(finalRate * qty);

  const canSaveToCatalogue = saveToCatalogue && categoryId !== 'custom' && categories.some((c) => c.id === categoryId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Item ka naam zaroor likhein.');
      return;
    }
    const parsedRate = Number(rateStr);
    if (rateStr.trim() === '' || !Number.isFinite(parsedRate) || parsedRate < 0) {
      setError('Sahi rate (₹) dalein.');
      return;
    }
    if (saveToCatalogue && categoryId === 'custom') {
      setError('Catalogue mein save karne ke liye ek category chunein.');
      return;
    }
    setError('');
    const matchedCat = categories.find((c) => c.id === categoryId);
    await onConfirm({
      name: name.trim(),
      size: size.trim(),
      brand: brand.trim(),
      code: code.trim(),
      categoryId: matchedCat ? matchedCat.id : 'custom',
      categoryName: matchedCat ? matchedCat.name : 'Custom Items',
      unit: unit || 'PCS',
      quantity: qty,
      baseRate: parsedRate,
      discountMode: discMode,
      discountValue: discVal,
      saveToCatalogue: canSaveToCatalogue,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-item-modal-title"
      className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-surface-border shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-surface-border flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                workspace === 'apollo'
                  ? 'bg-[#E8F1FA] text-[#0F3D6E]'
                  : 'bg-brand-soft text-brand'
              }`}
            >
              <PackagePlus className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="custom-item-modal-title" className="text-base font-bold text-ink truncate">
                Add Custom Item
              </h2>
              <p className="text-[11px] text-ink-muted truncate">
                Catalogue ke bahar ka item seedha quotation mein jodein
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onCancel}
            className="p-2 rounded-xl hover:bg-surface-muted text-ink-secondary cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-3.5">
          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-semibold text-[#B91C1C]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">
              Item Name *
            </label>
            <input
              type="text"
              autoFocus
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., GI Clamp / Labour / Transport / Special Bend"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-surface-border bg-canvas text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Size / Spec</label>
              <input
                type="text"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="e.g., 25mm / 1 inch"
                className="w-full min-h-[42px] px-3 rounded-xl border border-surface-border bg-canvas text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Brand</label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g., Apollo / Local"
                className="w-full min-h-[42px] px-3 rounded-xl border border-surface-border bg-canvas text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Category</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-surface-border bg-canvas text-sm"
              >
                <option value="custom">Custom / Misc Item</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Code (optional)</label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Optional SKU"
                className="w-full min-h-[42px] px-3 rounded-xl border border-surface-border bg-canvas text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Qty *</label>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={qtyStr}
                onChange={(e) => setQtyStr(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-surface-border bg-white text-sm font-mono font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">Unit</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full min-h-[44px] px-2.5 rounded-xl border border-surface-border bg-white text-sm"
              >
                {UNIT_OPTIONS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Rate (₹) *</label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={rateStr}
                onChange={(e) => setRateStr(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[44px] px-3 rounded-xl border border-ink/30 bg-white text-sm font-mono font-bold tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-ink-secondary">
              Discount on this item (optional)
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-surface-muted">
              {([
                { id: 'none', label: 'No Disc.' },
                { id: 'percent', label: '% Percent' },
                { id: 'amount', label: '₹ Flat/Unit' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDiscMode(opt.id)}
                  className={`min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    discMode === opt.id ? 'bg-white text-ink shadow-sm' : 'text-ink-secondary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {discMode !== 'none' && (
              <input
                type="number"
                min="0"
                step="0.01"
                value={discStr}
                onChange={(e) => setDiscStr(e.target.value)}
                placeholder={discMode === 'percent' ? 'Discount % (e.g. 10)' : 'Discount ₹ per unit'}
                className="w-full min-h-[42px] px-3 rounded-xl border border-surface-border bg-white text-sm font-mono tabular-nums"
              />
            )}
          </div>

          {/* Live Line Preview */}
          <div
            className={`rounded-xl p-3.5 border flex items-center justify-between gap-3 ${
              workspace === 'apollo'
                ? 'bg-[#E8F1FA]/60 border-[#BFD5EC]'
                : 'bg-brand-tint border-brand-border'
            }`}
          >
            <div className="text-xs text-ink-secondary tabular-nums">
              <span className="font-mono font-bold text-ink">{qty} {unit}</span> × {formatINRCompact(finalRate)}
              {discPerUnit > 0 && (
                <span className="block text-[11px] text-ink-muted">
                  (Base {formatINRCompact(rate)} − {formatINRCompact(discPerUnit)} disc.)
                </span>
              )}
            </div>
            <div
              className={`text-lg font-extrabold font-mono tabular-nums ${
                workspace === 'apollo' ? 'text-[#0F3D6E]' : 'text-brand'
              }`}
            >
              {formatINR(lineTotal)}
            </div>
          </div>

          {categories.length > 0 && (
            <label className="flex items-center gap-2.5 px-1 py-1 text-xs text-ink-secondary cursor-pointer select-none">
              <input
                type="checkbox"
                checked={saveToCatalogue}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setSaveToCatalogue(checked);
                  if (checked && categoryId === 'custom' && categories[0]) {
                    setCategoryId(categories[0].id);
                  }
                }}
                className="w-4 h-4 rounded accent-brand"
              />
              <span>
                Also save this item to <strong>{wsMeta.name}</strong> catalogue for future use
              </span>
            </label>
          )}

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[46px] rounded-xl border border-surface-border bg-white text-sm font-semibold text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`min-h-[46px] rounded-xl text-white text-sm font-semibold cursor-pointer disabled:opacity-60 ${
                workspace === 'apollo'
                  ? 'bg-[#0F3D6E] hover:bg-[#0A2C52]'
                  : 'bg-brand hover:bg-brand-dark'
              }`}
            >
              {saving ? 'Adding...' : 'Add to Quotation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
