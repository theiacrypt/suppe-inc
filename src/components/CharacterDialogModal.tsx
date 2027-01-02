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

/** Crisp stylized portraits for recurring Suppe Inc. personalities */
export const CharacterPortrait: React.FC<{ id: CharacterId; size?: number }> = ({
  id,
  size = 84,
}) => {
  return (
    <img
      src={`/sprites/${id}.png`}
      width={size}
      height={size}
      alt={CHARACTER_DEFS[id].name}
      className="pixel-art shrink-0 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] object-contain"
    />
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="enforcement-modal-title"
    >
      <div className="dossier-sheet dossier-modal-enter flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden border border-[var(--border-subtle)]">
        {/* Official Enforcement Header */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-6 py-4">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--status-danger)]">AUFSICHTSBEHÖRDE</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Tag {notice?.day ?? state.day}</span>
          </div>

          <span className="border border-[var(--status-danger)]/70 px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-[var(--status-danger)]">
            VOLLSTRECKUNG
          </span>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Signatory + Title */}
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <CharacterPortrait id={charId} size={76} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                <span>{char.name}</span>
                <span aria-hidden="true">·</span>
                <span>{char.title}</span>
                {notice?.triggerReason && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[var(--status-danger)]">
                      {notice.triggerReason === 'single_site_default'
                        ? 'Einzelstandort-Verzug'
                        : 'Regionales Schwerpunkt-Quorum'}
                    </span>
                  </>
                )}
              </div>
              <h2
                id="enforcement-modal-title"
                className="mt-1 font-display text-xl font-bold leading-snug text-[var(--text-primary)] sm:text-2xl"
              >
                {notice
                  ? notice.triggerReason === 'single_site_default'
                    ? 'Standort-Vollstreckung & Betriebsauflagen'
                    : 'Regionaler Vollstreckungs-Bescheid'
                  : arc?.title ?? 'Behördliche Zwangsmaßnahme'}
              </h2>
              <p className="mt-1.5 font-prose text-[15px] leading-[1.65] text-[var(--text-primary)]">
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
            <div className="border-y border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)]">
              <div className="grid divide-y divide-[var(--border-subtle)] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                <div className="p-3.5">
                  <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                    Versiegelte Betriebsstätten
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--status-danger)]">
                    −{notice.seizedFacilitiesCount} Standorte
                  </div>
                  <div className="mt-0.5 font-prose text-[13px] text-[var(--text-secondary)]">
                    {notice.remainingFacilitiesCount} Anlagen aktiv · Fixkosten geschlossener
                    Betriebe sofort entfallen
                  </div>
                </div>

                <div className="p-3.5">
                  <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                    Kassenpfändung &amp; Schutzsockel
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--status-danger)]">
                    −{Math.round(notice.confiscatedEur).toLocaleString('de-DE')} €
                  </div>
                  <div className="mt-0.5 font-prose text-[13px] text-[var(--status-success)]">
                    Betriebskapital-Sockel geschützt:{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {Math.round(notice.protectedFloorEur).toLocaleString('de-DE')} €
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                <div className="p-3.5">
                  <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                    Regionale Standortsperren ({notice.sealedDays} Tage)
                  </div>
                  <div className="mt-1 font-prose text-[14px] font-semibold text-[var(--text-primary)]">
                    {affectedRegionNames.length > 0
                      ? affectedRegionNames.join(' · ')
                      : 'Kernmarkt'}
                  </div>
                </div>

                <div className="p-3.5">
                  <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                    Bewährungsaufsicht ({notice.probationDays} Tage)
                  </div>
                  <div className="mt-1 font-prose text-[14px] text-[var(--text-primary)]">
                    Standort-Exponiertheit bereinigt · Neue Aufsicht 30 Tage gedämpft
                  </div>
                </div>
              </div>

              {notice.confiscatedPools.length > 0 && (
                <div className="border-t border-[var(--border-subtle)] px-3.5 py-2.5 font-mono text-xs text-[var(--status-danger)]">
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
            <div className="font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
              Vorgehensweise wählen
            </div>

            {directives.map((d, idx) => {
              const legacyChoice = arc?.choices.find((c) => c.id === d.id);
              const domainLocked = Boolean(
                legacyChoice?.requiresDomain &&
                  !unlockedDomains.has(legacyChoice.requiresDomain)
              );
              const eurShort = Boolean(d.upfrontEurCost && state.eur < d.upfrontEurCost);
              const locked = domainLocked || eurShort;

              const costParts: string[] = [];
              if (d.upfrontEurCost) {
                costParts.push(`${Math.round(d.upfrontEurCost).toLocaleString('de-DE')} €`);
              }

              return (
                <button
                  key={d.id}
                  type="button"
                  disabled={locked}
                  onClick={() => onChoose(d.id)}
                  className={`group flex w-full flex-col gap-1 border px-4 py-3.5 text-left transition ${
                    locked
                      ? 'cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)]/60 opacity-60'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] hover:border-[var(--accent-brass)] hover:bg-[var(--bg-surface-recessed)]'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-display text-[15px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-brass)]">
                      {String(idx + 1).padStart(2, '0')}. {d.label}
                    </span>

                    {costParts.length > 0 && (
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          locked ? 'text-[var(--status-danger)]' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Verfahrenskosten: {costParts.join(' · ')}
                      </span>
                    )}
                  </div>

                  <p className="font-prose text-[14px] leading-relaxed text-[var(--text-secondary)]">
                    {d.description}
                  </p>

                  {locked && (
                    <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-[var(--status-danger)]">
                      <Lock className="h-3 w-3 shrink-0" />
                      <span>
                        {eurShort
                          ? 'Liquide Mittel für Verfahrenskosten nicht ausreichend'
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="dossier-sheet dossier-modal-enter w-full max-w-2xl overflow-hidden border border-[var(--border-subtle)]">
        <header className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--accent-brass)]">GESPRÄCH</span>
            <span aria-hidden="true">·</span>
            <span>{episode.title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-recessed)] hover:text-[var(--text-primary)]"
            aria-label="Schließen"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="space-y-5 p-6">
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <CharacterPortrait id={episode.characterId} size={84} />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-[var(--text-secondary)]">
                <span className="font-display text-base font-bold text-[var(--text-primary)]">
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

              <p className="border-y border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-4 py-3 font-prose text-[15.5px] italic leading-[1.68] text-[var(--text-primary)]">
                {responseLine ? `„${responseLine}“` : `„${episode.line}“`}
              </p>
            </div>
          </div>

          {responseLine ? (
            <div className="flex justify-end border-t border-[var(--border-subtle)] pt-4">
              <button
                type="button"
                onClick={onClose}
                className="bg-[var(--accent-brass)] px-5 py-2.5 text-sm font-semibold text-[var(--text-on-accent)] transition hover:bg-[var(--accent-brass-hover)]"
              >
                Gespräch beenden
              </button>
            </div>
          ) : (
            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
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
                        ? 'cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)]/40 text-[var(--text-secondary)] opacity-60'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] text-[var(--text-primary)] hover:border-[var(--accent-brass)] hover:bg-[var(--bg-surface-recessed)]'
                    }`}
                  >
                    <span className="font-prose text-[14.5px] font-semibold group-hover:text-[var(--accent-brass)]">
                      {String(idx + 1).padStart(2, '0')}. {c.label}
                    </span>
                    {locked && (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger)]" />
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
