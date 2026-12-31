import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  buildImportPreviewRows,
  parsePdfOrImageWithAI,
  parseSpreadsheetFile,
} from '../lib/priceListParser';
import { bulkImportProducts, createImportLog, seedDefaultCategories } from '../lib/db';
import { UNIT_OPTIONS, formatDisplayDate } from '../lib/constants';
import type {
  Category,
  DuplicateAction,
  ImportLog,
  ParsedImportRow,
  Product,
} from '../types';

export function UploadPriceListView({
  categories,
  products,
  importLogs,
  ownerId,
  userEmail,
  onCategoriesUpdated,
  onImportComplete,
  onNotify,
}: {
  categories: Category[];
  products: Product[];
  importLogs: ImportLog[];
  ownerId: string;
  userEmail: string;
  onCategoriesUpdated: (cats: Category[]) => void;
  onImportComplete: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [defaultCategoryId, setDefaultCategoryId] = useState(categories[0]?.id || '');
  const [fileName, setFileName] = useState('');
  const [fileType, setFileType] = useState<'pdf' | 'xlsx' | 'xls' | 'csv' | 'image'>('pdf');
  const [parsing, setParsing] = useState(false);
  const [parseStatus, setParseStatus] = useState('');
  const [parseNotes, setParseNotes] = useState<string[]>([]);
  const [parseError, setParseError] = useState('');
  const [rows, setRows] = useState<ParsedImportRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [report, setReport] = useState<{
    added: number;
    updated: number;
    skipped: number;
    errors: string[];
  } | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'duplicates' | 'new'>('all');

  const effectiveDefaultCatId = defaultCategoryId || categories[0]?.id || '';

  const stats = useMemo(() => {
    const addCount = rows.filter((r) => r.action === 'add').length;
    const updateCount = rows.filter((r) => r.action === 'update').length;
    const skipCount = rows.filter((r) => r.action === 'skip').length;
    const dupCount = rows.filter((r) => r.matchedProductId !== null).length;
    return { addCount, updateCount, skipCount, dupCount };
  }, [rows]);

  const visibleRows = useMemo(() => {
    if (filterMode === 'duplicates') return rows.filter((r) => r.matchedProductId !== null);
    if (filterMode === 'new') return rows.filter((r) => r.matchedProductId === null);
    return rows;
  }, [rows, filterMode]);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setParseError('');
    setParseNotes([]);
    setReport(null);
    setRows([]);
    setFileName(file.name);
    setParsing(true);

    try {
      let activeCats = categories;
      if (activeCats.length === 0) {
        setParseStatus('Creating standard product categories...');
        activeCats = await seedDefaultCategories(ownerId, []);
        onCategoriesUpdated(activeCats);
      }
      const fallbackCatId = effectiveDefaultCatId || activeCats[0]?.id || '';
      if (fallbackCatId && !defaultCategoryId) {
        setDefaultCategoryId(fallbackCatId);
      }

      const lower = file.name.toLowerCase();
      let detectedType: 'pdf' | 'xlsx' | 'xls' | 'csv' | 'image' = 'pdf';
      let rawRows;

      if (lower.endsWith('.xlsx')) {
        detectedType = 'xlsx';
        setParseStatus('Reading Excel spreadsheet...');
        rawRows = await parseSpreadsheetFile(file);
      } else if (lower.endsWith('.xls')) {
        detectedType = 'xls';
        setParseStatus('Reading Excel spreadsheet...');
        rawRows = await parseSpreadsheetFile(file);
      } else if (lower.endsWith('.csv')) {
        detectedType = 'csv';
        setParseStatus('Reading CSV file...');
        rawRows = await parseSpreadsheetFile(file);
      } else if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
        detectedType = 'pdf';
        const res = await parsePdfOrImageWithAI(file, activeCats, setParseStatus);
        rawRows = res.rows;
        setParseNotes(res.notes);
      } else if (/\.(jpe?g|png|webp)$/i.test(lower)) {
        detectedType = 'image';
        const res = await parsePdfOrImageWithAI(file, activeCats, setParseStatus);
        rawRows = res.rows;
        setParseNotes(res.notes);
      } else {
        throw new Error('Unsupported file format. Please upload PDF, Excel (.xlsx/.xls), CSV, or a photo (JPG/PNG).');
      }

      setFileType(detectedType);

      if (!rawRows || rawRows.length === 0) {
        throw new Error('No product rows could be extracted from this file. Check column headings or try a clearer PDF scan.');
      }

      const preview = buildImportPreviewRows(rawRows, activeCats, products, fallbackCatId);
      setRows(preview);
      onNotify('success', `Extracted ${preview.length} product rows. Please review before saving.`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to parse file.';
      setParseError(msg);
      onNotify('error', msg);
    } finally {
      setParsing(false);
      setParseStatus('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateRow = (tempId: string, patch: Partial<ParsedImportRow>) => {
    setRows((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, ...patch } : row)),
    );
  };

  const removeRow = (tempId: string) => {
    setRows((prev) => prev.filter((r) => r.tempId !== tempId));
  };

  const applyBulkCategory = (catId: string) => {
    const cat = categories.find((c) => c.id === catId);
    if (!cat) return;
    setDefaultCategoryId(cat.id);
    setRows((prev) => prev.map((r) => ({ ...r, categoryId: cat.id, categoryName: cat.name })));
  };

  const applyBulkDuplicateAction = (action: DuplicateAction) => {
    setRows((prev) =>
      prev.map((r) => (r.matchedProductId ? { ...r, action } : r)),
    );
  };

  const handleConfirmImport = async () => {
    if (rows.length === 0) return;
    const validCat = categories[0];
    if (!validCat) {
      onNotify('error', 'Please create at least one category first.');
      return;
    }

    const toAdd = rows
      .filter((r) => r.action === 'add' && r.name.trim())
      .map((r) => {
        const cat = categories.find((c) => c.id === r.categoryId) || validCat;
        return {
          name: r.name.trim(),
          categoryId: cat.id,
          categoryName: cat.name,
          size: r.size.trim(),
          brand: r.brand.trim(),
          code: r.code.trim(),
          mrp: Number(r.mrp) || 0,
          purchaseRate: Number(r.purchaseRate) || 0,
          sellingRate: Number(r.sellingRate) || 0,
          unit: (r.unit || 'PCS').toUpperCase(),
        };
      });

    const prodMap = new Map(products.map((p) => [p.id, p]));
    const toUpdate = rows
      .filter((r) => r.action === 'update' && r.matchedProductId && prodMap.has(r.matchedProductId))
      .map((r) => {
        const existing = prodMap.get(r.matchedProductId!)!;
        const cat = categories.find((c) => c.id === r.categoryId) || validCat;
        return {
          existing,
          name: r.name.trim() || existing.name,
          categoryId: cat.id,
          categoryName: cat.name,
          size: r.size.trim(),
          brand: r.brand.trim(),
          code: r.code.trim(),
          mrp: Number(r.mrp) || 0,
          purchaseRate: Number(r.purchaseRate) || 0,
          sellingRate: Number(r.sellingRate) || 0,
          unit: (r.unit || existing.unit || 'PCS').toUpperCase(),
        };
      });

    const skippedCount = rows.filter((r) => r.action === 'skip').length;

    if (toAdd.length === 0 && toUpdate.length === 0) {
      onNotify('info', 'No rows selected to add or update. Change row actions from Skip first.');
      return;
    }

    setImporting(true);
    try {
      const res = await bulkImportProducts({
        toAdd,
        toUpdate,
        ownerId,
        changedBy: userEmail,
      });

      const finalReport = {
        added: res.added,
        updated: res.updated,
        skipped: skippedCount,
        errors: res.errors,
      };
      setReport(finalReport);

      await createImportLog({
        fileName: fileName || 'Price List',
        fileType,
        totalRows: rows.length,
        addedCount: res.added,
        updatedCount: res.updated,
        skippedCount,
        errorCount: res.errors.length,
        summary: res.errors.length > 0 ? res.errors[0] : `Added ${res.added}, updated ${res.updated}, skipped ${skippedCount}.`,
        ownerId,
      });

      await onImportComplete();
      setRows([]);
      onNotify(
        res.errors.length > 0 ? 'info' : 'success',
        `Import finished: ${res.added} added, ${res.updated} updated, ${skippedCount} skipped.`,
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Bulk import failed.';
      onNotify('error', msg);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="bg-white border border-[#E5DFE0] rounded-2xl p-5">
        <h1 className="text-xl font-bold text-[#1D1618] mb-1">Upload Price List</h1>
        <p className="text-sm text-[#584E51]">
          Import products from PDF (including scanned OCR PDFs), Excel (.xlsx / .xls), CSV, or clear photos of price lists.
          Existing product rates are never overwritten unless you explicitly choose <strong>Update</strong>.
        </p>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-[#584E51] mb-1.5">
              Default Category (when not specified in file)
            </label>
            <select
              value={effectiveDefaultCatId}
              onChange={(e) => setDefaultCategoryId(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm text-[#1D1618]"
            >
              {categories.length === 0 ? (
                <option value="">Standard categories will be created</option>
              ) : (
                categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="md:col-span-7">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.xlsx,.xls,.csv,image/jpeg,image/png,image/webp"
              onChange={(e) => handleFileSelected(e.target.files?.[0])}
              className="hidden"
            />
            <button
              type="button"
              disabled={parsing}
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[46px] px-5 rounded-xl bg-[#6B1228] text-white text-sm font-semibold hover:bg-[#520D1F] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {parsing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {parsing ? 'Extracting products...' : 'Choose PDF, Excel, CSV, or Photo'}
            </button>
          </div>
        </div>

        {parsing && parseStatus && (
          <div className="mt-4 rounded-xl bg-[#FDF5F7] border border-[#EBCAD3] px-4 py-3 text-sm text-[#6B1228] flex items-center gap-2.5">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>{parseStatus}</span>
          </div>
        )}

        {parseError && (
          <div className="mt-4 rounded-xl bg-[#FDF5F7] border border-[#EBCAD3] px-4 py-3 text-sm text-[#8E152B] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{parseError}</span>
          </div>
        )}

        {parseNotes.length > 0 && (
          <div className="mt-3 text-xs text-[#7C7073] space-y-1">
            {parseNotes.map((n, i) => (
              <div key={i}>{n}</div>
            ))}
          </div>
        )}
      </div>

      {/* Import Success / Error Report */}
      {report && (
        <div className="bg-white border border-[#E5DFE0] rounded-2xl p-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F8E8EC] text-[#6B1228] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <h2 className="text-base font-bold text-[#1D1618]">Import Report — {fileName}</h2>
              <div className="mt-2 grid grid-cols-3 gap-3 max-w-md text-sm">
                <div className="rounded-xl bg-[#FAF8F8] border border-[#E5DFE0] p-2.5 text-center">
                  <div className="font-mono font-bold text-lg text-[#1D1618] tabular-nums">{report.added}</div>
                  <div className="text-xs text-[#7C7073]">Added</div>
                </div>
                <div className="rounded-xl bg-[#FAF8F8] border border-[#E5DFE0] p-2.5 text-center">
                  <div className="font-mono font-bold text-lg text-[#6B1228] tabular-nums">{report.updated}</div>
                  <div className="text-xs text-[#7C7073]">Updated</div>
                </div>
                <div className="rounded-xl bg-[#FAF8F8] border border-[#E5DFE0] p-2.5 text-center">
                  <div className="font-mono font-bold text-lg text-[#584E51] tabular-nums">{report.skipped}</div>
                  <div className="text-xs text-[#7C7073]">Skipped</div>
                </div>
              </div>
              {report.errors.length > 0 && (
                <div className="mt-3 text-xs text-[#8E152B] bg-[#FDF5F7] rounded-xl p-3 space-y-1">
                  {report.errors.map((err, i) => (
                    <div key={i}>{err}</div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Preview Table / Editable Cards */}
      {rows.length > 0 && (
        <section className="bg-white border border-[#E5DFE0] rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#E5DFE0] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#1D1618]">
                  Preview &amp; Confirm ({rows.length} extracted from {fileName})
                </h2>
                <p className="text-xs text-[#7C7073] tabular-nums mt-0.5">
                  Add: {stats.addCount} · Update: {stats.updateCount} · Skip: {stats.skipCount}
                  {stats.dupCount > 0 ? ` · ${stats.dupCount} duplicates detected` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRows([])}
                  className="min-h-[40px] px-3 rounded-xl border border-[#E5DFE0] text-xs font-semibold text-[#584E51] hover:bg-[#F2EFEF] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Clear
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={handleConfirmImport}
                  className="min-h-[42px] px-4 rounded-xl bg-[#6B1228] text-white text-sm font-semibold hover:bg-[#520D1F] inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  {importing ? 'Saving...' : `Import ${stats.addCount + stats.updateCount} Products`}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-[#F2EFEF] rounded-xl">
                {(['all', 'new', 'duplicates'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setFilterMode(mode)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                      filterMode === mode ? 'bg-white text-[#1D1618] shadow-sm' : 'text-[#584E51]'
                    }`}
                  >
                    {mode === 'all' ? `All (${rows.length})` : mode === 'new' ? `New (${rows.length - stats.dupCount})` : `Duplicates (${stats.dupCount})`}
                  </button>
                ))}
              </div>

              {stats.dupCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => applyBulkDuplicateAction('update')}
                    className="min-h-[36px] px-3 rounded-xl border border-[#E5DFE0] text-xs font-semibold text-[#6B1228] hover:bg-[#FDF5F7] cursor-pointer"
                  >
                    Update all duplicates
                  </button>
                  <button
                    type="button"
                    onClick={() => applyBulkDuplicateAction('skip')}
                    className="min-h-[36px] px-3 rounded-xl border border-[#E5DFE0] text-xs font-semibold text-[#584E51] hover:bg-[#F2EFEF] cursor-pointer"
                  >
                    Skip all duplicates
                  </button>
                </>
              )}

              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) applyBulkCategory(e.target.value);
                }}
                aria-label="Assign category to all rows"
                className="min-h-[36px] px-3 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-xs font-medium text-[#1D1618]"
              >
                <option value="">Set category for all rows...</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Mobile Cards + Desktop Editable Rows */}
          <div className="divide-y divide-[#EFEAEA] max-h-[60vh] overflow-y-auto">
            {visibleRows.map((row) => (
              <div
                key={row.tempId}
                className={`p-4 space-y-2.5 ${
                  row.action === 'skip' ? 'bg-[#FAF8F8]/70 opacity-80' : 'bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <select
                      value={row.action}
                      onChange={(e) => updateRow(row.tempId, { action: e.target.value as DuplicateAction })}
                      className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                        row.action === 'add'
                          ? 'border-[#6B1228] bg-[#F8E8EC] text-[#6B1228]'
                          : row.action === 'update'
                            ? 'border-[#851B35] bg-[#6B1228] text-white'
                            : 'border-[#E5DFE0] bg-white text-[#584E51]'
                      }`}
                    >
                      <option value="add">Add New</option>
                      {row.matchedProductId && <option value="update">Update Existing</option>}
                      <option value="skip">Skip</option>
                    </select>
                    {row.issue && (
                      <span className="text-[11px] font-medium text-[#8E152B]">
                        {row.issue}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Remove row"
                    onClick={() => removeRow(row.tempId)}
                    className="p-1.5 rounded-lg text-[#7C7073] hover:text-[#8E152B] hover:bg-[#FDF5F7] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={row.name}
                    onChange={(e) => updateRow(row.tempId, { name: e.target.value })}
                    placeholder="Product Name"
                    className="sm:col-span-5 min-h-[38px] px-2.5 rounded-lg border border-[#E5DFE0] text-sm font-semibold text-[#1D1618]"
                  />
                  <select
                    value={row.categoryId}
                    onChange={(e) => {
                      const cat = categories.find((c) => c.id === e.target.value);
                      updateRow(row.tempId, {
                        categoryId: e.target.value,
                        categoryName: cat?.name || row.categoryName,
                      });
                    }}
                    className="sm:col-span-3 min-h-[38px] px-2.5 rounded-lg border border-[#E5DFE0] text-xs text-[#1D1618]"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={row.size}
                    onChange={(e) => updateRow(row.tempId, { size: e.target.value })}
                    placeholder="Size"
                    className="sm:col-span-2 min-h-[38px] px-2.5 rounded-lg border border-[#E5DFE0] text-xs text-[#1D1618]"
                  />
                  <input
                    type="text"
                    value={row.code}
                    onChange={(e) => updateRow(row.tempId, { code: e.target.value })}
                    placeholder="Code"
                    className="sm:col-span-2 min-h-[38px] px-2.5 rounded-lg border border-[#E5DFE0] text-xs font-mono text-[#1D1618]"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <input
                    type="text"
                    value={row.brand}
                    onChange={(e) => updateRow(row.tempId, { brand: e.target.value })}
                    placeholder="Brand"
                    className="min-h-[36px] px-2.5 rounded-lg border border-[#E5DFE0] text-xs text-[#1D1618]"
                  />
                  <div>
                    <label className="block text-[10px] text-[#7C7073] px-1">MRP (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.mrp}
                      onChange={(e) => updateRow(row.tempId, { mrp: Number(e.target.value) })}
                      className="w-full min-h-[34px] px-2 rounded-lg border border-[#E5DFE0] text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#7C7073] px-1">Purchase (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.purchaseRate}
                      onChange={(e) => updateRow(row.tempId, { purchaseRate: Number(e.target.value) })}
                      className="w-full min-h-[34px] px-2 rounded-lg border border-[#E5DFE0] text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#6B1228] font-semibold px-1">Selling (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.sellingRate}
                      onChange={(e) => updateRow(row.tempId, { sellingRate: Number(e.target.value) })}
                      className="w-full min-h-[34px] px-2 rounded-lg border border-[#6B1228]/50 text-xs font-mono font-bold tabular-nums text-[#6B1228]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#7C7073] px-1">Unit</label>
                    <select
                      value={row.unit}
                      onChange={(e) => updateRow(row.tempId, { unit: e.target.value })}
                      className="w-full min-h-[34px] px-2 rounded-lg border border-[#E5DFE0] text-xs"
                    >
                      {UNIT_OPTIONS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent Import History */}
      {importLogs.length > 0 && (
        <section className="bg-white border border-[#E5DFE0] rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E5DFE0] flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#6B1228]" />
            <h2 className="text-sm font-bold text-[#1D1618]">Recent Imports</h2>
          </div>
          <div className="divide-y divide-[#EFEAEA]">
            {importLogs.slice(0, 8).map((log) => (
              <div key={log.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-[#1D1618] truncate">{log.fileName}</div>
                  <div className="text-[#7C7073] mt-0.5">
                    {log.fileType.toUpperCase()} · {log.totalRows} rows ·{' '}
                    {log.createdAt?.toDate ? formatDisplayDate(log.createdAt.toDate().toISOString().slice(0, 10)) : 'Recent'}
                  </div>
                </div>
                <div className="font-mono tabular-nums text-[#584E51]">
                  +{log.addedCount} · ~{log.updatedCount} · skip {log.skippedCount}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
