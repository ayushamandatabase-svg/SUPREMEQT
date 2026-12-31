import { useMemo, useState } from 'react';
import {
  Copy,
  Download,
  Edit3,
  MessageCircle,
  Search,
  Share2,
  Trash2,
} from 'lucide-react';
import { formatINRCompact } from '../lib/calculations';
import { formatDisplayDate } from '../lib/constants';
import { deleteQuotation, loadQuotationItems } from '../lib/db';
import {
  buildQuotationPdf,
  getQuotationPdfFilename,
  openWhatsAppChat,
  shareQuotationPdfNative,
} from '../lib/pdfGenerator';
import { ConfirmDialog } from './ui/ConfirmDialog';
import type { BusinessSettings, ProductImage, QuotationLayout, QuotationRecord } from '../types';

export function SavedQuotationsView({
  quotations,
  settings,
  imagesById,
  onEditQuotation,
  onDuplicateQuotation,
  onRefresh,
  onNotify,
}: {
  quotations: QuotationRecord[];
  settings: BusinessSettings;
  imagesById: Record<string, ProductImage>;
  onEditQuotation: (q: QuotationRecord) => void;
  onDuplicateQuotation: (q: QuotationRecord) => void;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [layout, setLayout] = useState<QuotationLayout>('detailed');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<QuotationRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return quotations;
    return quotations.filter(
      (item) =>
        item.customerName.toLowerCase().includes(q) ||
        item.customerMobile.toLowerCase().includes(q) ||
        item.quotationNumber.toLowerCase().includes(q),
    );
  }, [quotations, search]);

  const handleDownload = async (q: QuotationRecord) => {
    setBusyId(q.id);
    try {
      const items = await loadQuotationItems(q.id);
      const doc = buildQuotationPdf({
        quotation: q,
        items,
        settings,
        imagesById,
        layout,
      });
      doc.save(getQuotationPdfFilename(q.quotationNumber));
      onNotify('success', `Downloaded ${q.quotationNumber}.`);
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'PDF download failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleShare = async (q: QuotationRecord) => {
    setBusyId(q.id);
    try {
      const items = await loadQuotationItems(q.id);
      const res = await shareQuotationPdfNative({
        quotation: q,
        items,
        settings,
        imagesById,
        layout,
      });
      if (res === 'downloaded') {
        onNotify('info', 'PDF downloaded. Attach it inside WhatsApp to share.');
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      onNotify('error', error instanceof Error ? error.message : 'Share failed.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteQuotation(deleteTarget.id);
      await onRefresh();
      onNotify('success', `Deleted quotation ${deleteTarget.quotationNumber}.`);
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Delete failed.');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-4 pb-12">
      <section className="bg-white border border-[#E5DFE0] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[#1D1618]">Saved Quotations</h1>
            <p className="text-xs text-[#7C7073] tabular-nums">{quotations.length} quotations stored</p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#F2EFEF] rounded-xl">
            <button
              type="button"
              onClick={() => setLayout('detailed')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                layout === 'detailed' ? 'bg-white text-[#1D1618] shadow-sm' : 'text-[#584E51]'
              }`}
            >
              Detailed PDF
            </button>
            <button
              type="button"
              onClick={() => setLayout('simple')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                layout === 'simple' ? 'bg-white text-[#1D1618] shadow-sm' : 'text-[#584E51]'
              }`}
            >
              Simple PDF
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#7C7073] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by customer name, mobile number, or quotation number..."
            className="w-full min-h-[46px] pl-10 pr-3 rounded-xl border border-[#E5DFE0] bg-[#FAF8F8] text-sm"
          />
        </div>
      </section>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E5DFE0] rounded-2xl p-8 text-center text-sm text-[#7C7073]">
          {quotations.length === 0 ? 'No quotations saved yet.' : 'No quotations match your search.'}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((q) => (
            <article key={q.id} className="bg-white border border-[#E5DFE0] rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#1D1618] truncate">{q.customerName}</h2>
                  <div className="text-xs text-[#7C7073] flex flex-wrap gap-x-1.5 mt-0.5">
                    <span className="font-mono">{q.quotationNumber}</span>
                    <span>·</span>
                    <span>{formatDisplayDate(q.quotationDate)}</span>
                    {q.customerMobile && (
                      <>
                        <span>·</span>
                        <span className="font-mono">{q.customerMobile}</span>
                      </>
                    )}
                  </div>
                  <div className="text-xs text-[#584E51] mt-1 tabular-nums">
                    {q.itemCount} items · {q.totalQuantity} qty · {q.gstApplicable ? `GST ${q.gstRate}%` : 'No GST'} ·{' '}
                    <span className="capitalize">{q.status}</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-lg font-extrabold font-mono tabular-nums text-[#6B1228]">
                    {formatINRCompact(q.grandTotal)}
                  </div>
                  {q.totalDiscount > 0 && (
                    <div className="text-[11px] text-[#7C7073] font-mono tabular-nums">
                      Disc {formatINRCompact(q.totalDiscount)}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2.5 border-t border-[#EFEAEA]">
                <button
                  type="button"
                  onClick={() => onEditQuotation(q)}
                  className="min-h-[40px] px-3 rounded-xl border border-[#E5DFE0] text-xs font-semibold text-[#1D1618] hover:bg-[#F2EFEF] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Open / Edit
                </button>
                <button
                  type="button"
                  onClick={() => onDuplicateQuotation(q)}
                  className="min-h-[40px] px-3 rounded-xl border border-[#E5DFE0] text-xs font-semibold text-[#1D1618] hover:bg-[#F2EFEF] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Duplicate
                </button>
                <button
                  type="button"
                  disabled={busyId === q.id}
                  onClick={() => handleDownload(q)}
                  className="min-h-[40px] px-3 rounded-xl bg-[#1D1618] text-white text-xs font-semibold hover:bg-[#35292D] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  PDF
                </button>
                <button
                  type="button"
                  disabled={busyId === q.id}
                  onClick={() => handleShare(q)}
                  className="min-h-[40px] px-3 rounded-xl bg-[#6B1228] text-white text-xs font-semibold hover:bg-[#520D1F] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Share PDF
                </button>
                <div className="flex gap-1.5 col-span-2 sm:col-span-1">
                  <button
                    type="button"
                    aria-label="Send on WhatsApp"
                    onClick={() => openWhatsAppChat(q, settings)}
                    className="flex-1 min-h-[40px] rounded-xl border border-[#6B1228] bg-[#FDF5F7] text-[#6B1228] text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WA
                  </button>
                  <button
                    type="button"
                    aria-label="Delete quotation"
                    onClick={() => setDeleteTarget(q)}
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-[#E5DFE0] text-[#8E152B] hover:bg-[#FDF5F7] flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.quotationNumber}?`}
        description={`This will permanently delete the quotation for ${deleteTarget?.customerName}.`}
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
