import React from 'react';
import { Lock, X } from 'lucide-react';
import { POOL_DEF_MAP, REGION_MAP } from '../data';
import { CHARACTER_DEFS, getUnlockedDomainsForState } from '../engine/characterEngine';
import type {
  CharacterDialogEpisode,
  CharacterId,
  ChaosArcState,
  EnforcementNoticeState,
  GameState,
} from '../types/game';

/** Crisp stylized SVG portraits for recurring Suppe Inc. personalities */
export const CharacterPortrait: React.FC<{ id: CharacterId; size?: number }> = ({
  id,
  size = 84,
}) => {
  const accent = CHARACTER_DEFS[id].accent;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      className="shrink-0 border border-[#C7BBA6] bg-[#1D1B18]"
    >
      <circle cx="40" cy="40" r="36" fill={`${accent}22`} />
      {id === 'bedenklich' && (
        <>
          <circle cx="40" cy="36" r="16" fill="#fde68a" />
          <rect x="26" y="31" width="12" height="8" rx="2" fill="none" stroke="#1e293b" strokeWidth="2.5" />
          <rect x="42" y="31" width="12" height="8" rx="2" fill="none" stroke="#1e293b" strokeWidth="2.5" />
          <line x1="38" y1="35" x2="42" y2="35" stroke="#1e293b" strokeWidth="2.5" />
          <path d="M 33 45 Q 40 42 47 45" fill="none" stroke="#1e293b" strokeWidth="2.2" />
          <rect x="22" y="54" width="36" height="22" rx="6" fill="#475569" />
          <rect x="46" y="50" width="18" height="22" rx="2" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
        </>
      )}
      {id === 'alfredo' && (
        <>
          <circle cx="40" cy="36" r="16" fill="#f5d0b0" />
          <path d="M 22 25 Q 40 12 58 25 L 54 30 L 26 30 Z" fill="#1f2937" />
          <rect x="24" y="29" width="32" height="5" fill="#dc2626" />
          <path d="M 30 43 Q 36 47 40 42 Q 44 47 50 43" fill="none" stroke="#111827" strokeWidth="3" strokeLinecap="round" />
          <rect x="20" y="54" width="40" height="22" rx="6" fill="#111827" />
          <path d="M 38 54 L 40 65 L 42 54 Z" fill="#ef4444" />
        </>
      )}
      {id === 'remington' && (
        <>
          <circle cx="26" cy="30" r="9" fill="#94a3b8" />
          <circle cx="54" cy="30" r="9" fill="#94a3b8" />
          <circle cx="40" cy="40" r="15" fill="#64748b" />
          <path d="M 28 24 C 24 10 56 10 52 24 Z" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
          <circle cx="34" cy="38" r="2.2" fill="#0f172a" />
          <circle cx="46" cy="38" r="2.2" fill="#0f172a" />
          <circle cx="40" cy="45" r="3" fill="#fda4af" />
          <path d="M 26 56 Q 40 50 54 56 L 56 76 L 24 76 Z" fill="#ffffff" />
        </>
      )}
      {id === 'lukas' && (
        <>
          <circle cx="40" cy="36" r="16" fill="#fed7aa" />
          <path d="M 24 31 Q 40 16 56 31" fill="none" stroke="#7c3aed" strokeWidth="5" />
          <circle cx="34" cy="36" r="2" fill="#1e293b" />
          <circle cx="46" cy="36" r="2" fill="#1e293b" />
          <path d="M 32 43 Q 40 49 48 43" fill="none" stroke="#1e293b" strokeWidth="2.2" />
          <rect x="20" y="54" width="40" height="22" rx="8" fill="#7e22ce" />
          <circle cx="40" cy="63" r="5" fill="#fde047" />
        </>
      )}
      {id === 'ursula' && (
        <>
          <circle cx="40" cy="36" r="15" fill="#fde68a" />
          <path d="M 22 30 Q 40 14 58 30 Z" fill="#4d7c0f" />
          <rect x="26" y="29" width="28" height="4" fill="#a3e635" />
          <circle cx="34" cy="36" r="2" fill="#1e293b" />
          <circle cx="46" cy="36" r="2" fill="#1e293b" />
          <line x1="34" y1="45" x2="46" y2="45" stroke="#1e293b" strokeWidth="2.2" />
          <rect x="18" y="54" width="44" height="22" rx="5" fill="#3f6212" />
          <circle cx="31" cy="62" r="3" fill="#facc15" />
          <circle cx="39" cy="62" r="3" fill="#f87171" />
        </>
      )}
      {id === 'astra' && (
        <>
          <circle cx="40" cy="38" r="22" fill="none" stroke="#67e8f9" strokeWidth="3" />
          <circle cx="40" cy="38" r="15" fill="#bae6fd" />
          <ellipse cx="40" cy="37" rx="13" ry="8" fill="#0e7490" fillOpacity="0.82" />
          <path d="M 30 35 Q 40 31 50 35" fill="none" stroke="#e0f2fe" strokeWidth="2" />
          <rect x="20" y="58" width="40" height="18" rx="6" fill="#0891b2" />
        </>
      )}
    </svg>
  );
};

interface ChaosArcModalProps {
  state: GameState;
  arc?: ChaosArcState | null;
  notice?: EnforcementNoticeState | null;
  onChoose: (choiceId: string) => void;
}

export const ChaosArcModal: React.FC<ChaosArcModalProps> = ({
  state,
  arc,
  notice: noticeProp,
  onChoose,
}) => {
  const notice = noticeProp ?? state.activeEnforcementNotice ?? null;
  const charId: CharacterId = arc?.characterId ?? 'bedenklich';
  const char = CHARACTER_DEFS[charId];
  const unlockedDomains = getUnlockedDomainsForState(state);

  const affectedRegionNames = (notice?.affectedRegionIds ?? [])
    .map((id) => REGION_MAP[id]?.name ?? id)
    .filter(Boolean);

  const directives = notice?.directives ?? (arc?.choices ?? []).map((c) => ({
    id: c.id,
    label: c.label,
    description: c.description,
    upfrontEurCost: c.eurCost,
    upfrontInfCost: undefined,
  }));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F0E0C]/85 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="enforcement-modal-title"
    >
      <div className="dossier-sheet dossier-modal-enter flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden border border-[#C7BBA6]">
        {/* Official Enforcement Header */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C7BBA6] bg-[#DDD2BE]/85 px-6 py-4">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[#57534E]">
            <span className="font-semibold text-[#991B1B]">ZENTRALE AUFSICHTSBEHÖRDE</span>
            <span aria-hidden="true">·</span>
            <span>{notice ? notice.caseNumber : `AZ-${state.day}`}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Tag {notice?.day ?? state.day}</span>
          </div>

          <span className="border border-[#991B1B]/70 px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-[#991B1B]">
            VOLLSTRECKUNG
          </span>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Signatory + Title */}
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <CharacterPortrait id={charId} size={76} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[#57534E]">
                <span>{char.name}</span>
                <span aria-hidden="true">·</span>
                <span>{char.title}</span>
                {notice?.triggerReason && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#991B1B]">
                      {notice.triggerReason === 'single_site_default'
                        ? 'Einzelstandort-Verzug'
                        : 'Regionales Schwerpunkt-Quorum'}
                    </span>
                  </>
                )}
              </div>
              <h2
                id="enforcement-modal-title"
                className="mt-1 font-display text-xl font-bold leading-snug text-[#1C1917] sm:text-2xl"
              >
                {notice
                  ? notice.triggerReason === 'single_site_default'
                    ? 'Standort-Vollstreckung & Betriebsauflagen'
                    : 'Regionaler Vollstreckungs-Bescheid'
                  : arc?.title ?? 'Behördliche Zwangsmaßnahme'}
              </h2>
              <p className="mt-1.5 font-prose text-[15px] leading-[1.65] text-[#1C1917]">
                {notice
                  ? notice.triggerReason === 'single_site_default'
                    ? 'Ein dauerhaft unter Ordnungsauflage stehender Betriebsstandort hat die behördliche Nachbesserungsfrist überschritten. Die betroffene Betriebsstätte wurde versiegelt und Kontoguthaben oberhalb des geschützten Betriebskapital-Sockels eingezogen.'
                    : 'Im Schwerpunktgebiet wurde das behördliche Eingriffsquorum dauerhaft überschritten. Exponierte Betriebsstätten der betroffenen Region wurden versiegelt und Kontoguthaben oberhalb des geschützten Betriebskapital-Sockels eingezogen.'
                  : arc?.summary}
              </p>
            </div>
          </div>

          {/* Quantitative Seizure & Working-Capital Protection Ledger */}
          {notice && (
            <div className="border-y border-[#C7BBA6] bg-[#DDD2BE]/70">
              <div className="grid divide-y divide-[#C7BBA6] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                <div className="p-3.5">
                  <div className="font-mono text-[11px] text-[#57534E]">
                    Versiegelte Betriebsstätten
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold tabular-nums text-[#991B1B]">
                    −{notice.seizedFacilitiesCount} Standorte
                  </div>
                  <div className="mt-0.5 font-prose text-[13px] text-[#57534E]">
                    {notice.remainingFacilitiesCount} Anlagen aktiv · Fixkosten geschlossener
                    Betriebe sofort entfallen
                  </div>
                </div>

                <div className="p-3.5">
                  <div className="font-mono text-[11px] text-[#57534E]">
                    Kassenpfändung &amp; Schutzsockel
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold tabular-nums text-[#991B1B]">
                    −{Math.round(notice.confiscatedEur).toLocaleString('de-DE')} €
                  </div>
                  <div className="mt-0.5 font-prose text-[13px] text-[#14532D]">
                    Betriebskapital-Sockel geschützt:{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {Math.round(notice.protectedFloorEur).toLocaleString('de-DE')} €
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid divide-y divide-[#C7BBA6] border-t border-[#C7BBA6] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                <div className="p-3.5">
                  <div className="font-mono text-[11px] text-[#57534E]">
                    Regionale Standortsperren ({notice.sealedDays} Tage)
                  </div>
                  <div className="mt-1 font-prose text-[14px] font-semibold text-[#1C1917]">
                    {affectedRegionNames.length > 0
                      ? affectedRegionNames.join(' · ')
                      : 'Kernmarkt'}
                  </div>
                </div>

                <div className="p-3.5">
                  <div className="font-mono text-[11px] text-[#57534E]">
                    Bewährungsaufsicht ({notice.probationDays} Tage)
                  </div>
                  <div className="mt-1 font-prose text-[14px] text-[#1C1917]">
                    Standort-Exponiertheit bereinigt · Neue Aufsicht 30 Tage gedämpft
                  </div>
                </div>
              </div>

              {notice.confiscatedPools.length > 0 && (
                <div className="border-t border-[#C7BBA6] px-3.5 py-2.5 font-mono text-xs text-[#991B1B]">
                  Eingezogene ungesicherte Nebenbestände:{' '}
                  {notice.confiscatedPools
                    .map((p) => {
                      const def = POOL_DEF_MAP[p.poolId];
                      const label = def?.label ?? p.poolId;
                      const unit = def?.unit ?? '';
                      return `${label} −${Math.round(p.amount).toLocaleString('de-DE')}${
                        unit ? ` ${unit}` : ''
                      }`;
                    })
                    .join(' · ')}
                </div>
              )}
            </div>
          )}

          {/* 3 Reconstruction Directives (Pure Prose + Upfront Costs Only) */}
          <div className="space-y-2.5">
            <div className="font-mono text-[11px] font-semibold text-[#57534E]">
              Sanierungs- &amp; Verfahrensdirektive zeichnen
            </div>

            {directives.map((d, idx) => {
              const legacyChoice = arc?.choices.find((c) => c.id === d.id);
              const domainLocked = Boolean(
                legacyChoice?.requiresDomain &&
                  !unlockedDomains.has(legacyChoice.requiresDomain)
              );
              const eurShort = Boolean(d.upfrontEurCost && state.eur < d.upfrontEurCost);
              const infShort = Boolean(d.upfrontInfCost && state.inf < d.upfrontInfCost);
              const locked = domainLocked || eurShort || infShort;

              const costParts: string[] = [];
              if (d.upfrontEurCost) {
                costParts.push(`${Math.round(d.upfrontEurCost).toLocaleString('de-DE')} €`);
              }
              if (d.upfrontInfCost) {
                costParts.push(`${Math.round(d.upfrontInfCost).toLocaleString('de-DE')} INF`);
              }

              return (
                <button
                  key={d.id}
                  type="button"
                  disabled={locked}
                  onClick={() => onChoose(d.id)}
                  className={`group flex w-full flex-col gap-1 border px-4 py-3.5 text-left transition ${
                    locked
                      ? 'cursor-not-allowed border-[#C7BBA6] bg-[#DDD2BE]/45 opacity-60'
                      : 'border-[#C7BBA6] bg-[#DDD2BE]/80 hover:border-[#854D0E] hover:bg-[#DDD2BE]'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-display text-[15px] font-semibold text-[#1C1917] group-hover:text-[#854D0E]">
                      {String(idx + 1).padStart(2, '0')}. {d.label}
                    </span>

                    {costParts.length > 0 && (
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          locked ? 'text-[#991B1B]' : 'text-[#57534E]'
                        }`}
                      >
                        Verfahrenskosten: {costParts.join(' · ')}
                      </span>
                    )}
                  </div>

                  <p className="font-prose text-[14px] leading-relaxed text-[#3F3A34]">
                    {d.description}
                  </p>

                  {locked && (
                    <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-[#991B1B]">
                      <Lock className="h-3 w-3 shrink-0" />
                      <span>
                        {eurShort
                          ? 'Liquide Mittel für Verfahrenskosten nicht ausreichend'
                          : infShort
                          ? 'Nicht genügend Einfluss verfügbar'
                          : 'Erforderliche Konzernvoraussetzung fehlt'}
                      </span>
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

interface CharacterDialogModalProps {
  state: GameState;
  episode: CharacterDialogEpisode;
  responseLine?: string | null;
  onChoose: (choiceId: string) => void;
  onClose: () => void;
}

export const CharacterDialogModal: React.FC<CharacterDialogModalProps> = ({
  state,
  episode,
  responseLine,
  onChoose,
  onClose,
}) => {
  const charDef = CHARACTER_DEFS[episode.characterId];
  const charState = state.characters?.[episode.characterId];
  const unlockedDomains = getUnlockedDomainsForState(state);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F0E0C]/82 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="dossier-sheet dossier-modal-enter w-full max-w-2xl overflow-hidden border border-[#C7BBA6]">
        <header className="flex items-center justify-between border-b border-[#C7BBA6] bg-[#DDD2BE]/75 px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[#57534E]">
            <span className="font-semibold text-[#854D0E]">GESPRÄCHSPROTOKOLL</span>
            <span aria-hidden="true">·</span>
            <span>{episode.title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#57534E] transition hover:bg-[#DDD2BE] hover:text-[#1C1917]"
            aria-label="Schließen"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="space-y-5 p-6">
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <CharacterPortrait id={episode.characterId} size={84} />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-[#57534E]">
                <span className="font-display text-base font-bold text-[#1C1917]">
                  {charDef.name}
                </span>
                <span aria-hidden="true">·</span>
                <span>{charDef.title}</span>
                {charState?.mood && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Haltung: {charState.mood}</span>
                  </>
                )}
              </div>

              <p className="border-y border-[#C7BBA6] bg-[#DDD2BE]/65 px-4 py-3 font-prose text-[15.5px] italic leading-[1.68] text-[#1C1917]">
                {responseLine ? `„${responseLine}“` : `„${episode.line}“`}
              </p>
            </div>
          </div>

          {responseLine ? (
            <div className="flex justify-end border-t border-[#C7BBA6] pt-4">
              <button
                type="button"
                onClick={onClose}
                className="bg-[#854D0E] px-5 py-2.5 text-sm font-semibold text-[#FDFBF7] transition hover:bg-[#713F12]"
              >
                Gespräch beenden
              </button>
            </div>
          ) : (
            <div className="space-y-2 border-t border-[#C7BBA6] pt-4">
              {episode.choices.map((c, idx) => {
                const locked = Boolean(
                  c.requiresDomain && !unlockedDomains.has(c.requiresDomain)
                );
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={locked}
                    onClick={() => onChoose(c.id)}
                    className={`group flex w-full items-center justify-between gap-3 border px-4 py-3 text-left transition ${
                      locked
                        ? 'cursor-not-allowed border-[#C7BBA6] bg-[#DDD2BE]/40 text-[#57534E] opacity-60'
                        : 'border-[#C7BBA6] bg-[#DDD2BE]/80 text-[#1C1917] hover:border-[#854D0E] hover:bg-[#DDD2BE]'
                    }`}
                  >
                    <span className="font-prose text-[14.5px] font-semibold group-hover:text-[#854D0E]">
                      {String(idx + 1).padStart(2, '0')}. {c.label}
                    </span>
                    {locked && (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-[#991B1B]" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
