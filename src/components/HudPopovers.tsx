import React from 'react';
import {
  AlertTriangle,
  Crosshair,
  Euro,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  FACILITY_TIER_LABELS,
  REGION_MAP,
  RESOURCE_POOL_DEFS,
} from '../data';
import { formatAuditFindingForUi } from '../engine/auditFormatter';
import {
  createInitialGovernanceState,
  getGovernanceMeasureQuote,
  getSkepticismEffectiveness,
  getSkepticismLabel,
  GOVERNANCE_MEASURE_DEFS,
} from '../engine/chaosEngine';
import { createInitialEquilibriumState } from '../engine/primitiveEngine';
import { soundEngine } from '../engine/sound';
import type { GameState, GovernanceMeasureId } from '../types/game';

function fmtEur(n: number): string {
  return `${Math.round(n).toLocaleString('de-DE')} €`;
}

function fmtSignedEur(n: number): string {
  const prefix = n > 0 ? '+' : '';
  return `${prefix}${Math.round(n).toLocaleString('de-DE')} €`;
}

const MEASURE_ORDER: GovernanceMeasureId[] = [
  'chargen_rueckruf',
  'compliance_etat',
  'standort_umbau',
];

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
      className="fixed inset-0 z-40 flex items-start justify-center bg-[#0F0E0C]/55 px-3 pt-14 backdrop-blur-[2px] sm:justify-start sm:pl-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Kasse und Tagesbilanz"
    >
      <div
        className="dossier-sheet dossier-modal-enter flex max-h-[calc(100vh-80px)] w-full max-w-md flex-col overflow-hidden border border-[#C7BBA6] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#C7BBA6] bg-[#DDD2BE]/80 px-4 py-3">
          <div>
            <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[#57534E]">
              <Euro className="h-3.5 w-3.5 text-[#854D0E]" />
              <span>Kasse &amp; Tagesbilanz · Tag {state.day}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
              <span className="font-mono text-lg font-bold text-[#1C1917] tabular-nums">
                {fmtEur(state.eur)}
              </span>
              <span
                className={`inline-flex items-center gap-0.5 font-mono text-xs font-semibold tabular-nums ${
                  finance.netProfitEur >= 0 ? 'text-[#14532D]' : 'text-[#991B1B]'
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
            className="border border-[#C7BBA6] bg-[#E3DAC9] p-1 text-[#1C1917] transition hover:border-[#854D0E]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5 text-xs">
          {/* Compact P&L */}
          <dl className="divide-y divide-[#C7BBA6]/70">
            <div className="flex items-center justify-between py-1">
              <dt className="font-prose text-[#1C1917]">Bruttoumsatz</dt>
              <dd className="font-mono font-semibold text-[#1C1917] tabular-nums">
                {fmtEur(finance.grossRevenueEur)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1">
              <dt className="font-prose text-[#991B1B]">
                Verderb ({(finance.avgSpoilageRate * 100).toFixed(1)} %)
              </dt>
              <dd className="font-mono font-semibold text-[#991B1B] tabular-nums">
                −{fmtEur(finance.spoilageLossEur)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1 text-[11px] text-[#57534E]">
              <dt>Standortmieten &amp; Pacht</dt>
              <dd className="font-mono tabular-nums">−{fmtEur(finance.rentEur)}</dd>
            </div>
            <div className="flex items-center justify-between py-1 text-[11px] text-[#57534E]">
              <dt>Personal &amp; Küchenbetrieb</dt>
              <dd className="font-mono tabular-nums">−{fmtEur(finance.staffEur)}</dd>
            </div>
            <div className="flex items-center justify-between py-1 text-[11px] text-[#57534E]">
              <dt>Rohstoffe &amp; Rezeptur</dt>
              <dd className="font-mono tabular-nums">−{fmtEur(finance.ingredientsEur ?? 0)}</dd>
            </div>
            <div className="flex items-center justify-between py-1 text-[11px] text-[#57534E]">
              <dt>Logistik &amp; Transport</dt>
              <dd className="font-mono tabular-nums">−{fmtEur(finance.logisticsEur)}</dd>
            </div>
            {(finance.tributeEur ?? 0) > 0 && (
              <div className="flex items-center justify-between py-1 text-[11px] text-[#991B1B]">
                <dt>Sonderabgaben &amp; Schutzgelder</dt>
                <dd className="font-mono tabular-nums">−{fmtEur(finance.tributeEur ?? 0)}</dd>
              </div>
            )}
            {(finance.oversightFinesEur ?? 0) > 0 && (
              <div className="flex items-center justify-between py-1 text-[11px] text-[#991B1B]">
                <dt>Ordnungsbußgelder</dt>
                <dd className="font-mono tabular-nums">−{fmtEur(finance.oversightFinesEur ?? 0)}</dd>
              </div>
            )}
            {(finance.overdraftInterestEur ?? 0) > 0 && (
              <div className="flex items-center justify-between py-1 text-[11px] text-[#991B1B]">
                <dt>Dispozins</dt>
                <dd className="font-mono tabular-nums">−{fmtEur(finance.overdraftInterestEur ?? 0)}</dd>
              </div>
            )}
            <div className="flex items-center justify-between py-1.5 font-semibold">
              <dt className="font-prose text-[#1C1917]">Summe Aufwand</dt>
              <dd className="font-mono text-[#991B1B] tabular-nums">
                −{fmtEur(finance.totalCostsEur)}
              </dd>
            </div>
          </dl>

          {/* Key operational metrics */}
          <div className="dossier-recessed grid grid-cols-3 gap-2 px-3 py-2.5">
            <div>
              <div className="text-[10px] text-[#57534E]">Rendite</div>
              <div
                className={`font-mono text-xs font-semibold tabular-nums ${
                  margin >= 10
                    ? 'text-[#14532D]'
                    : margin >= 0
                    ? 'text-[#854D0E]'
                    : 'text-[#991B1B]'
                }`}
              >
                {margin.toFixed(1)} %
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#57534E]">Portionen/T.</div>
              <div className="font-mono text-xs font-semibold text-[#1C1917] tabular-nums">
                {Math.round(finance.totalPortions).toLocaleString('de-DE')}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#57534E]">Überlappung</div>
              <div className="font-mono text-xs font-semibold text-[#1C1917] tabular-nums">
                {(finance.cannibalizationPct ?? 0).toFixed(1)} %
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#57534E]">Inkohärenz</div>
              <div className="font-mono text-xs font-semibold text-[#1C1917] tabular-nums">
                {Math.round(state.sandboxEngines?.physics?.incoherence ?? 0)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#57534E]">Akteure aktiv</div>
              <div className="font-mono text-xs font-semibold text-[#1C1917] tabular-nums">
                {Object.values(state.sandboxEngines?.institutions ?? {}).filter((a) => a.stage === 'active' || a.stage === 'conflict').length}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#57534E]">Hubs / Unterv.</div>
              <div
                className={`font-mono text-xs font-semibold tabular-nums ${
                  (finance.undersuppliedCount ?? 0) > 0 ? 'text-[#991B1B]' : 'text-[#1C1917]'
                }`}
              >
                {(finance.avgHubUtilizationPct ?? 0).toFixed(0)} % · {finance.undersuppliedCount ?? 0}
              </div>
            </div>
          </div>

          {/* Active market equilibria */}
          <div className="grid grid-cols-3 gap-2 border-t border-[#C7BBA6] pt-2.5 text-[11px]">
            <div>
              <div className="text-[10px] text-[#57534E]">Vertrauen</div>
              <div
                className={`font-mono font-semibold tabular-nums ${
                  eq.trustFactor < 0.8
                    ? 'text-[#991B1B]'
                    : eq.trustFactor < 0.94
                    ? 'text-[#854D0E]'
                    : 'text-[#14532D]'
                }`}
              >
                {Math.round(eq.trustFactor * 100)} %
              </div>
              {(mods.trustProtection ?? 0) > 0 && (
                <div className="text-[9.5px] text-[#57534E]">
                  Schutz −{Math.round((mods.trustProtection ?? 0) * 100)} %
                </div>
              )}
            </div>
            <div>
              <div className="text-[10px] text-[#57534E]">Konkurrenz</div>
              <div
                className={`font-mono font-semibold tabular-nums ${
                  eq.competitionFrictionPct >= 14
                    ? 'text-[#991B1B]'
                    : eq.competitionFrictionPct >= 6
                    ? 'text-[#854D0E]'
                    : 'text-[#1C1917]'
                }`}
              >
                +{eq.competitionFrictionPct.toFixed(1).replace('.', ',')} Pkt.
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#57534E]">Liquidität</div>
              <div
                className={`font-mono font-semibold tabular-nums ${
                  eq.liquidityStress.active ? 'text-[#991B1B]' : 'text-[#14532D]'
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
            <div className="border-t border-[#C7BBA6] pt-2.5">
              <div className="mb-1.5 font-mono text-[10px] font-semibold text-[#57534E]">
                Sonderbestände &amp; Nebenkonten
              </div>
              <div className="divide-y divide-[#C7BBA6]/60">
                {activePools.map((entry) => {
                  const isShadowStall =
                    entry.def.poolId === 'shadow_cash' &&
                    entry.amount >= 100 &&
                    entry.dailyProduced > entry.dailyOutflow;
                  return (
                    <div key={entry.def.poolId} className="py-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <div>
                          <span className="font-semibold text-[#1C1917]">{entry.def.label}</span>
                          {entry.def.unsecuredOnCrackdown && (
                            <span className="ml-1.5 text-[10px] text-[#991B1B]">pfändbar</span>
                          )}
                        </div>
                        <div className="text-right font-mono text-[10.5px] tabular-nums">
                          <span className="font-semibold text-[#1C1917]">
                            {Math.round(entry.amount).toLocaleString('de-DE')} {entry.def.unit}
                          </span>
                          <span className="ml-1 text-[#57534E]">
                            (+{entry.dailyProduced.toFixed(0)}/−{entry.dailyOutflow.toFixed(0)})
                          </span>
                        </div>
                      </div>
                      {isShadowStall && (
                        <div className="mt-1.5 border border-[#854D0E]/55 bg-[#EFE3C8] px-2.5 py-2 text-[11px] leading-snug text-[#1C1917]">
                          <div className="flex items-start gap-1.5">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#854D0E]" />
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
                                className="border border-[#B45309] bg-[#D97706] px-2.5 py-1 text-[10.5px] font-bold text-[#1C1917] transition hover:bg-[#F59E0B] cursor-pointer"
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
                                className="border border-[#1C1917] bg-[#1C1917] px-2.5 py-1 text-[10.5px] font-semibold text-[#F5EFE4] transition hover:bg-[#312C27]"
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
                                className="border border-[#854D0E]/60 bg-[#E3DAC9] px-2.5 py-1 text-[10.5px] font-semibold text-[#1C1917] transition hover:border-[#854D0E]"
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
          <div className="flex flex-wrap gap-2 border-t border-[#C7BBA6] pt-2.5">
            {onOpenRegionPriceHint && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onClose();
                  onOpenRegionPriceHint();
                }}
                className="flex-1 border border-[#1C1917] bg-[#1C1917] px-3 py-1.5 text-[11px] font-semibold text-[#F5EFE4] transition hover:bg-[#312C27]"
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
                className="flex-1 border border-[#C7BBA6] bg-[#DDD2BE] px-3 py-1.5 text-[11px] font-semibold text-[#1C1917] transition hover:border-[#854D0E]"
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
}

export const OversightQuickPopover: React.FC<OversightQuickPopoverProps> = ({
  state,
  onClose,
  onStartPreventionMeasure,
  onJumpToFacility,
  onJumpToRegion,
}) => {
  const governance = state.governance ?? createInitialGovernanceState();
  const eq = state.equilibrium ?? createInitialEquilibriumState();
  const renderedFindings = (state.auditFindings ?? []).map(formatAuditFindingForUi);

  const skepticismEffPct = Math.round(
    getSkepticismEffectiveness(governance.skepticismLevel) * 100
  );
  const skepticismLabel = getSkepticismLabel(governance.skepticismLevel);
  const maxExp = eq.oversight?.maxSiteExposure ?? 0;
  const citedCount = eq.oversight?.citedFacilityCount ?? 0;

  const sealedRegionEntries = Object.entries(
    governance.probation?.sealedRegionsUntilDay ?? {}
  )
    .filter(([, untilDay]) => untilDay > state.day)
    .map(([regionId, untilDay]) => ({
      regionId,
      name: REGION_MAP[regionId]?.name ?? regionId,
      daysLeft: Math.max(1, untilDay - state.day),
    }));

  const citedFacilities = state.placedFacilities
    .filter((f) => (f.citationDays ?? 0) > 0 || (f.exposureScore ?? 0) >= 65)
    .sort(
      (a, b) =>
        (b.citationDays ?? 0) - (a.citationDays ?? 0) ||
        (b.exposureScore ?? 0) - (a.exposureScore ?? 0)
    )
    .slice(0, 6);

  const activeHotspots = (eq.oversight?.hotspotRegions ?? [])
    .filter((h) => h.weightedScore >= 1.0 || h.streakDays > 0)
    .sort((a, b) => b.streakDays - a.streakDays || b.weightedScore - a.weightedScore)
    .slice(0, 5);

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center bg-[#0F0E0C]/55 px-3 pt-14 backdrop-blur-[2px] sm:justify-start sm:pl-16"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Standort-Aufsicht und Prävention"
    >
      <div
        className="dossier-sheet dossier-modal-enter flex max-h-[calc(100vh-80px)] w-full max-w-lg flex-col overflow-hidden border border-[#C7BBA6] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#C7BBA6] bg-[#DDD2BE]/80 px-4 py-3">
          <div>
            <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[#57534E]">
              <ShieldAlert className="h-3.5 w-3.5 text-[#991B1B]" />
              <span>Aufsicht, Auflagen &amp; Prävention</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
              <span
                className={`font-mono text-base font-bold tabular-nums ${
                  citedCount > 0
                    ? 'text-[#991B1B]'
                    : maxExp >= 55
                    ? 'text-[#854D0E]'
                    : 'text-[#1C1917]'
                }`}
              >
                Exponiertheit {maxExp.toFixed(0)} / 100
              </span>
              <span className="text-xs text-[#57534E]">
                {citedCount > 0
                  ? `${citedCount} ${citedCount === 1 ? 'Auflage' : 'Auflagen'}`
                  : 'Unauffällig'}
                {(eq.oversight?.dailyFinesEur ?? 0) > 0
                  ? ` · −${fmtEur(eq.oversight.dailyFinesEur)}/T.`
                  : ''}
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
            className="border border-[#C7BBA6] bg-[#E3DAC9] p-1 text-[#1C1917] transition hover:border-[#854D0E]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5 text-xs">
          {/* Status strip */}
          <div className="dossier-recessed grid grid-cols-3 gap-2 px-3 py-2.5">
            <div>
              <div className="text-[10px] text-[#57534E]">Prüfer-Skepsis</div>
              <div className="font-semibold text-[#1C1917]">{skepticismLabel}</div>
              <div className="font-mono text-[10px] text-[#57534E] tabular-nums">
                Wirkung {skepticismEffPct} %
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#57534E]">Bewährung</div>
              {governance.probation.daysRemaining > 0 ? (
                <div className="font-mono font-semibold text-[#14532D] tabular-nums">
                  {governance.probation.daysRemaining} T. (−
                  {Math.round(governance.probation.dampingFactor * 100)} %)
                </div>
              ) : (
                <div className="text-[#1C1917]">Keine aktiv</div>
              )}
            </div>
            <div>
              <div className="text-[10px] text-[#57534E]">Sperrgebiete</div>
              {sealedRegionEntries.length > 0 ? (
                <div className="font-mono text-[10.5px] font-semibold text-[#991B1B] tabular-nums">
                  {sealedRegionEntries.map((s) => `${s.name} (${s.daysLeft}T)`).join(', ')}
                </div>
              ) : (
                <div className="text-[#1C1917]">Alle frei</div>
              )}
            </div>
          </div>

          {/* Current audit findings */}
          {renderedFindings.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] font-semibold text-[#57534E]">
                Aktuelle Hinweise ({renderedFindings.length})
              </div>
              <div className="divide-y divide-[#C7BBA6]/70 border border-[#C7BBA6] bg-[#EAE2D3]/60 px-3 py-1">
                {renderedFindings.slice(0, 4).map((item) => {
                  const tone =
                    item.severity === 'kritisch'
                      ? 'text-[#991B1B]'
                      : item.severity === 'warnung'
                      ? 'text-[#854D0E]'
                      : 'text-[#14532D]';
                  return (
                    <div key={item.id} className="py-1.5">
                      <div className="flex flex-wrap items-baseline gap-1.5">
                        <AlertTriangle className={`h-3 w-3 shrink-0 ${tone}`} />
                        <span className={`font-mono text-[10px] font-semibold ${tone}`}>
                          {item.severityLabel}
                        </span>
                        <span className="font-semibold text-[#1C1917]">{item.headline}</span>
                      </div>
                      <p className="mt-0.5 font-prose text-[11.5px] leading-snug text-[#3F3A34]">
                        {item.body}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Cited facilities & regional hotspots (clickable to jump!) */}
          {(citedFacilities.length > 0 || activeHotspots.length > 0) && (
            <div className="space-y-2 border-t border-[#C7BBA6] pt-2.5">
              {citedFacilities.length > 0 && (
                <div>
                  <div className="mb-1 font-mono text-[10px] font-semibold text-[#57534E]">
                    Auffällige Standorte ({citedFacilities.length})
                  </div>
                  <div className="space-y-1">
                    {citedFacilities.map((fac) => {
                      const facName =
                        state.facilityNames?.[fac.id] ||
                        FACILITY_TIER_LABELS[fac.tierKey] ||
                        fac.tierKey;
                      const regName = REGION_MAP[fac.regionId]?.name ?? fac.regionId;
                      const cited = (fac.citationDays ?? 0) > 0;
                      return (
                        <button
                          key={fac.id}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onClose();
                            onJumpToFacility?.(fac.id, fac.regionId);
                          }}
                          className="flex w-full items-center justify-between gap-2 border border-[#C7BBA6] bg-[#DDD2BE]/60 px-2.5 py-1.5 text-left transition hover:border-[#854D0E]"
                        >
                          <span className="flex min-w-0 items-center gap-1.5">
                            <Crosshair className="h-3 w-3 shrink-0 text-[#854D0E]" />
                            <span className="truncate font-semibold text-[#1C1917]">{facName}</span>
                            <span className="truncate text-[10.5px] text-[#57534E]">{regName}</span>
                          </span>
                          <span
                            className={`shrink-0 font-mono text-[10.5px] font-semibold tabular-nums ${
                              cited ? 'text-[#991B1B]' : 'text-[#854D0E]'
                            }`}
                          >
                            {Math.round(fac.exposureScore ?? 0)}/100
                            {cited ? ` · ${fac.citationDays}/8T` : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeHotspots.length > 0 && (
                <div>
                  <div className="mb-1 font-mono text-[10px] font-semibold text-[#57534E]">
                    Regionale Schwerpunkte ({activeHotspots.length})
                  </div>
                  <div className="space-y-1">
                    {activeHotspots.map((hs) => {
                      const regName = REGION_MAP[hs.regionId]?.name ?? hs.regionId;
                      const isQuorum = hs.weightedScore >= 3.0;
                      return (
                        <button
                          key={hs.regionId}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onClose();
                            onJumpToRegion?.(hs.regionId);
                          }}
                          className="flex w-full items-center justify-between gap-2 border border-[#C7BBA6] bg-[#DDD2BE]/60 px-2.5 py-1.5 text-left transition hover:border-[#854D0E]"
                        >
                          <span className="font-semibold text-[#1C1917]">{regName}</span>
                          <span
                            className={`font-mono text-[10.5px] font-semibold tabular-nums ${
                              isQuorum ? 'text-[#991B1B]' : 'text-[#854D0E]'
                            }`}
                          >
                            Last {hs.weightedScore.toFixed(1).replace('.', ',')}/3,0 · {hs.streakDays}/5T
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Active measures */}
          {governance.activeMeasures.length > 0 && (
            <div className="border-t border-[#C7BBA6] pt-2.5">
              <div className="mb-1 font-mono text-[10px] font-semibold text-[#57534E]">
                Laufende Maßnahmen
              </div>
              <div className="space-y-1">
                {governance.activeMeasures.map((active) => {
                  const def = GOVERNANCE_MEASURE_DEFS[active.measureId];
                  const isWarmup = active.warmupDaysLeft > 0;
                  return (
                    <div
                      key={`${active.measureId}-${active.startedDay}`}
                      className="flex items-baseline justify-between gap-2 border border-[#C7BBA6]/80 bg-[#EAE2D3]/60 px-2.5 py-1.5"
                    >
                      <span className="font-semibold text-[#1C1917]">{def.title}</span>
                      <span
                        className={`font-mono text-[10.5px] font-semibold tabular-nums ${
                          isWarmup ? 'text-[#854D0E]' : 'text-[#14532D]'
                        }`}
                      >
                        {isWarmup
                          ? `Vorlauf ${active.warmupDaysLeft} T.`
                          : `Aktiv ${active.activeDaysLeft} T.`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Prevention measures */}
          <div className="space-y-2 border-t border-[#C7BBA6] pt-2.5">
            <div className="font-mono text-[10px] font-semibold text-[#57534E]">
              Präventions-Maßnahmen anordnen
            </div>
            {MEASURE_ORDER.map((measureId) => {
              const def = GOVERNANCE_MEASURE_DEFS[measureId];
              const quote = getGovernanceMeasureQuote(state, measureId);
              return (
                <div
                  key={measureId}
                  className="flex items-start justify-between gap-3 border border-[#C7BBA6] bg-[#EAE2D3]/50 px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-[13px] font-semibold text-[#1C1917]">
                      {def.title}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-[#57534E] tabular-nums">
                      {fmtEur(quote.upfrontEur)}
                      {quote.dailyUpkeepEur > 0 ? ` · ${fmtEur(quote.dailyUpkeepEur)}/T.` : ''}
                      {` · ${quote.warmupDays}T Vorlauf / ${quote.activeDays}T`}
                    </div>
                    {!quote.canStart && quote.reason && (
                      <div className="mt-0.5 text-[10px] text-[#991B1B]">{quote.reason}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!quote.canStart || !onStartPreventionMeasure}
                    onClick={() => {
                      soundEngine.playClick();
                      onStartPreventionMeasure?.(measureId);
                    }}
                    className={`shrink-0 whitespace-nowrap border px-2.5 py-1.5 text-[10.5px] font-semibold transition ${
                      quote.canStart && onStartPreventionMeasure
                        ? 'border-[#1C1917] bg-[#1C1917] text-[#F5EFE4] hover:bg-[#312C27]'
                        : 'cursor-not-allowed border-[#C7BBA6] bg-[#DDD2BE] text-[#78716C]'
                    }`}
                  >
                    {quote.alreadyActive ? 'Aktiv' : 'Starten'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
