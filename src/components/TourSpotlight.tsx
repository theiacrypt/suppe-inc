import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Lightbulb,
  X,
} from 'lucide-react';
import type { TourDef } from '../data/tourSteps';
import type { TabId } from '../types/game';
import {
  computeSpotlightRect,
  computeTourCardPosition,
  isElementComfortablyInViewport,
  type TourRect,
} from '../utils/tourLayout';

export interface TourSpotlightProps {
  tour: TourDef | null;
  onChangeView: (view: 'map' | 'upgrades', subTab?: TabId) => void;
  onComplete: (tourId: string) => void;
  onSkip: (tourId: string, stepIndex: number) => void;
}

function findVisibleTarget(selector: string): Element | null {
  if (!selector || typeof document === 'undefined') return null;
  try {
    const matches = document.querySelectorAll(selector);
    for (let i = 0; i < matches.length; i += 1) {
      const el = matches[i];
      const box = el.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) {
        return el;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function getViewportSize() {
  if (typeof window === 'undefined') {
    return { width: 1024, height: 768 };
  }
  return {
    width: window.innerWidth || 1024,
    height: window.innerHeight || 768,
  };
}

export const TourSpotlight: React.FC<TourSpotlightProps> = ({
  tour,
  onChangeView,
  onComplete,
  onSkip,
}) => {
  const maskId = useId();
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<TourRect | null>(null);
  const [viewport, setViewport] = useState(getViewportSize);
  const [cardSize, setCardSize] = useState({ width: 380, height: 260 });

  const cardRef = useRef<HTMLDivElement | null>(null);
  const lastTourIdRef = useRef<string | null>(null);
  const lastDispatchedViewRef = useRef<string | null>(null);
  const activeElRef = useRef<Element | null>(null);

  const onChangeViewRef = useRef(onChangeView);
  const onCompleteRef = useRef(onComplete);
  const onSkipRef = useRef(onSkip);

  useEffect(() => {
    onChangeViewRef.current = onChangeView;
  }, [onChangeView]);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    onSkipRef.current = onSkip;
  }, [onSkip]);

  // Reset step index whenever the active tour changes
  useEffect(() => {
    const nextId = tour?.id ?? null;
    if (nextId !== lastTourIdRef.current) {
      lastTourIdRef.current = nextId;
      lastDispatchedViewRef.current = null;
      setStepIndex(0);
      setRect(null);
      activeElRef.current = null;
    }
  }, [tour?.id]);

  const steps = tour?.steps ?? [];
  const safeStepIndex = steps.length > 0 ? Math.min(stepIndex, steps.length - 1) : 0;
  const currentStep = tour ? (steps[safeStepIndex] ?? null) : null;

  // Keep viewport state synchronized for SVG mask & card positioning
  useEffect(() => {
    if (!tour) return undefined;
    const handleResize = () => {
      setViewport(getViewportSize());
    };
    handleResize();
    window.addEventListener('resize', handleResize, { passive: true });
    return () => window.removeEventListener('resize', handleResize);
  }, [tour]);

  // Measure card size smoothly when step content changes
  useEffect(() => {
    if (!tour || !cardRef.current) return undefined;
    const rafId = window.requestAnimationFrame(() => {
      if (!cardRef.current) return;
      const box = cardRef.current.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) {
        setCardSize((prev) =>
          Math.abs(prev.width - box.width) > 2 || Math.abs(prev.height - box.height) > 2
            ? { width: box.width, height: box.height }
            : prev
        );
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [tour, safeStepIndex, currentStep?.title, currentStep?.text, currentStep?.tip]);

  // Automatically switch view / subTab when the current step defines one
  useEffect(() => {
    if (!tour || !currentStep) return;
    if (!currentStep.view && !currentStep.subTab) return;
    const targetView = currentStep.view ?? 'upgrades';
    const dispatchKey = `${tour.id}:${safeStepIndex}:${targetView}:${currentStep.subTab ?? ''}`;
    if (lastDispatchedViewRef.current === dispatchKey) return;
    lastDispatchedViewRef.current = dispatchKey;
    onChangeViewRef.current(targetView, currentStep.subTab);
  }, [tour, safeStepIndex, currentStep?.view, currentStep?.subTab]);

  // Smooth target discovery (poll + MutationObserver) and jitter-free rect tracking
  useEffect(() => {
    if (!tour || !currentStep || !currentStep.target) {
      setRect(null);
      activeElRef.current = null;
      return undefined;
    }

    const selector = currentStep.target;
    let cancelled = false;
    let scrollRafId = 0;
    let trackingRafId = 0;
    let resizeObserver: ResizeObserver | null = null;
    let mutationObserver: MutationObserver | null = null;
    let pollTimer: number | null = null;
    let retryCount = 0;
    const maxRetries = 28; // ~1.7s to handle view/tab switches cleanly

    activeElRef.current = null;

    const syncRectOnly = () => {
      if (cancelled) return;
      const el =
        activeElRef.current && document.body.contains(activeElRef.current)
          ? activeElRef.current
          : findVisibleTarget(selector);
      if (!el) return;
      activeElRef.current = el;
      const next = computeSpotlightRect(el.getBoundingClientRect(), getViewportSize());
      if (next) {
        setRect((prev) => {
          if (
            prev &&
            prev.top === next.top &&
            prev.left === next.left &&
            prev.width === next.width &&
            prev.height === next.height
          ) {
            return prev;
          }
          return next;
        });
      }
    };

    const scheduleSync = () => {
      if (cancelled) return;
      if (trackingRafId) window.cancelAnimationFrame(trackingRafId);
      trackingRafId = window.requestAnimationFrame(syncRectOnly);
    };

    const attachToElement = (el: Element) => {
      if (cancelled) return;
      activeElRef.current = el;
      const vp = getViewportSize();
      const initialBox = el.getBoundingClientRect();
      const initialRect = computeSpotlightRect(initialBox, vp);
      if (initialRect) {
        setRect(initialRect);
      }

      if (!isElementComfortablyInViewport(initialBox, vp)) {
        const isTall = initialBox.height > vp.height * 0.65;
        el.scrollIntoView({
          behavior: 'smooth',
          block: isTall ? 'start' : 'center',
          inline: 'nearest',
        });

        const startTime = performance.now();
        const followScroll = (now: number) => {
          if (cancelled) return;
          syncRectOnly();
          if (now - startTime < 480) {
            scrollRafId = window.requestAnimationFrame(followScroll);
          }
        };
        scrollRafId = window.requestAnimationFrame(followScroll);
      }

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(scheduleSync);
        resizeObserver.observe(el);
      }
    };

    const tryFindTarget = () => {
      if (cancelled) return;
      const el = findVisibleTarget(selector);
      if (el) {
        if (mutationObserver) {
          mutationObserver.disconnect();
          mutationObserver = null;
        }
        attachToElement(el);
        return;
      }

      retryCount += 1;
      if (retryCount >= maxRetries) {
        activeElRef.current = null;
        setRect(null);
        if (mutationObserver) {
          mutationObserver.disconnect();
          mutationObserver = null;
        }
        return;
      }

      pollTimer = window.setTimeout(tryFindTarget, 60);
    };

    tryFindTarget();

    if (!activeElRef.current && typeof MutationObserver !== 'undefined' && document.body) {
      mutationObserver = new MutationObserver(() => {
        if (!activeElRef.current && !cancelled) {
          const el = findVisibleTarget(selector);
          if (el) {
            if (pollTimer !== null) window.clearTimeout(pollTimer);
            mutationObserver?.disconnect();
            mutationObserver = null;
            attachToElement(el);
          }
        }
      });
      mutationObserver.observe(document.body, { childList: true, subtree: true });
    }

    window.addEventListener('resize', scheduleSync, { passive: true });
    window.addEventListener('scroll', scheduleSync, true);

    return () => {
      cancelled = true;
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      if (scrollRafId) window.cancelAnimationFrame(scrollRafId);
      if (trackingRafId) window.cancelAnimationFrame(trackingRafId);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener('resize', scheduleSync);
      window.removeEventListener('scroll', scheduleSync, true);
    };
  }, [tour?.id, safeStepIndex, currentStep?.target]);

  const handleSkip = useCallback(() => {
    if (!tour) return;
    onSkipRef.current(tour.id, safeStepIndex);
  }, [tour, safeStepIndex]);

  const handleNext = useCallback(() => {
    if (!tour) return;
    if (safeStepIndex + 1 < steps.length) {
      setStepIndex((prev) => prev + 1);
    } else {
      onCompleteRef.current(tour.id);
    }
  }, [tour, safeStepIndex, steps.length]);

  const handlePrev = useCallback(() => {
    if (safeStepIndex > 0) {
      setStepIndex((prev) => prev - 1);
    }
  }, [safeStepIndex]);

  // Keyboard shortcuts: Escape skips, ArrowRight/Enter advances, ArrowLeft goes back
  useEffect(() => {
    if (!tour) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleSkip();
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
        return;
      }
      if (e.key === 'Enter') {
        const targetEl = e.target as HTMLElement | null;
        if (targetEl && (targetEl.tagName === 'BUTTON' || targetEl.tagName === 'A')) {
          return;
        }
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tour, handleSkip, handleNext, handlePrev]);

  if (!tour || !currentStep) return null;

  const isLast = safeStepIndex === steps.length - 1;
  const progressPct = steps.length > 0 ? Math.round(((safeStepIndex + 1) / steps.length) * 100) : 100;
  const pos = computeTourCardPosition(rect, cardSize, viewport);

  return (
    <div
      className="fixed inset-0 z-[80] pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`${tour.title} – Schritt ${safeStepIndex + 1} von ${steps.length}`}
    >
      {/* Dimmed backdrop with SVG mask cutout around target element */}
      <svg
        className="fixed inset-0 h-full w-full cursor-pointer"
        width={viewport.width}
        height={viewport.height}
        viewBox={`0 0 ${viewport.width} ${viewport.height}`}
        onClick={handleSkip}
        aria-hidden="true"
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width={viewport.width} height={viewport.height} fill="white" />
            {rect && (
              <rect
                x={rect.left}
                y={rect.top}
                width={rect.width}
                height={rect.height}
                rx={12}
                ry={12}
                fill="black"
                style={{
                  transition:
                    'x 260ms cubic-bezier(0.22,1,0.36,1), y 260ms cubic-bezier(0.22,1,0.36,1), width 260ms cubic-bezier(0.22,1,0.36,1), height 260ms cubic-bezier(0.22,1,0.36,1)',
                }}
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width={viewport.width}
          height={viewport.height}
          fill="rgba(2, 6, 23, 0.72)"
          mask={`url(#${maskId})`}
        />
      </svg>

      {/* Amber glowing spotlight frame */}
      {rect && (
        <div
          className="pointer-events-none fixed rounded-xl border-2 border-amber-400 transition-[top,left,width,height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
            boxShadow:
              '0 0 0 4px rgba(251, 191, 36, 0.2), 0 0 28px rgba(251, 191, 36, 0.35), inset 0 0 12px rgba(251, 191, 36, 0.12)',
          }}
          aria-hidden="true"
        />
      )}

      {/* Dark-slate glass tour card */}
      <div
        ref={cardRef}
        style={{
          position: 'fixed',
          top: pos.top,
          left: pos.left,
        }}
        onClick={(e) => e.stopPropagation()}
        className="z-10 w-[calc(100vw-2rem)] max-w-[400px] overflow-hidden rounded-2xl border border-amber-400/45 bg-slate-900/95 text-slate-100 shadow-2xl shadow-black/70 backdrop-blur-md transition-[top,left] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
      >
        {/* Subtle progress bar along the top */}
        <div className="h-1 w-full bg-slate-800">
          <div
            className="h-full bg-gradient-to-r from-amber-500 to-amber-300 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800/90 bg-slate-950/55 px-4 py-3.5">
          <div className="flex min-w-0 items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
              <Compass className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <span className="truncate">{tour.title}</span>
                <span className="text-slate-600">•</span>
                <span className="whitespace-nowrap text-slate-300">
                  Schritt {safeStepIndex + 1} von {steps.length}
                </span>
              </div>
              <h3 className="mt-0.5 text-base font-extrabold leading-snug text-white">
                {currentStep.title}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSkip}
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            aria-label="Tour überspringen"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="space-y-3 px-4 py-4">
          <p className="text-sm leading-relaxed text-slate-200">{currentStep.text}</p>

          {currentStep.tip && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-xs leading-relaxed text-amber-100">
              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <div>
                <span className="font-bold text-amber-300">Tipp: </span>
                <span>{currentStep.tip}</span>
              </div>
            </div>
          )}

          {/* Progress dots */}
          <div className="flex items-center gap-1.5 pt-1" role="tablist" aria-label="Tour-Fortschritt">
            {steps.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={idx === safeStepIndex}
                aria-label={`Zu Schritt ${idx + 1}: ${s.title}`}
                onClick={() => setStepIndex(idx)}
                className={`h-1.5 rounded-full transition-all duration-200 ${
                  idx === safeStepIndex
                    ? 'w-6 bg-amber-400'
                    : idx < safeStepIndex
                    ? 'w-3 bg-amber-500/55 hover:bg-amber-400/80'
                    : 'w-2 bg-slate-700 hover:bg-slate-500'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Footer controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/90 bg-slate-950/60 px-4 py-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrev}
              disabled={safeStepIndex === 0}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-800/70 px-2.5 py-1.5 text-xs font-bold text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Zurück</span>
            </button>
            <button
              type="button"
              onClick={handleSkip}
              className="rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
            >
              Überspringen
            </button>
          </div>

          <button
            type="button"
            onClick={handleNext}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400"
          >
            {isLast ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Fertig</span>
              </>
            ) : (
              <>
                <span>Weiter</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
