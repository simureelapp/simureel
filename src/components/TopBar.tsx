import { Check, CheckCircle2, Circle, Crown, Film, Sparkles, Square } from 'lucide-react';
import type { ExportQuality } from '../types/simulation';

interface TopBarProps {
  isRecording: boolean;
  recordingSeconds: number;
  exportMessage: string | null;
  exportFormatLabel: string;
  exportQuality: ExportQuality;
  isPro: boolean;
  onSelectExportQuality: (quality: ExportQuality) => void;
  onOpenPro: () => void;
  onStartRecord: () => void;
  onStopRecord: () => void;
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function TopBar({
  isRecording,
  recordingSeconds,
  exportMessage,
  exportFormatLabel,
  exportQuality,
  isPro,
  onSelectExportQuality,
  onOpenPro,
  onStartRecord,
  onStopRecord,
}: TopBarProps) {
  return (
    <header className="h-13 sm:h-14 shrink-0 bg-[#111114] border-b border-zinc-800/90 px-3 sm:px-4 lg:px-5 flex items-center justify-between gap-2 sm:gap-4 z-20">
      {/* Left: Brand & Studio Format Pill */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <div className="relative flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 shrink-0 rounded-lg bg-gradient-to-br from-violet-500/20 via-fuchsia-500/20 to-cyan-500/20 border border-violet-500/35 shadow-[0_0_20px_rgba(139,92,246,0.22)]">
          <svg
            viewBox="0 0 28 28"
            className="w-4 h-4 sm:w-5 sm:h-5"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <path
              d="M22.5 14A8.5 8.5 0 1 1 18.2 6.6"
              stroke="url(#simureel-outer)"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M9.8 17.8A5.2 5.2 0 1 1 18.9 12.6"
              stroke="url(#simureel-inner)"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="14" cy="14" r="2.5" fill="#ffffff" />
            <defs>
              <linearGradient id="simureel-outer" x1="5" y1="5" x2="23" y2="23" gradientUnits="userSpaceOnUse">
                <stop stopColor="#22d3ee" />
                <stop offset="0.55" stopColor="#a855f7" />
                <stop offset="1" stopColor="#ec4899" />
              </linearGradient>
              <linearGradient id="simureel-inner" x1="8" y1="9" x2="20" y2="20" gradientUnits="userSpaceOnUse">
                <stop stopColor="#38bdf8" />
                <stop offset="1" stopColor="#c084fc" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        <div className="flex items-center gap-2.5 min-w-0">
          <h1
            className="text-sm sm:text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0"
            style={{ fontFamily: '"Space Grotesk", "Inter", sans-serif' }}
          >
            Simu
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-violet-400 to-fuchsia-400">
              Reel
            </span>
          </h1>
          <span className="hidden xl:inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 text-[11px] font-mono text-zinc-400 bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded-md">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
            9:16 &bull; {exportQuality === '1080p' ? '1080×1920' : '720×1280'} &bull; 60fps
          </span>
        </div>
      </div>

      {/* Right: Export Status + Go Pro / PRO Badge + Quality Toggle + Primary Record & Export CTA */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {exportMessage && !isRecording ? (
          <div className="hidden lg:flex items-center gap-1.5 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg max-w-[180px] xl:max-w-[230px]">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{exportMessage}</span>
          </div>
        ) : null}

        {/* Go Pro / PRO ✓ Badge */}
        {!isRecording ? (
          isPro ? (
            <button
              type="button"
              onClick={onOpenPro}
              title="SimuReel Pro Active — View license"
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 px-2 sm:px-2.5 py-1.5 rounded-lg text-[10.5px] sm:text-[11px] font-bold tracking-wide text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/20 border border-emerald-400/40 shadow-[0_0_16px_rgba(52,211,153,0.18)] transition-colors cursor-pointer"
            >
              <span>PRO</span>
              <Check className="w-3 h-3 stroke-[3]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenPro}
              title="Upgrade to SimuReel Pro"
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 px-1.5 sm:px-2.5 py-1.5 rounded-lg text-[10.5px] sm:text-[11px] font-semibold text-amber-200 bg-amber-500/12 hover:bg-amber-500/20 border border-amber-400/35 hover:border-amber-400/60 transition-all cursor-pointer"
            >
              <Crown className="w-3 h-3 text-amber-300 shrink-0" />
              <span className="sm:hidden">Pro</span>
              <span className="hidden sm:inline">Go Pro</span>
              <Sparkles className="w-3 h-3 text-amber-300 shrink-0 hidden sm:inline" />
            </button>
          )
        ) : null}

        {/* 720p vs 1080p60 HD Export Quality Selector */}
        {!isRecording ? (
          <div
            role="group"
            aria-label="Export quality"
            className="inline-flex items-center p-0.5 rounded-lg bg-zinc-900 border border-zinc-800 shrink-0"
          >
            <button
              type="button"
              onClick={() => onSelectExportQuality('720p')}
              title="Free 720×1280 9:16 export (6 Mbps)"
              className={`px-1.5 sm:px-2 py-1 rounded-md text-[10px] sm:text-[11px] font-semibold font-mono transition-all cursor-pointer whitespace-nowrap ${
                exportQuality === '720p'
                  ? 'bg-zinc-700/90 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              720p
            </button>
            <button
              type="button"
              onClick={() => onSelectExportQuality('1080p')}
              title={
                isPro
                  ? 'Pro 1080×1920 60fps HD export (18 Mbps)'
                  : 'Pro Feature: Crisp 1080×1920 60fps HD export (18 Mbps)'
              }
              className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-md text-[10px] sm:text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                exportQuality === '1080p'
                  ? 'bg-gradient-to-r from-violet-600 to-cyan-600 text-white shadow-sm'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <span className="font-mono sm:hidden">1080p</span>
              <span className="font-mono hidden sm:inline">1080p60 HD</span>
              <Sparkles className="w-3 h-3 text-cyan-300 shrink-0 hidden md:inline" />
              {!isPro ? (
                <span className="hidden sm:inline text-[8.5px] font-bold uppercase px-1 py-px rounded bg-amber-500/20 text-amber-200 border border-amber-400/40">
                  PRO
                </span>
              ) : null}
            </button>
          </div>
        ) : null}

        {isRecording ? (
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-500/40 text-red-200 whitespace-nowrap">
              <span className="relative flex h-2 w-2 sm:h-2.5 sm:w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 sm:h-2.5 sm:w-2.5 bg-red-500" />
              </span>
              <span className="text-[10.5px] sm:text-[11px] font-semibold uppercase tracking-wider">
                REC
              </span>
              <span className="font-mono text-[11px] sm:text-xs tabular-nums text-white font-semibold">
                {formatTimer(recordingSeconds)}
              </span>
            </div>

            <button
              type="button"
              onClick={onStopRecord}
              className="inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-500 text-white shadow-[0_0_24px_rgba(239,68,68,0.4)] transition-all cursor-pointer"
            >
              <Square className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current shrink-0" />
              <span className="sm:hidden">Stop</span>
              <span className="hidden sm:inline">Stop &amp; Save</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onStartRecord}
            title={`Auto-Record full run and export as ${exportFormatLabel}`}
            className="group inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-600 hover:from-violet-500 hover:via-fuchsia-500 hover:to-cyan-500 shadow-[0_0_24px_rgba(139,92,246,0.38)] hover:shadow-[0_0_30px_rgba(168,85,247,0.55)] transition-all cursor-pointer"
          >
            <Circle className="w-2.5 h-2.5 sm:w-3 sm:h-3 fill-red-400 text-red-400 group-hover:scale-110 transition-transform shrink-0" />
            <Film className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
            <span className="sm:hidden">Export</span>
            <span className="hidden sm:inline">Record &amp; Export Video</span>
            <span className="hidden sm:inline text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-black/25 text-white/85">
              {exportFormatLabel}
            </span>
          </button>
        )}
      </div>
    </header>
  );
}
