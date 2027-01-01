import { WORKSPACE_LIST, WORKSPACE_META } from '../../lib/constants';
import type { BrandWorkspace } from '../../types';

export function WorkspaceSwitcher({
  workspace,
  onChange,
  counts,
  variant = 'sidebar',
}: {
  workspace: BrandWorkspace;
  onChange: (next: BrandWorkspace) => void;
  counts?: Partial<Record<BrandWorkspace, number>>;
  variant?: 'sidebar' | 'bar' | 'compact';
}) {
  if (variant === 'compact') {
    return (
      <div
        role="group"
        aria-label="Switch brand catalogue"
        className="inline-flex items-center p-0.5 rounded-xl bg-surface-muted border border-surface-border"
      >
        {WORKSPACE_LIST.map((ws) => {
          const active = workspace === ws.id;
          return (
            <button
              key={ws.id}
              type="button"
              onClick={() => onChange(ws.id)}
              className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                active
                  ? ws.id === 'apollo'
                    ? 'bg-[#0F3D6E] text-white shadow-sm'
                    : 'bg-[#6B1228] text-white shadow-sm'
                  : 'text-[#584E51] hover:text-[#1D1618]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${
                  active
                    ? 'bg-white'
                    : ws.id === 'apollo'
                      ? 'bg-[#0F3D6E]'
                      : 'bg-[#6B1228]'
                }`}
              />
              {ws.shortLabel}
            </button>
          );
        })}
      </div>
    );
  }

  if (variant === 'bar') {
    return (
      <div
        role="group"
        aria-label="Switch brand catalogue"
        className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-muted border border-surface-border"
      >
        {WORKSPACE_LIST.map((ws) => {
          const active = workspace === ws.id;
          const count = counts?.[ws.id];
          return (
            <button
              key={ws.id}
              type="button"
              onClick={() => onChange(ws.id)}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                active
                  ? ws.id === 'apollo'
                    ? 'bg-[#0F3D6E] text-white shadow-sm'
                    : 'bg-[#6B1228] text-white shadow-sm'
                  : 'text-[#584E51] hover:bg-white/60'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full ${
                  active
                    ? 'bg-white'
                    : ws.id === 'apollo'
                      ? 'bg-[#0F3D6E]'
                      : 'bg-[#6B1228]'
                }`}
              />
              <span>{ws.name}</span>
              {typeof count === 'number' && (
                <span
                  className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-[#7C7073]'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  const activeMeta = WORKSPACE_META[workspace];

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between px-1">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#7C7073]">
          Active Catalogue
        </span>
        <span
          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
            workspace === 'apollo'
              ? 'bg-[#E8F1FA] text-[#0F3D6E]'
              : 'bg-[#F8E8EC] text-[#6B1228]'
          }`}
        >
          {activeMeta.name}
        </span>
      </div>
      <div
        role="group"
        aria-label="Switch brand catalogue"
        className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-muted border border-surface-border"
      >
        {WORKSPACE_LIST.map((ws) => {
          const active = workspace === ws.id;
          const count = counts?.[ws.id];
          return (
            <button
              key={ws.id}
              type="button"
              onClick={() => onChange(ws.id)}
              className={`min-h-[40px] px-2.5 rounded-lg text-xs font-bold flex flex-col items-center justify-center leading-tight transition-all cursor-pointer ${
                active
                  ? ws.id === 'apollo'
                    ? 'bg-[#0F3D6E] text-white shadow-sm'
                    : 'bg-[#6B1228] text-white shadow-sm'
                  : 'text-[#584E51] hover:bg-white/70 hover:text-[#1D1618]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full ${
                    active
                      ? 'bg-white'
                      : ws.id === 'apollo'
                        ? 'bg-[#0F3D6E]'
                        : 'bg-[#6B1228]'
                  }`}
                />
                {ws.name}
              </span>
              {typeof count === 'number' && (
                <span
                  className={`text-[10px] font-mono tabular-nums mt-0.5 ${
                    active ? 'text-white/80' : 'text-[#7C7073]'
                  }`}
                >
                  {count} items
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
