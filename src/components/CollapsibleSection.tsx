import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';

interface CollapsibleSectionProps {
  title: string;
  icon: ReactNode;
  defaultOpen?: boolean;
  badge?: string;
  children: ReactNode;
}

export function CollapsibleSection({
  title,
  icon,
  defaultOpen = true,
  badge,
  children,
}: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="border-b border-zinc-800/80 last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-zinc-800/40 transition-colors cursor-pointer group"
      >
        <div className="flex items-center gap-2.5">
          <span className="text-violet-400 group-hover:text-violet-300 transition-colors">
            {icon}
          </span>
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
            {title}
          </span>
          {badge ? (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 border border-zinc-700/60">
              {badge}
            </span>
          ) : null}
        </div>
        <ChevronDown
          className={`w-4 h-4 text-zinc-500 transition-transform duration-200 ${
            open ? 'rotate-180 text-zinc-300' : ''
          }`}
        />
      </button>

      {open ? <div className="px-4 pb-4 pt-1 space-y-3.5">{children}</div> : null}
    </section>
  );
}
