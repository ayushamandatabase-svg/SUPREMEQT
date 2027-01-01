import type { Product, QuotationRecord } from '../types';

/**
 * Normalizes text for order-independent product & quotation search.
 * Preserves digits and letters, turns punctuation/separators into single spaces,
 * and maps inch quote marks (") to " inch ".
 */
function normalizeSearchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/["”″]/g, ' inch ')
    .replace(/['’′]/g, ' ft ')
    .replace(/[^a-z0-9.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactSearchText(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/**
 * Fast bounded Levenshtein distance (returns maxDist + 1 early if exceeded).
 */
function boundedEditDistance(a: string, b: string, maxDist: number): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  let prev = new Array<number>(lb + 1);
  let curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost,
      );
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lb];
}

interface SearchToken {
  word: string;
  compact: string;
  isNumeric: boolean;
}

function tokenizeQuery(query: string): SearchToken[] {
  const norm = normalizeSearchText(query);
  if (!norm) return [];
  const parts = norm.split(' ').filter(Boolean);
  return parts.map((word) => ({
    word,
    compact: compactSearchText(word),
    isNumeric: /^\d+(\.\d+)?$/.test(word),
  }));
}

/**
 * Scores a single item against a tokenized query.
 * Returns -1 when it does NOT match; otherwise returns a higher-is-better score.
 *
 * Every query word can appear anywhere in ANY order ("25 elbow", "elbow cpvc 25",
 * "cpvc25", "1 inch tee", "elbo 25", etc.).
 */
function scoreAgainstQuery(
  primaryField: string,
  allFields: string[],
  rawQueryLower: string,
  normQuery: string,
  compactQuery: string,
  tokens: SearchToken[],
): number {
  if (tokens.length === 0) return 0;

  const primaryNorm = normalizeSearchText(primaryField);
  const haystackNorm = normalizeSearchText(allFields.join(' '));
  const haystackCompact = compactSearchText(allFields.join(' '));
  const haystackWords = haystackNorm ? haystackNorm.split(' ') : [];

  // Fast full-compact match (e.g. "25mmelbow" or "cpvc25" or "1inchtee")
  const hasFullCompact = compactQuery.length >= 2 && haystackCompact.includes(compactQuery);

  let score = 0;

  for (const tok of tokens) {
    const w = tok.word;
    const wc = tok.compact;

    // 1. Direct exact word or prefix match in haystack
    let matched = false;
    if (primaryNorm === w) {
      score += 120;
      matched = true;
    } else if (primaryNorm.startsWith(w)) {
      score += 80;
      matched = true;
    } else if (haystackWords.some((hw) => hw === w)) {
      score += 70;
      matched = true;
    } else if (haystackWords.some((hw) => hw.startsWith(w))) {
      score += 55;
      matched = true;
    } else if (haystackNorm.includes(w)) {
      score += 40;
      matched = true;
    } else if (wc.length >= 2 && haystackCompact.includes(wc)) {
      // Handles "25mm" <-> "25 mm" or "1in" <-> "1 inch"
      score += 32;
      matched = true;
    }

    // 2. Light typo tolerance for non-numeric words (length >= 4)
    if (!matched && !tok.isNumeric && w.length >= 4) {
      const maxDist = w.length >= 7 ? 2 : 1;
      for (const hw of haystackWords) {
        if (hw.length < 3) continue;
        // Also compare prefix slice so "elbo" matches "elbow" or "coupl" matches "coupler"
        if (Math.abs(hw.length - w.length) <= maxDist) {
          const dist = boundedEditDistance(w, hw, maxDist);
          if (dist <= maxDist) {
            score += Math.max(10, 26 - dist * 10);
            matched = true;
            break;
          }
        }
      }
    }

    // Every token must match unless the entire compact query already matched as one block
    if (!matched && !hasFullCompact) {
      return -1;
    }
  }

  // Bonus for exact phrase / prefix matches so the most obvious result rises to the top
  if (primaryNorm.includes(normQuery)) score += 60;
  if (primaryField.toLowerCase().includes(rawQueryLower)) score += 40;
  if (primaryNorm.startsWith(normQuery)) score += 50;
  if (hasFullCompact) score += 25;

  return score;
}

export function filterAndRankBySearch<T>(
  items: T[],
  query: string,
  getPrimary: (item: T) => string,
  getFields: (item: T) => string[],
): T[] {
  const raw = query.trim();
  if (!raw) return items;

  const rawLower = raw.toLowerCase();
  const normQuery = normalizeSearchText(raw);
  const compactQuery = compactSearchText(raw);
  const tokens = tokenizeQuery(raw);

  if (tokens.length === 0 && compactQuery.length === 0) return items;

  const scored: Array<{ item: T; score: number }> = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const score = scoreAgainstQuery(
      getPrimary(item),
      getFields(item),
      rawLower,
      normQuery,
      compactQuery,
      tokens,
    );
    if (score >= 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.item);
}

export function searchProducts(products: Product[], query: string): Product[] {
  return filterAndRankBySearch(
    products,
    query,
    (p) => p.name || '',
    (p) => [
      p.name || '',
      p.size || '',
      p.brand || '',
      p.code || '',
      p.categoryName || '',
      p.unit || '',
    ],
  );
}

export function searchQuotations(quotations: QuotationRecord[], query: string): QuotationRecord[] {
  return filterAndRankBySearch(
    quotations,
    query,
    (q) => q.customerName || '',
    (q) => [
      q.customerName || '',
      q.customerMobile || '',
      q.quotationNumber || '',
      q.reference || '',
      q.customerAddress || '',
    ],
  );
}
