import {
  ArrowRight,
  Boxes,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  History,
  ImagePlus,
  Plus,
  Settings,
  Sparkles,
} from 'lucide-react';
import { formatINRCompact } from '../lib/calculations';
import { formatDisplayDate } from '../lib/constants';
import type { AppView, Category, Product, QuotationRecord } from '../types';

const HERO_IMAGE_SRC = '/src/assets/images/md_sales_hero_1798718755260.jpg';

export function DashboardView({
  categories,
  products,
  quotations,
  imageCount,
  seedingCategories,
  onNavigate,
  onStartNewQuotation,
  onOpenQuotation,
  onSeedCategories,
}: {
  categories: Category[];
  products: Product[];
  quotations: QuotationRecord[];
  imageCount: number;
  seedingCategories: boolean;
  onNavigate: (view: AppView) => void;
  onStartNewQuotation: () => void;
  onOpenQuotation: (q: QuotationRecord) => void;
  onSeedCategories: () => void;
}) {
  const recentQuotes = quotations.slice(0, 5);
  const activeProducts = products.filter((p) => p.isActive).length;

  const actions: Array<{
    key: string;
    label: string;
    sub: string;
    icon: typeof Plus;
    primary?: boolean;
    onClick: () => void;
  }> = [
    {
      key: 'new-quote',
      label: 'Create New Quotation',
      sub: 'Discounts, GST & PDF',
      icon: Plus,
      primary: true,
      onClick: onStartNewQuotation,
    },
    {
      key: 'catalogue',
      label: 'Product Catalogue',
      sub: 'Browse & quick select',
      icon: Boxes,
      onClick: () => onNavigate('catalogue'),
    },
    {
      key: 'upload',
      label: 'Upload Price List',
      sub: 'PDF OCR, Excel, CSV',
      icon: FileSpreadsheet,
      onClick: () => onNavigate('upload'),
    },
    {
      key: 'images',
      label: 'Upload Product Images',
      sub: 'Bulk ZIP auto-match',
      icon: ImagePlus,
      onClick: () => onNavigate('images'),
    },
    {
      key: 'saved',
      label: 'Saved Quotations',
      sub: 'History & WhatsApp',
      icon: History,
      onClick: () => onNavigate('saved'),
    },
    {
      key: 'categories',
      label: 'Manage Categories',
      sub: 'Order & default disc.',
      icon: FolderKanban,
      onClick: () => onNavigate('categories'),
    },
    {
      key: 'products',
      label: 'Manage Products',
      sub: 'Add, edit & bulk rates',
      icon: FileText,
      onClick: () => onNavigate('products'),
    },
    {
      key: 'settings',
      label: 'Settings',
      sub: 'Firm info, backup, team',
      icon: Settings,
      onClick: () => onNavigate('settings'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Studio Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[#E5DFE0] bg-white">
        <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
          <div className="md:col-span-7 p-5 sm:p-7 flex flex-col justify-center">
            <p className="text-xs font-medium text-[#6B1228] mb-1">
              M D SALES CORPORATION · Khurja
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1D1618] leading-tight mb-2">
              Smart Catalogue &amp; Quotation Desk
            </h1>
            <p className="text-sm text-[#584E51] leading-relaxed mb-5 max-w-lg">
              Build customer quotations in under a minute with category-wise discounts,
              transparent GST calculation, and A4 WhatsApp-ready PDFs.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onStartNewQuotation}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#6B1228] text-white text-sm font-semibold hover:bg-[#520D1F] active:scale-[0.99] transition-all inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Create New Quotation
              </button>
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="min-h-[46px] px-5 py-2.5 rounded-xl border border-[#E5DFE0] bg-white text-[#1D1618] text-sm font-semibold hover:bg-[#F2EFEF] transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#6B1228]" />
                Upload Price List
              </button>
            </div>
          </div>
          <div className="hidden md:block md:col-span-5 relative min-h-[200px] bg-[#F2EFEF]">
            <img
              src={HERO_IMAGE_SRC}
              alt="Pipes and fittings catalogue studio view"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-right"
            />
          </div>
        </div>
      </section>

      {/* Starter Prompt only when zero categories exist */}
      {categories.length === 0 && (
        <section className="rounded-2xl border border-[#EBCAD3] bg-[#FDF5F7] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#6B1228] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#1D1618]">
                Set up your 11 standard product categories
              </h2>
              <p className="text-sm text-[#584E51] mt-0.5">
                Creates PVC, CPVC, SWR, UPVC, Column Pipes, Agricultural Pipes, Pipe Fittings,
                Water Tanks, Pumps &amp; Motors, Valves, and Other Products (no dummy products).
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={seedingCategories}
            onClick={onSeedCategories}
            className="min-h-[44px] px-5 rounded-xl bg-[#6B1228] text-white text-sm font-semibold hover:bg-[#520D1F] shrink-0 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {seedingCategories ? 'Setting up...' : 'Add Standard Categories'}
          </button>
        </section>
      )}

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#E5DFE0] rounded-2xl p-4">
          <div className="text-xs font-medium text-[#7C7073] mb-1">Total Products</div>
          <div className="text-2xl sm:text-3xl font-bold text-[#1D1618] tabular-nums font-mono">
            {products.length}
          </div>
          <div className="text-xs text-[#7C7073] mt-1 tabular-nums">
            {activeProducts} active
          </div>
        </div>
        <div className="bg-white border border-[#E5DFE0] rounded-2xl p-4">
          <div className="text-xs font-medium text-[#7C7073] mb-1">Total Categories</div>
          <div className="text-2xl sm:text-3xl font-bold text-[#1D1618] tabular-nums font-mono">
            {categories.length}
          </div>
          <div className="text-xs text-[#7C7073] mt-1">
            Expandable groups
          </div>
        </div>
        <div className="bg-white border border-[#E5DFE0] rounded-2xl p-4">
          <div className="text-xs font-medium text-[#7C7073] mb-1">Total Quotations</div>
          <div className="text-2xl sm:text-3xl font-bold text-[#6B1228] tabular-nums font-mono">
            {quotations.length}
          </div>
          <div className="text-xs text-[#7C7073] mt-1">
            Saved in cloud
          </div>
        </div>
        <div className="bg-white border border-[#E5DFE0] rounded-2xl p-4">
          <div className="text-xs font-medium text-[#7C7073] mb-1">Product Images</div>
          <div className="text-2xl sm:text-3xl font-bold text-[#1D1618] tabular-nums font-mono">
            {imageCount}
          </div>
          <div className="text-xs text-[#7C7073] mt-1">
            Ready for PDFs
          </div>
        </div>
      </section>

      {/* 8 Large Touch-Friendly Action Buttons */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base sm:text-lg font-bold text-[#1D1618]">Quick Actions</h2>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {actions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.key}
                type="button"
                onClick={action.onClick}
                className={`min-h-[96px] p-4 rounded-2xl border text-left flex flex-col justify-between transition-all active:scale-[0.98] cursor-pointer ${
                  action.primary
                    ? 'bg-[#6B1228] border-[#6B1228] text-white hover:bg-[#520D1F]'
                    : 'bg-white border-[#E5DFE0] text-[#1D1618] hover:border-[#6B1228]/40 hover:bg-[#FDF5F7]/50'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center mb-3 ${
                    action.primary ? 'bg-white/15 text-white' : 'bg-[#F8E8EC] text-[#6B1228]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold leading-tight">{action.label}</div>
                  <div
                    className={`text-xs mt-0.5 leading-snug ${
                      action.primary ? 'text-[#F8D8DF]' : 'text-[#7C7073]'
                    }`}
                  >
                    {action.sub}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent Quotations */}
      <section className="bg-white border border-[#E5DFE0] rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5DFE0]">
          <h2 className="text-base font-bold text-[#1D1618]">Recent Quotations</h2>
          {quotations.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('saved')}
              className="text-xs font-semibold text-[#6B1228] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {recentQuotes.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm font-medium text-[#584E51] mb-1">No quotations yet</p>
            <p className="text-xs text-[#7C7073] mb-4">
              Create your first quotation to see it listed here for quick access and WhatsApp sharing.
            </p>
            <button
              type="button"
              onClick={onStartNewQuotation}
              className="min-h-[44px] px-4 rounded-xl bg-[#6B1228] text-white text-sm font-semibold hover:bg-[#520D1F] cursor-pointer"
            >
              Create First Quotation
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#EFEAEA]">
            {recentQuotes.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => onOpenQuotation(q)}
                className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAF8F8] transition-colors text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#1D1618] truncate">
                    {q.customerName}
                  </div>
                  <div className="text-xs text-[#7C7073] mt-0.5 flex flex-wrap items-center gap-x-1.5">
                    <span className="font-mono tabular-nums">{q.quotationNumber}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDisplayDate(q.quotationDate)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{q.itemCount} items</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-bold font-mono tabular-nums text-[#6B1228]">
                    {formatINRCompact(q.grandTotal)}
                  </div>
                  <div className="text-[11px] text-[#7C7073] capitalize">
                    {q.gstApplicable ? `GST ${q.gstRate}%` : 'No GST'} · {q.status}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
