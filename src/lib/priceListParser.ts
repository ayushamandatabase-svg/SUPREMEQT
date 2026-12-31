import * as XLSX from 'xlsx';
import { PDFDocument } from 'pdf-lib';
import { compactAlnum, normalizeText, safeDocId } from './constants';
import type { Category, ParsedImportRow, Product, QuotationRecord } from '../types';

export interface RawExtractedRow {
  name: string;
  category: string;
  size: string;
  brand: string;
  code: string;
  mrp: number;
  purchaseRate: number;
  sellingRate: number;
  unit: string;
}

function parseNumeric(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) && val >= 0 ? val : 0;
  if (typeof val !== 'string') return 0;
  const cleaned = val.replace(/[₹,\s]/g, '').replace(/Rs\.?/gi, '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function pickField(row: Record<string, unknown>, aliases: string[]): unknown {
  const keys = Object.keys(row);
  for (const alias of aliases) {
    const target = compactAlnum(alias);
    const exact = keys.find((k) => compactAlnum(k) === target);
    if (exact && row[exact] !== undefined && row[exact] !== null && String(row[exact]).trim() !== '') {
      return row[exact];
    }
  }
  for (const alias of aliases) {
    const target = compactAlnum(alias);
    const partial = keys.find((k) => compactAlnum(k).includes(target));
    if (partial && row[partial] !== undefined && row[partial] !== null && String(row[partial]).trim() !== '') {
      return row[partial];
    }
  }
  return '';
}

export async function parseSpreadsheetFile(file: File): Promise<RawExtractedRow[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const rows: RawExtractedRow[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    if (json.length === 0) continue;

    for (const raw of json) {
      const name = String(
        pickField(raw, ['productname', 'itemname', 'particulars', 'description', 'product', 'item', 'name']),
      ).trim();
      if (!name) continue;

      const size = String(
        pickField(raw, ['size', 'dimension', 'diameter', 'dia', 'spec', 'variant', 'mm']),
      ).trim();
      const category = String(
        pickField(raw, ['category', 'group', 'productgroup', 'type', 'department', 'sheet']),
      ).trim() || (workbook.SheetNames.length > 1 ? sheetName : '');
      const brand = String(pickField(raw, ['brand', 'make', 'company', 'manufacturer'])).trim();
      const code = String(
        pickField(raw, ['productcode', 'itemcode', 'code', 'sku', 'partno', 'modelno', 'hsn']),
      ).trim();
      const mrp = parseNumeric(pickField(raw, ['mrp', 'listprice', 'maxretailprice', 'lp']));
      const purchaseRate = parseNumeric(
        pickField(raw, ['purchaserate', 'costrate', 'dealerrate', 'landingrate', 'purchaseprice', 'cost', 'netrate']),
      );
      let sellingRate = parseNumeric(
        pickField(raw, ['sellingrate', 'salerate', 'rate', 'price', 'sellingprice', 'distributorrate', 'baserate']),
      );
      if (sellingRate === 0 && mrp > 0) sellingRate = mrp;
      if (sellingRate === 0 && purchaseRate > 0) sellingRate = purchaseRate;
      const unitRaw = String(pickField(raw, ['unit', 'uom', 'packing', 'per'])).trim();
      const unit = unitRaw ? unitRaw.toUpperCase() : 'PCS';

      rows.push({
        name,
        category,
        size,
        brand,
        code,
        mrp,
        purchaseRate,
        sellingRate,
        unit,
      });
    }
  }

  return rows;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Calls server-side Gemini AI OCR endpoint.
 * Splits multi-page PDFs into small page chunks so even large catalogues extract reliably.
 */
export async function parsePdfOrImageWithAI(
  file: File,
  categories: Category[],
  onProgress?: (status: string) => void,
): Promise<{ rows: RawExtractedRow[]; notes: string[] }> {
  const categoryNames = categories.map((c) => c.name);
  const notes: string[] = [];
  const allRows: RawExtractedRow[] = [];
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  if (!isPdf) {
    onProgress?.('Scanning price list image with OCR...');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const resp = await fetch('/api/parse-price-list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        base64Data: uint8ToBase64(bytes),
        mimeType: file.type || 'image/jpeg',
        fileName: file.name,
        categories: categoryNames,
      }),
    });
    const payload = await resp.json();
    if (!resp.ok) {
      throw new Error(payload?.error || 'Failed to parse image price list.');
    }
    if (payload.notes) notes.push(payload.notes);
    return { rows: payload.products || [], notes };
  }

  const rawBytes = new Uint8Array(await file.arrayBuffer());
  let pageCount = 1;
  let sourcePdf: PDFDocument | null = null;
  try {
    sourcePdf = await PDFDocument.load(rawBytes, { ignoreEncryption: true });
    pageCount = sourcePdf.getPageCount();
  } catch {
    // Send whole PDF if pdf-lib cannot parse metadata
    sourcePdf = null;
  }

  const PAGES_PER_CHUNK = 3;
  if (!sourcePdf || pageCount <= PAGES_PER_CHUNK) {
    onProgress?.(`Extracting products from PDF (${pageCount} ${pageCount === 1 ? 'page' : 'pages'})...`);
    const resp = await fetch('/api/parse-price-list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        base64Data: uint8ToBase64(rawBytes),
        mimeType: 'application/pdf',
        fileName: file.name,
        categories: categoryNames,
      }),
    });
    const payload = await resp.json();
    if (!resp.ok) {
      throw new Error(payload?.error || 'Failed to extract products from PDF.');
    }
    if (payload.notes) notes.push(payload.notes);
    return { rows: payload.products || [], notes };
  }

  // Split into manageable 3-page chunks
  const totalChunks = Math.ceil(pageCount / PAGES_PER_CHUNK);
  for (let chunkIdx = 0; chunkIdx < totalChunks; chunkIdx++) {
    const start = chunkIdx * PAGES_PER_CHUNK;
    const end = Math.min(pageCount, start + PAGES_PER_CHUNK);
    onProgress?.(`Reading pages ${start + 1}–${end} of ${pageCount} (batch ${chunkIdx + 1}/${totalChunks})...`);

    const subDoc = await PDFDocument.create();
    const indices = Array.from({ length: end - start }, (_, k) => start + k);
    const copied = await subDoc.copyPages(sourcePdf, indices);
    copied.forEach((p) => subDoc.addPage(p));
    const subBytes = await subDoc.save();

    const resp = await fetch('/api/parse-price-list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        base64Data: uint8ToBase64(subBytes),
        mimeType: 'application/pdf',
        fileName: file.name,
        categories: categoryNames,
        pageHint: `Pages ${start + 1} to ${end} of ${pageCount}`,
      }),
    });

    const payload = await resp.json();
    if (!resp.ok) {
      notes.push(`Pages ${start + 1}–${end}: ${payload?.error || 'Extraction failed'}`);
      continue;
    }
    if (Array.isArray(payload.products)) {
      allRows.push(...payload.products);
    }
    if (payload.notes) {
      notes.push(`Pages ${start + 1}–${end}: ${payload.notes}`);
    }
  }

  if (allRows.length === 0 && notes.length > 0) {
    throw new Error(notes[0]);
  }

  return { rows: allRows, notes };
}

/**
 * Matches extracted rows against existing categories & detects duplicates against existing products.
 * Defaults duplicate action to 'skip' so existing product rates are NEVER overwritten without confirmation.
 */
export function buildImportPreviewRows(
  rawRows: RawExtractedRow[],
  categories: Category[],
  existingProducts: Product[],
  defaultCategoryId: string,
): ParsedImportRow[] {
  const defaultCat = categories.find((c) => c.id === defaultCategoryId) || categories[0];

  const byCode = new Map<string, Product>();
  const byNameSize = new Map<string, Product>();

  for (const p of existingProducts) {
    if (p.code) byCode.set(compactAlnum(p.code), p);
    byNameSize.set(normalizeText(`${p.name} ${p.size}`), p);
  }

  const seenInFile = new Set<string>();

  return rawRows.map((row) => {
    const cleanCat = normalizeText(row.category);
    const matchedCat =
      categories.find((c) => normalizeText(c.name) === cleanCat) ||
      categories.find((c) => cleanCat && (normalizeText(c.name).includes(cleanCat) || cleanCat.includes(normalizeText(c.name)))) ||
      defaultCat;

    const codeKey = row.code ? compactAlnum(row.code) : '';
    const nameSizeKey = normalizeText(`${row.name} ${row.size}`);

    const duplicate = (codeKey && byCode.get(codeKey)) || byNameSize.get(nameSizeKey) || null;
    const isFileDup = seenInFile.has(codeKey ? `c:${codeKey}` : `n:${nameSizeKey}`);
    seenInFile.add(codeKey ? `c:${codeKey}` : `n:${nameSizeKey}`);

    let issue: string | undefined;
    if (duplicate) {
      issue = `Exists in catalogue (current rate ₹${duplicate.sellingRate})`;
    } else if (isFileDup) {
      issue = 'Duplicate row inside uploaded file';
    } else if (row.sellingRate === 0 && row.mrp === 0) {
      issue = 'Rate is 0 — please verify';
    }

    return {
      tempId: safeDocId('row'),
      name: row.name,
      categoryId: matchedCat?.id || '',
      categoryName: matchedCat?.name || row.category || 'Other Products',
      size: row.size,
      brand: row.brand,
      code: row.code,
      mrp: row.mrp,
      purchaseRate: row.purchaseRate,
      sellingRate: row.sellingRate,
      unit: row.unit || 'PCS',
      matchedProductId: duplicate?.id ?? null,
      matchedProductName: duplicate?.name ?? null,
      matchedSellingRate: duplicate ? duplicate.sellingRate : null,
      // Safe default: never overwrite existing rates without explicit user confirmation
      action: duplicate || isFileDup ? 'skip' : 'add',
      issue,
    };
  });
}

export function exportCatalogueToExcel(products: Product[], filename = 'MD-Sales-Catalogue.xlsx'): void {
  const sheetRows = products.map((p, idx) => ({
    'S.No': idx + 1,
    'Product Name': p.name,
    Category: p.categoryName,
    Size: p.size,
    Brand: p.brand,
    'Product Code': p.code,
    MRP: p.mrp,
    'Purchase Rate': p.purchaseRate,
    'Selling Rate': p.sellingRate,
    Unit: p.unit,
    Status: p.isActive ? 'Active' : 'Inactive',
  }));
  const ws = XLSX.utils.json_to_sheet(sheetRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Catalogue');
  XLSX.writeFile(wb, filename);
}

export function exportFullBackupJson(data: {
  categories: Category[];
  products: Product[];
  quotations: QuotationRecord[];
}): void {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `MD-Sales-Backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
