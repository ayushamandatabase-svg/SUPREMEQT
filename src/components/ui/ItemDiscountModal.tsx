import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { calculateLineItem, formatINR, formatINRCompact } from '../../lib/calculations';
import { ProductThumb } from './ProductThumb';
import type {
  DiscountApplicationMode,
  IndividualDiscountMode,
  Product,
  ProductImage,
  QuotationDraftItem,
} from '../../types';

export interface ItemDiscountSelectionResult {
  quantity: number;
  baseRate: number;
  individualDiscountMode: IndividualDiscountMode;
  individualDiscountValue: number;
  discountApplicationMode: DiscountApplicationMode;
}

const PERCENT_PRESETS = [0, 5, 10, 12, 15, 20, 25];

export function ItemDiscountModal({
  open,
  product,
  existingItem,
  categoryDiscountPercent,
  imagesById,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  product: Product | null;
  existingItem?: QuotationDraftItem | null;
  categoryDiscountPercent: number;
  imagesById: Record<string, ProductImage>;
  onConfirm: (result: ItemDiscountSelectionResult) => void;
  onCancel: () => void;
}) {
  const [quantity, setQuantity] = useState('1');
  const [baseRate, setBaseRate] = useState('0');
  const [discMode, setDiscMode] = useState<IndividualDiscountMode>('percent');
  const [discValue, setDiscValue] = useState('');
  const [appMode, setAppMode] = useState<DiscountApplicationMode>('category_only');

  useEffect(() => {
    if (!open || !product) return;
    if (existingItem) {
      setQuantity(String(existingItem.quantity || 1));
      setBaseRate(String(existingItem.baseRate ?? product.sellingRate));
      const mode: IndividualDiscountMode =
        existingItem.individualDiscountMode === 'none' ? 'percent' : existingItem.individualDiscountMode;
      setDiscMode(mode);
      setDiscValue(existingItem.individualDiscountValue > 0 ? String(existingItem.individualDiscountValue) : '');
      setAppMode(existingItem.discountApplicationMode);
    } else {
      setQuantity('1');
      setBaseRate(String(product.sellingRate));
      setDiscMode('percent');
      setDiscValue('');
      setAppMode(categoryDiscountPercent > 0 ? 'category_only' : 'replace');
    }
  }, [open, product, existingItem, categoryDiscountPercent]);

  const numericQty = Math.max(0.01, Number(quantity) || 0);
  const numericRate = Math.max(0, Number(baseRate) || 0);
  const numericDisc = Math.max(0, Number(discValue) || 0);

  const effectiveAppMode: DiscountApplicationMode =
    numericDisc === 0
      ? categoryDiscountPercent > 0
        ? 'category_only'
        : 'replace'
      : appMode === 'category_only'
        ? 'replace'
        : appMode;

  const effectiveIndMode: IndividualDiscountMode = numericDisc > 0 ? discMode : 'none';

  const preview = useMemo(
    () =>
      calculateLineItem({
        quantity: numericQty,
        baseRate: numericRate,
        categoryDiscountPercent,
        individualDiscountMode: effectiveIndMode,
        individualDiscountValue: numericDisc,
        discountApplicationMode: effectiveAppMode,
      }),
    [numericQty, numericRate, categoryDiscountPercent, effectiveIndMode, numericDisc, effectiveAppMode],
  );

  if (!open || !product) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm({
      quantity: numericQty,
      baseRate: numericRate,
      individualDiscountMode: effectiveIndMode,
      individualDiscountValue: numericDisc,
      discountApplicationMode: effectiveAppMode,
    });
  };

  const handleDiscInputChange = (val: string) => {
    setDiscValue(val);
    const num = Number(val);
    if (Number.isFinite(num) && num > 0 && appMode === 'category_only') {
      setAppMode('replace');
    }
  };

  const handlePresetClick = (pct: number) => {
    setDiscMode('percent');
    if (pct === 0) {
      setDiscValue('');
      setAppMode(categoryDiscountPercent > 0 ? 'category_only' : 'replace');
    } else {
      setDiscValue(String(pct));
      if (appMode === 'category_only') {
        setAppMode('replace');
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onCancel}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-surface-border shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
      >
        {/* Drag handle on mobile */}
        <div className="sm:hidden w-10 h-1 bg-surface-border rounded-full mx-auto mt-2.5" />

        {/* Header */}
        <div className="px-5 py-3.5 border-b border-surface-divider flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ProductThumb
              imageId={product.imageId}
              imageUrl={product.imageUrl}
              imagesById={imagesById}
              alt={product.name}
              className="w-12 h-12"
              iconClassName="w-5 h-5"
            />
            <div className="min-w-0">
              <h3 className="text-base font-bold text-ink leading-snug line-clamp-2">
                {product.name}
              </h3>
              <p className="text-xs text-ink-muted mt-0.5 truncate">
                {[product.size, product.categoryName, product.unit].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close popup"
            className="p-1.5 rounded-xl text-ink-muted hover:text-ink hover:bg-surface-muted shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Qty & Base Rate */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
                Quantity ({product.unit})
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setQuantity(String(Math.max(1, (Number(quantity) || 1) - 1)))}
                  aria-label="Decrease quantity"
                  className="w-10 h-11 rounded-xl border border-surface-border bg-canvas flex items-center justify-center shrink-0 hover:bg-surface-muted cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full min-h-[44px] px-2 rounded-xl border border-surface-border text-center text-sm font-mono font-bold tabular-nums focus:outline-none focus:border-brand"
                />
                <button
                  type="button"
                  onClick={() => setQuantity(String((Number(quantity) || 0) + 1))}
                  aria-label="Increase quantity"
                  className="w-10 h-11 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0 hover:bg-brand-soft-hover cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
                Rate (₹ / {product.unit})
              </label>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={baseRate}
                onChange={(e) => setBaseRate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-surface-border text-sm font-mono font-bold tabular-nums focus:outline-none focus:border-brand"
              />
            </div>
          </div>

          {/* Discount Input */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-ink-secondary">
                Item Discount
              </label>
              <div className="flex items-center gap-1 p-0.5 bg-surface-muted rounded-lg">
                <button
                  type="button"
                  onClick={() => setDiscMode('percent')}
                  className={`min-h-[30px] px-3 rounded-md text-xs font-mono font-bold cursor-pointer ${
                    discMode === 'percent' ? 'bg-white text-brand shadow-sm' : 'text-ink-secondary'
                  }`}
                >
                  %
                </button>
                <button
                  type="button"
                  onClick={() => setDiscMode('amount')}
                  className={`min-h-[30px] px-3 rounded-md text-xs font-mono font-bold cursor-pointer ${
                    discMode === 'amount' ? 'bg-white text-brand shadow-sm' : 'text-ink-secondary'
                  }`}
                >
                  ₹
                </button>
              </div>
            </div>

            <div className="relative">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                max={discMode === 'percent' ? 100 : undefined}
                step="0.01"
                autoFocus
                value={discValue}
                onChange={(e) => handleDiscInputChange(e.target.value)}
                placeholder={discMode === 'percent' ? 'Enter discount % (e.g. 15)' : 'Enter discount ₹ per unit'}
                className="w-full min-h-[48px] pl-3.5 pr-12 rounded-xl border-2 border-brand/35 bg-brand-tint/40 text-base font-mono font-bold tabular-nums text-ink placeholder:font-sans placeholder:font-normal placeholder:text-sm placeholder:text-ink-muted focus:outline-none focus:border-brand"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-mono font-bold text-brand">
                {discMode === 'percent' ? '%' : '₹'}
              </span>
            </div>

            {/* Quick % presets */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {PERCENT_PRESETS.map((pct) => {
                const selected = discMode === 'percent' && ((pct === 0 && numericDisc === 0) || (pct > 0 && Number(discValue) === pct));
                return (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => handlePresetClick(pct)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-mono font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      selected
                        ? 'bg-brand text-white'
                        : 'bg-surface-muted text-ink-secondary hover:bg-surface-alt'
                    }`}
                  >
                    {pct}%
                  </button>
                );
              })}
            </div>
          </div>

          {/* Show Category Discount Application Rule only when category has a default/active discount */}
          {categoryDiscountPercent > 0 && (
            <div className="rounded-xl bg-canvas border border-surface-border p-3 space-y-2">
              <div className="text-xs font-semibold text-ink-secondary">
                Category Discount is <span className="font-mono text-brand">{categoryDiscountPercent}%</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  { id: 'category_only', label: 'Cat. Only' },
                  { id: 'replace', label: 'Replace' },
                  { id: 'additional', label: 'Add on Net' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setAppMode(opt.id);
                      if (opt.id === 'category_only') setDiscValue('');
                    }}
                    className={`min-h-[34px] px-2 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      effectiveAppMode === opt.id
                        ? 'bg-brand text-white'
                        : 'bg-white border border-surface-border text-ink-secondary'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Live Calculation Preview */}
          <div className="rounded-2xl bg-canvas border border-surface-border p-3.5 space-y-1.5 text-xs">
            <div className="flex justify-between text-ink-secondary">
              <span>Gross Amount</span>
              <span className="font-mono tabular-nums">{formatINR(preview.grossLineTotal)}</span>
            </div>
            <div className="flex justify-between text-brand">
              <span>
                Discount ({preview.effectiveDiscountPercent}%)
              </span>
              <span className="font-mono tabular-nums">- {formatINR(preview.discountLineTotal)}</span>
            </div>
            <div className="flex justify-between text-ink-secondary">
              <span>Net Rate / {product.unit}</span>
              <span className="font-mono font-bold text-ink tabular-nums">
                {formatINRCompact(preview.finalRate)}
              </span>
            </div>
            <div className="flex justify-between items-center pt-2 border-t border-surface-border text-sm font-extrabold">
              <span className="text-ink">Item Total</span>
              <span className="font-mono text-brand tabular-nums">
                {formatINR(preview.lineTotal)}
              </span>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-surface-divider bg-white grid grid-cols-2 gap-3 pb-safe">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[48px] px-4 rounded-xl border border-surface-border bg-white text-ink text-sm font-semibold hover:bg-surface-muted cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-[48px] px-4 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-dark active:scale-[0.99] transition-all cursor-pointer"
          >
            {existingItem ? 'Update Item' : 'Add to Quotation'}
          </button>
        </div>
      </form>
    </div>
  );
}
