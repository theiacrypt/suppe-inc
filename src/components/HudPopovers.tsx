import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Euro,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  REGION_MAP,
  RESOURCE_POOL_DEFS,
} from '../data';
import { createInitialEquilibriumState } from '../engine/primitiveEngine';
import { soundEngine } from '../engine/sound';
import type { GameState, GovernanceMeasureId } from '../types/game';
import type { InstitutionId } from '../types/sandbox';

function fmtEur(n: number): string {
  return `${Math.round(n).toLocaleString('de-DE')} €`;
}

function fmtSignedEur(n: number): string {
  const prefix = n > 0 ? '+' : '';
  return `${prefix}${Math.round(n).toLocaleString('de-DE')} €`;
}

export interface FinanceQuickPopoverProps {
  state: GameState;
  onClose: () => void;
  onOpenRegionPriceHint?: () => void;
  onOpenComboLab?: () => void;
  onJumpToLaunderCandidate?: () => void;
  onAutoBuildLaundering?: () => void;
  onOpenUpgrades?: () => void;
}

export const FinanceQuickPopover: React.FC<FinanceQuickPopoverProps> = ({
  state,
  onClose,
  onOpenRegionPriceHint,
  onOpenComboLab,
  onJumpToLaunderCandidate,
  onAutoBuildLaundering,
  onOpenUpgrades,
}) => {
  const { finance, mods } = state;
  const eq = state.equilibrium ?? createInitialEquilibriumState();
  const margin = finance.profitMarginPct ?? 0;

  const activePools = RESOURCE_POOL_DEFS.map((def) => {
    const rt = state.resourcePools?.[def.poolId];
    return {
      def,
      amount: rt?.amount ?? 0,
      dailyProduced: rt?.dailyProduced ?? 0,
      dailyOutflow: rt?.dailyConvertedOrConsumed ?? 0,
      dailyCapacity: rt?.dailyCapacity ?? 0,
    };
  }).filter(
    (entry) =>
      entry.amount > 0.01 ||
      entry.dailyProduced > 0.01 ||
      entry.dailyOutflow > 0.01 ||
      entry.dailyCapacity > 0.01
  );

  return (
    <div
      className="fixed inset-0 z-[60] isolate flex items-start justify-center bg-[var(--bg-overlay)] px-3 pt-14 backdrop-blur-[2px] sm:justify-start sm:pl-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Kasse und Tagesbilanz"
    >
      <div
        className="dossier-sheet dossier-modal-enter flex max-h-[calc(100vh-80px)] w-full max-w-md flex-col overflow-hidden border border-[var(--border-subtle)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-4 py-3">
          <div>
            <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[var(--text-secondary)]">
              <Euro className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
              <span>Kasse &amp; Tagesbilanz · Tag {state.day}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
              <span className="font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums">
                {fmtEur(state.eur)}
              </span>
              <span
                className={`inline-flex items-center gap-0.5 font-mono text-xs font-semibold tabular-nums ${
                  finance.netProfitEur >= 0 ? 'text-[var(--status-success)]' : 'text-[var(--status-danger)]'
                }`}
              >
                {finance.netProfitEur >= 0 ? (
                  <TrendingUp className="h-3 w-3" />
                ) : (
                  <TrendingDown className="h-3 w-3" />
                )}
                {fmtSignedEur(finance.netProfitEur)}/T.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            aria-label="Schließen"
            className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5 text-xs">
          {/* Compact P&L */}
          <dl className="divide-y divide-[var(--border-subtle)]">
            <div className="flex items-center justify-between py-1">
              <dt className="font-prose text-[var(--text-primary)]">Bruttoumsatz</dt>
              <dd className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                {fmtEur(finance.grossRevenueEur)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1">
              <dt className="font-prose text-[var(--status-danger)]">
                Verderb ({(finance.avgSpoilageRate * 100).toFixed(1)} %)
              </dt>
              <dd className="font-mono font-semibold text-[var(--status-danger)] tabular-nums">
                −{fmtEur(finance.spoilageLossEur)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1 text-[11px] text-[var(--text-secondary)]">
              <dt>Standortmieten &amp; Pacht</dt>
              <dd className="font-mono tabular-nums">−{fmtEur(finance.rentEur)}</dd>
            </div>
            <div className="flex items-center justify-between py-1 text-[11px] text-[var(--text-secondary)]">
              <dt>Personal &amp; Küchenbetrieb</dt>
              <dd className="font-mono tabular-nums">−{fmtEur(finance.staffEur)}</dd>
            </div>
            <div className="flex items-center justify-between py-1 text-[11px] text-[var(--text-secondary)]">
              <dt>Rohstoffe &amp; Rezeptur</dt>
              <dd className="font-mono tabular-nums">−{fmtEur(finance.ingredientsEur ?? 0)}</dd>
            </div>
            <div className="flex items-center justify-between py-1 text-[11px] text-[var(--text-secondary)]">
              <dt>Logistik &amp; Transport</dt>
              <dd className="font-mono tabular-nums">−{fmtEur(finance.logisticsEur)}</dd>
            </div>
            {(finance.tributeEur ?? 0) > 0 && (
              <div className="flex items-center justify-between py-1 text-[11px] text-[var(--status-danger)]">
                <dt>Sonderabgaben &amp; Schutzgelder</dt>
                <dd className="font-mono tabular-nums">−{fmtEur(finance.tributeEur ?? 0)}</dd>
              </div>
            )}
            {(finance.oversightFinesEur ?? 0) > 0 && (
              <div className="flex items-center justify-between py-1 text-[11px] text-[var(--status-danger)]">
                <dt>Ordnungsbußgelder</dt>
                <dd className="font-mono tabular-nums">−{fmtEur(finance.oversightFinesEur ?? 0)}</dd>
              </div>
            )}
            {(finance.overdraftInterestEur ?? 0) > 0 && (
              <div className="flex items-center justify-between py-1 text-[11px] text-[var(--status-danger)]">
                <dt>Dispozins</dt>
                <dd className="font-mono tabular-nums">−{fmtEur(finance.overdraftInterestEur ?? 0)}</dd>
              </div>
            )}
            <div className="flex items-center justify-between py-1.5 font-semibold">
              <dt className="font-prose text-[var(--text-primary)]">Summe Aufwand</dt>
              <dd className="font-mono text-[var(--status-danger)] tabular-nums">
                −{fmtEur(finance.totalCostsEur)}
              </dd>
            </div>
          </dl>

          {/* Key operational metrics */}
          <div className="dossier-recessed grid grid-cols-3 gap-2 px-3 py-2.5">
            <div>
              <div className="text-[10px] text-[var(--text-secondary)]">Rendite</div>
              <div
                className={`font-mono text-xs font-semibold tabular-nums ${
                  margin >= 10
                    ? 'text-[var(--status-success)]'
                    : margin >= 0
                    ? 'text-[var(--accent-brass)]'
                    : 'text-[var(--status-danger)]'
                }`}
              >
                {margin.toFixed(1)} %
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-secondary)]">Portionen/T.</div>
              <div className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                {Math.round(finance.totalPortions).toLocaleString('de-DE')}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-secondary)]">Überlappung</div>
              <div className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                {(finance.cannibalizationPct ?? 0).toFixed(1)} %
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-secondary)]">Inkohärenz</div>
              <div className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                {Math.round(state.sandboxEngines?.physics?.incoherence ?? 0)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-secondary)]">Akteure aktiv</div>
              <div className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                {Object.values(state.sandboxEngines?.institutions ?? {}).filter((a) => a.stage === 'active' || a.stage === 'conflict').length}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-secondary)]">Hubs / Unterv.</div>
              <div
                className={`font-mono text-xs font-semibold tabular-nums ${
                  (finance.undersuppliedCount ?? 0) > 0 ? 'text-[var(--status-danger)]' : 'text-[var(--text-primary)]'
                }`}
              >
                {(finance.avgHubUtilizationPct ?? 0).toFixed(0)} % · {finance.undersuppliedCount ?? 0}
              </div>
            </div>
          </div>

          {/* Active market equilibria */}
          <div className="grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-[11px]">
            <div>
              <div className="text-[10px] text-[var(--text-secondary)]">Vertrauen</div>
              <div
                className={`font-mono font-semibold tabular-nums ${
                  eq.trustFactor < 0.8
                    ? 'text-[var(--status-danger)]'
                    : eq.trustFactor < 0.94
                    ? 'text-[var(--accent-brass)]'
                    : 'text-[var(--status-success)]'
                }`}
              >
                {Math.round(eq.trustFactor * 100)} %
              </div>
              {(mods.trustProtection ?? 0) > 0 && (
                <div className="text-[9.5px] text-[var(--text-secondary)]">
                  Schutz −{Math.round((mods.trustProtection ?? 0) * 100)} %
                </div>
              )}
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-secondary)]">Konkurrenz</div>
              <div
                className={`font-mono font-semibold tabular-nums ${
                  eq.competitionFrictionPct >= 14
                    ? 'text-[var(--status-danger)]'
                    : eq.competitionFrictionPct >= 6
                    ? 'text-[var(--accent-brass)]'
                    : 'text-[var(--text-primary)]'
                }`}
              >
                +{eq.competitionFrictionPct.toFixed(1).replace('.', ',')} Pkt.
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-secondary)]">Liquidität</div>
              <div
                className={`font-mono font-semibold tabular-nums ${
                  eq.liquidityStress.active ? 'text-[var(--status-danger)]' : 'text-[var(--status-success)]'
                }`}
              >
                {eq.liquidityStress.active
                  ? `Dispo (${eq.liquidityStress.runwayDays.toFixed(1)} T.)`
                  : 'Stabil'}
              </div>
            </div>
          </div>

          {/* Secondary resource pools (only when active) */}
          {activePools.length > 0 && (
            <div className="border-t border-[var(--border-subtle)] pt-2.5">
              <div className="mb-1.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                Sonderbestände &amp; Nebenkonten
              </div>
              <div className="divide-y divide-[var(--border-subtle)]">
                {activePools.map((entry) => {
                  const isShadowStall =
                    entry.def.poolId === 'shadow_cash' &&
                    entry.amount >= 100 &&
                    entry.dailyProduced > entry.dailyOutflow;
                  return (
                    <div key={entry.def.poolId} className="py-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <div>
                          <span className="font-semibold text-[var(--text-primary)]">{entry.def.label}</span>
                          {entry.def.unsecuredOnCrackdown && (
                            <span className="ml-1.5 text-[10px] text-[var(--status-danger)]">pfändbar</span>
                          )}
                        </div>
                        <div className="text-right font-mono text-[10.5px] tabular-nums">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {Math.round(entry.amount).toLocaleString('de-DE')} {entry.def.unit}
                          </span>
                          <span className="ml-1 text-[var(--text-secondary)]">
                            (+{entry.dailyProduced.toFixed(0)}/−{entry.dailyOutflow.toFixed(0)})
                          </span>
                        </div>
                      </div>
                      {isShadowStall && (
                        <div className="mt-1.5 border border-[var(--accent-brass)]/60 bg-[var(--accent-brass-soft)] px-2.5 py-2 text-[11px] leading-snug text-[var(--text-primary)]">
                          <div className="flex items-start gap-1.5">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-brass)]" />
                            <span>
                              <strong>Was tun?</strong> Es kommt mehr Schwarzgeld rein (+
                              {Math.round(entry.dailyProduced)} €/T.), als abgebaut wird (−
                              {Math.round(entry.dailyOutflow)} €/T.). Wähle in einer Filiale die
                              Spezialrolle <strong>Schatten-Waschküche</strong> (+380 €/T.) oder
                              das Modul <strong>Hinterzimmer-Safe</strong> (+180 €/T.).
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {onAutoBuildLaundering && (
                              <button
                                type="button"
                                onClick={() => {
                                  soundEngine.playClick();
                                  onAutoBuildLaundering();
                                }}
                                className="border border-[var(--accent-brass)] bg-[var(--accent-brass)] px-2.5 py-1 text-[10.5px] font-bold text-[var(--text-primary)] transition hover:bg-[var(--accent-brass-hover)] cursor-pointer"
                              >
                                Wasch-Netz auto-ausbauen
                              </button>
                            )}
                            {onJumpToLaunderCandidate && (
                              <button
                                type="button"
                                onClick={() => {
                                  soundEngine.playClick();
                                  onClose();
                                  onJumpToLaunderCandidate();
                                }}
                                className="border border-[var(--border-strong)] bg-[var(--text-primary)] px-2.5 py-1 text-[10.5px] font-semibold text-[var(--bg-surface)] transition hover:bg-[var(--text-secondary)]"
                              >
                                Filiale umrüsten
                              </button>
                            )}
                            {onOpenUpgrades && (
                              <button
                                type="button"
                                onClick={() => {
                                  soundEngine.playClick();
                                  onClose();
                                  onOpenUpgrades();
                                }}
                                className="border border-[var(--accent-brass)]/60 bg-[var(--bg-surface)] px-2.5 py-1 text-[10.5px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
                              >
                                Tarnungs-Upgrades
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Contextual direct actions */}
          <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-2.5">
            {onOpenRegionPriceHint && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onClose();
                  onOpenRegionPriceHint();
                }}
                className="flex-1 border border-[var(--border-strong)] bg-[var(--text-primary)] px-3 py-1.5 text-[11px] font-semibold text-[var(--bg-surface)] transition hover:bg-[var(--text-secondary)]"
              >
                Preise anpassen
              </button>
            )}
            {onOpenComboLab && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onClose();
                  onOpenComboLab();
                }}
                className="flex-1 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
              >
                Rezeptur &amp; Haltbarkeit
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export interface OversightQuickPopoverProps {
  state: GameState;
  onClose: () => void;
  onStartPreventionMeasure?: (measureId: GovernanceMeasureId) => void;
  onJumpToFacility?: (facilityId: string, regionId: string) => void;
  onJumpToRegion?: (regionId: string) => void;
  onOpenUpgrades?: () => void;
}

const INSTITUTION_INWORLD_FLAVOR: Record<InstitutionId, string> = {
  bernd: 'Dr. Bernd trägt ein Klemmbrett, ein Laserthermometer und eine auffällig feste Meinung zur Raumtemperatur.',
  finanzamt: 'Die Betriebsprüfung zählt Belege, Kassenbons und verdächtig runde Abschreibungen nach.',
  wissenschaft: 'Mehrere Institute haben eigene Messkoffer aufgebaut und diskutieren lautstark über deine Proben.',
  versicherer: 'Der Sachverständige blättert nervös in der Brandschutz- und Produkthaftungsklausel.',
  who: 'Ein internationales Gremium fragt höflich, warum ganze Landstriche dieselbe Brühe verlangen.',
  geheimdienst: 'Referat VII-B hört mit, sammelt Funkprotokolle und parkt Lieferwagen ohne Firmenlogo vor dem Werk.',
  kartellamt: 'Die Wettbewerbshüter messen deinen Marktanteil mit einem bemerkenswert scharfen Lineal.',
  umwelt: 'Das Umweltamt entnimmt regelmäßig Proben aus dem Abfluss und schüttelt dabei stumm den Kopf.',
  eu: 'In Brüssel arbeitet ein Unterausschuss an einer 400-seitigen Durchführungsverordnung für Suppenkellen.',
  un: 'Der Sonderberichterstatter sucht noch nach einem diplomatischen Wort für deine Suppen-Dominanz.',
};

const CONFLICT_FLAVOR_LINES = [
  'Beide Stellen streiten seit Tagen darüber, wer zuerst stempeln darf.',
  'Die Ordner wandern unentschieden zwischen zwei Dienststellen hin und her.',
  'Man hat eine gemeinsame Arbeitsgruppe gegründet — die Akte liegt vorerst still.',
  'Beide Häuser berufen sich auf sich gegenseitig ausschließende Zuständigkeiten.',
];

function getConflictFlavor(conflictId: string, idx: number): string {
  let hash = idx;
  for (let i = 0; i < conflictId.length; i++) {
    hash = (hash * 31 + conflictId.charCodeAt(i)) >>> 0;
  }
  return CONFLICT_FLAVOR_LINES[hash % CONFLICT_FLAVOR_LINES.length];
}

export const OversightQuickPopover: React.FC<OversightQuickPopoverProps> = ({
  state,
  onClose,
  onOpenUpgrades,
}) => {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpanded = (id: string) => {
    soundEngine.playClick();
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const institutions = state.sandboxEngines?.institutions;
  const gdInst = institutions?.geheimdienst;
  const gdAttention = gdInst?.attention ?? 0;
  const intelLevel = gdAttention >= 65 ? 3 : gdAttention >= 35 ? 2 : gdAttention >= 15 ? 1 : 0;
  const intelRevealed = Boolean(state.sandboxEngines?.intel?.intelRevealed);

  const visibleAll = institutions
    ? Object.values(institutions).filter((inst) => {
        if (inst.stage === 'dormant') return false;
        if (inst.id === 'geheimdienst' && !intelRevealed) return false;
        return true;
      })
    : [];

  const visibleConflicts = (state.sandboxEngines?.conflicts ?? []).filter((c) => {
    if (intelRevealed) return true;
    return c.pair[0] !== 'geheimdienst' && c.pair[1] !== 'geheimdienst';
  });

  // Deduplicate: institutions already shown in Kompetenzstreits do not repeat as standalone cards
  const conflictInstitutionIds = new Set<InstitutionId>();
  for (const c of visibleConflicts) {
    conflictInstitutionIds.add(c.pair[0]);
    conflictInstitutionIds.add(c.pair[1]);
  }

  const acuteInstitutions = visibleAll.filter((i) => i.stage === 'active');
  const watchingInstitutions = visibleAll.filter(
    (i) => i.stage === 'watching' && !conflictInstitutionIds.has(i.id)
  );
  const counteredInstitutions = visibleAll.filter((i) => i.stage === 'countered');

  // Honest count matching the top-bar Shield badge (active + conflict, excluding countered/watching)
  const activeCount = visibleAll.filter(
    (i) => i.stage === 'active' || i.stage === 'conflict'
  ).length;

  const sealedRegionEntries = Object.entries(
    state.governance?.probation?.sealedRegionsUntilDay ?? {}
  )
    .filter(([, untilDay]) => untilDay > state.day)
    .map(([regionId, untilDay]) => ({
      regionId,
      name: REGION_MAP[regionId]?.name ?? regionId,
      daysLeft: Math.max(1, untilDay - state.day),
    }));

  const isEmpty =
    acuteInstitutions.length === 0 &&
    visibleConflicts.length === 0 &&
    watchingInstitutions.length === 0 &&
    counteredInstitutions.length === 0;

  return (
    <div
      className="fixed inset-0 z-[60] isolate flex items-start justify-center bg-[var(--bg-overlay)] px-3 pt-14 backdrop-blur-[2px] sm:justify-start sm:pl-16"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Behörden-Akte"
    >
      <div
        className="dossier-sheet dossier-modal-enter flex max-h-[calc(100vh-80px)] w-full max-w-lg flex-col overflow-hidden border border-[var(--border-subtle)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-4 py-3">
          <div>
            <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[var(--text-secondary)]">
              <ShieldAlert className="h-3.5 w-3.5 text-[var(--status-danger)]" />
              <span>Behörden-Akte · {state.companyName}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
              <span className="font-display text-base font-bold text-[var(--text-primary)]">
                {activeCount > 0
                  ? `${activeCount} ${activeCount === 1 ? 'aktive Stelle' : 'aktive Stellen'}`
                  : 'Keine akuten Ermittlungen'}
              </span>
              {sealedRegionEntries.length > 0 && (
                <span className="text-xs font-medium text-[var(--status-danger)]">
                  · {sealedRegionEntries.length} {sealedRegionEntries.length === 1 ? 'Sperrgebiet' : 'Sperrgebiete'}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            aria-label="Schließen"
            className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5 text-xs">
          {/* Sealed regions */}
          {sealedRegionEntries.length > 0 && (
            <div className="dossier-recessed border border-[var(--status-danger)]/30 px-3 py-2">
              <div className="font-mono text-[10px] font-semibold text-[var(--status-danger)]">
                Sperrgebiete
              </div>
              <div className="mt-0.5 text-[11.5px] font-semibold text-[var(--text-primary)]">
                {sealedRegionEntries.map((s) => `${s.name} (${s.daysLeft} T.)`).join(', ')}
              </div>
            </div>
          )}

          {isEmpty && (
            <div className="dossier-recessed px-3.5 py-4 text-center text-[var(--text-secondary)]">
              <p className="font-prose text-[12.5px] leading-relaxed">
                Auf dem Schreibtisch liegt aktuell keine offene Akte. Die zuständigen Stellen
                haben bislang keinen Anlass für ein eigenes Aktenzeichen gefunden.
              </p>
            </div>
          )}

          {/* 1. Akute Ermittlungen (always open, actionable) */}
          {acuteInstitutions.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wide text-[var(--status-danger)]">
                Akute Ermittlungen
              </div>
              <div className="space-y-1.5">
                {acuteInstitutions.map((inst) => (
                  <div
                    key={inst.id}
                    className={`border px-3 py-2.5 ${
                      inst.id === 'geheimdienst'
                        ? 'border-[var(--accent-brass)]/65 bg-[var(--bg-surface-hover)]'
                        : 'border-[var(--status-danger)]/35 bg-[var(--bg-surface-hover)]/75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-[13.5px] font-bold text-[var(--text-primary)]">
                        {inst.name}
                      </span>
                      <span className="shrink-0 font-mono text-[9.5px] font-semibold uppercase tracking-wide text-[var(--status-danger)]">
                        Ermittelt
                      </span>
                    </div>
                    <p className="mt-1 font-prose text-[11.5px] leading-snug text-[var(--text-secondary)]">
                      {INSTITUTION_INWORLD_FLAVOR[inst.id]}
                    </p>
                    {onOpenUpgrades && (
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          onClose();
                          onOpenUpgrades();
                        }}
                        className="mt-2 inline-flex items-center gap-1 border border-[var(--accent-brass)]/60 bg-[var(--bg-surface-recessed)] px-2.5 py-1 text-[10.5px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
                      >
                        <Crosshair className="h-3 w-3 text-[var(--accent-brass)]" />
                        Konter im Upgrade-Baum prüfen
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. Kompetenzstreits (deduplicated, shown once with varied dry reason) */}
          {visibleConflicts.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wide text-[var(--status-info)]">
                Kompetenzstreits ({visibleConflicts.length})
              </div>
              <div className="divide-y divide-[var(--border-subtle)]/80 border border-[var(--border-subtle)] bg-[var(--bg-surface-hover)]/60">
                {visibleConflicts.map((c, idx) => {
                  const key = `conflict_${c.id}`;
                  const isOpen = Boolean(expandedIds[key]);
                  const leftName = institutions?.[c.pair[0]]?.shortLabel ?? c.pair[0];
                  const rightName = institutions?.[c.pair[1]]?.shortLabel ?? c.pair[1];
                  return (
                    <div key={c.id}>
                      <button
                        type="button"
                        onClick={() => toggleExpanded(key)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition hover:bg-[var(--bg-surface-recessed)]"
                      >
                        <span className="truncate font-semibold text-[var(--text-primary)]">
                          {leftName} vs. {rightName}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          <span className="font-mono text-[9.5px] font-semibold uppercase tracking-wide text-[var(--status-info)]">
                            Blockiert sich
                          </span>
                          {isOpen ? (
                            <ChevronUp className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          )}
                        </span>
                      </button>
                      {isOpen && (
                        <div className="border-t border-[var(--border-subtle)]/50 bg-[var(--bg-surface)]/70 px-3 py-2 font-prose text-[11.5px] leading-snug text-[var(--text-secondary)]">
                          {getConflictFlavor(c.id, idx)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Unter Beobachtung (compact 1-line accordion) */}
          {watchingInstitutions.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                Unter Beobachtung ({watchingInstitutions.length})
              </div>
              <div className="divide-y divide-[var(--border-subtle)]/80 border border-[var(--border-subtle)] bg-[var(--bg-surface-hover)]/50">
                {watchingInstitutions.map((inst) => {
                  const isOpen = Boolean(expandedIds[inst.id]);
                  return (
                    <div key={inst.id}>
                      <button
                        type="button"
                        onClick={() => toggleExpanded(inst.id)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition hover:bg-[var(--bg-surface-recessed)]"
                      >
                        <span className="truncate font-semibold text-[var(--text-primary)]">
                          {inst.name}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          <span className="font-mono text-[9.5px] font-semibold uppercase tracking-wide text-[var(--accent-brass)]">
                            Beobachtet
                          </span>
                          {isOpen ? (
                            <ChevronUp className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          )}
                        </span>
                      </button>
                      {isOpen && (
                        <div className="border-t border-[var(--border-subtle)]/50 bg-[var(--bg-surface)]/70 px-3 py-2 font-prose text-[11.5px] leading-snug text-[var(--text-secondary)]">
                          {INSTITUTION_INWORLD_FLAVOR[inst.id]}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. Erledigt / Ausgekontert (compact checked-off footer) */}
          {counteredInstitutions.length > 0 && (
            <div className="border-t border-[var(--border-subtle)] pt-2.5">
              <div className="space-y-1">
                {counteredInstitutions.map((inst) => (
                  <div
                    key={inst.id}
                    className="flex items-center gap-1.5 text-[11px] text-[var(--status-success)]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      <span className="font-semibold">Ausgekontert:</span> {inst.shortLabel}
                      {inst.counteredByLabel ? ` · ${inst.counteredByLabel}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. Geschwärzte Fußnote (ab intelLevel >= 2 vor Enttarnung) */}
          {!intelRevealed && intelLevel >= 2 && (
            <div className="border-t border-dashed border-[var(--border-subtle)] pt-2.5">
              <div className="font-mono text-[10px] text-[var(--text-secondary)]">
                [Aktenzeichen entfernt] — Vorgang <span className="intel-redacted-block inline-block px-1 align-middle">██████</span> nicht einsehbar.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
