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
    label: 'EILVORLAGE · KRISENSTAB',
    stampClass: 'text-[#991B1B]',
  },
  domain_gate: {
    label: 'VERTRAULICHE ANFRAGE · VORSTANDSBÜRO',
    stampClass: 'text-[#854D0E]',
  },
  followup: {
    label: 'FOLGEAKTE · WIEDERVORLAGE',
    stampClass: 'text-[#854D0E]',
  },
  milestone: {
    label: 'AKTENVERMERK · MEILENSTEIN',
    stampClass: 'text-[#14532D]',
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
  if (opt.costRnd && state.rnd < opt.costRnd) {
    reasons.push(`${formatNumber(opt.costRnd)} F&E erforderlich`);
  }
  if (opt.costInf && state.inf < opt.costInf) {
    reasons.push(`${formatNumber(opt.costInf)} INF erforderlich`);
  }

  return { disabled: reasons.length > 0, reasons };
}

export const EventModal: React.FC<EventModalProps> = ({ event, state, onResolve }) => {
  const meta = CATEGORY_META[event.category];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F0E0C]/82 p-4 backdrop-blur-sm">
      <div className="dossier-sheet dossier-modal-enter flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden border border-[#C7BBA6]">
        {/* Header */}
        <header className="border-b border-[#C7BBA6] bg-[#DDD2BE]/75 px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#57534E]">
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

          <h2 className="mt-2 font-display text-xl font-bold leading-snug text-[#1C1917] sm:text-2xl">
            {event.title}
          </h2>
          {event.triggerReason && (
            <p className="mt-1 font-prose text-[13.5px] italic text-[#57534E]">
              Anlass: {event.triggerReason}
            </p>
          )}
        </header>

        {/* Body & Pure Diegetic Options (ZERO Effect Chips!) */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <p className="max-w-prose font-prose text-[15.5px] leading-[1.68] text-[#1C1917]">
            {event.body}
          </p>

          <div className="space-y-2.5 border-t border-[#C7BBA6] pt-4">
            <h3 className="font-mono text-[11px] font-semibold text-[#57534E]">
              Verfügbare Vorstands-Weisungen ({event.options.length})
            </h3>

            {event.options.map((opt, idx) => {
              const { disabled, reasons } = getOptionAvailability(opt, state);
              const costParts: string[] = [];
              if (opt.costEur) costParts.push(`${formatNumber(opt.costEur)} €`);
              if (opt.costRnd) costParts.push(`${formatNumber(opt.costRnd)} F&E`);
              if (opt.costInf) costParts.push(`${formatNumber(opt.costInf)} INF`);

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
                      ? 'cursor-not-allowed border-[#C7BBA6] bg-[#DDD2BE]/45 opacity-60'
                      : 'border-[#C7BBA6] bg-[#DDD2BE]/80 hover:border-[#854D0E] hover:bg-[#DDD2BE]'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-display text-[15px] font-semibold text-[#1C1917] group-hover:text-[#854D0E]">
                      {String(idx + 1).padStart(2, '0')}. {opt.label}
                    </span>

                    {costParts.length > 0 && (
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          disabled ? 'text-[#991B1B]' : 'text-[#57534E]'
                        }`}
                      >
                        Aufwand: {costParts.join(' · ')}
                      </span>
                    )}
                  </div>

                  <p className="mt-1 font-prose text-[14px] leading-relaxed text-[#3F3A34]">
                    {opt.desc}
                  </p>

                  {disabled && reasons.length > 0 && (
                    <div className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-[#991B1B]">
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
