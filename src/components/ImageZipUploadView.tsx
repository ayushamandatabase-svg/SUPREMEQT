import { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ImagePlus,
  Loader2,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { extractImagesFromZip, type ExtractedZipImage } from '../lib/imageUtils';
import { deleteProductImage, saveProductImage } from '../lib/db';
import { ProductThumb } from './ui/ProductThumb';
import type { Product, ProductImage } from '../types';

export function ImageZipUploadView({
  products,
  imagesById,
  ownerId,
  onRefresh,
  onNotify,
}: {
  products: Product[];
  imagesById: Record<string, ProductImage>;
  ownerId: string;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const zipInputRef = useRef<HTMLInputElement>(null);
  const [extracting, setExtracting] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [items, setItems] = useState<ExtractedZipImage[]>([]);
  const [skippedFiles, setSkippedFiles] = useState<string[]>([]);
  const [tab, setTab] = useState<'matched' | 'unmatched' | 'library'>('matched');
  const [saving, setSaving] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [assigningItemId, setAssigningItemId] = useState<string | null>(null);
  const [librarySearch, setLibrarySearch] = useState('');

  const matchedItems = useMemo(() => items.filter((i) => i.matchedProductId), [items]);
  const unmatchedItems = useMemo(() => items.filter((i) => !i.matchedProductId), [items]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const pickerMatches = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return products
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.size.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q)
        );
      })
      .slice(0, 25);
  }, [products, pickerSearch]);

  const libraryProducts = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    return products.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.size.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q)
      );
    });
  }, [products, librarySearch]);

  const handleZipSelected = async (file: File | undefined) => {
    if (!file) return;
    setExtracting(true);
    setProgressText('Opening ZIP archive...');
    try {
      const res = await extractImagesFromZip(file, products, (cur, total, name) => {
        setProgressText(`Compressing ${cur}/${total}: ${name}`);
      });
      setItems(res.items);
      setSkippedFiles(res.skippedFiles);
      const matchedCount = res.items.filter((i) => i.matchedProductId).length;
      setTab(matchedCount > 0 ? 'matched' : 'unmatched');
      onNotify(
        'success',
        `Extracted ${res.items.length} images (${matchedCount} auto-matched, ${res.items.length - matchedCount} unmatched).`,
      );
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Failed to extract ZIP file.');
    } finally {
      setExtracting(false);
      setProgressText('');
      if (zipInputRef.current) zipInputRef.current.value = '';
    }
  };

  const assignProduct = (itemId: string, productId: string | null) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              matchedProductId: productId,
              matchReason: productId ? 'Manually assigned' : '',
            }
          : it,
      ),
    );
    setAssigningItemId(null);
    setPickerSearch('');
  };

  const saveAllMatched = async () => {
    const toSave = items.filter((i) => i.matchedProductId && productMap.has(i.matchedProductId));
    if (toSave.length === 0) {
      onNotify('info', 'No matched images ready to save.');
      return;
    }
    setSaving(true);
    let ok = 0;
    try {
      for (const item of toSave) {
        const product = productMap.get(item.matchedProductId!)!;
        await saveProductImage({
          product,
          filename: item.filename,
          mimeType: item.compressed.mimeType,
          dataUrl: item.compressed.dataUrl,
          width: item.compressed.width,
          height: item.compressed.height,
          sizeBytes: item.compressed.sizeBytes,
          ownerId,
        });
        ok++;
      }
      await onRefresh();
      setItems((prev) => prev.filter((i) => !i.matchedProductId));
      onNotify('success', `Saved ${ok} compressed product images to your catalogue.`);
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Failed to save images.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExistingImage = async (product: Product) => {
    try {
      await deleteProductImage(product);
      await onRefresh();
      onNotify('success', `Removed image from ${product.name}.`);
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Failed to remove image.');
    }
  };

  return (
    <div className="space-y-5 pb-12">
      <section className="bg-white border border-[#E5DFE0] rounded-2xl p-5 space-y-4">
        <div>
          <h1 className="text-xl font-bold text-[#1D1618] mb-1">Upload Product Images (ZIP)</h1>
          <p className="text-sm text-[#584E51]">
            Upload a ZIP folder containing JPG, PNG, or WEBP photographs. Images are automatically compressed for fast mobile loading and matched by filename or product code. Unmatched photos are never randomly assigned.
          </p>
        </div>

        <input
          ref={zipInputRef}
          type="file"
          accept=".zip,application/zip"
          onChange={(e) => handleZipSelected(e.target.files?.[0])}
          className="hidden"
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={extracting}
            onClick={() => zipInputRef.current?.click()}
            className="min-h-[46px] px-5 rounded-xl bg-[#6B1228] text-white text-sm font-semibold hover:bg-[#520D1F] inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {extracting ? 'Processing ZIP...' : 'Upload Images ZIP File'}
          </button>

          {matchedItems.length > 0 && (
            <button
              type="button"
              disabled={saving}
              onClick={saveAllMatched}
              className="min-h-[46px] px-5 rounded-xl border border-[#6B1228] bg-[#F8E8EC] text-[#6B1228] text-sm font-semibold hover:bg-[#F2D5DC] inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              {saving ? 'Saving images...' : `Save ${matchedItems.length} Matched Images`}
            </button>
          )}
        </div>

        {extracting && progressText && (
          <div className="text-xs font-medium text-[#6B1228] bg-[#FDF5F7] border border-[#EBCAD3] rounded-xl px-4 py-2.5">
            {progressText}
          </div>
        )}

        {skippedFiles.length > 0 && (
          <div className="text-xs text-[#7C7073]">
            Skipped non-image files: {skippedFiles.slice(0, 6).join(', ')}
            {skippedFiles.length > 6 ? ` +${skippedFiles.length - 6} more` : ''}
          </div>
        )}
      </section>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#F2EFEF] rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setTab('matched')}
          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'matched' ? 'bg-white text-[#1D1618] shadow-sm' : 'text-[#584E51]'
          }`}
        >
          Matched ({matchedItems.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('unmatched')}
          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'unmatched' ? 'bg-white text-[#1D1618] shadow-sm' : 'text-[#584E51]'
          }`}
        >
          Unmatched ({unmatchedItems.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('library')}
          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'library' ? 'bg-white text-[#1D1618] shadow-sm' : 'text-[#584E51]'
          }`}
        >
          Catalogue Photos ({products.filter((p) => p.imageId).length})
        </button>
      </div>

      {tab === 'matched' && (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {matchedItems.length === 0 ? (
            <div className="sm:col-span-2 lg:col-span-3 bg-white border border-[#E5DFE0] rounded-2xl p-8 text-center text-sm text-[#7C7073]">
              Upload a ZIP file to preview auto-matched product photographs here.
            </div>
          ) : (
            matchedItems.map((item) => {
              const p = item.matchedProductId ? productMap.get(item.matchedProductId) : null;
              return (
                <div key={item.id} className="bg-white border border-[#E5DFE0] rounded-2xl p-3.5 space-y-3">
                  <div className="flex gap-3">
                    <img
                      src={item.compressed.dataUrl}
                      alt={item.filename}
                      className="w-16 h-16 rounded-xl object-cover border border-[#E5DFE0] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-mono text-[#7C7073] truncate">{item.filename}</div>
                      <div className="text-sm font-bold text-[#1D1618] mt-0.5 truncate">
                        {p?.name || 'Product'}
                      </div>
                      <div className="text-xs text-[#6B1228] mt-0.5">
                        {item.matchReason} · {Math.round(item.compressed.sizeBytes / 1024)}KB
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setAssigningItemId(item.id)}
                      className="flex-1 min-h-[36px] rounded-lg border border-[#E5DFE0] text-xs font-semibold text-[#1D1618] hover:bg-[#F2EFEF] cursor-pointer"
                    >
                      Change
                    </button>
                    <button
                      type="button"
                      onClick={() => assignProduct(item.id, null)}
                      className="min-h-[36px] px-3 rounded-lg border border-[#E5DFE0] text-xs font-semibold text-[#584E51] hover:bg-[#FDF5F7] hover:text-[#8E152B] cursor-pointer"
                    >
                      Unmatch
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </section>
      )}

      {tab === 'unmatched' && (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {unmatchedItems.length === 0 ? (
            <div className="sm:col-span-2 lg:col-span-3 bg-white border border-[#E5DFE0] rounded-2xl p-8 text-center text-sm text-[#7C7073]">
              No unmatched images.
            </div>
          ) : (
            unmatchedItems.map((item) => (
              <div key={item.id} className="bg-white border border-[#E5DFE0] rounded-2xl p-3.5 space-y-3">
                <div className="flex gap-3">
                  <img
                    src={item.compressed.dataUrl}
                    alt={item.filename}
                    className="w-16 h-16 rounded-xl object-cover border border-[#E5DFE0] shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-[#1D1618] truncate">{item.baseName}</div>
                    <div className="text-xs text-[#7C7073] font-mono truncate">{item.filename}</div>
                    <div className="text-xs text-[#8E152B] mt-0.5">
                      Not matched · {Math.round(item.compressed.sizeBytes / 1024)}KB
                    </div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAssigningItemId(item.id)}
                    className="flex-1 min-h-[38px] rounded-lg bg-[#6B1228] text-white text-xs font-semibold hover:bg-[#520D1F] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    Assign to Product
                  </button>
                  <button
                    type="button"
                    aria-label="Discard image"
                    onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                    className="min-h-[38px] px-3 rounded-lg border border-[#E5DFE0] text-[#7C7073] hover:text-[#8E152B] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {tab === 'library' && (
        <section className="bg-white border border-[#E5DFE0] rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-[#E5DFE0]">
            <div className="relative">
              <Search className="w-4 h-4 text-[#7C7073] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={librarySearch}
                onChange={(e) => setLibrarySearch(e.target.value)}
                placeholder="Search catalogue products..."
                className="w-full min-h-[42px] pl-10 pr-3 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm"
              />
            </div>
          </div>
          <div className="divide-y divide-[#EFEAEA] max-h-[55vh] overflow-y-auto">
            {libraryProducts.slice(0, 80).map((product) => (
              <div key={product.id} className="px-4 py-3 flex items-center justify-between gap-3">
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
                    <div className="text-sm font-bold text-[#1D1618] truncate">{product.name}</div>
                    <div className="text-xs text-[#7C7073]">
                      {product.size || product.categoryName} {product.imageId ? '· Has photo' : '· No photo'}
                    </div>
                  </div>
                </div>
                {product.imageId && (
                  <button
                    type="button"
                    onClick={() => handleDeleteExistingImage(product)}
                    className="min-h-[36px] px-3 rounded-lg border border-[#E5DFE0] text-xs font-semibold text-[#8E152B] hover:bg-[#FDF5F7] cursor-pointer shrink-0"
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Manual Assignment Picker Modal */}
      {assigningItemId && (
        <div className="fixed inset-0 z-[60] bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-[#E5DFE0] shadow-xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="p-4 border-b border-[#E5DFE0]">
              <h3 className="text-base font-bold text-[#1D1618] mb-2">Assign Image to Product</h3>
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Search by product name, size, or code..."
                autoFocus
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm"
              />
            </div>
            <div className="overflow-y-auto divide-y divide-[#EFEAEA] flex-1">
              {pickerMatches.length === 0 ? (
                <div className="p-6 text-center text-sm text-[#7C7073]">No matching products found.</div>
              ) : (
                pickerMatches.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => assignProduct(assigningItemId, p.id)}
                    className="w-full px-4 py-3 text-left hover:bg-[#FDF5F7] transition-colors cursor-pointer"
                  >
                    <div className="text-sm font-semibold text-[#1D1618]">{p.name}</div>
                    <div className="text-xs text-[#7C7073]">
                      {[p.size, p.categoryName, p.code].filter(Boolean).join(' · ')}
                    </div>
                  </button>
                ))
              )}
            </div>
            <div className="p-3 border-t border-[#E5DFE0]">
              <button
                type="button"
                onClick={() => {
                  setAssigningItemId(null);
                  setPickerSearch('');
                }}
                className="w-full min-h-[42px] rounded-xl border border-[#E5DFE0] text-sm font-semibold text-[#1D1618] hover:bg-[#F2EFEF] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
