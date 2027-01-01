import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

export function PWAInstallButton({
  variant = 'outline',
  className = '',
  label = 'Install App',
}: {
  variant?: 'primary' | 'outline' | 'compact';
  className?: string;
  label?: string;
}) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const buttonClass =
    variant === 'primary'
      ? 'min-h-[46px] px-5 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-dark inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap'
      : variant === 'compact'
        ? 'min-h-[36px] px-2.5 rounded-lg border border-brand-border bg-brand-tint text-brand text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0'
        : 'min-h-[44px] px-4 rounded-xl border border-surface-border bg-white text-ink text-sm font-semibold hover:bg-surface-muted inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap';

  return (
    <>
      <button type="button" onClick={handleClick} className={`${buttonClass} ${className}`}>
        <Download className={variant === 'compact' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        {label}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[70] bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-2xl border border-surface-border shadow-xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-ink">Install M D Sales App</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close guide"
                className="p-1.5 rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-sm text-ink-secondary space-y-2 list-decimal pl-5 leading-relaxed">
                <li>Open this link in <strong>Safari</strong>.</li>
                <li>Tap the <strong>Share</strong> icon at the bottom of the screen.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong> → <strong>Add</strong>.</li>
              </ol>
            ) : (
              <ol className="text-sm text-ink-secondary space-y-2 list-decimal pl-5 leading-relaxed">
                <li>
                  Open this link directly in <strong>Google Chrome</strong>
                  {isAndroid ? ' (not inside WhatsApp in-app browser)' : ''}.
                </li>
                <li>Tap the <strong>⋮ (3 dots)</strong> menu in the top-right corner of Chrome.</li>
                <li>
                  Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-dark cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
