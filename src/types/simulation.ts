export const CANVAS_WIDTH = 1080;
export const CANVAS_HEIGHT = 1920;
export const EXPORT_720P_WIDTH = 720;
export const EXPORT_720P_HEIGHT = 1280;
export const FREE_MAX_HYPER_RINGS = 150;
export const FREE_MAX_BLADE_TIERS = 3;
export const BLADE_STRINGS_PER_TIER = 8;

export type ExportQuality = '720p' | '1080p';

export type ColorTheme = 'rainbow' | 'cyberpunk' | 'sunset' | 'monochrome';

export type ScaleType =
  | 'c-major-pentatonic'
  | 'minor-pentatonic'
  | 'lofi-chill'
  | 'cyberpunk-synth';

export type PresetId =
  | 'classic-viral'
  | 'hypnotic-slow'
  | 'hyper-rings-300'
  | 'hyper-rings-500'
  | 'blade-strings'
  | 'blade-race-80'
  | 'blade-royale-90';

export type SimulationMode = 'classic' | 'hyper-rings' | 'blade-strings';

export type BladePalette = 'neon-classic' | 'inferno-race' | 'cyber-frost';

export type BallSkinType = 'solid' | 'emoji' | 'image';

export type AudioMode = 'synth' | 'music';
export type FilterTriggerMode = 'shatter' | 'bounce';
export type CenterCounterMode = 'remaining-rings' | 'custom-countdown';

export interface LoadedMusicTrack {
  name: string;
  duration: number; // seconds
}

export interface BallSkinConfig {
  id: number;
  name: string;
  color: string;
  skinType: BallSkinType;
  emoji: string;
  imageDataUrl: string | null;
}

export interface SimulationConfig {
  // Simulation Physics
  simulationMode: SimulationMode;
  ringCount: number;
  bladeCount: 1 | 2 | 3; // 1 = Solo (Free), 2 = Dual-Blade Race (Pro), 3 = Battle Royale (Pro)
  bladeTiers: number; // 1 - 10 color tiers in Blade vs. Strings mode
  stringsPerTier: number; // 4 - 12 strings per tier (default 8 solo, 10 race)
  bladePalette: BladePalette;
  rotationSpeed: number;
  gapSize: number; // degrees
  gravity: number; // px/s^2
  bounciness: number; // restitution multiplier
  ballSize: number; // initial radius px
  ballCount: number; // 1 - 4
  ballCollisions: boolean;
  balls: BallSkinConfig[];
  growOnBounce: boolean;
  growthPerBounce: number; // px added per bounce
  speedUpOnBounce: boolean;
  outroDuration: number; // seconds after final ring breaks (1.5 - 10.0)
  seed: number;

  // Visuals
  colorTheme: ColorTheme;
  ballGlow: number; // 0 - 100
  trailLength: number; // 0 - 60
  backgroundColor: string;
  showGrid: boolean;

  // Audio
  audioMode: AudioMode;
  scale: ScaleType;
  volume: number; // 0 - 1
  muted: boolean;
  musicStartOffset: number; // seconds
  muffleFilterEnabled: boolean;
  baseMuffleFreq: number; // Hz (150 - 1000)
  clarityBurstDuration: number; // seconds (0.15 - 1.5)
  filterTriggerMode: FilterTriggerMode;
  keepMusicSfx: boolean;

  // Text Overlay & Center Counter
  showHookText: boolean;
  hookText: string;
  hookFontSize: number;
  showWatermark: boolean;
  showOutroCta: boolean;
  showCenterCounter: boolean;
  centerCounterMode: CenterCounterMode;
  customCountdownStart: number;
}

export interface PresetDefinition {
  id: PresetId;
  name: string;
  tagline: string;
  accent: string;
  proRequired?: boolean;
  config: Partial<SimulationConfig>;
}

export const HOOK_TEXT_PRESETS: string[] = [
  'GOLD vs. PURPLE vs. GREEN — Who cuts #{strings}? ⚔️',
  'CYAN vs. RED — Who cuts string #{strings}? ⚔️',
  'Can the blade cut all {strings} strings? ⚔️',
  'Can it shred {rings} rings? 🔊',
  'Will it destroy {rings} rings?',
];

export interface QuickEmojiOption {
  emoji: string;
  label: string;
  defaultColor?: string;
}

export const QUICK_FLAG_EMOJIS: QuickEmojiOption[] = [
  { emoji: '🇹🇷', label: 'Turkey', defaultColor: '#ef4444' },
  { emoji: '🇺🇸', label: 'USA', defaultColor: '#3b82f6' },
  { emoji: '🇧🇷', label: 'Brazil', defaultColor: '#22c55e' },
  { emoji: '🇩🇪', label: 'Germany', defaultColor: '#facc15' },
  { emoji: '🇯🇵', label: 'Japan', defaultColor: '#f43f5e' },
  { emoji: '🇫🇷', label: 'France', defaultColor: '#60a5fa' },
  { emoji: '🇬🇧', label: 'UK', defaultColor: '#818cf8' },
  { emoji: '🇦🇷', label: 'Argentina', defaultColor: '#38bdf8' },
];

export const QUICK_FUN_EMOJIS: QuickEmojiOption[] = [
  { emoji: '🔥', label: 'Fire', defaultColor: '#fb923c' },
  { emoji: '⚡', label: 'Bolt', defaultColor: '#facc15' },
  { emoji: '💀', label: 'Skull', defaultColor: '#e4e4e7' },
  { emoji: '👑', label: 'King', defaultColor: '#fbbf24' },
  { emoji: '⚽', label: 'Ball', defaultColor: '#34d399' },
];

export const DEFAULT_BALL_SKINS: BallSkinConfig[] = [
  {
    id: 0,
    name: 'Cyan',
    color: '#38bdf8',
    skinType: 'solid',
    emoji: '🇹🇷',
    imageDataUrl: null,
  },
  {
    id: 1,
    name: 'Crimson',
    color: '#f43f5e',
    skinType: 'solid',
    emoji: '🇧🇷',
    imageDataUrl: null,
  },
  {
    id: 2,
    name: 'Emerald',
    color: '#34d399',
    skinType: 'solid',
    emoji: '⚡',
    imageDataUrl: null,
  },
  {
    id: 3,
    name: 'Gold',
    color: '#facc15',
    skinType: 'solid',
    emoji: '👑',
    imageDataUrl: null,
  },
];

export const DEFAULT_CONFIG: SimulationConfig = {
  simulationMode: 'blade-strings',
  ringCount: 150,
  bladeCount: 1,
  bladeTiers: FREE_MAX_BLADE_TIERS,
  stringsPerTier: BLADE_STRINGS_PER_TIER,
  bladePalette: 'neon-classic',
  rotationSpeed: 1.0,
  gapSize: 44,
  gravity: 1320,
  bounciness: 1.0,
  ballSize: 20,
  ballCount: 1,
  ballCollisions: true,
  balls: DEFAULT_BALL_SKINS.map((b) => ({ ...b })),
  growOnBounce: false,
  growthPerBounce: 0.7,
  speedUpOnBounce: true,
  outroDuration: 6.0,
  seed: 4207,

  colorTheme: 'rainbow',
  ballGlow: 86,
  trailLength: 24,
  backgroundColor: '#05050a',
  showGrid: true,

  audioMode: 'synth',
  scale: 'c-major-pentatonic',
  volume: 0.75,
  muted: false,
  musicStartOffset: 0,
  muffleFilterEnabled: true,
  baseMuffleFreq: 520,
  clarityBurstDuration: 0.85,
  filterTriggerMode: 'shatter',
  keepMusicSfx: false,

  showHookText: true,
  hookText: 'Can the blade cut all {strings} strings? ⚔️',
  hookFontSize: 64,
  showWatermark: true,
  showOutroCta: true,
  showCenterCounter: true,
  centerCounterMode: 'remaining-rings',
  customCountdownStart: 100,
};

export const PRESETS: PresetDefinition[] = [
  {
    id: 'classic-viral',
    name: 'Classic Viral',
    tagline: 'Balanced rainbow rings & punchy bounces',
    accent: 'from-cyan-400 via-violet-500 to-fuchsia-500',
    config: {
      simulationMode: 'classic',
      ringCount: 12,
      rotationSpeed: 1.0,
      gapSize: 54,
      gravity: 1180,
      bounciness: 1.01,
      ballSize: 22,
      growOnBounce: false,
      growthPerBounce: 0.7,
      speedUpOnBounce: true,
      colorTheme: 'rainbow',
      ballGlow: 75,
      trailLength: 28,
      backgroundColor: '#06060b',
      showGrid: true,
      scale: 'c-major-pentatonic',
      hookText: 'Will it destroy {rings} rings?',
    },
  },
  {
    id: 'hypnotic-slow',
    name: 'Hypnotic Slow',
    tagline: 'Dreamy lo-fi drift with glowing trails',
    accent: 'from-amber-400 via-rose-500 to-purple-500',
    config: {
      simulationMode: 'classic',
      ringCount: 15,
      rotationSpeed: 0.55,
      gapSize: 46,
      gravity: 640,
      bounciness: 0.99,
      ballSize: 20,
      growOnBounce: true,
      growthPerBounce: 0.45,
      speedUpOnBounce: false,
      colorTheme: 'sunset',
      ballGlow: 88,
      trailLength: 46,
      backgroundColor: '#0a060f',
      showGrid: true,
      scale: 'lofi-chill',
      hookText: 'Wait for the end...',
    },
  },
  {
    id: 'hyper-rings-300',
    name: 'Hyper-Rings 300',
    tagline: '300 neon spinning-CD rings shredded in rapid bursts',
    accent: 'from-emerald-400 via-cyan-400 to-fuchsia-500',
    proRequired: true,
    config: {
      simulationMode: 'hyper-rings',
      ringCount: 300,
      rotationSpeed: 1.0,
      gapSize: 46,
      gravity: 1220,
      bounciness: 1.01,
      ballSize: 20,
      growOnBounce: false,
      growthPerBounce: 0.35,
      speedUpOnBounce: true,
      colorTheme: 'rainbow',
      ballGlow: 78,
      trailLength: 30,
      backgroundColor: '#05050a',
      showGrid: true,
      scale: 'c-major-pentatonic',
      showCenterCounter: true,
      centerCounterMode: 'remaining-rings',
      hookText: 'Can it shred {rings} rings? 🔊',
    },
  },
  {
    id: 'hyper-rings-500',
    name: 'Hyper-Rings 500',
    tagline: 'Maximum 500-ring Cyberpunk shredder challenge',
    accent: 'from-cyan-400 via-fuchsia-500 to-rose-500',
    proRequired: true,
    config: {
      simulationMode: 'hyper-rings',
      ringCount: 500,
      rotationSpeed: 1.0,
      gapSize: 45,
      gravity: 1220,
      bounciness: 1.01,
      ballSize: 20,
      growOnBounce: false,
      growthPerBounce: 0.35,
      speedUpOnBounce: true,
      colorTheme: 'cyberpunk',
      ballGlow: 86,
      trailLength: 32,
      backgroundColor: '#040510',
      showGrid: true,
      scale: 'cyberpunk-synth',
      showCenterCounter: true,
      centerCounterMode: 'remaining-rings',
      hookText: 'Can it shred {rings} rings? 🔊',
    },
  },
  {
    id: 'blade-strings',
    name: 'Blade vs. Strings',
    tagline: 'Neon cyber-sword slicing through 6 tiers (48 elastic strings) with ASMR SFX',
    accent: 'from-emerald-400 via-cyan-400 to-pink-500',
    proRequired: true,
    config: {
      simulationMode: 'blade-strings',
      bladeCount: 1,
      bladeTiers: 6,
      stringsPerTier: BLADE_STRINGS_PER_TIER,
      bladePalette: 'neon-classic',
      gravity: 1320,
      bounciness: 1.0,
      outroDuration: 6.0,
      colorTheme: 'rainbow',
      ballGlow: 86,
      trailLength: 24,
      backgroundColor: '#05050a',
      showGrid: true,
      audioMode: 'synth',
      scale: 'c-major-pentatonic',
      showCenterCounter: true,
      centerCounterMode: 'remaining-rings',
      showWatermark: true,
      showOutroCta: true,
      hookText: 'Can the blade cut all {strings} strings? ⚔️',
    },
  },
  {
    id: 'blade-race-80',
    name: 'Cyan vs. Red Race',
    tagline: '2 clashing neon blades racing through 6 Inferno tiers (60 strings) with ASMR SFX',
    accent: 'from-cyan-400 via-amber-400 to-rose-500',
    proRequired: true,
    config: {
      simulationMode: 'blade-strings',
      bladeCount: 2,
      bladeTiers: 6,
      stringsPerTier: 10,
      bladePalette: 'inferno-race',
      gravity: 1480,
      bounciness: 1.0,
      outroDuration: 6.0,
      colorTheme: 'rainbow',
      ballGlow: 86,
      trailLength: 10,
      backgroundColor: '#05050a',
      showGrid: true,
      audioMode: 'synth',
      scale: 'c-major-pentatonic',
      showCenterCounter: true,
      centerCounterMode: 'remaining-rings',
      showWatermark: true,
      showOutroCta: true,
      hookText: 'CYAN vs. RED — Who cuts string #{strings}? ⚔️',
    },
  },
  {
    id: 'blade-royale-90',
    name: '3-Blade Battle Royale',
    tagline: 'GOLD vs. PURPLE vs. GREEN clashing through 9 Cyber Frost tiers (90 strings)',
    accent: 'from-yellow-400 via-purple-500 to-emerald-400',
    proRequired: true,
    config: {
      simulationMode: 'blade-strings',
      bladeCount: 3,
      bladeTiers: 9,
      stringsPerTier: 10,
      bladePalette: 'cyber-frost',
      gravity: 1480,
      bounciness: 1.0,
      outroDuration: 6.0,
      colorTheme: 'rainbow',
      ballGlow: 86,
      trailLength: 9,
      backgroundColor: '#05050a',
      showGrid: true,
      audioMode: 'synth',
      scale: 'c-major-pentatonic',
      showCenterCounter: true,
      centerCounterMode: 'remaining-rings',
      showWatermark: true,
      showOutroCta: true,
      hookText: 'GOLD vs. PURPLE vs. GREEN — Who cuts #{strings}? ⚔️',
    },
  },
];

export const BACKGROUND_SWATCHES = [
  { label: 'Obsidian', value: '#06060b' },
  { label: 'Pure Black', value: '#000000' },
  { label: 'Midnight', value: '#060b18' },
  { label: 'Deep Plum', value: '#0c0614' },
  { label: 'Carbon', value: '#111116' },
];

export function resolveHookText(
  template: string,
  ringCount: number,
  stringCount?: number
): string {
  const effectiveStrings = stringCount ?? ringCount;
  return template
    .replace(/\{strings\}/gi, String(effectiveStrings))
    .replace(/\{rings\}/gi, String(ringCount));
}

export interface BladeTierColor {
  stroke: string;
  glow: string;
  hue: number;
  name: string;
}

const RAINBOW_TIER_PALETTE: BladeTierColor[] = [
  { stroke: '#22ff88', glow: 'rgba(34, 255, 136, 0.85)', hue: 148, name: 'Neon Green' },
  { stroke: '#00e5ff', glow: 'rgba(0, 229, 255, 0.85)', hue: 186, name: 'Electric Cyan' },
  { stroke: '#ff2e97', glow: 'rgba(255, 46, 151, 0.85)', hue: 330, name: 'Hot Pink' },
  { stroke: '#ffe600', glow: 'rgba(255, 230, 0, 0.85)', hue: 54, name: 'Laser Yellow' },
  { stroke: '#ff7b00', glow: 'rgba(255, 123, 0, 0.85)', hue: 29, name: 'Solar Orange' },
  { stroke: '#b24bff', glow: 'rgba(178, 75, 255, 0.85)', hue: 276, name: 'Deep Purple' },
  { stroke: '#ff2a4b', glow: 'rgba(255, 42, 75, 0.85)', hue: 351, name: 'Crimson Red' },
  { stroke: '#ffd166', glow: 'rgba(255, 209, 102, 0.85)', hue: 42, name: 'Pure Gold' },
  { stroke: '#38bdf8', glow: 'rgba(56, 189, 248, 0.85)', hue: 199, name: 'Sky Neon' },
  { stroke: '#f8fafc', glow: 'rgba(248, 250, 252, 0.88)', hue: 210, name: 'Pure White' },
];

const INFERNO_RACE_TIER_PALETTE: BladeTierColor[] = [
  { stroke: '#ff2a55', glow: 'rgba(255, 42, 85, 0.88)', hue: 348, name: 'Crimson Red' },
  { stroke: '#ff7b00', glow: 'rgba(255, 123, 0, 0.88)', hue: 29, name: 'Solar Orange' },
  { stroke: '#ffe600', glow: 'rgba(255, 230, 0, 0.88)', hue: 54, name: 'Laser Gold' },
  { stroke: '#ff2e97', glow: 'rgba(255, 46, 151, 0.88)', hue: 330, name: 'Hot Pink' },
  { stroke: '#b24bff', glow: 'rgba(178, 75, 255, 0.88)', hue: 276, name: 'Electric Purple' },
  { stroke: '#00f5ff', glow: 'rgba(0, 245, 255, 0.88)', hue: 182, name: 'Electric Cyan' },
  { stroke: '#22ff88', glow: 'rgba(34, 255, 136, 0.88)', hue: 148, name: 'Neon Green' },
  { stroke: '#f8fafc', glow: 'rgba(248, 250, 252, 0.90)', hue: 210, name: 'Pure White' },
  { stroke: '#38bdf8', glow: 'rgba(56, 189, 248, 0.88)', hue: 199, name: 'Sky Neon' },
  { stroke: '#8b5cf6', glow: 'rgba(139, 92, 246, 0.88)', hue: 258, name: 'Neon Violet' },
];

const CYBER_FROST_TIER_PALETTE: BladeTierColor[] = [
  { stroke: '#a855f7', glow: 'rgba(168, 85, 247, 0.88)', hue: 271, name: 'Electric Violet' },
  { stroke: '#3b82f6', glow: 'rgba(59, 130, 246, 0.88)', hue: 217, name: 'Cyber Blue' },
  { stroke: '#00f5ff', glow: 'rgba(0, 245, 255, 0.88)', hue: 182, name: 'Ice Cyan' },
  { stroke: '#00ff88', glow: 'rgba(0, 255, 136, 0.88)', hue: 152, name: 'Neon Emerald' },
  { stroke: '#ffd500', glow: 'rgba(255, 213, 0, 0.88)', hue: 50, name: 'Laser Gold' },
  { stroke: '#ff7b00', glow: 'rgba(255, 123, 0, 0.88)', hue: 29, name: 'Solar Orange' },
  { stroke: '#ff2e97', glow: 'rgba(255, 46, 151, 0.88)', hue: 330, name: 'Hot Magenta' },
  { stroke: '#ff2a55', glow: 'rgba(255, 42, 85, 0.88)', hue: 348, name: 'Crimson Red' },
  { stroke: '#f8fafc', glow: 'rgba(248, 250, 252, 0.90)', hue: 210, name: 'Pure White' },
  { stroke: '#38bdf8', glow: 'rgba(56, 189, 248, 0.88)', hue: 199, name: 'Sky Neon' },
];

export function getBladeTierColor(
  theme: ColorTheme,
  tierIndex: number,
  totalTiers: number,
  bladePalette: BladePalette = 'neon-classic'
): BladeTierColor {
  if (theme === 'rainbow') {
    const palette =
      bladePalette === 'cyber-frost'
        ? CYBER_FROST_TIER_PALETTE
        : bladePalette === 'inferno-race'
          ? INFERNO_RACE_TIER_PALETTE
          : RAINBOW_TIER_PALETTE;
    return palette[tierIndex % palette.length];
  }
  const rc = getRingColor(theme, tierIndex, Math.max(2, totalTiers), false);
  return {
    stroke: rc.stroke,
    glow: rc.glow,
    hue: rc.hue,
    name: `Tier ${tierIndex + 1}`,
  };
}

export interface RingColor {
  stroke: string;
  glow: string;
  hue: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function sampleStops(stops: [number, number, number][], t: number): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const localT = scaled - idx;
  const a = stops[idx];
  const b = stops[idx + 1];
  return [lerp(a[0], b[0], localT), lerp(a[1], b[1], localT), lerp(a[2], b[2], localT)];
}

export function getRingColor(
  theme: ColorTheme,
  index: number,
  total: number,
  cyclic = false
): RingColor {
  // In Hyper-Rings mode, cycle smoothly across ~40 rings so visible ~25-33 rings show rich multi-color depth
  let t: number;
  if (cyclic) {
    const halfPeriod = 36;
    const cyclePos = (index % (halfPeriod * 2)) / halfPeriod;
    t = cyclePos <= 1 ? cyclePos : 2 - cyclePos;
  } else {
    t = total <= 1 ? 0 : index / (total - 1);
  }

  if (theme === 'rainbow') {
    const hue = cyclic
      ? (190 + index * 9) % 360
      : (190 + t * 320) % 360;
    return {
      stroke: `hsl(${hue.toFixed(1)}, 96%, 62%)`,
      glow: `hsla(${hue.toFixed(1)}, 100%, 58%, 0.85)`,
      hue,
    };
  }

  if (theme === 'cyberpunk') {
    const stops: [number, number, number][] = [
      [186, 100, 56],
      [212, 98, 60],
      [272, 95, 66],
      [316, 98, 62],
      [345, 98, 60],
    ];
    const [h, s, l] = sampleStops(stops, t);
    return {
      stroke: `hsl(${h.toFixed(1)}, ${s.toFixed(0)}%, ${l.toFixed(0)}%)`,
      glow: `hsla(${h.toFixed(1)}, 100%, 58%, 0.9)`,
      hue: h,
    };
  }

  if (theme === 'sunset') {
    const stops: [number, number, number][] = [
      [46, 98, 62],
      [26, 98, 60],
      [8, 96, 62],
      [340, 92, 60],
      [292, 82, 62],
    ];
    const [h, s, l] = sampleStops(stops, t);
    return {
      stroke: `hsl(${h.toFixed(1)}, ${s.toFixed(0)}%, ${l.toFixed(0)}%)`,
      glow: `hsla(${h.toFixed(1)}, 100%, 58%, 0.85)`,
      hue: h,
    };
  }

  const lightness = lerp(96, 62, t);
  return {
    stroke: `hsl(215, 18%, ${lightness.toFixed(1)}%)`,
    glow: `hsla(215, 30%, 88%, 0.65)`,
    hue: 215,
  };
}
