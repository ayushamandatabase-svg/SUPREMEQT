import JSZip from 'jszip';
import { compactAlnum, normalizeText } from './constants';
import type { Product } from '../types';

export interface CompressedImageResult {
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  width: number;
  height: number;
  sizeBytes: number;
}

const MAX_BYTES = 105000; // Safely below Firestore rules cap (130KB binary / 160KB base64 chars)

export async function compressImageBlob(
  blob: Blob,
  maxDimension = 360,
): Promise<CompressedImageResult> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid or corrupted image file.'));
      el.src = objectUrl;
    });

    let targetMax = maxDimension;
    let quality = 0.78;
    let bestResult: CompressedImageResult | null = null;

    for (let attempt = 0; attempt < 6; attempt++) {
      const scale = Math.min(1, targetMax / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round((img.width || 1) * scale));
      const h = Math.max(1, Math.round((img.height || 1) * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas context unavailable for image compression.');

      // Fill white background so transparent PNGs stay crisp in PDFs and mobile cards
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      // JPEG gives rock-solid jsPDF embedding support and predictable small size
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      const base64Part = dataUrl.split(',')[1] || '';
      const sizeBytes = Math.ceil((base64Part.length * 3) / 4);

      bestResult = {
        dataUrl,
        mimeType: 'image/jpeg',
        width: w,
        height: h,
        sizeBytes,
      };

      if (sizeBytes <= MAX_BYTES && dataUrl.length <= 150000) {
        return bestResult;
      }

      quality = Math.max(0.45, quality - 0.1);
      targetMax = Math.max(180, Math.round(targetMax * 0.82));
    }

    if (!bestResult) {
      throw new Error('Could not compress image.');
    }
    return bestResult;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface ExtractedZipImage {
  id: string;
  filename: string;
  baseName: string;
  compressed: CompressedImageResult;
  matchedProductId: string | null;
  matchReason: string;
}

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp)$/i;

function stripExtension(path: string): string {
  const parts = path.split('/');
  const file = parts[parts.length - 1] || path;
  return file.replace(/\.[^.]+$/, '').trim();
}

function getMimeFromName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

/**
 * Strict, high-confidence filename matcher:
 * 1. Exact product code match
 * 2. Exact normalized "name size" match
 * 3. Exact normalized "name" match (only if unique or clear)
 * 4. High token overlap (>= 0.85 Jaccard) — NEVER randomly assigns unmatched images!
 */
export function matchFilenameToProduct(
  baseName: string,
  products: Product[],
): { product: Product | null; reason: string } {
  const cleanFile = normalizeText(baseName);
  const compactFile = compactAlnum(baseName);
  if (!cleanFile && !compactFile) {
    return { product: null, reason: '' };
  }

  // 1. Exact product code match
  for (const p of products) {
    if (p.code && compactAlnum(p.code) === compactFile && compactFile.length >= 2) {
      return { product: p, reason: `Matched code "${p.code}"` };
    }
  }

  // 2. Exact normalized Name + Size match
  for (const p of products) {
    const full = compactAlnum(`${p.name} ${p.size}`);
    if (full && full === compactFile) {
      return { product: p, reason: `Exact match "${p.name} ${p.size}"` };
    }
  }

  // 3. Exact normalized Name match
  const exactNameMatches = products.filter((p) => compactAlnum(p.name) === compactFile && compactFile.length >= 3);
  if (exactNameMatches.length === 1) {
    return { product: exactNameMatches[0], reason: `Exact name match` };
  }

  // 4. Token overlap (>= 85% overlap, all distinctive tokens present)
  const fileTokens = new Set(cleanFile.split(' ').filter(Boolean));
  if (fileTokens.size >= 2) {
    let bestProduct: Product | null = null;
    let bestScore = 0;

    for (const p of products) {
      const targetStr = normalizeText(`${p.name} ${p.size}`);
      const targetTokens = new Set(targetStr.split(' ').filter(Boolean));
      if (targetTokens.size === 0) continue;

      let common = 0;
      fileTokens.forEach((tok) => {
        if (targetTokens.has(tok)) common++;
      });

      const union = new Set([...fileTokens, ...targetTokens]).size;
      const jaccard = union > 0 ? common / union : 0;
      if (jaccard > bestScore) {
        bestScore = jaccard;
        bestProduct = p;
      }
    }

    if (bestProduct && bestScore >= 0.85) {
      return { product: bestProduct, reason: `Strong name match (${Math.round(bestScore * 100)}%)` };
    }
  }

  return { product: null, reason: '' };
}

export async function extractImagesFromZip(
  file: File,
  products: Product[],
  onProgress?: (current: number, total: number, filename: string) => void,
): Promise<{ items: ExtractedZipImage[]; skippedFiles: string[] }> {
  const zip = await JSZip.loadAsync(file);
  const entries = Object.values(zip.files).filter((entry) => {
    if (entry.dir) return false;
    if (entry.name.includes('__MACOSX/')) return false;
    const base = entry.name.split('/').pop() || '';
    if (base.startsWith('._') || base.startsWith('.')) return false;
    return IMAGE_EXT_REGEX.test(base);
  });

  const allFiles = Object.values(zip.files).filter((e) => !e.dir && !e.name.includes('__MACOSX/'));
  const skippedFiles = allFiles
    .filter((e) => !IMAGE_EXT_REGEX.test(e.name.split('/').pop() || ''))
    .map((e) => e.name.split('/').pop() || e.name);

  const items: ExtractedZipImage[] = [];

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const filename = entry.name.split('/').pop() || entry.name;
    const baseName = stripExtension(entry.name);
    onProgress?.(i + 1, entries.length, filename);

    try {
      const rawBlob = await entry.async('blob');
      const typedBlob = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: getMimeFromName(filename) });
      const compressed = await compressImageBlob(typedBlob, 360);
      const { product, reason } = matchFilenameToProduct(baseName, products);

      items.push({
        id: `zip-${i}-${Date.now().toString(36)}`,
        filename,
        baseName,
        compressed,
        matchedProductId: product?.id ?? null,
        matchReason: reason,
      });
    } catch {
      skippedFiles.push(`${filename} (unreadable)`);
    }
  }

  return { items, skippedFiles };
}
