import type { RefObject } from 'react';
import type { SimulationStats } from '../engine/physics';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  EXPORT_720P_HEIGHT,
  EXPORT_720P_WIDTH,
  type ExportQuality,
  type SimulationMode,
} from '../types/simulation';
import { PlaybackBar } from './PlaybackBar';

interface PreviewStageProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  stats: SimulationStats;
  isPlaying: boolean;
  isRecording: boolean;
  exportQuality: ExportQuality;
  simulationMode: SimulationMode;
  seed: number;
  onTogglePlay: () => void;
  onReset: () => void;
  onRandomizeSeed: () => void;
}

export function PreviewStage({
  canvasRef,
  stats,
  isPlaying,
  isRecording,
  exportQuality,
  simulationMode,
  seed,
  onTogglePlay,
  onReset,
  onRandomizeSeed,
}: PreviewStageProps) {
  const canvasWidth = exportQuality === '1080p' ? CANVAS_WIDTH : EXPORT_720P_WIDTH;
  const canvasHeight = exportQuality === '1080p' ? CANVAS_HEIGHT : EXPORT_720P_HEIGHT;
  const progressLabel = simulationMode === 'blade-strings' ? 'Strings:' : 'Rings:';

  return (
    <main className="order-1 md:order-2 relative w-full md:flex-1 h-[53%] min-h-[290px] md:h-full shrink-0 md:shrink min-w-0 bg-[#09090b] stage-dot-bg flex flex-col items-center justify-between overflow-hidden px-3 pt-2 pb-16 sm:px-6 md:pt-3 md:pb-24 gap-1.5 md:gap-2.5 border-b border-zinc-800/80 md:border-b-0">
      {/* Subtle studio top telemetry HUD (dedicated top row so it never overlaps the 9:16 bezel) */}
      <div className="w-full flex items-center justify-center md:justify-end gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-mono text-zinc-400 shrink-0 z-10">
        <div className="px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-lg bg-[#141418]/90 border border-zinc-800/90 backdrop-blur">
          {progressLabel}{' '}
          <span className="text-zinc-100 font-semibold">
            {stats.escapedRings}/{stats.totalRings}
          </span>
        </div>
        <div className="px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-lg bg-[#141418]/90 border border-zinc-800/90 backdrop-blur">
          Bounces: <span className="text-zinc-100 font-semibold">{stats.bounceCount}</span>
        </div>
        <div className="px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-lg bg-[#141418]/90 border border-zinc-800/90 backdrop-blur tabular-nums">
          {stats.elapsedTime.toFixed(1)}s
        </div>
      </div>

      {/* Centered exact 9:16 Preview Viewport scaled dynamically to fit container height/width */}
      <div
        className="relative flex-1 w-full h-full min-h-0 flex items-center justify-center"
        style={{ containerType: 'size' }}
      >
        <div
          className={`relative rounded-[18px] md:rounded-[24px] overflow-hidden bg-black transition-shadow duration-300 ${
            isRecording
              ? 'ring-2 ring-red-500/75 shadow-[0_0_60px_rgba(239,68,68,0.28),0_24px_80px_rgba(0,0,0,0.8)]'
              : 'ring-1 ring-white/12 shadow-[0_18px_70px_rgba(0,0,0,0.85)]'
          }`}
          style={{
            width: 'min(100cqw, calc(100cqh * 9 / 16))',
            height: 'min(100cqh, calc(100cqw * 16 / 9))',
          }}
        >
          <canvas
            ref={canvasRef}
            width={canvasWidth}
            height={canvasHeight}
            onClick={() => {
              if (!isRecording) onTogglePlay();
            }}
            className="block w-full h-full cursor-pointer select-none"
          />

          {/* Recording corner indicator overlay (DOM-only, NOT painted onto exported canvas) */}
          {isRecording ? (
            <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full bg-black/75 border border-red-500/50 text-[9.5px] sm:text-[10px] font-mono font-semibold text-red-300 backdrop-blur">
              <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-red-500 animate-pulse" />
              AUTO-RECORDING
            </div>
          ) : null}
        </div>
      </div>

      {/* Floating Bottom Playback Controls */}
      <div className="pointer-events-none absolute bottom-2.5 md:bottom-5 inset-x-0 flex justify-center px-3 z-10">
        <PlaybackBar
          isPlaying={isPlaying}
          isRecording={isRecording}
          seed={seed}
          onTogglePlay={onTogglePlay}
          onReset={onReset}
          onRandomizeSeed={onRandomizeSeed}
        />
      </div>
    </main>
  );
}
