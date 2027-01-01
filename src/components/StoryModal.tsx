import React, { useEffect, useState } from 'react';
import { ChevronDown, Lock } from 'lucide-react';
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
  if (opt.costRnd && state.rnd < opt.costRnd) {
    reasons.push(`${formatNumber(opt.costRnd)} F&E erforderlich`);
  }
  if (opt.costInf && state.inf < opt.costInf) {
    reasons.push(`${formatNumber(opt.costInf)} INF erforderlich`);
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
  const [detailsOpen, setDetailsOpen] = useState(false);
  const item = queue[0];

  useEffect(() => {
    setDetailsOpen(false);
  }, [item?.id]);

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

  let docketLabel = 'VORSTANDS-VORLAGE';
  let stampToneClass = 'text-[#57534E]';

  if (item.kind === 'milestone') {
    docketLabel = 'SUOPDEUTSCHE ZEITUNG · PRESSEAUSSCHNITT';
    stampToneClass = 'text-[#1C1917]';
  } else if (item.kind === 'synergy') {
    docketLabel = isFrictionSynergy
      ? 'BETRIEBSPRÜFUNG · REIBUNGSBEFUND'
      : 'LABORPROTOKOLL · WECHSELWIRKUNG';
    stampToneClass = isFrictionSynergy ? 'text-[#991B1B]' : 'text-[#14532D]';
  } else if (item.kind === 'domain') {
    docketLabel = 'AKTENVERMERK · NEUES GESCHÄFTSFELD';
    stampToneClass = 'text-[#854D0E]';
  } else if (isCrisis) {
    docketLabel = 'EILVORLAGE · KRISENSTAB';
    stampToneClass = 'text-[#991B1B]';
  } else if (eventCategory === 'domain_gate') {
    docketLabel = 'VERTRAULICHE ANFRAGE · VORSTANDSBÜRO';
    stampToneClass = 'text-[#854D0E]';
  } else if (eventCategory === 'followup') {
    docketLabel = 'FOLGEAKTE · WIEDERVORLAGE';
    stampToneClass = 'text-[#854D0E]';
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F0E0C]/82 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-modal-title"
    >
      <div className="dossier-sheet dossier-modal-enter flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden border border-[#C7BBA6] sm:max-w-xl">
        {/* Archival Dossier Header (Zero-Pill Discipline) */}
        <header className="border-b border-[#C7BBA6] bg-[#DDD2BE]/75 px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#57534E]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`font-semibold tracking-wide ${stampToneClass}`}>
                {docketLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">Tag {item.day}</span>
            </div>
            {queue.length > 1 && (
              <span className="tabular-nums text-[#1C1917]">
                Akte 1 / {queue.length}
              </span>
            )}
          </div>

          <h2
            id="story-modal-title"
            className="mt-2 font-display text-xl font-bold leading-snug text-[#1C1917] sm:text-2xl"
          >
            {item.title}
          </h2>

          {item.subtitle && (
            <p className="mt-1 font-prose text-[13.5px] italic text-[#57534E]">
              {item.subtitle}
            </p>
          )}

          {item.kind === 'synergy' && synergyNodeNames.length > 0 && (
            <div className="mt-2.5 border-t border-[#C7BBA6] pt-2 font-mono text-[11px] text-[#57534E]">
              Beteiligte Vorlagen: {synergyNodeNames.join(' · ')}
            </div>
          )}
        </header>

        {/* Body Prose & Pure Diegetic Decision Options (ZERO Effect Preview Chips!) */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <p className="max-w-prose font-prose text-[15.5px] leading-[1.68] text-[#1C1917]">
            {item.body}
          </p>

          {item.detailsText && (
            <div className="border-y border-[#C7BBA6] py-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setDetailsOpen((prev) => !prev);
                }}
                aria-expanded={detailsOpen}
                className="flex w-full items-center justify-between font-mono text-xs font-semibold text-[#57534E] transition hover:text-[#1C1917]"
              >
                <span>{detailsOpen ? 'Aktennotiz schließen' : 'Aktennotiz einsehen'}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    detailsOpen ? 'rotate-180 text-[#854D0E]' : ''
                  }`}
                />
              </button>
              {detailsOpen && (
                <div className="mt-2 font-prose text-[14px] leading-relaxed text-[#57534E]">
                  {item.detailsText}
                </div>
              )}
            </div>
          )}

          {isEventCard && item.event && (
            <div className="space-y-2.5 border-t border-[#C7BBA6] pt-4">
              <div className="font-mono text-[11px] font-semibold text-[#57534E]">
                Vorstands-Weisung wählen
              </div>

              {item.event.options.slice(0, 5).map((opt, idx) => {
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
                      onResolveEvent(opt.id);
                    }}
                    className={`group w-full border px-4 py-3 text-left transition ${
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

                    {opt.desc && (
                      <p className="mt-1 font-prose text-[14px] leading-relaxed text-[#3F3A34]">
                        {opt.desc}
                      </p>
                    )}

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
          )}
        </div>

        {/* Footer for non-choice cards */}
        {!isEventCard && (
          <footer className="flex items-center justify-end gap-3 border-t border-[#C7BBA6] bg-[#DDD2BE] px-6 py-3.5">
            {item.kind === 'domain' && onJumpToTab && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onJumpToTab('specials');
                }}
                className="border border-[#C7BBA6] bg-[#E3DAC9] px-4 py-2 text-xs font-semibold text-[#1C1917] transition hover:border-[#854D0E]"
              >
                Netzplan öffnen
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onDismiss();
              }}
              className="bg-[#854D0E] px-5 py-2 text-sm font-semibold text-[#FDFBF7] shadow-sm transition hover:bg-[#713F12]"
            >
              {item.dismissLabel ?? 'Zur Kenntnis genommen'}
            </button>
          </footer>
        )}
      </div>
    </div>
  );
};
