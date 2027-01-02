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
      {/* Free transparent upper stage with subtle framing brackets */}
      <div
        className="relative flex-1 overflow-hidden"
        style={{
          background:
            'radial-gradient(ellipse 68% 66% at 50% 50%, rgba(0,0,0,0) 46%, var(--bg-overlay) 100%)',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-[66%] w-[min(76vw,560px)] -translate-x-1/2 -translate-y-1/2 border border-[var(--border-subtle)] transition-all duration-500"
        >
          <span
            className="absolute -left-px -top-px h-6 w-6 border-l-2 border-t-2"
            style={{ borderColor: accent }}
          />
          <span
            className="absolute -right-px -top-px h-6 w-6 border-r-2 border-t-2"
            style={{ borderColor: accent }}
          />
          <span
            className="absolute -bottom-px -left-px h-6 w-6 border-b-2 border-l-2"
            style={{ borderColor: accent }}
          />
          <span
            className="absolute -bottom-px -right-px h-6 w-6 border-b-2 border-r-2"
            style={{ borderColor: accent }}
          />
        </div>
      </div>

      {/* Bottom Editorial discovery card */}
      <div className="pointer-events-auto relative mx-auto w-full max-w-2xl px-3 pb-4 pt-2 sm:px-5 sm:pb-6">
        <div
          ref={cardRef}
          className="dossier-sheet overflow-hidden border border-[var(--border-subtle)]"
        >
          <div className="h-[2px] w-full" style={{ backgroundColor: accent }} />

          <div className="flex flex-col gap-3.5 px-5 py-4 sm:px-6 sm:py-5">
            <div className="flex items-start gap-3.5">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)]"
                style={{ color: accent }}
              >
                {renderRevealIcon(reveal.icon, 'h-5 w-5')}
              </div>

              <div className="min-w-0 flex-1">
                <div className="mb-1 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                  <span className="font-semibold tracking-wide text-[var(--accent-brass)]">
                    NEUE ENTWICKLUNG
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">Tag {reveal.day}</span>
                  {queueLength > 1 && (
                    <span className="ml-auto font-semibold tabular-nums text-[var(--text-primary)]">
                      1 / {queueLength}
                    </span>
                  )}
                </div>

                <h2
                  id="path-reveal-title"
                  className="font-display text-xl font-bold leading-snug text-[var(--text-primary)]"
                >
                  {reveal.title}
                </h2>
              </div>
            </div>

            <p className="font-prose text-[15px] leading-[1.65] text-[var(--text-primary)]">
              {reveal.body}
            </p>

            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--border-subtle)] pt-3">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onBack();
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Zurück
                <kbd className="ml-0.5 hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1 py-0.5 font-mono text-[9px] text-[var(--text-muted)] sm:inline">
                  Esc
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onOk();
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 bg-[var(--accent-brass)] px-5 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition hover:bg-[var(--accent-brass-hover)] active:scale-[0.98]"
              >
                <Check className="h-4 w-4 stroke-[2.4]" />
                OK
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
