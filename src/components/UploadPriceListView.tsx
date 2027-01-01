import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderPlus,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  buildImportPreviewRows,
  downloadSamplePriceListExcel,
  isNewCategoryId,
  parsePdfOrImageWithAI,
  parseSpreadsheetFile,
} from '../lib/priceListParser';
import { bulkImportProducts, createCategory, createImportLog } from '../lib/db';
import { UNIT_OPTIONS, WORKSPACE_META, compactAlnum, formatDisplayDate, normalizeText } from '../lib/constants';
import type {
  BrandWorkspace,
  Category,
  DuplicateAction,
  ImportLog,
  ParsedImportRow,
  Product,
} from '../types';

export function UploadPriceListView({
  workspace,
  categories,
  products,
  importLogs,
  ownerId,
  userEmail,
  onCategoriesUpdated,
  onImportComplete,
  onNotify,
}: {
  workspace: BrandWorkspace;
  categories: Category[];
  products: Product[];
  importLogs: ImportLog[];
  ownerId: string;
  userEmail: string;
  onCategoriesUpdated: (cats: Category[]) => void;
  onImportComplete: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const wsMeta = WORKSPACE_META[workspace];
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
    categoriesCreated: number;
    errors: string[];
  } | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'duplicates' | 'new'>('all');

  useEffect(() => {
    setRows([]);
    setReport(null);
    setParseError('');
    setParseNotes([]);
    setFileName('');
    setFilterMode('all');
    setDefaultCategoryId('');
  }, [workspace]);

  const effectiveDefaultCatId = categories.some((c) => c.id === defaultCategoryId)
    ? defaultCategoryId
    : categories[0]?.id || '';

  const pendingNewCategories = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rows) {
      if (isNewCategoryId(r.categoryId) && !map.has(r.categoryId)) {
        map.set(r.categoryId, r.categoryName);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [rows]);

  const selectableCategories = useMemo(() => {
    const existing = categories.map((c) => ({ id: c.id, name: c.name, isNew: false }));
    const created = pendingNewCategories.map((c) => ({ id: c.id, name: c.name, isNew: true }));
    return [...existing, ...created];
  }, [categories, pendingNewCategories]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; count: number; isNew: boolean }>();
    for (const r of rows) {
      const key = r.categoryId || r.categoryName;
      const existing = map.get(key);
      if (existing) {
        existing.count++;
      } else {
        map.set(key, {
          name: r.categoryName || 'Other Products',
          count: 1,
          isNew: isNewCategoryId(r.categoryId),
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [rows]);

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
      const activeCats = categories;
      const fallbackCatId = effectiveDefaultCatId;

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
      const newCatSet = new Set(preview.filter((r) => isNewCategoryId(r.categoryId)).map((r) => r.categoryName));
      onNotify(
        'success',
        newCatSet.size > 0
          ? `Extracted ${preview.length} rows and ${newCatSet.size} new ${newCatSet.size === 1 ? 'category' : 'categories'}. Review before saving.`
          : `Extracted ${preview.length} product rows. Please review before saving.`,
      );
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
    const cat = selectableCategories.find((c) => c.id === catId);
    if (!cat) return;
    if (!cat.isNew) {
      setDefaultCategoryId(cat.id);
    }
    setRows((prev) => prev.map((r) => ({ ...r, categoryId: cat.id, categoryName: cat.name })));
  };

  const applyBulkDuplicateAction = (action: DuplicateAction) => {
    setRows((prev) =>
      prev.map((r) => (r.matchedProductId ? { ...r, action } : r)),
    );
  };

  const handleConfirmImport = async () => {
    if (rows.length === 0) return;

    const addRows = rows.filter((r) => r.action === 'add' && r.name.trim());
    const prodMap = new Map(products.map((p) => [p.id, p]));
    const updateRows = rows.filter(
      (r) => r.action === 'update' && r.matchedProductId && prodMap.has(r.matchedProductId),
    );
    const skippedCount = rows.filter((r) => r.action === 'skip').length;

    if (addRows.length === 0 && updateRows.length === 0) {
      onNotify('info', 'No rows selected to add or update. Change row actions from Skip first.');
      return;
    }

    setImporting(true);
    try {
      // Auto-create any missing categories referenced by rows being imported
      const byId = new Map<string, { id: string; name: string }>();
      const byNorm = new Map<string, { id: string; name: string }>();
      let nextOrder = categories.reduce((max, c) => Math.max(max, c.sortOrder || 0), 0) + 1;

      for (const c of categories) {
        const entry = { id: c.id, name: c.name };
        byId.set(c.id, entry);
        byNorm.set(normalizeText(c.name), entry);
        const ck = compactAlnum(c.name);
        if (ck) byNorm.set(ck, entry);
      }

      const resolvedCategoryMap = new Map<string, { id: string; name: string }>();
      let categoriesCreated = 0;

      const ensureCategory = async (catId: string, catName: string): Promise<{ id: string; name: string }> => {
        if (resolvedCategoryMap.has(catId)) return resolvedCategoryMap.get(catId)!;
        const existingById = byId.get(catId);
        if (existingById) {
          resolvedCategoryMap.set(catId, existingById);
          return existingById;
        }
        const cleanName = (catName || 'Other Products').trim().slice(0, 80) || 'Other Products';
        const normKey = normalizeText(cleanName);
        const compactKey = compactAlnum(cleanName);
        const existingByName = byNorm.get(normKey) || (compactKey ? byNorm.get(compactKey) : undefined);
        if (existingByName) {
          resolvedCategoryMap.set(catId, existingByName);
          return existingByName;
        }

        const newId = await createCategory({
          name: cleanName,
          defaultDiscountPercent: 0,
          sortOrder: nextOrder++,
          workspaceId: workspace,
          ownerId,
        });
        const created = { id: newId, name: cleanName };
        byId.set(newId, created);
        byNorm.set(normKey, created);
        if (compactKey) byNorm.set(compactKey, created);
        resolvedCategoryMap.set(catId, created);
        categoriesCreated++;
        return created;
      };

      const activeRows = [...addRows, ...updateRows];
      for (const r of activeRows) {
        await ensureCategory(r.categoryId, r.categoryName);
      }

      const toAdd = addRows.map((r) => {
        const cat = resolvedCategoryMap.get(r.categoryId) || { id: r.categoryId, name: r.categoryName || 'Other Products' };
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

      const toUpdate = updateRows.map((r) => {
        const existing = prodMap.get(r.matchedProductId!)!;
        const cat = resolvedCategoryMap.get(r.categoryId) || { id: r.categoryId, name: r.categoryName || existing.categoryName };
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

      const res = await bulkImportProducts({
        toAdd,
        toUpdate,
        ownerId,
        changedBy: userEmail,
        workspaceId: workspace,
      });

      const finalReport = {
        added: res.added,
        updated: res.updated,
        skipped: skippedCount,
        categoriesCreated,
        errors: res.errors,
      };
      setReport(finalReport);

      const catSummary = categoriesCreated > 0 ? `${categoriesCreated} new ${categoriesCreated === 1 ? 'category' : 'categories'} created, ` : '';
      await createImportLog({
        fileName: fileName || 'Price List',
        fileType,
        totalRows: rows.length,
        addedCount: res.added,
        updatedCount: res.updated,
        skippedCount,
        errorCount: res.errors.length,
        summary:
          res.errors.length > 0
            ? res.errors[0]
            : `${catSummary}Added ${res.added}, updated ${res.updated}, skipped ${skippedCount}.`,
        workspaceId: workspace,
        ownerId,
      });

      await onImportComplete();
      setRows([]);
      onNotify(
        res.errors.length > 0 ? 'info' : 'success',
        `Import finished: ${catSummary}${res.added} added, ${res.updated} updated, ${skippedCount} skipped.`,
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
      <div className="bg-white border border-surface-border rounded-2xl p-5">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <h1 className="text-xl font-bold text-ink">Upload {wsMeta.name} Price List</h1>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
              workspace === 'apollo' ? 'bg-[#E8F1FA] text-[#0F3D6E]' : 'bg-brand-soft text-brand'
            }`}
          >
            {wsMeta.catalogueTitle}
          </span>
        </div>
        <p className="text-sm text-ink-secondary">
          Import products directly into <strong>{wsMeta.name}</strong> from PDF (including scanned OCR PDFs), Excel (.xlsx / .xls), CSV, or clear photos.
          Any new <strong>Category</strong> found in the file is created automatically in {wsMeta.name}. Existing product rates are never overwritten unless you choose <strong>Update</strong>.
        </p>

        {/* Prominent Sample Excel Download Strip */}
        <div className="mt-4 rounded-xl bg-brand-tint border border-brand-border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <FileSpreadsheet className="w-5 h-5 text-brand shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-sm font-bold text-ink">
                Download {wsMeta.name} Sample Excel (PVC, CPVC, SWR, UPVC alag-alag)
              </div>
              <div className="text-xs text-ink-secondary mt-0.5">
                Ready template with <strong>Products</strong>, <strong>Instructions</strong> &amp; <strong>Categories</strong> sheets. Fill karke upload karein — har category automatically alag ban jayegi.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              downloadSamplePriceListExcel(workspace);
              onNotify('success', `Downloaded ${wsMeta.name}-Sample-Catalogue.xlsx`);
            }}
            className="shrink-0 min-h-[42px] px-4 rounded-xl bg-white border border-brand text-brand text-xs font-bold hover:bg-brand-soft transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Download Sample Excel</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
              Default Category (only if blank &amp; not auto-detected)
            </label>
            <select
              value={effectiveDefaultCatId}
              onChange={(e) => setDefaultCategoryId(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-surface-border bg-canvas text-sm text-ink"
            >
              {categories.length === 0 ? (
                <option value="">Auto-detect PVC / CPVC / SWR / UPVC from file</option>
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
              className="w-full min-h-[46px] px-5 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-dark transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {parsing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {parsing ? 'Extracting products...' : 'Choose PDF, Excel, CSV, or Photo'}
            </button>
          </div>
        </div>

        {parsing && parseStatus && (
          <div className="mt-4 rounded-xl bg-brand-tint border border-brand-border px-4 py-3 text-sm text-brand flex items-center gap-2.5">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>{parseStatus}</span>
          </div>
        )}

        {parseError && (
          <div className="mt-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#B91C1C] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{parseError}</span>
          </div>
        )}

        {parseNotes.length > 0 && (
          <div className="mt-3 text-xs text-ink-muted space-y-1">
            {parseNotes.map((n, i) => (
              <div key={i}>{n}</div>
            ))}
          </div>
        )}
      </div>

      {/* Import Success / Error Report */}
      {report && (
        <div className="bg-white border border-surface-border rounded-2xl p-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <h2 className="text-base font-bold text-ink">Import Report — {fileName}</h2>
              <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-lg text-sm">
                <div className="rounded-xl bg-canvas border border-surface-border p-2.5 text-center">
                  <div className="font-mono font-bold text-lg text-brand tabular-nums">{report.categoriesCreated}</div>
                  <div className="text-xs text-ink-muted">New Categories</div>
                </div>
                <div className="rounded-xl bg-canvas border border-surface-border p-2.5 text-center">
                  <div className="font-mono font-bold text-lg text-ink tabular-nums">{report.added}</div>
                  <div className="text-xs text-ink-muted">Added</div>
                </div>
                <div className="rounded-xl bg-canvas border border-surface-border p-2.5 text-center">
                  <div className="font-mono font-bold text-lg text-brand tabular-nums">{report.updated}</div>
                  <div className="text-xs text-ink-muted">Updated</div>
                </div>
                <div className="rounded-xl bg-canvas border border-surface-border p-2.5 text-center">
                  <div className="font-mono font-bold text-lg text-ink-secondary tabular-nums">{report.skipped}</div>
                  <div className="text-xs text-ink-muted">Skipped</div>
                </div>
              </div>
              {report.errors.length > 0 && (
                <div className="mt-3 text-xs text-[#B91C1C] bg-[#FEF2F2] rounded-xl p-3 space-y-1">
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
        <section className="bg-white border border-surface-border rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-surface-border space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-ink">
                  Preview &amp; Confirm ({rows.length} extracted from {fileName})
                </h2>
                <p className="text-xs text-ink-muted tabular-nums mt-0.5">
                  Add: {stats.addCount} · Update: {stats.updateCount} · Skip: {stats.skipCount}
                  {stats.dupCount > 0 ? ` · ${stats.dupCount} duplicates detected` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRows([])}
                  className="min-h-[40px] px-3 rounded-xl border border-surface-border text-xs font-semibold text-ink-secondary hover:bg-surface-muted inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Clear
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={handleConfirmImport}
                  className="min-h-[42px] px-4 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-dark inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  {importing ? 'Saving...' : `Import ${stats.addCount + stats.updateCount} Products`}
                </button>
              </div>
            </div>

            {categoryBreakdown.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-semibold text-ink-secondary mr-0.5">Categories found:</span>
                {categoryBreakdown.map((item) => (
                  <span
                    key={`${item.name}-${item.isNew ? 'n' : 'e'}`}
                    className={`px-2 py-0.5 rounded-lg border font-medium tabular-nums ${
                      item.isNew
                        ? 'bg-brand-soft border-brand-border text-brand'
                        : 'bg-canvas border-surface-border text-ink-secondary'
                    }`}
                  >
                    {item.name}: {item.count}
                    {item.isNew ? ' (New)' : ''}
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-surface-muted rounded-xl">
                {(['all', 'new', 'duplicates'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setFilterMode(mode)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                      filterMode === mode ? 'bg-white text-ink shadow-sm' : 'text-ink-secondary'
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
                    className="min-h-[36px] px-3 rounded-xl border border-surface-border text-xs font-semibold text-brand hover:bg-brand-tint cursor-pointer"
                  >
                    Update all duplicates (rates + category)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyBulkDuplicateAction('skip')}
                    className="min-h-[36px] px-3 rounded-xl border border-surface-border text-xs font-semibold text-ink-secondary hover:bg-surface-muted cursor-pointer"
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
                className="min-h-[36px] px-3 rounded-xl border border-surface-border bg-canvas text-xs font-medium text-ink"
              >
                <option value="">Set category for all rows...</option>
                {selectableCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.isNew ? `${c.name} (New)` : c.name}
                  </option>
                ))}
              </select>
            </div>

            {pendingNewCategories.length > 0 && (
              <div className="rounded-xl bg-brand-tint border border-brand-border px-3.5 py-2.5 text-xs text-brand flex flex-wrap items-center gap-1.5">
                <FolderPlus className="w-4 h-4 shrink-0" />
                <span className="font-semibold">
                  {pendingNewCategories.length} new {pendingNewCategories.length === 1 ? 'category' : 'categories'} will be created automatically in {wsMeta.name}:
                </span>
                <span className="text-ink-secondary">
                  {pendingNewCategories.map((c) => c.name).join(', ')}
                </span>
              </div>
            )}
          </div>

          {/* Mobile Cards + Desktop Editable Rows */}
          <div className="divide-y divide-surface-divider max-h-[60vh] overflow-y-auto">
            {visibleRows.map((row) => (
              <div
                key={row.tempId}
                className={`p-4 space-y-2.5 ${
                  row.action === 'skip' ? 'bg-canvas/70 opacity-80' : 'bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <select
                      value={row.action}
                      onChange={(e) => updateRow(row.tempId, { action: e.target.value as DuplicateAction })}
                      className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                        row.action === 'add'
                          ? 'border-brand bg-brand-soft text-brand'
                          : row.action === 'update'
                            ? 'border-brand-mid bg-brand text-white'
                            : 'border-surface-border bg-white text-ink-secondary'
                      }`}
                    >
                      <option value="add">Add New</option>
                      {row.matchedProductId && <option value="update">Update Existing</option>}
                      <option value="skip">Skip</option>
                    </select>
                    {row.issue && (
                      <span className="text-[11px] font-medium text-[#B91C1C]">
                        {row.issue}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Remove row"
                    onClick={() => removeRow(row.tempId)}
                    className="p-1.5 rounded-lg text-ink-muted hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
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
                    className="sm:col-span-5 min-h-[38px] px-2.5 rounded-lg border border-surface-border text-sm font-semibold text-ink"
                  />
                  <div className="sm:col-span-3 relative flex items-center gap-1">
                    <select
                      value={row.categoryId}
                      onChange={(e) => {
                        const cat = selectableCategories.find((c) => c.id === e.target.value);
                        updateRow(row.tempId, {
                          categoryId: e.target.value,
                          categoryName: cat?.name || row.categoryName,
                        });
                      }}
                      className={`w-full min-h-[38px] px-2.5 rounded-lg border text-xs text-ink ${
                        isNewCategoryId(row.categoryId)
                          ? 'border-brand/60 bg-brand-tint/60 font-medium'
                          : 'border-surface-border'
                      }`}
                    >
                      {selectableCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.isNew ? `${c.name} (New)` : c.name}
                        </option>
                      ))}
                    </select>
                    {isNewCategoryId(row.categoryId) && (
                      <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-brand-soft text-brand">
                        New
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={row.size}
                    onChange={(e) => updateRow(row.tempId, { size: e.target.value })}
                    placeholder="Size"
                    className="sm:col-span-2 min-h-[38px] px-2.5 rounded-lg border border-surface-border text-xs text-ink"
                  />
                  <input
                    type="text"
                    value={row.code}
                    onChange={(e) => updateRow(row.tempId, { code: e.target.value })}
                    placeholder="Code"
                    className="sm:col-span-2 min-h-[38px] px-2.5 rounded-lg border border-surface-border text-xs font-mono text-ink"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <input
                    type="text"
                    value={row.brand}
                    onChange={(e) => updateRow(row.tempId, { brand: e.target.value })}
                    placeholder="Brand"
                    className="min-h-[36px] px-2.5 rounded-lg border border-surface-border text-xs text-ink"
                  />
                  <div>
                    <label className="block text-[10px] text-ink-muted px-1">MRP (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.mrp}
                      onChange={(e) => updateRow(row.tempId, { mrp: Number(e.target.value) })}
                      className="w-full min-h-[34px] px-2 rounded-lg border border-surface-border text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-ink-muted px-1">Purchase (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.purchaseRate}
                      onChange={(e) => updateRow(row.tempId, { purchaseRate: Number(e.target.value) })}
                      className="w-full min-h-[34px] px-2 rounded-lg border border-surface-border text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-brand font-semibold px-1">Selling (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.sellingRate}
                      onChange={(e) => updateRow(row.tempId, { sellingRate: Number(e.target.value) })}
                      className="w-full min-h-[34px] px-2 rounded-lg border border-brand/50 text-xs font-mono font-bold tabular-nums text-brand"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-ink-muted px-1">Unit</label>
                    <select
                      value={row.unit}
                      onChange={(e) => updateRow(row.tempId, { unit: e.target.value })}
                      className="w-full min-h-[34px] px-2 rounded-lg border border-surface-border text-xs"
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
        <section className="bg-white border border-surface-border rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-surface-border flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-brand" />
            <h2 className="text-sm font-bold text-ink">Recent Imports</h2>
          </div>
          <div className="divide-y divide-surface-divider">
            {importLogs.slice(0, 8).map((log) => (
              <div key={log.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-ink truncate">{log.fileName}</div>
                  <div className="text-ink-muted mt-0.5">
                    {log.fileType.toUpperCase()} · {log.totalRows} rows ·{' '}
                    {log.createdAt?.toDate ? formatDisplayDate(log.createdAt.toDate().toISOString().slice(0, 10)) : 'Recent'}
                  </div>
                </div>
                <div className="font-mono tabular-nums text-ink-secondary">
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
