import { Crown, Image as ImageIcon, Smile, Sparkles, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { FLAG_SVG_MAP, isSupportedVectorFlag } from '../engine/flags';
import {
  DEFAULT_BALL_SKINS,
  QUICK_FLAG_EMOJIS,
  QUICK_FUN_EMOJIS,
  type BallSkinConfig,
  type BallSkinType,
  type QuickEmojiOption,
} from '../types/simulation';
import type { ProFeatureReason } from '../utils/pro';

interface BallSkinsPanelProps {
  ballCount: number;
  balls: BallSkinConfig[];
  disabled?: boolean;
  isPro: boolean;
  onRequirePro: (reason: ProFeatureReason) => void;
  onUpdateBall: (index: number, patch: Partial<BallSkinConfig>) => void;
}

const BALL_NEON_SWATCHES = [
  '#38bdf8',
  '#f43f5e',
  '#34d399',
  '#facc15',
  '#a855f7',
  '#fb923c',
  '#ec4899',
  '#ffffff',
];

const DEFAULT_NAMES_SET = new Set([
  ...DEFAULT_BALL_SKINS.map((b) => b.name),
  ...QUICK_FLAG_EMOJIS.map((f) => f.label),
  ...QUICK_FUN_EMOJIS.map((e) => e.label),
]);

const SKIN_TYPE_TABS: { id: BallSkinType; label: string; icon: 'solid' | 'emoji' | 'image' }[] = [
  { id: 'solid', label: 'Solid Neon', icon: 'solid' },
  { id: 'emoji', label: 'Emoji / Flag', icon: 'emoji' },
  { id: 'image', label: 'Image', icon: 'image' },
];

export function BallSkinsPanel({
  ballCount,
  balls,
  disabled = false,
  isPro,
  onRequirePro,
  onUpdateBall,
}: BallSkinsPanelProps) {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeIndex = Math.min(selectedIdx, Math.max(0, ballCount - 1));
  const activeBall = balls[activeIndex] ?? DEFAULT_BALL_SKINS[activeIndex];

  const handlePickQuickEmoji = (option: QuickEmojiOption) => {
    const patch: Partial<BallSkinConfig> = {
      skinType: 'emoji',
      emoji: option.emoji,
    };
    if (!activeBall.name.trim() || DEFAULT_NAMES_SET.has(activeBall.name.trim())) {
      patch.name = option.label;
    }
    if (option.defaultColor) {
      patch.color = option.defaultColor;
    }
    onUpdateBall(activeIndex, patch);
  };

  const handleUploadButtonClick = () => {
    if (!isPro) {
      onRequirePro('custom-image');
      return;
    }
    fileInputRef.current?.click();
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!isPro) {
      onRequirePro('custom-image');
      event.target.value = '';
      return;
    }
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateBall(activeIndex, {
          skinType: 'image',
          imageDataUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  return (
    <div className={`space-y-3.5 ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
      {/* Ball Selector Tabs (shown when racing 2-4 balls) */}
      {ballCount > 1 ? (
        <div className="grid grid-cols-2 gap-1.5">
          {Array.from({ length: ballCount }, (_, idx) => {
            const ball = balls[idx] ?? DEFAULT_BALL_SKINS[idx];
            const isSelected = idx === activeIndex;
            return (
              <button
                key={ball.id}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-zinc-800 border-violet-500/75 shadow-[0_0_12px_rgba(139,92,246,0.2)]'
                    : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
                }`}
              >
                <span
                  className="w-5 h-5 rounded-full shrink-0 flex items-center justify-center text-[11px] overflow-hidden border"
                  style={{
                    borderColor: ball.color,
                    backgroundColor:
                      ball.skinType === 'solid' ? ball.color : 'rgba(15,15,24,0.9)',
                    boxShadow: `0 0 8px ${ball.color}66`,
                  }}
                >
                  {ball.skinType === 'emoji' ? (
                    isSupportedVectorFlag(ball.emoji) ? (
                      <img
                        src={FLAG_SVG_MAP[ball.emoji]}
                        alt={ball.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="leading-none">{ball.emoji || '🔥'}</span>
                    )
                  ) : ball.skinType === 'image' && ball.imageDataUrl ? (
                    <img
                      src={ball.imageDataUrl}
                      alt={ball.name}
                      className="w-full h-full object-cover"
                    />
                  ) : null}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold text-zinc-100 truncate">
                    {ball.name || `Ball ${idx + 1}`}
                  </div>
                  <div className="text-[9.5px] font-mono text-zinc-500 uppercase">
                    Ball {idx + 1}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Active Ball Editor Card */}
      <div className="rounded-xl bg-zinc-900/65 border border-zinc-800/90 p-3 space-y-3">
        {/* Name / Label */}
        <div className="space-y-1">
          <label
            htmlFor="ball-name-input"
            className="block text-[11px] font-medium text-zinc-400"
          >
            {ballCount > 1 ? `Ball ${activeIndex + 1} Name (Winner Banner)` : 'Ball Label'}
          </label>
          <input
            id="ball-name-input"
            type="text"
            maxLength={20}
            value={activeBall.name}
            onChange={(e) => onUpdateBall(activeIndex, { name: e.target.value })}
            placeholder={`Ball ${activeIndex + 1}`}
            className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 transition-colors"
          />
        </div>

        {/* Skin Type Switcher */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-zinc-400">Skin Type</div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
            {SKIN_TYPE_TABS.map((tab) => {
              const active = activeBall.skinType === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onUpdateBall(activeIndex, { skinType: tab.id })}
                  className={`flex items-center justify-center gap-1 py-1.5 px-1 rounded-md text-[10.5px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-violet-600 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                  }`}
                >
                  {tab.icon === 'solid' ? (
                    <Sparkles className="w-3 h-3 shrink-0" />
                  ) : tab.icon === 'emoji' ? (
                    <Smile className="w-3 h-3 shrink-0" />
                  ) : (
                    <ImageIcon className="w-3 h-3 shrink-0" />
                  )}
                  <span>{tab.label}</span>
                  {tab.id === 'image' && !isPro ? (
                    <span className="text-[8.5px] font-bold uppercase px-1 py-px rounded bg-amber-500/20 text-amber-300 border border-amber-400/35">
                      PRO
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Neon Color & Trail Accent Picker */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-400 font-medium">Neon Color &amp; Trail</span>
            <span className="font-mono text-[10px] text-zinc-500 uppercase">
              {activeBall.color}
            </span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {BALL_NEON_SWATCHES.map((hex) => {
              const selected = activeBall.color.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={hex}
                  type="button"
                  title={hex}
                  onClick={() => onUpdateBall(activeIndex, { color: hex })}
                  className={`w-6 h-6 rounded-full border transition-transform cursor-pointer ${
                    selected
                      ? 'border-white scale-110 ring-2 ring-violet-500/50'
                      : 'border-zinc-700 hover:scale-105'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              );
            })}
            <label
              title="Custom neon color"
              className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-950 border border-zinc-800 hover:border-zinc-600 text-[10.5px] text-zinc-300 cursor-pointer"
            >
              <input
                type="color"
                value={activeBall.color}
                onChange={(e) => onUpdateBall(activeIndex, { color: e.target.value })}
                className="w-3.5 h-3.5 bg-transparent border-0 p-0 cursor-pointer"
              />
              Pick
            </label>
          </div>
        </div>

        {/* Emoji / Flag Picker */}
        {activeBall.skinType === 'emoji' ? (
          <div className="space-y-2 pt-1 border-t border-zinc-800/80">
            <div className="flex items-center gap-2">
              <label
                htmlFor="ball-emoji-input"
                className="text-[11px] font-medium text-zinc-400 shrink-0"
              >
                Emoji / Flag
              </label>
              <input
                id="ball-emoji-input"
                type="text"
                maxLength={8}
                value={activeBall.emoji}
                onChange={(e) => onUpdateBall(activeIndex, { emoji: e.target.value })}
                placeholder="🔥"
                className="w-20 ml-auto text-center rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1 text-base focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                Popular Flags
              </div>
              <div className="grid grid-cols-8 gap-1">
                {QUICK_FLAG_EMOJIS.map((item) => {
                  const selected = activeBall.emoji === item.emoji;
                  const svgSrc = isSupportedVectorFlag(item.emoji)
                    ? FLAG_SVG_MAP[item.emoji]
                    : null;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      title={`${item.label} ${item.emoji}`}
                      onClick={() => handlePickQuickEmoji(item)}
                      className={`h-8 rounded-md flex items-center justify-center text-base transition-all cursor-pointer border ${
                        selected
                          ? 'bg-violet-600/30 border-violet-400 scale-105'
                          : 'bg-zinc-950 border-zinc-800 hover:border-zinc-600 hover:bg-zinc-800/80'
                      }`}
                    >
                      {svgSrc ? (
                        <img
                          src={svgSrc}
                          alt={item.label}
                          className="w-5 h-5 rounded-full object-cover"
                        />
                      ) : (
                        item.emoji
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold pt-1">
                Fun Emojis
              </div>
              <div className="grid grid-cols-5 gap-1">
                {QUICK_FUN_EMOJIS.map((item) => {
                  const selected = activeBall.emoji === item.emoji;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      title={item.label}
                      onClick={() => handlePickQuickEmoji(item)}
                      className={`h-8 rounded-md flex items-center justify-center text-base transition-all cursor-pointer border ${
                        selected
                          ? 'bg-violet-600/30 border-violet-400 scale-105'
                          : 'bg-zinc-950 border-zinc-800 hover:border-zinc-600 hover:bg-zinc-800/80'
                      }`}
                    >
                      {item.emoji}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}

        {/* Custom Image Upload (Pro Gated for Free Users) */}
        {activeBall.skinType === 'image' ? (
          <div className="space-y-2.5 pt-1 border-t border-zinc-800/80">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className="flex items-center gap-3">
              <div
                className="w-12 h-12 rounded-full shrink-0 overflow-hidden bg-zinc-950 border-2 flex items-center justify-center"
                style={{
                  borderColor: activeBall.color,
                  boxShadow: `0 0 16px ${activeBall.color}55`,
                }}
              >
                {activeBall.imageDataUrl ? (
                  <img
                    src={activeBall.imageDataUrl}
                    alt={activeBall.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ImageIcon className="w-5 h-5 text-zinc-600" />
                )}
              </div>

              <div className="flex-1 flex flex-col gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={handleUploadButtonClick}
                  className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 transition-colors cursor-pointer"
                >
                  {isPro ? (
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  )}
                  <span className="truncate">
                    {activeBall.imageDataUrl ? 'Replace Image' : 'Upload Image'}
                  </span>
                  {!isPro ? (
                    <span className="text-[9px] font-bold uppercase px-1.5 py-px rounded bg-amber-500/20 text-amber-300 border border-amber-400/35 shrink-0">
                      PRO
                    </span>
                  ) : null}
                </button>
                {activeBall.imageDataUrl ? (
                  <button
                    type="button"
                    onClick={() => onUpdateBall(activeIndex, { imageDataUrl: null })}
                    className="inline-flex items-center justify-center gap-1 text-[11px] text-zinc-400 hover:text-red-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remove image</span>
                  </button>
                ) : (
                  <span className="text-[10px] text-zinc-500">
                    Circular-cropped with glowing neon ring
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
