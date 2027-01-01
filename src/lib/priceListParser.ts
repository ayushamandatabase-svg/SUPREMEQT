import * as XLSX from 'xlsx';
import { PDFDocument } from 'pdf-lib';
import {
  DEFAULT_CATEGORY_NAMES,
  UNIT_OPTIONS,
  WORKSPACE_META,
  compactAlnum,
  normalizeText,
  safeDocId,
  slugify,
} from './constants';
import type { BrandWorkspace, Category, ParsedImportRow, Product, QuotationRecord } from '../types';

export const NEW_CATEGORY_PREFIX = '__new__:';

export function isNewCategoryId(categoryId: string): boolean {
  return categoryId.startsWith(NEW_CATEGORY_PREFIX);
}

const IGNORED_SHEET_NAMES = new Set([
  'instructions',
  'instruction',
  'guide',
  'readme',
  'help',
  'notes',
  'index',
  'summary',
  'categories',
  'categorylist',
  'categorynames',
  'cats',
]);

const GENERIC_CATEGORY_NAMES = new Set([
  'pipe',
  'pipes',
  'fitting',
  'fittings',
  'general',
  'other',
  'others',
  'otherproducts',
  'product',
  'products',
  'item',
  'items',
  'catalogue',
  'catalog',
  'pricelist',
  'sheet',
  'sheet1',
  'sheet2',
  'sheet3',
  'sheet4',
  'apollo',
  'supreme',
  'all',
  'misc',
  'miscellaneous',
  'default',
  'uncategorized',
]);

/**
 * Infers a clean standard plumbing category from the product name/text.
 * Checks more specific pipe types (CPVC, UPVC, SWR) BEFORE generic PVC so items never mix.
 */
export function detectCategoryFromName(name: string, brand = ''): string {
  const text = `${name} ${brand}`.trim();
  if (!text) return '';
  if (/\bcpvc\b/i.test(text)) return 'CPVC';
  if (/\bu-?pvc\b/i.test(text)) return 'UPVC';
  if (/\bswr\b/i.test(text)) return 'SWR';
  if (/\bcolumn\b|\briser\s*pipe\b/i.test(text)) return 'Column Pipes';
  if (/\bagri\w*\b|\bhdpe\b|\bsprinkler\b|\bdrip\b|\bgarden\s*pipe\b/i.test(text)) return 'Agricultural Pipes';
  if (/\bwater\s*tank\b|\boverhead\b|\bloft\s*tank\b|\bsump\b|\btank\b/i.test(text)) return 'Water Tanks';
  if (/\bpump\b|\bmotor\b|\bmonoblock\b|\bopenwell\b|\bsubmersible\b/i.test(text)) return 'Pumps & Motors';
  if (/\bvalve\b|\bnrv\b|\bbib\s*cock\b|\bstop\s*cock\b/i.test(text)) return 'Valves';
  if (/\bpvc\b/i.test(text)) return 'PVC';
  if (/\bfitting\w*\b|\belbow\b|\btee\b|\bcoupler\b|\bbend\b|\bunion\b|\bbush\b|\breducer\b|\bend\s*cap\b|\bsocket\b|\bclamp\b/i.test(text)) {
    return 'Pipe Fittings';
  }
  return '';
}

function isSectionHeadingCandidate(label: string): string | null {
  const trimmed = label.replace(/[:\-–]+$/, '').trim();
  if (!trimmed || trimmed.length > 48) return null;
  const detected = detectCategoryFromName(trimmed);
  if (detected) {
    // Prefer short explicit category heading text (e.g., "CPVC PIPES", "SWR Fittings", "PVC")
    const wordCount = trimmed.split(/\s+/).length;
    if (wordCount <= 5) {
      return trimmed.length <= 28 ? trimmed : detected;
    }
  }
  return null;
}

const NAME_HEADER_TOKENS = ['productname', 'itemname', 'particulars', 'description', 'product', 'item', 'name'];
const AUX_HEADER_TOKENS = ['category', 'group', 'size', 'dimension', 'mrp', 'rate', 'price', 'unit', 'uom', 'code', 'sku', 'brand'];

function buildObjectsFromSheet(sheet: XLSX.WorkSheet): Record<string, unknown>[] {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  if (matrix.length === 0) return [];

  let bestHeaderIdx = 0;
  let bestScore = -1;
  const scanLimit = Math.min(15, matrix.length);

  for (let i = 0; i < scanLimit; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;
    const normalizedCells = row.map((c) => compactAlnum(String(c ?? ''))).filter(Boolean);
    if (normalizedCells.length < 2) continue;

    let score = 0;
    const hasNameHeader = normalizedCells.some((cell) =>
      NAME_HEADER_TOKENS.some((tok) => cell === tok || cell.includes(tok)),
    );
    if (hasNameHeader) score += 10;

    for (const cell of normalizedCells) {
      if (AUX_HEADER_TOKENS.some((tok) => cell === tok || cell.includes(tok))) {
        score += 2;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestHeaderIdx = i;
    }
  }

  // Fallback to default SheetJS conversion if no confident header row was found
  if (bestScore < 10) {
    return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  }

  const headerRow = matrix[bestHeaderIdx] as unknown[];
  const headers = headerRow.map((cell, colIdx) => {
    const label = String(cell ?? '').trim();
    return label || `__EMPTY_${colIdx}`;
  });

  const objects: Record<string, unknown>[] = [];
  for (let r = bestHeaderIdx + 1; r < matrix.length; r++) {
    const row = matrix[r];
    if (!Array.isArray(row)) continue;
    const hasAnyValue = row.some((c) => String(c ?? '').trim() !== '');
    if (!hasAnyValue) continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, cIdx) => {
      obj[h] = row[cIdx] ?? '';
    });
    objects.push(obj);
  }
  return objects;
}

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
    if (IGNORED_SHEET_NAMES.has(compactAlnum(sheetName))) continue;
    const sheet = workbook.Sheets[sheetName];
    const json = buildObjectsFromSheet(sheet);
    if (json.length === 0) continue;

    let activeSectionCategory = '';

    for (const raw of json) {
      const name = String(
        pickField(raw, ['productname', 'itemname', 'particulars', 'description', 'product', 'item', 'name']),
      ).trim();

      const size = String(
        pickField(raw, ['size', 'dimension', 'diameter', 'dia', 'spec', 'variant', 'mm']),
      ).trim();
      const explicitCategory = String(
        pickField(raw, [
          'category',
          'categoryname',
          'cat',
          'group',
          'productgroup',
          'subcategory',
          'subcat',
          'segment',
          'section',
          'series',
          'division',
          'class',
          'producttype',
          'type',
          'department',
          'sheet',
        ]),
      ).trim();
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

      // Detect section divider rows inside single-sheet price lists (e.g. "CPVC PIPES" with no prices/size)
      const fallbackCellLabel = name || String(Object.values(raw).find((v) => String(v ?? '').trim() !== '') || '').trim();
      if (fallbackCellLabel && mrp === 0 && purchaseRate === 0 && sellingRate === 0 && !size && !code) {
        const headingCat = isSectionHeadingCandidate(fallbackCellLabel);
        if (headingCat) {
          activeSectionCategory = headingCat;
          continue;
        }
      }

      if (!name) continue;

      if (sellingRate === 0 && mrp > 0) sellingRate = mrp;
      if (sellingRate === 0 && purchaseRate > 0) sellingRate = purchaseRate;
      const unitRaw = String(pickField(raw, ['unit', 'uom', 'packing', 'per'])).trim();
      const unit = unitRaw ? unitRaw.toUpperCase() : 'PCS';

      const multiSheetCat = workbook.SheetNames.length > 1 && !GENERIC_CATEGORY_NAMES.has(compactAlnum(sheetName))
        ? sheetName.trim()
        : '';
      const category = explicitCategory || activeSectionCategory || multiSheetCat;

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
  const categoryNames = categories.length > 0 ? categories.map((c) => c.name) : [...DEFAULT_CATEGORY_NAMES];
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
    const initialCatName = row.category.trim().slice(0, 80);
    const isGenericCat = !initialCatName || GENERIC_CATEGORY_NAMES.has(compactAlnum(initialCatName));
    const inferredCat = isGenericCat ? detectCategoryFromName(row.name, row.brand) : '';
    const rawCatName = (inferredCat || initialCatName).trim().slice(0, 80);

    const cleanCat = normalizeText(rawCatName);
    const compactCat = compactAlnum(rawCatName);
    const matchedCat = cleanCat
      ? categories.find(
          (c) =>
            normalizeText(c.name) === cleanCat ||
            (compactCat.length > 0 && compactAlnum(c.name) === compactCat),
        ) ||
        // Safe word-prefix match (e.g. "cpvc" -> "CPVC Pipes", never "pvc" -> "CPVC")
        categories.find((c) => {
          const cn = normalizeText(c.name);
          return cn.startsWith(`${cleanCat} `) || cleanCat.startsWith(`${cn} `);
        })
      : undefined;

    let resolvedCategoryId = '';
    let resolvedCategoryName = '';

    if (matchedCat) {
      resolvedCategoryId = matchedCat.id;
      resolvedCategoryName = matchedCat.name;
    } else if (rawCatName) {
      const slugKey = slugify(rawCatName) || compactCat || 'general';
      resolvedCategoryId = `${NEW_CATEGORY_PREFIX}${slugKey}`;
      resolvedCategoryName = rawCatName;
    } else if (defaultCat) {
      resolvedCategoryId = defaultCat.id;
      resolvedCategoryName = defaultCat.name;
    } else {
      resolvedCategoryId = `${NEW_CATEGORY_PREFIX}other-products`;
      resolvedCategoryName = 'Other Products';
    }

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
      categoryId: resolvedCategoryId,
      categoryName: resolvedCategoryName,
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

export function downloadSamplePriceListExcel(workspace: BrandWorkspace): void {
  const brandLabel = WORKSPACE_META[workspace].name;
  const codePrefix = workspace === 'apollo' ? 'APL' : 'SUP';
  const sampleRows = [
    {
      'Product Name': `${brandLabel} PVC Pipe 4 kg/cm² (3m)`,
      Category: 'PVC',
      Size: '110 mm',
      Brand: brandLabel,
      'Product Code': `${codePrefix}-PVC-110`,
      MRP: 420,
      'Purchase Rate': 295,
      'Selling Rate': 360,
      Unit: 'LENGTH',
    },
    {
      'Product Name': `${brandLabel} CPVC Pipe SDR-11 (3m)`,
      Category: 'CPVC',
      Size: '20 mm (3/4")',
      Brand: brandLabel,
      'Product Code': `${codePrefix}-CPVC-20`,
      MRP: 320,
      'Purchase Rate': 210,
      'Selling Rate': 265,
      Unit: 'LENGTH',
    },
    {
      'Product Name': `${brandLabel} SWR Ringfit Pipe Type A`,
      Category: 'SWR',
      Size: '110 mm',
      Brand: brandLabel,
      'Product Code': `${codePrefix}-SWR-110`,
      MRP: 790,
      'Purchase Rate': 560,
      'Selling Rate': 680,
      Unit: 'LENGTH',
    },
    {
      'Product Name': `${brandLabel} UPVC Pipe SCH-40 (3m)`,
      Category: 'UPVC',
      Size: '25 mm (1")',
      Brand: brandLabel,
      'Product Code': `${codePrefix}-UPVC-25`,
      MRP: 360,
      'Purchase Rate': 245,
      'Selling Rate': 310,
      Unit: 'LENGTH',
    },
    {
      'Product Name': `${brandLabel} Column Pipe Medium`,
      Category: 'Column Pipes',
      Size: '32 mm (1.25")',
      Brand: brandLabel,
      'Product Code': `${codePrefix}-COL-32`,
      MRP: 680,
      'Purchase Rate': 490,
      'Selling Rate': 590,
      Unit: 'LENGTH',
    },
    {
      'Product Name': `${brandLabel} Agricultural PVC Pipe`,
      Category: 'Agricultural Pipes',
      Size: '90 mm',
      Brand: brandLabel,
      'Product Code': `${codePrefix}-AGRI-90`,
      MRP: 510,
      'Purchase Rate': 360,
      'Selling Rate': 440,
      Unit: 'LENGTH',
    },
    {
      'Product Name': `${brandLabel} CPVC Elbow 90°`,
      Category: 'Pipe Fittings',
      Size: '20 mm (3/4")',
      Brand: brandLabel,
      'Product Code': `${codePrefix}-ELB-20`,
      MRP: 48,
      'Purchase Rate': 30,
      'Selling Rate': 38,
      Unit: 'PCS',
    },
    {
      'Product Name': `${brandLabel} Overhead Water Tank 3-Layer`,
      Category: 'Water Tanks',
      Size: '1000 Ltr',
      Brand: brandLabel,
      'Product Code': `${codePrefix}-WT-1000`,
      MRP: 7200,
      'Purchase Rate': 5100,
      'Selling Rate': 6200,
      Unit: 'NOS',
    },
    {
      'Product Name': `${brandLabel} UPVC Ball Valve`,
      Category: 'Valves',
      Size: '1"',
      Brand: brandLabel,
      'Product Code': `${codePrefix}-BV-25`,
      MRP: 240,
      'Purchase Rate': 155,
      'Selling Rate': 195,
      Unit: 'PCS',
    },
  ];

  const wsProducts = XLSX.utils.json_to_sheet(sampleRows);
  wsProducts['!cols'] = [
    { wch: 36 }, // Product Name
    { wch: 20 }, // Category
    { wch: 16 }, // Size
    { wch: 14 }, // Brand
    { wch: 16 }, // Product Code
    { wch: 10 }, // MRP
    { wch: 14 }, // Purchase Rate
    { wch: 13 }, // Selling Rate
    { wch: 10 }, // Unit
  ];

  const instructionsRows = [
    { Step: '1. Fill Products Sheet', Details: `Products sheet me ye example rows replace karke apne saare ${brandLabel} items fill karein.` },
    {
      Step: '2. Category Column (Zaroori)',
      Details: `Har item ke saamne exact Category likhein (jaise PVC, CPVC, SWR, UPVC, Column Pipes, Water Tanks). Jo nayi Category likhenge wo ${brandLabel} me automatically ban jayegi.`,
    },
    {
      Step: '3. Auto-Detect Support',
      Details: 'Agar Category column blank chhod denge to Product Name se PVC / CPVC / SWR / UPVC / Tank / Valve automatically alag ho jayenge.',
    },
    {
      Step: '4. Multi-Sheet Option',
      Details: 'Chahein to alag-alag tabs (PVC, CPVC, SWR, UPVC) bana kar items daal sakte hain — tab ka naam hi Category ban jayega.',
    },
    {
      Step: '5. Rates & Numbers',
      Details: 'MRP, Purchase Rate, Selling Rate me sirf numbers likhein (₹ ya comma nahi). Selling Rate 0 hone par MRP/Purchase Rate le liya jayega.',
    },
    {
      Step: '6. Product Code',
      Details: 'Optional — duplicate check aur future rate update ke liye helpful.',
    },
    {
      Step: '7. Units',
      Details: `Supported: ${UNIT_OPTIONS.join(', ')}. Blank chhodne par PCS set hoga.`,
    },
  ];

  const wsInstructions = XLSX.utils.json_to_sheet(instructionsRows);
  wsInstructions['!cols'] = [{ wch: 28 }, { wch: 82 }];

  const wsCategories = XLSX.utils.json_to_sheet(
    DEFAULT_CATEGORY_NAMES.map((catName, idx) => ({
      'S.No': idx + 1,
      'Category Name (Copy to Products Sheet)': catName,
    })),
  );
  wsCategories['!cols'] = [{ wch: 8 }, { wch: 42 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsProducts, 'Products');
  XLSX.utils.book_append_sheet(wb, wsInstructions, 'Instructions');
  XLSX.utils.book_append_sheet(wb, wsCategories, 'Categories');
  XLSX.writeFile(wb, `${brandLabel}-Sample-Catalogue.xlsx`);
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
