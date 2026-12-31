import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: ToastMessage | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;

  const tone =
    toast.type === 'success'
      ? 'bg-[#1D1618] text-white border-[#3A2E31]'
      : toast.type === 'error'
        ? 'bg-[#6B1228] text-white border-[#520D1F]'
        : 'bg-white text-[#1D1618] border-[#E5DFE0] shadow-lg';

  const Icon = toast.type === 'success' ? CheckCircle2 : toast.type === 'error' ? AlertTriangle : Info;

  return (
    <div className="fixed top-4 left-4 right-4 z-[70] flex justify-center pointer-events-none">
      <div
        role="status"
        className={`pointer-events-auto max-w-md w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-sm font-medium shadow-md transition-all ${tone}`}
      >
        <Icon className="w-4 h-4 shrink-0" />
        <span className="flex-1 leading-snug">{toast.text}</span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="p-1 rounded-lg opacity-80 hover:opacity-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[65] bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-2xl border border-[#E5DFE0] shadow-xl p-5">
        <h3 className="text-lg font-bold text-[#1D1618] mb-1.5">{title}</h3>
        <p className="text-sm text-[#584E51] leading-relaxed mb-5">{description}</p>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[44px] px-4 rounded-xl border border-[#E5DFE0] bg-white text-[#1D1618] text-sm font-semibold hover:bg-[#F2EFEF] transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`min-h-[44px] px-4 rounded-xl text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
              destructive ? 'bg-[#8E152B] hover:bg-[#6B1228]' : 'bg-[#6B1228] hover:bg-[#520D1F]'
            }`}
          >
            {busy ? 'Please wait...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
