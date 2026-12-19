import {
  Crown,
  Hash,
  Music,
  Palette,
  Radio,
  Sliders,
  Sparkles,
  Swords,
  Trash2,
  Type,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  BACKGROUND_SWATCHES,
  HOOK_TEXT_PRESETS,
  PRESETS,
  type AudioMode,
  type BallSkinConfig,
  type BladePalette,
  type CenterCounterMode,
  type ColorTheme,
  type FilterTriggerMode,
  type LoadedMusicTrack,
  type PresetId,
  type ScaleType,
  type SimulationConfig,
  type SimulationMode,
} from '../types/simulation';
import type { ProFeatureReason } from '../utils/pro';
import { BallSkinsPanel } from './BallSkinsPanel';
import { CollapsibleSection } from './CollapsibleSection';
import { SliderControl } from './SliderControl';
import { ToggleControl } from './ToggleControl';

type MobileTabId = 'simulation' | 'balls' | 'audio' | 'text';

interface SidebarProps {
  config: SimulationConfig;
  activePreset: PresetId | null;
  disabled?: boolean;
  isPro: boolean;
  loadedMusic: LoadedMusicTrack | null;
  isDecodingAudio: boolean;
  audioError: string | null;
  onRequirePro: (reason: ProFeatureReason) => void;
  onUpdateConfig: <K extends keyof SimulationConfig>(
    key: K,
    value: SimulationConfig[K]
  ) => void;
  onUpdateBall: (index: number, patch: Partial<BallSkinConfig>) => void;
  onApplyPreset: (presetId: PresetId) => void;
  onUploadAudio: (file: File) => void;
  onClearAudio: () => void;
}

const COLOR_THEMES: { id: ColorTheme; label: string; gradient: string }[] = [
  {
    id: 'rainbow',
    label: 'Rainbow',
    gradient: 'linear-gradient(90deg, #38bdf8, #a855f7, #ec4899, #f59e0b, #22c55e)',
  },
  {
    id: 'cyberpunk',
    label: 'Cyberpunk',
    gradient: 'linear-gradient(90deg, #00f5ff, #3b82f6, #a855f7, #ec4899)',
  },
  {
    id: 'sunset',
    label: 'Sunset',
    gradient: 'linear-gradient(90deg, #fde047, #fb923c, #f43f5e, #c026d3)',
  },
  {
    id: 'monochrome',
    label: 'Monochrome',
    gradient: 'linear-gradient(90deg, #ffffff, #d4d4d8, #71717a)',
  },
];

const SCALE_OPTIONS: { id: ScaleType; label: string; hint: string }[] = [
  { id: 'c-major-pentatonic', label: 'C Major Pentatonic', hint: 'Bright & viral' },
  { id: 'minor-pentatonic', label: 'Minor Pentatonic', hint: 'Moody & hypnotic' },
  { id: 'lofi-chill', label: 'Lo-Fi Chill', hint: 'Warm Rhodes chords' },
  { id: 'cyberpunk-synth', label: 'Cyberpunk Synth', hint: 'Resonant neon pluck' },
];

const BALL_COUNT_OPTIONS = [1, 2, 3, 4] as const;
const CUSTOM_COUNTDOWN_CHIPS = [50, 100, 500, 5000] as const;

const MOBILE_TABS: { id: MobileTabId; label: string }[] = [
  { id: 'simulation', label: 'Simulation' },
  { id: 'balls', label: 'Balls' },
  { id: 'audio', label: 'Audio' },
  { id: 'text', label: 'Text' },
];

function formatDuration(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatOffset(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = (safe % 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${secs}`;
}

export function Sidebar({
  config,
  activePreset,
  disabled = false,
  isPro,
  loadedMusic,
  isDecodingAudio,
  audioError,
  onRequirePro,
  onUpdateConfig,
  onUpdateBall,
  onApplyPreset,
  onUploadAudio,
  onClearAudio,
}: SidebarProps) {
  const [mobileTab, setMobileTab] = useState<MobileTabId>('simulation');
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleAudioUploadClick = () => {
    if (!isPro) {
      onRequirePro('custom-music');
      return;
    }
    audioFileInputRef.current?.click();
  };

  const handleAudioFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!isPro) {
      onRequirePro('custom-music');
      event.target.value = '';
      return;
    }
    const file = event.target.files?.[0];
    if (file) {
      onUploadAudio(file);
    }
    event.target.value = '';
  };

  const handleToggleWatermark = (nextChecked: boolean) => {
    if (!isPro && !nextChecked) {
      onRequirePro('watermark');
      return;
    }
    onUpdateConfig('showWatermark', nextChecked);
  };

  const handleToggleOutroCta = (nextChecked: boolean) => {
    if (!isPro && !nextChecked) {
      onRequirePro('watermark');
      return;
    }
    onUpdateConfig('showOutroCta', nextChecked);
  };

  const maxOffset = loadedMusic
    ? Math.max(0.5, Math.floor((loadedMusic.duration - 0.5) * 2) / 2)
    : 0;

  return (
    <aside className="order-2 md:order-1 w-full md:w-[360px] flex-1 md:flex-none md:shrink-0 min-h-0 bg-[#18181b] md:border-r border-zinc-800/90 flex flex-col md:h-full overflow-hidden">
      {/* Mobile Bottom-Drawer Tab Bar (< 768px only) */}
      <nav
        aria-label="Studio controls"
        className="md:hidden shrink-0 grid grid-cols-4 bg-[#121216] border-b border-zinc-800/90 px-2 pt-1.5 pb-1.5 gap-1"
      >
        {MOBILE_TABS.map((tab) => {
          const active = mobileTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobileTab(tab.id)}
              className={`flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                active
                  ? 'bg-violet-600 text-white shadow-[0_0_12px_rgba(139,92,246,0.35)]'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/70'
              }`}
            >
              {tab.id === 'simulation' ? (
                <Sliders className="w-3 h-3 shrink-0" />
              ) : tab.id === 'balls' ? (
                <Swords className="w-3 h-3 shrink-0" />
              ) : tab.id === 'audio' ? (
                <Music className="w-3 h-3 shrink-0" />
              ) : (
                <Type className="w-3 h-3 shrink-0" />
              )}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Quick Presets Strip (shown always on desktop, and under Simulation tab on mobile) */}
      <div
        className={`p-3.5 md:p-4 border-b border-zinc-800/80 bg-[#141418] shrink-0 ${
          mobileTab === 'simulation' ? 'block' : 'hidden md:block'
        }`}
      >
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Quick Presets
            </span>
          </div>
          {disabled ? (
            <span className="text-[10px] font-mono text-red-400">Locked while REC</span>
          ) : null}
        </div>

        <div className={`grid grid-cols-2 gap-1.5 ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
          {PRESETS.map((preset) => {
            const isActive = activePreset === preset.id;
            const isRoyale = preset.id === 'blade-royale-90';
            const isFeaturedRace = preset.id === 'blade-race-80';
            const isBladeSolo = preset.id === 'blade-strings';
            const isFullWidth = isRoyale || isFeaturedRace || isBladeSolo;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset.id)}
                title={preset.tagline}
                className={`relative overflow-hidden rounded-lg px-2.5 py-2 text-left border transition-all cursor-pointer ${
                  isFullWidth ? 'col-span-2' : ''
                } ${
                  isActive
                    ? 'bg-zinc-800/90 border-violet-500/70 shadow-[0_0_16px_rgba(139,92,246,0.22)]'
                    : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700 hover:bg-zinc-800/60'
                }`}
              >
                <div
                  className={`h-1 w-full rounded-full bg-gradient-to-r ${preset.accent} mb-1.5 opacity-90`}
                />
                <div className="flex items-center justify-between gap-1.5">
                  <div className="text-[11px] font-semibold tracking-tight text-zinc-100 leading-tight whitespace-nowrap truncate">
                    {isRoyale
                      ? '👑 3-Blade Battle Royale (90 Strings)'
                      : isFeaturedRace
                        ? '⚔️ Cyan vs. Red Race (60 Strings)'
                        : isBladeSolo
                          ? '⚔️ Blade vs. Strings (48 Strings)'
                          : preset.name}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {isRoyale ? (
                      <span className="text-[8.5px] font-bold uppercase px-1 py-px rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/35">
                        NEW
                      </span>
                    ) : null}
                    {preset.proRequired && !isPro ? (
                      <span className="text-[8.5px] font-bold uppercase px-1 py-px rounded bg-amber-500/20 text-amber-200 border border-amber-400/40">
                        PRO
                      </span>
                    ) : null}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Sections */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden studio-scroll">
        {/* 1. Simulation Section */}
        <div className={mobileTab === 'simulation' ? 'block' : 'hidden md:block'}>
          <CollapsibleSection
            title="Simulation"
            icon={<Sliders className="w-3.5 h-3.5" />}
            badge={
              config.simulationMode === 'blade-strings'
                ? `${config.bladeTiers * config.stringsPerTier} strings`
                : `${config.ringCount} rings`
            }
            defaultOpen
          >
            <div className={`space-y-3.5 ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
              {/* 3-Option Simulation Mode Switcher */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 font-medium">Simulation Mode</span>
                  <span className="font-mono text-[10.5px] text-cyan-300/90">
                    {config.simulationMode === 'blade-strings'
                      ? config.bladeCount === 3
                        ? 'Battle Royale'
                        : config.bladeCount === 2
                          ? 'Dual Race'
                          : 'ASMR Sword'
                      : config.simulationMode === 'hyper-rings'
                        ? 'Shredder'
                        : 'Classic'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
                  {(
                    [
                      { id: 'classic', label: 'Classic' },
                      { id: 'hyper-rings', label: 'Hyper-Rings' },
                      { id: 'blade-strings', label: 'Blade vs. Strings' },
                    ] as { id: SimulationMode; label: string }[]
                  ).map((mode) => {
                    const active = config.simulationMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => onUpdateConfig('simulationMode', mode.id)}
                        className={`py-1.5 px-1 rounded-md text-[10px] font-semibold transition-all cursor-pointer whitespace-nowrap truncate ${
                          active
                            ? 'bg-gradient-to-r from-violet-600 to-cyan-600 text-white shadow-sm'
                            : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/80'
                        }`}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {config.simulationMode === 'blade-strings' ? (
                <>
                  {/* Blade Count Selector: 1 Blade (Free) vs 2 Blades Race (PRO) vs 3 Blades Royale (PRO) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300 font-medium">Blade Count</span>
                      <span className="font-mono text-[10.5px] text-zinc-400">
                        {config.bladeCount === 3
                          ? 'Gold vs. Purple vs. Green'
                          : config.bladeCount === 2
                            ? 'Cyan vs. Red'
                            : '1 Blade (Solo)'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
                      <button
                        type="button"
                        onClick={() => onUpdateConfig('bladeCount', 1)}
                        className={`py-1.5 px-2 rounded-md text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                          config.bladeCount === 1
                            ? 'bg-gradient-to-r from-violet-600 to-cyan-600 text-white shadow-sm'
                            : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/80'
                        }`}
                      >
                        1 Blade
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateConfig('bladeCount', 2)}
                        className={`inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[10.5px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                          config.bladeCount === 2
                            ? 'bg-gradient-to-r from-cyan-600 via-violet-600 to-rose-600 text-white shadow-sm'
                            : 'text-zinc-300 hover:text-white hover:bg-zinc-800/80'
                        }`}
                      >
                        <span>2 Blades — Race ⚔️</span>
                        {!isPro ? (
                          <span className="text-[8px] font-bold uppercase px-1 py-px rounded bg-amber-500/20 text-amber-200 border border-amber-400/40">
                            PRO
                          </span>
                        ) : null}
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateConfig('bladeCount', 3)}
                        className={`col-span-2 inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-[10.5px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                          config.bladeCount === 3
                            ? 'bg-gradient-to-r from-amber-500 via-purple-600 to-emerald-500 text-white shadow-sm'
                            : 'text-zinc-300 hover:text-white hover:bg-zinc-800/80'
                        }`}
                      >
                        <span>3 Blades — Battle Royale 👑</span>
                        {!isPro ? (
                          <span className="text-[8px] font-bold uppercase px-1 py-px rounded bg-amber-500/20 text-amber-200 border border-amber-400/40">
                            PRO
                          </span>
                        ) : null}
                      </button>
                    </div>
                  </div>

                  {/* Tier Color Order (Neon Classic vs Inferno Race vs Cyber Frost) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300 font-medium">Tier Palette</span>
                      <span className="font-mono text-[10.5px] text-zinc-400">
                        {config.bladePalette === 'cyber-frost'
                          ? 'Violet → Blue → Cyan'
                          : config.bladePalette === 'inferno-race'
                            ? 'Red → Gold → Cyan'
                            : 'Green → Cyan → Pink'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
                      {(
                        [
                          { id: 'neon-classic', label: 'Neon' },
                          { id: 'inferno-race', label: 'Inferno' },
                          { id: 'cyber-frost', label: 'Cyber Frost' },
                        ] as { id: BladePalette; label: string }[]
                      ).map((pal) => {
                        const active = config.bladePalette === pal.id;
                        return (
                          <button
                            key={pal.id}
                            type="button"
                            onClick={() => onUpdateConfig('bladePalette', pal.id)}
                            className={`py-1.5 px-1 rounded-md text-[10px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-zinc-700 text-white shadow-sm'
                                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/80'
                            }`}
                          >
                            {pal.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <SliderControl
                    label="Color Tiers"
                    value={config.bladeTiers}
                    min={1}
                    max={10}
                    step={1}
                    displayValue={`${config.bladeTiers} tiers (${config.bladeTiers * config.stringsPerTier})`}
                    proBadge={!isPro ? '4–10 PRO' : undefined}
                    onProBadgeClick={() => onRequirePro('blade-tiers-cap')}
                    onChange={(v) => onUpdateConfig('bladeTiers', v)}
                  />

                  <SliderControl
                    label="Strings / Tier"
                    value={config.stringsPerTier}
                    min={4}
                    max={12}
                    step={1}
                    displayValue={`${config.stringsPerTier} / tier`}
                    proBadge={!isPro ? '9–12 PRO' : undefined}
                    onProBadgeClick={() => onRequirePro('blade-tiers-cap')}
                    onChange={(v) => onUpdateConfig('stringsPerTier', v)}
                  />

                  <SliderControl
                    label="Gravity"
                    value={config.gravity}
                    min={500}
                    max={2200}
                    step={25}
                    displayValue={`${config.gravity}`}
                    onChange={(v) => onUpdateConfig('gravity', v)}
                  />

                  <SliderControl
                    label="Trampoline Bounce"
                    value={config.bounciness}
                    min={0.84}
                    max={1.16}
                    step={0.01}
                    displayValue={`${Math.round(config.bounciness * 100)}%`}
                    onChange={(v) => onUpdateConfig('bounciness', v)}
                  />

                  <div className="pt-1 border-t border-zinc-800/70">
                    <SliderControl
                      label="Outro Duration"
                      value={config.outroDuration}
                      min={1.5}
                      max={10.0}
                      step={0.5}
                      displayValue={`${config.outroDuration.toFixed(1)}s`}
                      onChange={(v) => onUpdateConfig('outroDuration', v)}
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300 font-medium">Ball Count</span>
                      <span className="font-mono text-[11px] text-zinc-400">
                        {config.ballCount > 1 ? `${config.ballCount} Balls (Race)` : '1 Ball (Solo)'}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
                      {BALL_COUNT_OPTIONS.map((count) => {
                        const selected = config.ballCount === count;
                        return (
                          <button
                            key={count}
                            type="button"
                            onClick={() => onUpdateConfig('ballCount', count)}
                            className={`py-1.5 rounded-md text-xs font-semibold font-mono transition-all cursor-pointer ${
                              selected
                                ? 'bg-gradient-to-r from-violet-600 to-cyan-600 text-white shadow-sm'
                                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/80'
                            }`}
                          >
                            {count}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {config.ballCount > 1 ? (
                    <ToggleControl
                      label="Ball-to-Ball Collisions"
                      description="Balls bounce off each other mid-race"
                      checked={config.ballCollisions}
                      onChange={(v) => onUpdateConfig('ballCollisions', v)}
                    />
                  ) : null}

                  <SliderControl
                    label="Ring Count"
                    value={config.ringCount}
                    min={config.simulationMode === 'hyper-rings' ? 50 : 3}
                    max={config.simulationMode === 'hyper-rings' ? 500 : 30}
                    step={config.simulationMode === 'hyper-rings' ? 10 : 1}
                    displayValue={`${config.ringCount}`}
                    proBadge={
                      config.simulationMode === 'hyper-rings' && !isPro ? '151–500 PRO' : undefined
                    }
                    onProBadgeClick={() => onRequirePro('hyper-rings-cap')}
                    onChange={(v) => onUpdateConfig('ringCount', v)}
                  />

                  <SliderControl
                    label="Rotation Speed"
                    value={config.rotationSpeed}
                    min={0.2}
                    max={3.0}
                    step={0.05}
                    displayValue={`${config.rotationSpeed.toFixed(2)}×`}
                    onChange={(v) => onUpdateConfig('rotationSpeed', v)}
                  />

                  <SliderControl
                    label="Gap Size"
                    value={config.gapSize}
                    min={25}
                    max={105}
                    step={1}
                    displayValue={`${config.gapSize}°`}
                    onChange={(v) => onUpdateConfig('gapSize', v)}
                  />

                  <SliderControl
                    label="Gravity"
                    value={config.gravity}
                    min={200}
                    max={2500}
                    step={25}
                    displayValue={`${config.gravity}`}
                    onChange={(v) => onUpdateConfig('gravity', v)}
                  />

                  <SliderControl
                    label="Bounciness"
                    value={config.bounciness}
                    min={0.75}
                    max={1.08}
                    step={0.01}
                    displayValue={`${Math.round(config.bounciness * 100)}%`}
                    onChange={(v) => onUpdateConfig('bounciness', v)}
                  />

                  <SliderControl
                    label="Ball Size"
                    value={config.ballSize}
                    min={12}
                    max={44}
                    step={1}
                    displayValue={`${config.ballSize}px`}
                    onChange={(v) => onUpdateConfig('ballSize', v)}
                  />

                  <div className="pt-1 border-t border-zinc-800/80 space-y-3">
                    <ToggleControl
                      label="Grow on Bounce"
                      description="Ball expands slightly with every solid hit"
                      checked={config.growOnBounce}
                      onChange={(v) => onUpdateConfig('growOnBounce', v)}
                    />

                    {config.growOnBounce ? (
                      <SliderControl
                        label="Growth per Bounce"
                        value={config.growthPerBounce}
                        min={0.1}
                        max={2.5}
                        step={0.05}
                        displayValue={`+${config.growthPerBounce.toFixed(2)}px`}
                        onChange={(v) => onUpdateConfig('growthPerBounce', v)}
                      />
                    ) : null}

                    <ToggleControl
                      label="Speed Up on Bounce"
                      description="Builds tension & velocity on each impact"
                      checked={config.speedUpOnBounce}
                      onChange={(v) => onUpdateConfig('speedUpOnBounce', v)}
                    />

                    <div className="pt-1 border-t border-zinc-800/70">
                      <SliderControl
                        label="Outro Duration"
                        value={config.outroDuration}
                        min={1.5}
                        max={10.0}
                        step={0.5}
                        displayValue={`${config.outroDuration.toFixed(1)}s`}
                        onChange={(v) => onUpdateConfig('outroDuration', v)}
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          </CollapsibleSection>
        </div>

        {/* 2. Balls & Skins + 3. Visuals Sections */}
        <div className={mobileTab === 'balls' ? 'block' : 'hidden md:block'}>
          {config.simulationMode !== 'blade-strings' ? (
            <CollapsibleSection
              title="Balls & Skins"
              icon={<Swords className="w-3.5 h-3.5" />}
              badge={config.ballCount > 1 ? `${config.ballCount} racers` : 'Custom skin'}
              defaultOpen
            >
              <BallSkinsPanel
                ballCount={config.ballCount}
                balls={config.balls}
                disabled={disabled}
                isPro={isPro}
                onRequirePro={onRequirePro}
                onUpdateBall={onUpdateBall}
              />
            </CollapsibleSection>
          ) : null}

          <CollapsibleSection
            title="Visuals"
            icon={<Palette className="w-3.5 h-3.5" />}
            defaultOpen
          >
            <div className="space-y-3.5">
              <div className="space-y-2">
                <div className="text-xs font-medium text-zinc-300">Color Theme</div>
                <div className="grid grid-cols-2 gap-2">
                  {COLOR_THEMES.map((theme) => {
                    const selected = config.colorTheme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => onUpdateConfig('colorTheme', theme.id)}
                        className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                          selected
                            ? 'bg-zinc-800 border-violet-500/70 shadow-[0_0_12px_rgba(139,92,246,0.2)]'
                            : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        <div
                          className="h-2 w-full rounded-full mb-1.5"
                          style={{ background: theme.gradient }}
                        />
                        <span className="text-[11px] font-medium text-zinc-200">
                          {theme.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <SliderControl
                label="Ball Glow"
                value={config.ballGlow}
                min={0}
                max={100}
                step={1}
                displayValue={`${config.ballGlow}%`}
                onChange={(v) => onUpdateConfig('ballGlow', v)}
              />

              <SliderControl
                label="Trail Length"
                value={config.trailLength}
                min={0}
                max={60}
                step={1}
                displayValue={`${config.trailLength}`}
                onChange={(v) => onUpdateConfig('trailLength', v)}
              />

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 font-medium">Background</span>
                  <span className="font-mono text-[11px] text-zinc-500 uppercase">
                    {config.backgroundColor}
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {BACKGROUND_SWATCHES.map((swatch) => {
                    const active =
                      config.backgroundColor.toLowerCase() === swatch.value.toLowerCase();
                    return (
                      <button
                        key={swatch.value}
                        type="button"
                        title={swatch.label}
                        onClick={() => onUpdateConfig('backgroundColor', swatch.value)}
                        className={`w-7 h-7 rounded-md border transition-transform cursor-pointer ${
                          active
                            ? 'border-violet-400 scale-105 ring-2 ring-violet-500/35'
                            : 'border-zinc-700 hover:border-zinc-500'
                        }`}
                        style={{ backgroundColor: swatch.value }}
                      />
                    );
                  })}
                  <label
                    title="Custom background color"
                    className="ml-auto flex items-center gap-1.5 px-2 py-1 rounded-md bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-[11px] text-zinc-300 cursor-pointer"
                  >
                    <input
                      type="color"
                      value={config.backgroundColor}
                      onChange={(e) => onUpdateConfig('backgroundColor', e.target.value)}
                      className="w-4 h-4 bg-transparent border-0 cursor-pointer p-0"
                    />
                    Custom
                  </label>
                </div>
              </div>

              <ToggleControl
                label="Background Studio Grid"
                description="Subtle reference grid lines on canvas"
                checked={config.showGrid}
                onChange={(v) => onUpdateConfig('showGrid', v)}
              />
            </div>
          </CollapsibleSection>
        </div>

        {/* 4. Audio Section (Procedural Synth vs Custom Music Reactive Low-Pass) */}
        <div className={mobileTab === 'audio' ? 'block' : 'hidden md:block'}>
          <CollapsibleSection
            title="Audio"
            icon={
              config.muted ? (
                <VolumeX className="w-3.5 h-3.5 text-zinc-500" />
              ) : config.audioMode === 'music' ? (
                <Music className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )
            }
            badge={config.audioMode === 'music' ? 'Reactive' : 'Synth'}
            defaultOpen
          >
            <div className="space-y-3.5">
              {/* Audio Mode Toggle */}
              <div className={`space-y-1.5 ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
                <div className="text-xs font-medium text-zinc-300">Audio Mode</div>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
                  {(
                    [
                      { id: 'synth', label: 'Procedural Synth' },
                      { id: 'music', label: 'Custom Music' },
                    ] as { id: AudioMode; label: string }[]
                  ).map((tab) => {
                    const active = config.audioMode === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => onUpdateConfig('audioMode', tab.id)}
                        className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-gradient-to-r from-violet-600 to-cyan-600 text-white shadow-sm'
                            : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/80'
                        }`}
                      >
                        <span>{tab.label}</span>
                        {tab.id === 'music' && !isPro ? (
                          <span className="text-[8.5px] font-bold uppercase px-1 py-px rounded bg-amber-500/20 text-amber-200 border border-amber-400/40">
                            PRO
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              {config.audioMode === 'synth' ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="audio-scale-select"
                    className="block text-xs font-medium text-zinc-300"
                  >
                    Musical Scale
                  </label>
                  <select
                    id="audio-scale-select"
                    value={config.scale}
                    onChange={(e) => onUpdateConfig('scale', e.target.value as ScaleType)}
                    className="w-full rounded-lg bg-zinc-900 border border-zinc-700/80 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-violet-500 transition-colors cursor-pointer"
                  >
                    {SCALE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id} className="bg-zinc-900 text-zinc-100">
                        {opt.label} — {opt.hint}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div
                  className={`space-y-3 rounded-xl bg-zinc-900/65 border border-zinc-800/90 p-3 ${
                    disabled ? 'opacity-50 pointer-events-none' : ''
                  }`}
                >
                  <input
                    ref={audioFileInputRef}
                    type="file"
                    accept="audio/*,.mp3,.wav,.ogg,.m4a"
                    onChange={handleAudioFileChange}
                    className="hidden"
                  />

                  {loadedMusic ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-zinc-950 border border-violet-500/35">
                        <div className="w-7 h-7 rounded-md bg-violet-500/15 border border-violet-500/30 flex items-center justify-center shrink-0">
                          <Radio className="w-3.5 h-3.5 text-violet-300" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div
                            className="text-[11.5px] font-semibold text-zinc-100 truncate"
                            title={loadedMusic.name}
                          >
                            {loadedMusic.name}
                          </div>
                          <div className="text-[10px] font-mono text-zinc-400">
                            Duration: {formatDuration(loadedMusic.duration)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={onClearAudio}
                          title="Remove track"
                          className="p-1.5 rounded-md text-zinc-500 hover:text-red-400 hover:bg-zinc-900 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={handleAudioUploadClick}
                        className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[11px] font-medium bg-zinc-800/90 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition-colors cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                        <span>Replace Audio Track</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleAudioUploadClick}
                      disabled={isDecodingAudio}
                      className="w-full flex flex-col items-center justify-center gap-1.5 py-4 px-3 rounded-lg border border-dashed border-zinc-700 hover:border-violet-500/70 bg-zinc-950/70 hover:bg-zinc-900/70 transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        {isPro ? (
                          <Upload className="w-4 h-4 text-violet-400" />
                        ) : (
                          <Crown className="w-4 h-4 text-amber-300" />
                        )}
                        {!isPro ? (
                          <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/35">
                            PRO
                          </span>
                        ) : null}
                      </div>
                      <span className="text-xs font-semibold text-zinc-200">
                        {isDecodingAudio ? 'Decoding audio...' : 'Upload Music Track'}
                      </span>
                      <span className="text-[10px] text-zinc-500">
                        MP3, WAV, OGG, or M4A &bull; 100% local
                      </span>
                    </button>
                  )}

                  {audioError ? (
                    <div className="text-[11px] text-red-400 bg-red-500/10 border border-red-500/25 rounded-md px-2.5 py-1.5">
                      {audioError}
                    </div>
                  ) : null}

                  {loadedMusic ? (
                    <SliderControl
                      label="Start Offset (Drop / Chorus)"
                      value={Math.min(config.musicStartOffset, maxOffset)}
                      min={0}
                      max={maxOffset}
                      step={0.5}
                      displayValue={formatOffset(Math.min(config.musicStartOffset, maxOffset))}
                      onChange={(v) => onUpdateConfig('musicStartOffset', v)}
                    />
                  ) : null}

                  <div className="pt-2 border-t border-zinc-800/80 space-y-3">
                    <ToggleControl
                      label="Muffle Filter Effect"
                      description="Underwater low-pass that clears on impact"
                      checked={config.muffleFilterEnabled}
                      onChange={(v) => onUpdateConfig('muffleFilterEnabled', v)}
                    />

                    {config.muffleFilterEnabled ? (
                      <>
                        <SliderControl
                          label="Base Muffled Freq"
                          value={config.baseMuffleFreq}
                          min={150}
                          max={1000}
                          step={10}
                          displayValue={`${config.baseMuffleFreq} Hz`}
                          onChange={(v) => onUpdateConfig('baseMuffleFreq', v)}
                        />

                        <SliderControl
                          label="Clarity Burst Duration"
                          value={config.clarityBurstDuration}
                          min={0.15}
                          max={2.0}
                          step={0.05}
                          displayValue={`${config.clarityBurstDuration.toFixed(2)}s`}
                          onChange={(v) => onUpdateConfig('clarityBurstDuration', v)}
                        />

                        <div className="space-y-1.5">
                          <div className="text-[11px] font-medium text-zinc-400">Trigger Mode</div>
                          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
                            {(
                              [
                                { id: 'shatter', label: 'On Ring Shatter' },
                                { id: 'bounce', label: 'On Every Bounce' },
                              ] as { id: FilterTriggerMode; label: string }[]
                            ).map((mode) => {
                              const active = config.filterTriggerMode === mode.id;
                              return (
                                <button
                                  key={mode.id}
                                  type="button"
                                  onClick={() => onUpdateConfig('filterTriggerMode', mode.id)}
                                  className={`py-1.5 px-1.5 rounded-md text-[10.5px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                                    active
                                      ? 'bg-violet-600 text-white shadow-sm'
                                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                                  }`}
                                >
                                  {mode.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    ) : null}

                    <ToggleControl
                      label="Keep Subtle Bounce/Shatter SFX"
                      description="Layers soft low-frequency thuds over the music"
                      checked={config.keepMusicSfx}
                      onChange={(v) => onUpdateConfig('keepMusicSfx', v)}
                    />
                  </div>
                </div>
              )}

              <SliderControl
                label="Master Volume"
                value={Math.round(config.volume * 100)}
                min={0}
                max={100}
                step={1}
                displayValue={`${Math.round(config.volume * 100)}%`}
                disabled={config.muted}
                onChange={(v) => onUpdateConfig('volume', v / 100)}
              />

              <ToggleControl
                label="Mute Audio"
                description="Silences playback and exported video audio"
                checked={config.muted}
                onChange={(v) => onUpdateConfig('muted', v)}
              />
            </div>
          </CollapsibleSection>
        </div>

        {/* 5. Text Overlay & Center Counter Section */}
        <div className={mobileTab === 'text' ? 'block' : 'hidden md:block'}>
          <CollapsibleSection
            title="Text Overlay"
            icon={<Type className="w-3.5 h-3.5" />}
            defaultOpen
          >
            <div className="space-y-3.5">
              <ToggleControl
                label="Top Hook Text"
                description="Rendered directly onto the exported 9:16 video"
                checked={config.showHookText}
                onChange={(v) => onUpdateConfig('showHookText', v)}
              />

              {config.showHookText ? (
                <>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="hook-text-input"
                        className="block text-xs font-medium text-zinc-300"
                      >
                        Hook Caption
                      </label>
                      <span className="text-[10px] font-mono text-violet-300/90 bg-violet-500/10 border border-violet-500/25 px-1.5 py-0.5 rounded">
                        {'{rings}'} &rarr; {config.ringCount}
                      </span>
                    </div>
                    <input
                      id="hook-text-input"
                      type="text"
                      maxLength={80}
                      value={config.hookText}
                      onChange={(e) => onUpdateConfig('hookText', e.target.value)}
                      placeholder="Will it destroy {rings} rings?"
                      className="w-full rounded-lg bg-zinc-900 border border-zinc-700/80 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 transition-colors"
                    />

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {HOOK_TEXT_PRESETS.map((chip) => {
                        const active = config.hookText === chip;
                        return (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => onUpdateConfig('hookText', chip)}
                            className={`px-2 py-1 rounded-md text-[10.5px] font-medium border transition-all cursor-pointer ${
                              active
                                ? 'bg-violet-600/25 border-violet-400/70 text-violet-100'
                                : 'bg-zinc-900/90 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                            }`}
                          >
                            {chip}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <SliderControl
                    label="Hook Font Size"
                    value={config.hookFontSize}
                    min={36}
                    max={96}
                    step={2}
                    displayValue={`${config.hookFontSize}px`}
                    onChange={(v) => onUpdateConfig('hookFontSize', v)}
                  />
                </>
              ) : null}

              {/* Giant Center Countdown Counter */}
              <div className="pt-2.5 border-t border-zinc-800/80 space-y-3">
                <ToggleControl
                  label="Show Center Counter"
                  description="Giant semi-transparent countdown behind rings"
                  checked={config.showCenterCounter}
                  onChange={(v) => onUpdateConfig('showCenterCounter', v)}
                />

                {config.showCenterCounter ? (
                  <div className="space-y-2.5 rounded-xl bg-zinc-900/65 border border-zinc-800/90 p-2.5">
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
                      {(
                        [
                          { id: 'remaining-rings', label: 'Remaining Rings' },
                          { id: 'custom-countdown', label: 'Custom Countdown' },
                        ] as { id: CenterCounterMode; label: string }[]
                      ).map((mode) => {
                        const active = config.centerCounterMode === mode.id;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() => onUpdateConfig('centerCounterMode', mode.id)}
                            className={`py-1.5 px-1.5 rounded-md text-[10.5px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-violet-600 text-white shadow-sm'
                                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                            }`}
                          >
                            {mode.label}
                          </button>
                        );
                      })}
                    </div>

                    {config.centerCounterMode === 'custom-countdown' ? (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor="custom-countdown-input"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 shrink-0"
                          >
                            <Hash className="w-3 h-3 text-violet-400" />
                            Start From
                          </label>
                          <input
                            id="custom-countdown-input"
                            type="number"
                            min={5}
                            max={99999}
                            value={config.customCountdownStart}
                            onChange={(e) => {
                              const parsed = parseInt(e.target.value, 10);
                              if (!Number.isNaN(parsed)) {
                                onUpdateConfig(
                                  'customCountdownStart',
                                  Math.max(1, Math.min(99999, parsed))
                                );
                              }
                            }}
                            className="w-24 ml-auto text-right font-mono rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                          />
                        </div>

                        <div className="grid grid-cols-4 gap-1">
                          {CUSTOM_COUNTDOWN_CHIPS.map((num) => {
                            const active = config.customCountdownStart === num;
                            return (
                              <button
                                key={num}
                                type="button"
                                onClick={() => onUpdateConfig('customCountdownStart', num)}
                                className={`py-1 rounded-md text-[10.5px] font-mono border transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-violet-600/25 border-violet-400/70 text-violet-100'
                                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                                }`}
                              >
                                {num}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {/* Bottom Watermark & Outro CTA (Forced ON for Free users; Pro to remove) */}
              <div className="pt-2 border-t border-zinc-800/80 space-y-2.5">
                {!isPro ? (
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                      <Crown className="w-3 h-3" />
                      Pro to remove branding
                    </span>
                    <button
                      type="button"
                      onClick={() => onRequirePro('watermark')}
                      className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-400/35 transition-colors cursor-pointer"
                    >
                      PRO
                    </button>
                  </div>
                ) : null}
                <ToggleControl
                  label="Show Outro CTA"
                  description={
                    isPro
                      ? 'Displays "simureel.vercel.app" banner on escape'
                      : 'Always ON in Free plan — upgrade to remove'
                  }
                  checked={isPro ? config.showOutroCta : true}
                  onChange={handleToggleOutroCta}
                />
                <ToggleControl
                  label="Watermark (simureel.vercel.app)"
                  description={
                    isPro
                      ? 'Displays subtle "simureel.vercel.app" URL footer'
                      : 'Always ON in Free plan — upgrade to remove'
                  }
                  checked={isPro ? config.showWatermark : true}
                  onChange={handleToggleWatermark}
                />
              </div>
            </div>
          </CollapsibleSection>
        </div>
      </div>
    </aside>
  );
}
