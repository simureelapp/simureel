import { Hash, Pause, Play, RotateCcw, Shuffle } from 'lucide-react';

interface PlaybackBarProps {
  isPlaying: boolean;
  isRecording: boolean;
  seed: number;
  onTogglePlay: () => void;
  onReset: () => void;
  onRandomizeSeed: () => void;
}

export function PlaybackBar({
  isPlaying,
  isRecording,
  seed,
  onTogglePlay,
  onReset,
  onRandomizeSeed,
}: PlaybackBarProps) {
  return (
    <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 px-2 py-1.5 sm:px-2.5 sm:py-2 rounded-xl sm:rounded-2xl bg-[#18181b]/92 backdrop-blur-xl border border-zinc-700/70 shadow-[0_14px_45px_rgba(0,0,0,0.65)]">
      {/* Play / Pause */}
      <button
        type="button"
        onClick={onTogglePlay}
        disabled={isRecording}
        title={isPlaying ? 'Pause simulation (Space)' : 'Play simulation (Space)'}
        className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-xl text-xs font-semibold transition-all cursor-pointer ${
          isRecording
            ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
            : isPlaying
              ? 'bg-zinc-100 text-zinc-950 hover:bg-white shadow-sm'
              : 'bg-violet-600 text-white hover:bg-violet-500 shadow-[0_0_18px_rgba(139,92,246,0.45)]'
        }`}
      >
        {isPlaying ? (
          <>
            <Pause className="w-3.5 h-3.5 fill-current" />
            <span>Pause</span>
          </>
        ) : (
          <>
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Play</span>
          </>
        )}
      </button>

      <div className="h-4 sm:h-5 w-px bg-zinc-800 mx-0.5" />

      {/* Reset */}
      <button
        type="button"
        onClick={onReset}
        disabled={isRecording}
        title="Reset current run (R)"
        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg sm:rounded-xl text-xs font-medium text-zinc-200 hover:text-white hover:bg-zinc-800/90 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        <span>Reset</span>
      </button>

      {/* Instant Randomize Seed */}
      <button
        type="button"
        onClick={onRandomizeSeed}
        disabled={isRecording}
        title="Randomize seed & replay (S)"
        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg sm:rounded-xl text-xs font-medium text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/25 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
      >
        <Shuffle className="w-3.5 h-3.5" />
        <span>Randomize</span>
        <span className="hidden sm:inline-flex items-center gap-0.5 font-mono text-[10px] text-cyan-200/80 pl-1 border-l border-cyan-500/25">
          <Hash className="w-2.5 h-2.5" />
          {seed}
        </span>
      </button>
    </div>
  );
}
