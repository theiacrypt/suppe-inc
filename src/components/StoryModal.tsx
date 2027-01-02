import React from 'react';
import { Lock } from 'lucide-react';
import { NODE_MAP, SYNERGY_MAP, SYSTEM_TAG_MAP } from '../data';
import { soundEngine } from '../engine/sound';
import type { EventOption, GameState, StoryModalItem, ViewTab } from '../types/game';

export interface StoryModalProps {
  queue: StoryModalItem[];
  state: GameState;
  onResolveEvent: (optionId: string) => void;
  onDismiss: () => void;
  onJumpToTab?: (tab: ViewTab) => void;
}

function formatNumber(n: number): string {
  return Math.round(n).toLocaleString('de-DE');
}

function getOptionAvailability(
  opt: EventOption,
  state: GameState
): { disabled: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const hasTag = !opt.requiredTag || (state.mods.activeTags[opt.requiredTag] ?? 0) > 0;
  const tagName = opt.requiredTag ? SYSTEM_TAG_MAP[opt.requiredTag]?.name : undefined;

  if (opt.requiredTag && !hasTag) {
    reasons.push(tagName ? `Voraussetzung: ${tagName}` : 'Betriebliche Voraussetzung fehlt');
  }
  if (opt.costEur && state.eur < opt.costEur) {
    reasons.push(`${formatNumber(opt.costEur)} € erforderlich`);
  }

  return { disabled: reasons.length > 0, reasons };
}

export const StoryModal: React.FC<StoryModalProps> = ({
  queue,
  state,
  onResolveEvent,
  onDismiss,
  onJumpToTab,
}) => {
  const item = queue[0];

  if (!item) return null;

  const isEventCard = Boolean(
    item.event && (item.kind === 'event' || item.event.options.length > 0)
  );
  const eventCategory = item.event?.category;
  const isCrisis = item.kind === 'event' && eventCategory === 'crisis';
  const synergyDef =
    item.kind === 'synergy' && item.synergyId ? SYNERGY_MAP[item.synergyId] ?? null : null;
  const isFrictionSynergy = synergyDef?.kind === 'friction';

  const synergyNodeNames =
    item.kind === 'synergy'
      ? (synergyDef?.requiredNodes ?? [])
          .map((nid) => NODE_MAP[nid]?.name)
          .filter((name): name is string => Boolean(name))
      : [];

  let docketLabel = 'EREIGNIS';
  let stampToneClass = 'text-[var(--text-secondary)]';

  if (item.kind === 'milestone') {
    docketLabel = 'SUPPDEUTSCHE ZEITUNG · PRESSEAUSSCHNITT';
    stampToneClass = 'text-[var(--text-primary)]';
  } else if (item.kind === 'synergy') {
    docketLabel = isFrictionSynergy
      ? 'REIBUNG ENTSTANDEN'
      : 'SYMBIOSE ENTDECKT';
    stampToneClass = isFrictionSynergy
      ? 'text-[var(--status-danger)]'
      : 'text-[var(--status-success)]';
  } else if (item.kind === 'domain') {
    docketLabel = 'NEUES GESCHÄFTSFELD';
    stampToneClass = 'text-[var(--accent-brass)]';
  } else if (isCrisis) {
    docketLabel = 'KRISENMELDUNG';
    stampToneClass = 'text-[var(--status-danger)]';
  } else if (eventCategory === 'domain_gate') {
    docketLabel = 'BESONDERE ANFRAGE';
    stampToneClass = 'text-[var(--accent-brass)]';
  } else if (eventCategory === 'followup') {
    docketLabel = 'FOLGEEREIGNIS';
    stampToneClass = 'text-[var(--accent-brass)]';
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-3 backdrop-blur-[2px] sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-modal-title"
    >
      <div className="dossier-sheet dossier-modal-enter flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden border border-[var(--border-subtle)] sm:max-w-xl">
        {/* Header */}
        <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--text-secondary)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`font-semibold tracking-wide ${stampToneClass}`}>
                {docketLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">Tag {item.day}</span>
            </div>
            {queue.length > 1 && (
              <span className="tabular-nums text-[var(--text-primary)]">
                1 / {queue.length}
              </span>
            )}
          </div>

          <h2
            id="story-modal-title"
            className="mt-2 font-display text-xl font-bold leading-snug text-[var(--text-primary)] sm:text-2xl"
          >
            {item.title}
          </h2>

          {item.subtitle && item.kind !== 'synergy' && (
            <p className="mt-1 font-prose text-[13.5px] italic text-[var(--text-secondary)]">
              {item.subtitle}
            </p>
          )}

          {item.kind === 'synergy' && synergyNodeNames.length > 0 && (
            <div className="mt-2.5 border-t border-[var(--border-subtle)] pt-2 font-mono text-[11px] text-[var(--text-secondary)]">
              Beteiligte Upgrades: {synergyNodeNames.join(' · ')}
            </div>
          )}
        </header>

        {/* Body Prose & Decision Options */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <p className="max-w-prose font-prose text-[15.5px] leading-[1.68] text-[var(--text-primary)]">
            {item.body}
          </p>

          {isEventCard && item.event && (
            <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
              <div className="font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                Entscheidung wählen
              </div>

              {item.event.options.slice(0, 5).map((opt, idx) => {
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
                      onResolveEvent(opt.id);
                    }}
                    className={`group w-full border px-4 py-3 text-left transition ${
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

                    {opt.desc && (
                      <p className="mt-1 font-prose text-[14px] leading-relaxed text-[var(--text-secondary)]">
                        {opt.desc}
                      </p>
                    )}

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
          )}
        </div>

        {/* Footer for non-choice cards */}
        {!isEventCard && (
          <footer className="flex items-center justify-end gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-6 py-3.5">
            {item.kind === 'domain' && onJumpToTab && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onJumpToTab('specials');
                }}
                className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
              >
                Upgrades öffnen
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onDismiss();
              }}
              className="cursor-pointer bg-[var(--accent-brass)] px-5 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition hover:bg-[var(--accent-brass-hover)]"
            >
              {item.dismissLabel ?? 'Weiter'}
            </button>
          </footer>
        )}
      </div>
    </div>
  );
};
