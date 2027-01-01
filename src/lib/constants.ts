import type { BrandWorkspace, BusinessSettings } from '../types';

export interface WorkspaceMeta {
  id: BrandWorkspace;
  name: string;
  shortLabel: string;
  catalogueTitle: string;
  subtitle: string;
  primaryHex: string;
  darkHex: string;
  lightBgHex: string;
  borderHex: string;
  rgb: [number, number, number];
  rgbLight: [number, number, number];
}

export const WORKSPACE_META: Record<BrandWorkspace, WorkspaceMeta> = {
  supreme: {
    id: 'supreme',
    name: 'Supreme',
    shortLabel: 'Supreme',
    catalogueTitle: 'Supreme Catalogue',
    subtitle: 'Pipes, Fittings & Water Tanks',
    primaryHex: '#6B1228',
    darkHex: '#520D1F',
    lightBgHex: '#F8E8EC',
    borderHex: '#EBCAD3',
    rgb: [107, 18, 40],
    rgbLight: [248, 232, 236],
  },
  apollo: {
    id: 'apollo',
    name: 'Apollo',
    shortLabel: 'Apollo',
    catalogueTitle: 'Apollo Catalogue',
    subtitle: 'Separate Apollo Items & Quotes',
    primaryHex: '#0F3D6E',
    darkHex: '#0A2C52',
    lightBgHex: '#E8F1FA',
    borderHex: '#BFD5EC',
    rgb: [15, 61, 110],
    rgbLight: [232, 241, 250],
  },
};

export const WORKSPACE_LIST: WorkspaceMeta[] = [WORKSPACE_META.supreme, WORKSPACE_META.apollo];

export function getWorkspaceId(val?: string | null): BrandWorkspace {
  return val === 'apollo' ? 'apollo' : 'supreme';
}

export const DEFAULT_CATEGORY_NAMES = [
  'PVC',
  'CPVC',
  'SWR',
  'UPVC',
  'Column Pipes',
  'Agricultural Pipes',
  'Pipe Fittings',
  'Water Tanks',
  'Pumps & Motors',
  'Valves',
  'Other Products',
];

export const UNIT_OPTIONS = [
  'PCS',
  'NOS',
  'BOX',
  'METER',
  'MTR',
  'KG',
  'LENGTH',
  'SET',
  'ROLL',
  'PKT',
  'LTR',
];

export const GST_RATE_PRESETS = [5, 12, 18, 28];

export const VALIDITY_OPTIONS = [
  '7 Days',
  '15 Days',
  '30 Days',
  '45 Days',
  'Subject to Stock',
];

export const DEFAULT_BUSINESS_SETTINGS: Omit<BusinessSettings, 'ownerId' | 'updatedAt'> = {
  businessName: 'M D SALES CORPORATION',
  addressLine1: 'Crossing Kabari Bazar, Khurja',
  addressLine2: 'Uttar Pradesh - 203131',
  phoneNumbers: ['9897048915', '9897067915', '9897648915'],
  email: '',
  gstin: '',
  stateName: 'Uttar Pradesh',
  stateCode: '09',
  quotePrefix: 'MDS/2026-27',
  nextQuoteSeq: 1,
  defaultValidity: '15 Days',
  defaultTerms: [
    '1. Prices quoted are subject to revision in case of manufacturer rate changes.',
    '2. Delivery: Ex-Godown Khurja. Freight/cartage extra as actual.',
    '3. Payment Terms: 100% against delivery / mutually agreed schedule.',
    '4. Goods once sold will not be taken back or exchanged.',
    '5. All disputes subject to Khurja / Bulandshahr jurisdiction only.',
  ].join('\n'),
  bankDetails: '',
  logoDataUrl: '',
};

export function slugify(text: string): string {
  const clean = text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'category';
}

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function compactAlnum(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function safeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}-${ts}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function formatQuoteNumber(prefix: string, seq: number): string {
  const padded = String(Math.max(1, Math.floor(seq))).padStart(3, '0');
  return `${prefix.replace(/\/+$/, '')}/${padded}`;
}

export function formatWorkspaceQuoteNumber(
  prefix: string,
  seq: number,
  workspace: BrandWorkspace,
): string {
  const cleanPrefix = prefix.replace(/\/+$/, '');
  const padded = String(Math.max(1, Math.floor(seq))).padStart(3, '0');
  if (workspace === 'apollo') {
    return `${cleanPrefix}/APL/${padded}`;
  }
  return `${cleanPrefix}/${padded}`;
}

export function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDisplayDate(iso: string): string {
  if (!iso) return '';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const [y, m, d] = parts;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthLabel = months[Math.max(0, Math.min(11, Number(m) - 1))] || m;
  return `${d} ${monthLabel} ${y}`;
}
