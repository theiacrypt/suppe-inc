import React, { useEffect } from 'react';
import { NODE_MAP, SYNERGY_MAP } from '../data';
import { soundEngine } from '../engine/sound';
import type { StoryModalItem } from '../types/game';
import { DraggableBottomSheet } from './DraggableBottomSheet';

export interface SynergyBottomSheetProps {
  item: StoryModalItem;
  queueLength: number;
  onDismiss: () => void;
  onHeightChange?: (heightPx: number) => void;
}

/**
 * Editorial draggable Bottom-Sheet for newly discovered Synergies & Frictions.
 * Leaves the upper viewport completely clear so HexSkillTree can display ONLY the
 * involved upgrade nodes and their connecting line(s) in an isolated spotlight view.
 */
export const SynergyBottomSheet: React.FC<SynergyBottomSheetProps> = ({
  item,
  queueLength,
  onDismiss,
  onHeightChange,
}) => {
  const synergyDef = item.synergyId ? SYNERGY_MAP[item.synergyId] ?? null : null;
  const isFriction = synergyDef?.kind === 'friction';

  const nodeNames = (synergyDef?.requiredNodes ?? [])
    .map((nid) => NODE_MAP[nid]?.name)
    .filter((name): name is string => Boolean(name));

  const eyebrowLabel = isFriction ? 'REIBUNG ENTSTANDEN' : 'SYMBIOSE ENTDECKT';
  const closeLabel = item.dismissLabel ?? (isFriction ? 'Weiter' : 'Großartig');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        soundEngine.playClick();
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-40 flex justify-center">
      <DraggableBottomSheet
        compactRatio={0.38}
        expandedRatio={0.82}
        resetKey={item.id}
        onHeightChange={onHeightChange}
        role="dialog"
        ariaModal={true}
        ariaLabelledBy="synergy-sheet-title"
        testId="synergy-bottom-sheet"
        className="pointer-events-auto w-full max-w-2xl border-x border-[var(--border-subtle)] sm:mx-4"
      >
        {/* Header — NO duplicate italic subtitle! Eyebrow already states SYMBIOSE ENTDECKT · Tag X */}
        <header className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-5 pb-3.5 pt-1 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--text-secondary)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`font-semibold tracking-wider ${
                  isFriction ? 'text-[var(--status-danger)]' : 'text-[var(--status-success)]'
                }`}
              >
                {eyebrowLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">Tag {item.day}</span>
            </div>
            {queueLength > 1 && (
              <span className="tabular-nums text-[var(--text-primary)]">
                1 / {queueLength}
              </span>
            )}
          </div>

          <h2
            id="synergy-sheet-title"
            className="mt-1.5 font-display text-xl font-bold leading-snug text-[var(--text-primary)] sm:text-2xl"
          >
            {item.title}
          </h2>

          {nodeNames.length > 0 && (
            <div className="mt-2 border-t border-[var(--border-subtle)] pt-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
              {nodeNames.join(' · ')}
            </div>
          )}
        </header>

        {/* Scrollable narrative body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          <p className="max-w-prose font-prose text-[15px] leading-[1.68] text-[var(--text-primary)] sm:text-[15.5px]">
            {item.body}
          </p>
        </div>

        {/* Sticky explicit close button — cannot be dismissed accidentally by pulling down */}
        <footer className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-5 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onDismiss();
            }}
            className="w-full cursor-pointer bg-[var(--accent-brass)] px-5 py-2.5 text-sm font-semibold text-[var(--text-on-accent)] transition hover:bg-[var(--accent-brass-hover)] active:scale-[0.99] sm:ml-auto sm:block sm:w-auto"
          >
            {closeLabel}
          </button>
        </footer>
      </DraggableBottomSheet>
    </div>
  );
};

export default SynergyBottomSheet;
