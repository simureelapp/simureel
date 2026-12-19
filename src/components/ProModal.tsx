import {
  Check,
  Crown,
  Disc3,
  ExternalLink,
  Film,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Music,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  activateProLicense,
  PRO_CHECKOUT_URL,
  PRO_PRICE_LABEL,
  type ProFeatureReason,
} from '../utils/pro';

interface ProModalProps {
  open: boolean;
  isPro: boolean;
  savedKey: string | null;
  reason: ProFeatureReason;
  onClose: () => void;
  onActivated: (licenseKey: string) => void;
}

const REASON_HEADLINES: Record<ProFeatureReason, { title: string; subtitle: string }> = {
  'hyper-rings-cap': {
    title: 'Unlock 500-Ring Hyper-Shredder Mode',
    subtitle: 'Free plans support up to 150 rings. Go Pro to shred up to 500 rings in viral 1080p60 HD.',
  },
  'blade-tiers-cap': {
    title: 'Unlock Full 10-Tier Blade vs. Strings',
    subtitle: 'Free plans support up to 3 color tiers (24 strings). Go Pro to slice through up to 10 neon tiers (80+ strings) in 1080p60 HD.',
  },
  'blade-race': {
    title: 'Unlock Dual-Blade Race Mode (Cyan vs. Red)',
    subtitle: 'Pit 2 clashing neon blades head-to-head across 60+ elastic strings with live VS scoreboard & 1080p60 HD export.',
  },
  'blade-royale': {
    title: 'Unlock 3-Blade Battle Royale Mode',
    subtitle: 'Unleash GOLD vs. PURPLE vs. GREEN clashing through 90 elastic strings with a live 3-way scoreboard & 1080p60 HD export.',
  },
  'hd-export': {
    title: 'Unlock Crisp 1080p60 HD Export',
    subtitle: 'Export at 12 Mbps 1080×1920 60fps so thin neon rings & laser strings stay razor-sharp on TikTok & Reels.',
  },
  watermark: {
    title: 'Remove Watermark & Outro Branding',
    subtitle: 'Export clean, unbranded 1080×1920 videos with full creator & commercial rights.',
  },
  'custom-music': {
    title: 'Unlock Custom Music Reactive Mode',
    subtitle: 'Upload any MP3/WAV track with the automatic muffled-to-clear beat-drop low-pass filter.',
  },
  'custom-image': {
    title: 'Unlock Custom Image & Logo Skins',
    subtitle: 'Put logos, faces, or memes circularly cropped inside glowing racing balls.',
  },
  general: {
    title: 'Upgrade to SimuReel Pro',
    subtitle: 'Unlock every viral creator feature forever with a single one-time license.',
  },
};

const PRO_BENEFITS = [
  {
    icon: Disc3,
    title: 'Dual-Blade Race (80+ Strings) & 500-Ring Shredder',
    desc: 'Unlock Cyan vs. Red sword races, up to 10 blade tiers, and massive 500-ring presets',
  },
  {
    icon: Music,
    title: 'Custom Music (Reactive Beat-Drop Filter)',
    desc: 'Upload any MP3/WAV with automatic muffled-to-clear low-pass drops & smooth outro fade',
  },
  {
    icon: Film,
    title: 'Crisp 1080p60 HD Export (12 Mbps)',
    desc: 'Zero social-media compression blur — silky 1080×1920 60fps H.264 MP4 output',
  },
  {
    icon: ShieldCheck,
    title: 'Zero Watermark & Clean Outro',
    desc: 'Remove "simureel.vercel.app" watermark & Outro CTA with full commercial/creator rights',
  },
  {
    icon: ImageIcon,
    title: 'Custom Image Ball Skins',
    desc: 'Upload logos, faces, or custom graphics circularly clipped with neon borders',
  },
];

export function ProModal({
  open,
  isPro,
  savedKey,
  reason,
  onClose,
  onActivated,
}: ProModalProps) {
  const [licenseInput, setLicenseInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [justActivated, setJustActivated] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isVerifying) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isVerifying, onClose]);

  if (!open) return null;

  const headerCopy = REASON_HEADLINES[reason];

  const handleActivate = async (event: FormEvent) => {
    event.preventDefault();
    if (isVerifying) return;
    setError(null);
    setIsVerifying(true);

    try {
      const result = await activateProLicense(licenseInput);
      if (!result.valid) {
        setError(result.error ?? 'Invalid or refunded license key.');
        return;
      }

      setJustActivated(true);
      setLicenseInput('');
      onActivated(result.keyHint ?? 'PRO');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pro-modal-title"
      onClick={() => {
        if (!isVerifying) onClose();
      }}
    >
      <div
        className="relative w-full max-w-md max-h-[94dvh] overflow-y-auto studio-scroll rounded-2xl bg-[#121217] border border-zinc-800 shadow-[0_24px_90px_rgba(0,0,0,0.92),0_0_65px_rgba(139,92,246,0.22)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top neon accent bar */}
        <div className="h-1 w-full bg-gradient-to-r from-cyan-400 via-violet-500 to-fuchsia-500" />

        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          disabled={isVerifying}
          aria-label="Close Pro modal"
          className="absolute top-3.5 right-3.5 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800/80 disabled:opacity-40 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="p-5 sm:p-6 space-y-4">
          {isPro ? (
            <div className="space-y-4 text-center py-2">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center shadow-[0_0_28px_rgba(52,211,153,0.3)]">
                <Crown className="w-6 h-6 text-emerald-300" />
              </div>
              <div>
                <h2
                  id="pro-modal-title"
                  className="text-lg font-bold text-white"
                  style={{ fontFamily: '"Space Grotesk", "Inter", sans-serif' }}
                >
                  {justActivated ? 'SimuReel Pro Activated!' : 'SimuReel Pro Active'}
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  All Pro features are unlocked on this browser forever.
                </p>
              </div>

              {savedKey ? (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 font-mono text-xs text-emerald-300 max-w-full">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{savedKey}</span>
                </div>
              ) : null}

              <div className="text-left rounded-xl bg-zinc-900/70 border border-zinc-800/90 p-3.5 space-y-2">
                {PRO_BENEFITS.map((item) => (
                  <div key={item.title} className="flex items-center gap-2.5 text-xs text-zinc-200">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{item.title}</span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold bg-gradient-to-r from-violet-600 to-cyan-600 hover:from-violet-500 hover:to-cyan-500 text-white transition-all cursor-pointer"
              >
                Back to Studio
              </button>
            </div>
          ) : (
            <>
              {/* Prominent Lifetime Trust Badge */}
              <div className="pr-7">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/12 border border-emerald-400/35 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  <Crown className="w-3 h-3 text-amber-300 shrink-0" />
                  <span>ONE-TIME PAYMENT ({PRO_PRICE_LABEL}) &bull; LIFETIME ACCESS &bull; NO SUBSCRIPTION</span>
                </div>
              </div>

              {/* Contextual Headline */}
              <div className="space-y-1">
                <h2
                  id="pro-modal-title"
                  className="text-lg font-bold text-white leading-snug"
                  style={{ fontFamily: '"Space Grotesk", "Inter", sans-serif' }}
                >
                  {headerCopy.title}
                </h2>
                <p className="text-xs text-zinc-400 leading-relaxed">{headerCopy.subtitle}</p>
              </div>

              {/* Clean 5-Bullet Unlock Checklist */}
              <div className="space-y-2.5 rounded-xl bg-zinc-900/70 border border-zinc-800/90 p-3.5">
                {PRO_BENEFITS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="flex items-start gap-2.5">
                      <div className="mt-0.5 w-6 h-6 rounded-md bg-violet-500/15 border border-violet-500/30 flex items-center justify-center shrink-0">
                        <Icon className="w-3.5 h-3.5 text-cyan-300" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-100 leading-snug">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-zinc-400 leading-snug mt-0.5">
                          {item.desc}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Primary Checkout CTA */}
              <a
                href={PRO_CHECKOUT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-600 hover:from-violet-500 hover:via-fuchsia-500 hover:to-cyan-500 shadow-[0_0_28px_rgba(139,92,246,0.45)] transition-all"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Unlock Lifetime Pro &mdash; {PRO_PRICE_LABEL}</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-85" />
              </a>

              {/* Gumroad License Key Verification Form */}
              <form
                onSubmit={(e) => void handleActivate(e)}
                className="pt-3 border-t border-zinc-800/80 space-y-2"
              >
                <label
                  htmlFor="pro-license-input"
                  className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400"
                >
                  <KeyRound className="w-3 h-3 text-cyan-400" />
                  <span>Already have a license key?</span>
                </label>

                <div className="flex items-center gap-2">
                  <input
                    id="pro-license-input"
                    type="text"
                    value={licenseInput}
                    disabled={isVerifying}
                    onChange={(e) => {
                      setLicenseInput(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Enter Gumroad license key"
                    autoComplete="off"
                    spellCheck={false}
                    className="flex-1 min-w-0 rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 disabled:opacity-50 transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={isVerifying}
                    className="shrink-0 inline-flex items-center justify-center gap-1.5 min-w-[84px] px-3.5 py-2 rounded-lg text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 disabled:opacity-60 text-zinc-100 border border-zinc-700 transition-colors cursor-pointer"
                  >
                    {isVerifying ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Checking</span>
                      </>
                    ) : (
                      <span>Activate</span>
                    )}
                  </button>
                </div>

                {error ? (
                  <p role="alert" className="text-[11px] text-red-400">
                    {error}
                  </p>
                ) : null}
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
