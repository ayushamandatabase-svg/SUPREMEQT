import type {
  DiscountApplicationMode,
  GstSupplyType,
  IndividualDiscountMode,
  QuotationDraftItem,
  QuotationTotals,
} from '../types';

export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function clampPercent(p: number): number {
  if (!Number.isFinite(p)) return 0;
  return Math.max(0, Math.min(100, round2(p)));
}

export function formatINR(amount: number, showSymbol = true): string {
  const val = Number.isFinite(amount) ? amount : 0;
  const formatted = val.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return showSymbol ? `₹${formatted}` : formatted;
}

export function formatINRCompact(amount: number): string {
  const val = Number.isFinite(amount) ? amount : 0;
  const isWhole = Math.abs(val - Math.round(val)) < 0.005;
  return `₹${val.toLocaleString('en-IN', {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPdfCurrency(amount: number): string {
  const val = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${val.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Exact non-double-counting discount calculation:
 * - category_only: only category discount applies to baseRate
 * - replace: individual discount (percent or fixed ₹/unit) replaces category discount completely
 * - additional: category discount is applied FIRST, then individual discount applies on the NET rate
 */
export function calculateLineItem(params: {
  quantity: number;
  baseRate: number;
  categoryDiscountPercent: number;
  individualDiscountMode: IndividualDiscountMode;
  individualDiscountValue: number;
  discountApplicationMode: DiscountApplicationMode;
}): Pick<
  QuotationDraftItem,
  | 'effectiveDiscountPercent'
  | 'discountAmountPerUnit'
  | 'finalRate'
  | 'grossLineTotal'
  | 'categoryDiscountLineTotal'
  | 'individualDiscountLineTotal'
  | 'discountLineTotal'
  | 'lineTotal'
> {
  const qty = Math.max(0, Number.isFinite(params.quantity) ? params.quantity : 0);
  const base = Math.max(0, Number.isFinite(params.baseRate) ? params.baseRate : 0);
  const catPct = clampPercent(params.categoryDiscountPercent);
  const indVal = Math.max(0, Number.isFinite(params.individualDiscountValue) ? params.individualDiscountValue : 0);
  const indMode = params.individualDiscountMode;
  const appMode = params.discountApplicationMode;

  let catDiscPerUnit = 0;
  let indDiscPerUnit = 0;

  if (appMode === 'category_only' || indMode === 'none' || indVal === 0) {
    catDiscPerUnit = base * (catPct / 100);
    indDiscPerUnit = 0;
  } else if (appMode === 'replace') {
    catDiscPerUnit = 0;
    if (indMode === 'percent') {
      indDiscPerUnit = base * (clampPercent(indVal) / 100);
    } else {
      indDiscPerUnit = Math.min(base, indVal);
    }
  } else {
    // 'additional': apply category discount first, then apply individual discount on remaining net rate
    catDiscPerUnit = base * (catPct / 100);
    const afterCat = Math.max(0, base - catDiscPerUnit);
    if (indMode === 'percent') {
      indDiscPerUnit = afterCat * (clampPercent(indVal) / 100);
    } else {
      indDiscPerUnit = Math.min(afterCat, indVal);
    }
  }

  const totalDiscPerUnit = Math.min(base, catDiscPerUnit + indDiscPerUnit);
  const finalRate = Math.max(0, round2(base - totalDiscPerUnit));
  const discountAmountPerUnit = round2(base - finalRate);
  const effectiveDiscountPercent = base > 0 ? clampPercent(((base - finalRate) / base) * 100) : 0;

  const grossLineTotal = round2(base * qty);
  const categoryDiscountLineTotal = round2(catDiscPerUnit * qty);
  const individualDiscountLineTotal = round2(indDiscPerUnit * qty);
  const lineTotal = round2(finalRate * qty);
  const discountLineTotal = round2(grossLineTotal - lineTotal);

  return {
    effectiveDiscountPercent,
    discountAmountPerUnit,
    finalRate,
    grossLineTotal,
    categoryDiscountLineTotal,
    individualDiscountLineTotal,
    discountLineTotal,
    lineTotal,
  };
}

export function recalcDraftItem(item: QuotationDraftItem): QuotationDraftItem {
  return {
    ...item,
    ...calculateLineItem(item),
  };
}

export function calculateQuotationTotals(
  items: QuotationDraftItem[],
  gstApplicable: boolean,
  gstRate: number,
  gstInclusive: boolean,
  gstType: GstSupplyType,
): QuotationTotals {
  const itemCount = items.length;
  const totalQuantity = round2(items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0));
  const grossAmount = round2(items.reduce((sum, i) => sum + (Number(i.grossLineTotal) || 0), 0));
  const categoryDiscountTotal = round2(
    items.reduce((sum, i) => sum + (Number(i.categoryDiscountLineTotal) || 0), 0),
  );
  const individualDiscountTotal = round2(
    items.reduce((sum, i) => sum + (Number(i.individualDiscountLineTotal) || 0), 0),
  );
  const netBeforeGst = round2(items.reduce((sum, i) => sum + (Number(i.lineTotal) || 0), 0));
  const totalDiscount = round2(Math.max(0, grossAmount - netBeforeGst));

  const safeRate = clampPercent(gstRate);
  let taxableAmount = netBeforeGst;
  let totalGstAmount = 0;
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;
  let grandTotal = netBeforeGst;

  if (gstApplicable && safeRate > 0) {
    if (gstInclusive) {
      taxableAmount = round2(netBeforeGst / (1 + safeRate / 100));
      totalGstAmount = round2(netBeforeGst - taxableAmount);
      grandTotal = netBeforeGst;
    } else {
      taxableAmount = netBeforeGst;
      totalGstAmount = round2(taxableAmount * (safeRate / 100));
      grandTotal = round2(taxableAmount + totalGstAmount);
    }

    if (gstType === 'intra') {
      cgstAmount = round2(totalGstAmount / 2);
      sgstAmount = round2(totalGstAmount - cgstAmount);
      igstAmount = 0;
    } else {
      cgstAmount = 0;
      sgstAmount = 0;
      igstAmount = totalGstAmount;
    }
  }

  return {
    itemCount,
    totalQuantity,
    grossAmount,
    categoryDiscountTotal,
    individualDiscountTotal,
    totalDiscount,
    netBeforeGst,
    taxableAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalGstAmount,
    grandTotal,
  };
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`.trim();
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return `${h ? ONES[h] + ' Hundred' : ''}${h && rest ? ' ' : ''}${rest ? twoDigits(rest) : ''}`.trim();
}

export function amountInIndianWords(amount: number): string {
  const safe = Math.max(0, Number.isFinite(amount) ? amount : 0);
  const rupees = Math.floor(safe);
  const paise = Math.round((safe - rupees) * 100);

  if (rupees === 0 && paise === 0) return 'Rupees Zero Only';

  let n = rupees;
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const rest = n;

  const parts: string[] = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));

  const rupeeStr = parts.length > 0 ? `Rupees ${parts.join(' ')}` : '';
  const paiseStr = paise > 0 ? `${rupeeStr ? ' and ' : ''}${twoDigits(paise)} Paise` : '';
  return `${rupeeStr}${paiseStr} Only`.trim();
}
