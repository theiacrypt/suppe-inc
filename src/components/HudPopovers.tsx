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
  onOpenUpgrades?: () => void;
}

const STAGE_LABEL_DE: Record<string, { label: string; tone: string }> = {
  watching: { label: 'beobachtet', tone: 'text-[#854D0E]' },
  active: { label: 'ermittelt', tone: 'text-[#991B1B]' },
  conflict: { label: 'im Zuständigkeitsstreit', tone: 'text-[#0E7490]' },
  countered: { label: 'ausgekontert', tone: 'text-[#14532D]' },
};

export const OversightQuickPopover: React.FC<OversightQuickPopoverProps> = ({
  state,
  onClose,
  onOpenUpgrades,
}) => {
  const institutions = state.sandboxEngines?.institutions;
  const gdInst = institutions?.geheimdienst;
  const gdAttention = gdInst?.attention ?? 0;
  const intelLevel = gdAttention >= 65 ? 3 : gdAttention >= 35 ? 2 : gdAttention >= 15 ? 1 : 0;
  const intelRevealed = Boolean(state.sandboxEngines?.intel?.intelRevealed);

  const visibleInstitutions = institutions
    ? Object.values(institutions).filter((inst) => {
        if (inst.stage === 'dormant') return false;
        if (inst.id === 'geheimdienst' && !intelRevealed) return false;
        return true;
      })
    : [];

  const sealedRegionEntries = Object.entries(
    state.governance?.probation?.sealedRegionsUntilDay ?? {}
  )
    .filter(([, untilDay]) => untilDay > state.day)
    .map(([regionId, untilDay]) => ({
      regionId,
      name: REGION_MAP[regionId]?.name ?? regionId,
      daysLeft: Math.max(1, untilDay - state.day),
    }));

  const hasVisibleConflicts = (state.sandboxEngines?.conflicts ?? []).filter((c) => {
    if (intelRevealed) return true;
    return c.pair[0] !== 'geheimdienst' && c.pair[1] !== 'geheimdienst';
  });

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-[#0F0E0C]/55 px-3 pt-14 backdrop-blur-[2px] sm:justify-start sm:pl-16"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Behörden-Akte"
    >
      <div
        className="dossier-sheet dossier-modal-enter flex max-h-[calc(100vh-80px)] w-full max-w-lg flex-col overflow-hidden border border-[#C7BBA6] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#C7BBA6] bg-[#DDD2BE]/80 px-4 py-3">
          <div>
            <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[#57534E]">
              <ShieldAlert className="h-3.5 w-3.5 text-[#991B1B]" />
              <span>Behörden-Akte · {state.companyName}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
              <span className="font-display text-base font-bold text-[#1C1917]">
                {visibleInstitutions.length > 0
                  ? `${visibleInstitutions.length} ${visibleInstitutions.length === 1 ? 'aktive Stelle' : 'aktive Stellen'}`
                  : 'Keine offenen Vorgänge'}
              </span>
              {sealedRegionEntries.length > 0 && (
                <span className="text-xs font-medium text-[#991B1B]">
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
            className="border border-[#C7BBA6] bg-[#E3DAC9] p-1 text-[#1C1917] transition hover:border-[#854D0E]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5 text-xs">
          {/* Sealed regions */}
          {sealedRegionEntries.length > 0 && (
            <div className="dossier-recessed border border-[#991B1B]/30 px-3 py-2">
              <div className="font-mono text-[10px] font-semibold text-[#991B1B]">
                Aktuelle Sperrgebiete
              </div>
              <div className="mt-0.5 text-[11.5px] font-semibold text-[#1C1917]">
                {sealedRegionEntries.map((s) => `${s.name} (${s.daysLeft} T.)`).join(', ')}
              </div>
            </div>
          )}

          {/* Active institutions list */}
          {visibleInstitutions.length === 0 ? (
            <div className="dossier-recessed px-3.5 py-4 text-center text-[#57534E]">
              <p className="font-prose text-[12.5px] leading-relaxed">
                Auf dem Schreibtisch liegt aktuell keine offene Akte. Die zuständigen Stellen
                haben offenbar noch keinen Anlass für ein eigenes Aktenzeichen gefunden.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {visibleInstitutions.map((inst) => {
                const st = STAGE_LABEL_DE[inst.stage] ?? {
                  label: inst.stage,
                  tone: 'text-[#57534E]',
                };
                const isGeheimdienst = inst.id === 'geheimdienst';
                return (
                  <div
                    key={inst.id}
                    className={`border px-3 py-2.5 ${
                      isGeheimdienst
                        ? 'border-[#854D0E]/60 bg-[#EAE0CE]'
                        : 'border-[#C7BBA6] bg-[#EAE2D3]/60'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-display text-[13.5px] font-bold text-[#1C1917]">
                        {inst.name}
                      </span>
                      <span className={`shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wide ${st.tone}`}>
                        {st.label}
                      </span>
                    </div>
                    <p className="mt-1 font-prose text-[11.5px] leading-snug text-[#3F3A34]">
                      Zuständigkeit: {inst.jurisdictionScope}. Anlass: {inst.primaryDriver}.
                    </p>
                    {inst.counteredByLabel && (
                      <p className="mt-1 text-[10.5px] font-semibold text-[#14532D]">
                        Ausgekontert durch: {inst.counteredByLabel}
                      </p>
                    )}
                    {inst.stage === 'active' && onOpenUpgrades && (
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          onClose();
                          onOpenUpgrades();
                        }}
                        className="mt-1.5 inline-flex items-center gap-1 border border-[#854D0E]/50 bg-[#DDD2BE] px-2 py-1 text-[10.5px] font-semibold text-[#1C1917] transition hover:border-[#854D0E]"
                      >
                        <Crosshair className="h-3 w-3 text-[#854D0E]" />
                        Konter im Upgrade-Baum prüfen
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Visible jurisdiction conflicts */}
          {hasVisibleConflicts.length > 0 && (
            <div className="space-y-1.5 border-t border-[#C7BBA6] pt-2.5">
              <div className="font-mono text-[10px] font-semibold text-[#57534E]">
                Laufende Zuständigkeitsstreits ({hasVisibleConflicts.length})
              </div>
              <div className="space-y-1">
                {hasVisibleConflicts.map((c) => (
                  <div
                    key={c.id}
                    className="border border-[#0E7490]/35 bg-[#E0F2FE]/25 px-3 py-1.5 text-[11px] text-[#1C1917]"
                  >
                    <span className="font-semibold">{c.topic}</span>
                    <span className="text-[#57534E]"> · {c.dampingLabel}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Mysterious redacted footnote only at intelLevel >= 2 before reveal */}
          {!intelRevealed && intelLevel >= 2 && (
            <div className="border-t border-dashed border-[#C7BBA6] pt-2.5">
              <div className="font-mono text-[10px] text-[#78716C]">
                [Aktenzeichen entfernt] — Vorgang ██████ nicht einsehbar.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
