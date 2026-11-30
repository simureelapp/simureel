interface ToggleControlProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function ToggleControl({
  label,
  description,
  checked,
  onChange,
}: ToggleControlProps) {
  return (
    <label className="flex items-center justify-between gap-3 cursor-pointer select-none group">
      <div className="min-w-0">
        <div className="text-xs font-medium text-zinc-200 group-hover:text-white transition-colors">
          {label}
        </div>
        {description ? (
          <div className="text-[11px] text-zinc-500 leading-tight mt-0.5">{description}</div>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
          checked
            ? 'bg-violet-600 border-violet-400/50 shadow-[0_0_12px_rgba(139,92,246,0.45)]'
            : 'bg-zinc-800 border-zinc-700'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
            checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
          }`}
        />
      </button>
    </label>
  );
}
