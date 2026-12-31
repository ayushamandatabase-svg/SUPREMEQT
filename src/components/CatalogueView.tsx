import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  List,
  Plus,
  Search,
  ShoppingCart,
  X,
} from 'lucide-react';
import { formatINRCompact } from '../lib/calculations';
import { ProductThumb } from './ui/ProductThumb';
import type { Category, Product, ProductImage } from '../types';

export function CatalogueView({
  categories,
  products,
  imagesById,
  selectedProductCounts,
  totalSelectedItems,
  askDiscountOnSelect,
  onToggleAskDiscount,
  onAddProduct,
  onGoToQuotation,
  onNavigateUpload,
}: {
  categories: Category[];
  products: Product[];
  imagesById: Record<string, ProductImage>;
  selectedProductCounts: Record<string, number>;
  totalSelectedItems: number;
  askDiscountOnSelect: boolean;
  onToggleAskDiscount: () => void;
  onAddProduct: (product: Product) => void;
  onGoToQuotation: () => void;
  onNavigateUpload: () => void;
}) {
  const [search, setSearch] = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState<string>('all');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({});

  const activeProducts = useMemo(
    () => products.filter((p) => p.isActive),
    [products],
  );

  const brands = useMemo(() => {
    const set = new Set<string>();
    activeProducts.forEach((p) => {
      if (p.brand) set.add(p.brand);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeProducts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (activeCategoryId !== 'all' && p.categoryId !== activeCategoryId) return false;
      if (brandFilter !== 'all' && p.brand !== brandFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.size.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      );
    });
  }, [activeProducts, activeCategoryId, brandFilter, search]);

  const grouped = useMemo(() => {
    const map = new Map<string, { id: string; name: string; defaultDiscount: number; items: Product[] }>();
    categories.forEach((c) => {
      map.set(c.id, {
        id: c.id,
        name: c.name,
        defaultDiscount: c.defaultDiscountPercent || 0,
        items: [],
      });
    });
    filtered.forEach((p) => {
      let bucket = map.get(p.categoryId);
      if (!bucket) {
        bucket = { id: p.categoryId, name: p.categoryName || 'Other Products', defaultDiscount: 0, items: [] };
        map.set(p.categoryId, bucket);
      }
      bucket.items.push(p);
    });
    return Array.from(map.values()).filter((g) => g.items.length > 0);
  }, [categories, filtered]);

  const isExpanded = (catId: string) => {
    if (search.trim() || activeCategoryId !== 'all') return true;
    if (catId in expandedCats) return expandedCats[catId];
    return true;
  };

  const toggleCat = (catId: string) => {
    setExpandedCats((prev) => ({
      ...prev,
      [catId]: !isExpanded(catId),
    }));
  };

  return (
    <div className="space-y-4 pb-24">
      {/* Header & Search */}
      <div className="bg-white border border-[#E5DFE0] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-[#1D1618]">Product Catalogue</h1>
            <p className="text-xs text-[#7C7073] tabular-nums">
              {filtered.length} of {activeProducts.length} active products
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleAskDiscount}
              className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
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
            <div className="hidden md:flex items-center gap-1 p-1 bg-[#F2EFEF] rounded-xl">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  viewMode === 'cards' ? 'bg-white text-[#1D1618] shadow-sm' : 'text-[#584E51]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Cards
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  viewMode === 'table' ? 'bg-white text-[#1D1618] shadow-sm' : 'text-[#584E51]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Table
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#7C7073] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by product name, size, brand, or code..."
              className="w-full min-h-[46px] pl-10 pr-10 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm text-[#1D1618] placeholder:text-[#7C7073] focus:outline-none focus:ring-2 focus:ring-[#6B1228]/25 focus:border-[#6B1228]"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#7C7073] hover:text-[#1D1618] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {brands.length > 0 && (
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              aria-label="Filter by brand"
              className="min-h-[46px] px-3.5 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm text-[#1D1618] focus:outline-none focus:border-[#6B1228]"
            >
              <option value="all">All Brands</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setActiveCategoryId('all')}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeCategoryId === 'all'
                ? 'bg-[#6B1228] text-white'
                : 'bg-[#F2EFEF] text-[#584E51] hover:bg-[#E8E2E3]'
            }`}
          >
            All ({activeProducts.length})
          </button>
          {categories.map((cat) => {
            const count = activeProducts.filter((p) => p.categoryId === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategoryId(cat.id)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  activeCategoryId === cat.id
                    ? 'bg-[#6B1228] text-white'
                    : 'bg-[#F2EFEF] text-[#584E51] hover:bg-[#E8E2E3]'
                }`}
              >
                {cat.name} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty State */}
      {activeProducts.length === 0 ? (
        <div className="bg-white border border-[#E5DFE0] rounded-2xl p-8 text-center">
          <h2 className="text-lg font-bold text-[#1D1618] mb-1.5">Your catalogue is empty</h2>
          <p className="text-sm text-[#584E51] max-w-md mx-auto mb-5">
            Upload a PDF, Excel, or CSV price list to populate hundreds of products automatically, or add items manually from Manage Products.
          </p>
          <button
            type="button"
            onClick={onNavigateUpload}
            className="min-h-[46px] px-5 rounded-xl bg-[#6B1228] text-white text-sm font-semibold hover:bg-[#520D1F] cursor-pointer"
          >
            Upload Price List
          </button>
        </div>
      ) : grouped.length === 0 ? (
        <div className="bg-white border border-[#E5DFE0] rounded-2xl p-8 text-center">
          <h2 className="text-base font-bold text-[#1D1618] mb-1">No matching products</h2>
          <p className="text-xs text-[#7C7073] mb-4">Try a different name, size, brand, or clear your filters.</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setActiveCategoryId('all');
              setBrandFilter('all');
            }}
            className="min-h-[40px] px-4 rounded-xl border border-[#E5DFE0] text-sm font-semibold text-[#1D1618] hover:bg-[#F2EFEF] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {grouped.map((group) => {
            const open = isExpanded(group.id);
            return (
              <section key={group.id} className="bg-white border border-[#E5DFE0] rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleCat(group.id)}
                  className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 bg-[#FAF8F8] hover:bg-[#F4EFF0] transition-colors cursor-pointer text-left"
                >
                  <div>
                    <h2 className="text-base font-bold text-[#1D1618]">{group.name}</h2>
                    <div className="text-xs text-[#7C7073] tabular-nums">
                      {group.items.length} products
                      {group.defaultDiscount > 0 ? ` · Default disc. ${group.defaultDiscount}%` : ''}
                    </div>
                  </div>
                  {open ? (
                    <ChevronUp className="w-5 h-5 text-[#584E51] shrink-0" />
                  ) : (
                    <ChevronDown className="w-5 h-5 text-[#584E51] shrink-0" />
                  )}
                </button>

                {open && (
                  <div className="p-3 sm:p-4">
                    {viewMode === 'table' ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                          <thead className="text-xs text-[#7C7073] border-b border-[#E5DFE0]">
                            <tr>
                              <th className="py-2 pr-3 font-semibold">Product</th>
                              <th className="py-2 px-3 font-semibold">Size</th>
                              <th className="py-2 px-3 font-semibold">Brand / Code</th>
                              <th className="py-2 px-3 font-semibold text-right">MRP</th>
                              <th className="py-2 px-3 font-semibold text-right">Base Rate</th>
                              <th className="py-2 pl-3 font-semibold text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EFEAEA]">
                            {group.items.map((product) => {
                              const count = selectedProductCounts[product.id] || 0;
                              return (
                                <tr key={product.id} className="hover:bg-[#FAF8F8]">
                                  <td className="py-2.5 pr-3">
                                    <div className="flex items-center gap-3">
                                      <ProductThumb
                                        imageId={product.imageId}
                                        imageUrl={product.imageUrl}
                                        imagesById={imagesById}
                                        alt={product.name}
                                        className="w-10 h-10"
                                        iconClassName="w-4 h-4"
                                      />
                                      <span className="font-semibold text-[#1D1618]">{product.name}</span>
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 text-[#584E51] whitespace-nowrap">{product.size || '—'}</td>
                                  <td className="py-2.5 px-3 text-xs text-[#7C7073]">
                                    {[product.brand, product.code].filter(Boolean).join(' · ') || '—'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#7C7073]">
                                    {product.mrp > 0 ? formatINRCompact(product.mrp) : '—'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#6B1228]">
                                    {formatINRCompact(product.sellingRate)}
                                    <span className="text-[11px] font-sans font-normal text-[#7C7073]">/{product.unit}</span>
                                  </td>
                                  <td className="py-2.5 pl-3 text-right">
                                    <button
                                      type="button"
                                      onClick={() => onAddProduct(product)}
                                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                                        count > 0
                                          ? 'bg-[#F8E8EC] text-[#6B1228] hover:bg-[#F1D5DC]'
                                          : 'bg-[#6B1228] text-white hover:bg-[#520D1F]'
                                      }`}
                                    >
                                      {count > 0 ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                                      {count > 0 ? `Added (${count})` : 'Select'}
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {group.items.map((product) => {
                          const count = selectedProductCounts[product.id] || 0;
                          return (
                            <article
                              key={product.id}
                              className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                                count > 0
                                  ? 'border-[#6B1228]/50 bg-[#FDF5F7]/60'
                                  : 'border-[#E5DFE0] bg-white'
                              }`}
                            >
                              <div className="flex gap-3">
                                <ProductThumb
                                  imageId={product.imageId}
                                  imageUrl={product.imageUrl}
                                  imagesById={imagesById}
                                  alt={product.name}
                                  className="w-20 h-20"
                                  iconClassName="w-7 h-7"
                                />
                                <div className="min-w-0 flex-1">
                                  <h3 className="text-[15px] font-bold text-[#1D1618] leading-snug line-clamp-2">
                                    {product.name}
                                  </h3>
                                  {product.size && (
                                    <div className="text-sm font-semibold text-[#6B1228] mt-0.5">
                                      Size: {product.size}
                                    </div>
                                  )}
                                  <div className="text-xs text-[#7C7073] mt-1 truncate">
                                    {[product.brand, product.code].filter(Boolean).join(' · ') || product.unit}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-end justify-between gap-3 pt-2.5 border-t border-[#EFEAEA]">
                                <div>
                                  {product.mrp > 0 && (
                                    <div className="text-[11px] text-[#7C7073] font-mono tabular-nums">
                                      MRP {formatINRCompact(product.mrp)}
                                    </div>
                                  )}
                                  <div className="text-base font-bold font-mono tabular-nums text-[#1D1618]">
                                    {formatINRCompact(product.sellingRate)}
                                    <span className="text-xs font-sans font-normal text-[#7C7073] ml-0.5">
                                      / {product.unit}
                                    </span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onAddProduct(product)}
                                  className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                                    count > 0
                                      ? 'bg-[#F8E8EC] text-[#6B1228] border border-[#EBCAD3]'
                                      : 'bg-[#6B1228] text-white hover:bg-[#520D1F]'
                                  }`}
                                >
                                  {count > 0 ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                                  {count > 0 ? `Selected (${count})` : 'Add to Quote'}
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Floating Quotation Summary CTA */}
      {totalSelectedItems > 0 && (
        <div className="fixed bottom-20 md:bottom-6 left-4 right-4 z-30 flex justify-center pointer-events-none">
          <button
            type="button"
            onClick={onGoToQuotation}
            className="pointer-events-auto max-w-md w-full min-h-[50px] px-5 rounded-2xl bg-[#6B1228] text-white shadow-xl flex items-center justify-between gap-3 hover:bg-[#520D1F] active:scale-[0.99] transition-all cursor-pointer"
          >
            <span className="inline-flex items-center gap-2.5 text-sm font-bold">
              <ShoppingCart className="w-5 h-5" />
              {totalSelectedItems} {totalSelectedItems === 1 ? 'item' : 'items'} selected
            </span>
            <span className="text-xs font-semibold bg-white/15 px-3 py-1.5 rounded-lg whitespace-nowrap">
              Open Quotation
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
