import React, { useEffect, useRef } from 'react';
import {
  Anchor,
  ArrowLeft,
  Building2,
  Bug,
  Check,
  Clapperboard,
  Coffee,
  Cpu,
  Flame,
  FlaskConical,
  Megaphone,
  Orbit,
  Pickaxe,
  Rat,
  Shield,
  Skull,
  Sparkles,
  Store,
  Truck,
  Utensils,
  Zap,
} from 'lucide-react';
import { soundEngine } from '../engine/sound';
import type { PathRevealItem } from '../types/game';

export interface PathRevealSpotlightProps {
  reveal: PathRevealItem;
  queueLength: number;
  onOk: () => void;
  onBack: () => void;
  onCardHeightChange: (heightPx: number) => void;
}

function renderRevealIcon(iconName: string, className = 'h-5 w-5'): React.ReactNode {
  switch (iconName) {
    case 'Utensils':
      return <Utensils className={className} />;
    case 'Store':
      return <Store className={className} />;
    case 'Truck':
      return <Truck className={className} />;
    case 'Megaphone':
      return <Megaphone className={className} />;
    case 'FlaskConical':
      return <FlaskConical className={className} />;
    case 'Flame':
      return <Flame className={className} />;
    case 'Pickaxe':
      return <Pickaxe className={className} />;
    case 'Shield':
      return <Shield className={className} />;
    case 'Orbit':
      return <Orbit className={className} />;
    case 'Anchor':
      return <Anchor className={className} />;
    case 'Building2':
      return <Building2 className={className} />;
    case 'Cpu':
      return <Cpu className={className} />;
    case 'Clapperboard':
      return <Clapperboard className={className} />;
    case 'Skull':
      return <Skull className={className} />;
    case 'Coffee':
      return <Coffee className={className} />;
    case 'Rat':
      return <Rat className={className} />;
    case 'Bug':
      return <Bug className={className} />;
    case 'Zap':
      return <Zap className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

/**
 * Open-top spotlight popup shown over the live 1-tab HexSkillTree when a new modular path unlocks.
 * - Upper ~60% stays clear/transparent so the newly unlocked hex tiles glow centered in view.
 * - NO visible path/domain name anywhere — pure diegetic discovery copy.
 * - OK stays at the exact camera spot; Zurück smoothly returns to where the player was before.
 */
export const PathRevealSpotlight: React.FC<PathRevealSpotlightProps> = ({
  reveal,
  queueLength,
  onOk,
  onBack,
  onCardHeightChange,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const accent = reveal.accentColor || '#f59e0b';

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return undefined;

    const emit = () => {
      const box = el.getBoundingClientRect();
      if (box.height > 0) {
        onCardHeightChange(Math.round(box.height));
      }
    };

    emit();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', emit, { passive: true });
      return () => window.removeEventListener('resize', emit);
    }

    const observer = new ResizeObserver(emit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [reveal.id, reveal.body, reveal.title, onCardHeightChange]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        soundEngine.playClick();
        onBack();
      } else if (e.key === 'Enter') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        soundEngine.playClick();
        onOk();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack, onOk]);

  return (
    <div
      className="pointer-events-none absolute inset-0 z-40 flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="path-reveal-title"
      data-testid="path-reveal-spotlight"
    >
      {/* Free transparent upper stage with soft outer vignette and accent corner frame */}
      <div
        className="relative flex-1 overflow-hidden"
        style={{
          background:
            'radial-gradient(ellipse 68% 66% at 50% 50%, rgba(2,6,23,0) 42%, rgba(2,6,23,0.48) 78%, rgba(2,6,23,0.78) 100%)',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-[66%] w-[min(76vw,560px)] -translate-x-1/2 -translate-y-1/2 rounded-3xl transition-all duration-500"
          style={{
            boxShadow: `0 0 60px ${accent}22, inset 0 0 40px ${accent}14`,
            border: `1px solid ${accent}38`,
          }}
        >
          {/* Four corner brackets */}
          <span
            className="absolute -left-px -top-px h-7 w-7 rounded-tl-3xl border-l-2 border-t-2"
            style={{ borderColor: `${accent}cc` }}
          />
          <span
            className="absolute -right-px -top-px h-7 w-7 rounded-tr-3xl border-r-2 border-t-2"
            style={{ borderColor: `${accent}cc` }}
          />
          <span
            className="absolute -bottom-px -left-px h-7 w-7 rounded-bl-3xl border-b-2 border-l-2"
            style={{ borderColor: `${accent}cc` }}
          />
          <span
            className="absolute -bottom-px -right-px h-7 w-7 rounded-br-3xl border-b-2 border-r-2"
            style={{ borderColor: `${accent}cc` }}
          />
        </div>
      </div>

      {/* Bottom dark-glass discovery card (measured dynamically via ResizeObserver) */}
      <div className="pointer-events-auto relative mx-auto w-full max-w-2xl px-3 pb-4 pt-2 sm:px-5 sm:pb-6">
        <div
          ref={cardRef}
          className="overflow-hidden rounded-2xl border bg-slate-950/92 shadow-2xl shadow-black/75 backdrop-blur-md"
          style={{
            borderColor: `${accent}66`,
            boxShadow: `0 -10px 48px rgba(2,6,23,0.65), 0 0 28px ${accent}22`,
          }}
        >
          {/* Subtle top accent bar */}
          <div
            className="h-1 w-full"
            style={{
              background: `linear-gradient(90deg, transparent 0%, ${accent} 35%, ${accent} 65%, transparent 100%)`,
            }}
          />

          <div className="flex flex-col gap-3.5 px-5 py-4 sm:px-6 sm:py-5">
            <div className="flex items-start gap-3.5">
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border bg-slate-900/90 shadow-inner"
                style={{
                  borderColor: `${accent}77`,
                  color: accent,
                  boxShadow: `0 0 18px ${accent}33`,
                }}
              >
                {renderRevealIcon(reveal.icon, 'h-5 w-5')}
              </div>

              <div className="min-w-0 flex-1">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                    style={{
                      borderColor: `${accent}66`,
                      backgroundColor: `${accent}1e`,
                      color: accent,
                    }}
                  >
                    <Sparkles className="h-3 w-3" />
                    Neue Entwicklung
                  </span>
                  <span className="font-mono text-[10.5px] tabular-nums text-slate-400">
                    Tag {reveal.day}
                  </span>
                  {queueLength > 1 && (
                    <span className="ml-auto rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-slate-200">
                      1 / {queueLength}
                    </span>
                  )}
                </div>

                <h2
                  id="path-reveal-title"
                  className="text-lg font-extrabold leading-snug tracking-tight text-slate-50 sm:text-xl"
                >
                  {reveal.title}
                </h2>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-200">{reveal.body}</p>

            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-800/80 pt-3">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onBack();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2 text-xs font-bold text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Zurück
                <kbd className="ml-0.5 hidden rounded border border-slate-700 bg-slate-950 px-1 py-0.5 font-mono text-[9px] text-slate-400 sm:inline">
                  Esc
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onOk();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-sm font-extrabold text-slate-950 shadow-lg transition hover:brightness-110 active:scale-[0.98]"
                style={{
                  backgroundColor: accent,
                  boxShadow: `0 6px 22px ${accent}44`,
                }}
              >
                <Check className="h-4 w-4 stroke-[2.6]" />
                OK
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
