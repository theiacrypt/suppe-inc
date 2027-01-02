import React from 'react';
import { Lock } from 'lucide-react';
import { PRESSURE_MAP, SYSTEM_TAG_MAP } from '../data';
import type { EventOption, GameEvent, GameState } from '../types/game';
import { soundEngine } from '../engine/sound';

interface EventModalProps {
  event: GameEvent;
  state: GameState;
  onResolve: (optionId: string) => void;
}

const CATEGORY_META: Record<
  GameEvent['category'],
  { label: string; stampClass: string }
> = {
  crisis: {
    label: 'KRISENMELDUNG',
    stampClass: 'text-[var(--status-danger)]',
  },
  domain_gate: {
    label: 'BESONDERE ANFRAGE',
    stampClass: 'text-[var(--accent-brass)]',
  },
  followup: {
    label: 'FOLGEEREIGNIS',
    stampClass: 'text-[var(--accent-brass)]',
  },
  milestone: {
    label: 'MEILENSTEIN',
    stampClass: 'text-[var(--status-success)]',
  },
};

function formatNumber(n: number): string {
  return Math.round(n).toLocaleString('de-DE');
}

function getOptionAvailability(
  opt: EventOption,
  state: GameState
): { disabled: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const hasTag = !opt.requiredTag || (state.mods.activeTags[opt.requiredTag] ?? 0) > 0;

  if (opt.requiredTag && !hasTag) {
    const tagName = SYSTEM_TAG_MAP[opt.requiredTag]?.name ?? opt.requiredTag;
    reasons.push(`Voraussetzung: ${tagName}`);
  }
  if (opt.costEur && state.eur < opt.costEur) {
    reasons.push(`${formatNumber(opt.costEur)} € erforderlich`);
  }

  return { disabled: reasons.length > 0, reasons };
}

export const EventModal: React.FC<EventModalProps> = ({ event, state, onResolve }) => {
  const meta = CATEGORY_META[event.category];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-4 backdrop-blur-[2px]">
      <div className="dossier-sheet dossier-modal-enter flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden border border-[var(--border-subtle)]">
        {/* Header */}
        <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--text-secondary)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`font-semibold tracking-wide ${meta.stampClass}`}>
                {meta.label}
              </span>
              {event.pressureId && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{PRESSURE_MAP[event.pressureId]?.name ?? event.pressureId}</span>
                </>
              )}
            </div>
            <span className="tabular-nums">Tag {state.day}</span>
          </div>

          <h2 className="mt-2 font-display text-xl font-bold leading-snug text-[var(--text-primary)] sm:text-2xl">
            {event.title}
          </h2>
        </header>

        {/* Body & Options */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <p className="max-w-prose font-prose text-[15.5px] leading-[1.68] text-[var(--text-primary)]">
            {event.body}
          </p>

          <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
            <h3 className="font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
              Entscheidungsmöglichkeiten ({event.options.length})
            </h3>

            {event.options.map((opt, idx) => {
              const { disabled, reasons } = getOptionAvailability(opt, state);
              const costParts: string[] = [];
              if (opt.costEur) costParts.push(`${formatNumber(opt.costEur)} €`);

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={disabled}
                  title={disabled ? reasons.join(' · ') : opt.label}
                  onClick={() => {
                    soundEngine.playClick();
                    onResolve(opt.id);
                  }}
                  className={`group w-full border px-4 py-3.5 text-left transition ${
                    disabled
                      ? 'cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)]/60 opacity-60'
                      : 'cursor-pointer border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] hover:border-[var(--accent-brass)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-display text-[15px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-brass)]">
                      {String(idx + 1).padStart(2, '0')}. {opt.label}
                    </span>

                    {costParts.length > 0 && (
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          disabled ? 'text-[var(--status-danger)]' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Kosten: {costParts.join(' · ')}
                      </span>
                    )}
                  </div>

                  <p className="mt-1 font-prose text-[14px] leading-relaxed text-[var(--text-secondary)]">
                    {opt.desc}
                  </p>

                  {disabled && reasons.length > 0 && (
                    <div className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-[var(--status-danger)]">
                      <Lock className="h-3 w-3 shrink-0" />
                      <span>{reasons.join(' · ')}</span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
