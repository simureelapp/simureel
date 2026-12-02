interface SliderControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  displayValue?: string;
  disabled?: boolean;
  proBadge?: string;
  onProBadgeClick?: () => void;
  onChange: (value: number) => void;
}

export function SliderControl({
  label,
  value,
  min,
  max,
  step = 1,
  displayValue,
  disabled = false,
  proBadge,
  onProBadgeClick,
  onChange,
}: SliderControlProps) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;

  return (
    <div className={`space-y-1.5 ${disabled ? 'opacity-45 pointer-events-none' : ''}`}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-zinc-300 font-medium truncate">{label}</span>
          {proBadge ? (
            <button
              type="button"
              onClick={onProBadgeClick}
              className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-400/35 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {proBadge}
            </button>
          ) : null}
        </div>
        <span className="font-mono text-[11px] text-zinc-400 tabular-nums shrink-0">
          {displayValue ?? value}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="studio-slider"
        style={{
          background: `linear-gradient(to right, #8b5cf6 0%, #22d3ee ${pct}%, #27272a ${pct}%, #27272a 100%)`,
        }}
      />
    </div>
  );
}
