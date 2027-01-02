import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  Crosshair,
  Link2,
  Lock,
  Pencil,
  Plus,
  Puzzle,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  FACILITY_TIER_LABELS,
  FACILITY_TIER_MAP,
  NODE_MAP,
  REGION_MAP,
} from '../data';
import { describeActiveVisualUpgrades } from '../data/buildingVisuals';
import {
  FACILITY_MODULE_MAP,
  FACILITY_MODULES,
  FACILITY_SPEC_MAP,
  FACILITY_SPECIALIZATIONS,
  getModuleSlotCount,
  getNextUpgradeTierKey,
  isModuleUnlocked,
  isSpecializationUnlocked,
} from '../data/facilityUpgrades';
import { getFacilityLonLat } from '../engine/economy';
import { getDemolishRefundEur, getUpgradeCostEur } from '../engine/facilityManagement';
import {
  drawReactiveBuildingPreviewCanvas,
  subscribeBuildingSpriteLoad,
} from './BuildingHexRenderer';
import { DraggableBottomSheet } from './DraggableBottomSheet';
import type {
  FacilityModuleId,
  FacilityRole,
  FacilitySpecializationId,
  GameState,
  PlacedFacility,
} from '../types/game';

export interface FacilityInspectorDrawerProps {
  state: GameState;
  facility: PlacedFacility;
  onClose: () => void;
  onJumpToFacility?: (facilityId: string) => void;
  onUpgradeFacility?: (facilityId: string) => void;
  onBulkUpgradeFacilities?: (regionId: string, tierKey: string) => void;
  onDemolishFacility?: (facilityId: string) => void;
  onRenameFacility?: (facilityId: string, name: string) => void;
  onAssignSpecialization?: (facilityId: string, specId: FacilitySpecializationId) => void;
  onInstallModule?: (facilityId: string, moduleId: FacilityModuleId) => void;
  onRemoveModule?: (facilityId: string, moduleId: FacilityModuleId) => void;
}

const ROLE_LABELS: Record<FacilityRole, string> = {
  retail: 'Filiale',
  hub: 'Produktions-Hub',
  launder: 'Geldwäsche',
  temple: 'Tempel',
  military: 'Militär',
  spaceport: 'Weltraumbahnhof',
  satellite: 'Satellit',
  carrier: 'Suppen-Träger',
  mine: 'Spreng-Tagebau',
  smelter: 'Suppen-Hochofen',
  armory: 'Rüstungsschmiede',
};

const VISUAL_SOURCE_LABELS: Record<
  ReturnType<typeof describeActiveVisualUpgrades>[number]['source'],
  string
> = {
  rezept: 'Rezeptur',
  infrastruktur: 'Infrastruktur',
  specials: 'Konzern',
  role: 'Spezialrolle',
  module: 'Modul',
};

const NUM_INT = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const NUM_DEC1 = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const NUM_DEC2 = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const EUR_FMT = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

function formatEur(value: number): string {
  return `${EUR_FMT.format(Math.round(value))} €`;
}

function formatSignedEur(value: number): string {
  const rounded = Math.round(value);
  return `${rounded > 0 ? '+' : ''}${EUR_FMT.format(rounded)} €`;
}

function formatLonLat(lon: number, lat: number): string {
  const latStr = `${NUM_DEC2.format(Math.abs(lat))}° ${lat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${NUM_DEC2.format(Math.abs(lon))}° ${lon >= 0 ? 'O' : 'W'}`;
  return `${latStr} · ${lonStr}`;
}

export const FacilityInspectorDrawer: React.FC<FacilityInspectorDrawerProps> = ({
  state,
  facility,
  onClose,
  onJumpToFacility,
  onUpgradeFacility,
  onBulkUpgradeFacilities,
  onDemolishFacility,
  onRenameFacility,
  onAssignSpecialization,
  onInstallModule,
  onRemoveModule,
}) => {
  const [showLockedSpecs, setShowLockedSpecs] = useState(false);
  const [showLockedMods, setShowLockedMods] = useState(false);
  const customName = state.facilityNames?.[facility.id] ?? '';
  const tierLabel = FACILITY_TIER_LABELS[facility.tierKey] ?? facility.tierKey;
  const displayName = customName || tierLabel;
  const regionName = REGION_MAP[facility.regionId]?.name ?? facility.regionId;
  const coords = useMemo(() => getFacilityLonLat(facility), [facility]);

  const currentSpecId: FacilitySpecializationId = facility.specialization ?? 'none';
  const currentSpec = FACILITY_SPEC_MAP[currentSpecId];
  const installedModules = facility.installedModules ?? [];
  const slotLimit = getModuleSlotCount(facility.tierKey, facility.role);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(customName);
  const [confirmDemolish, setConfirmDemolish] = useState(false);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animPhaseRef = useRef(0);

  const activeVisualBadges = useMemo(
    () =>
      describeActiveVisualUpgrades(facility, {
        physics: state.physics,
        mods: state.mods,
        unlockedNodes: state.unlockedNodes,
      }),
    [facility, state.physics, state.mods, state.unlockedNodes]
  );

  useEffect(() => {
    const visualState = {
      physics: state.physics,
      mods: state.mods,
      unlockedNodes: state.unlockedNodes,
    };
    const redrawPreview = () => {
      const canvas = previewCanvasRef.current;
      if (!canvas) return;
      drawReactiveBuildingPreviewCanvas(canvas, facility, visualState, animPhaseRef.current);
    };
    redrawPreview();
    const unsubscribe = subscribeBuildingSpriteLoad(redrawPreview);
    const intervalId = window.setInterval(() => {
      animPhaseRef.current += 0.5;
      redrawPreview();
    }, 500);
    return () => {
      unsubscribe();
      window.clearInterval(intervalId);
    };
  }, [facility, state.physics, state.mods, state.unlockedNodes]);

  // Reset inline edit & demolish confirmation when switching inspected facility
  useEffect(() => {
    setEditingName(false);
    setNameDraft(state.facilityNames?.[facility.id] ?? '');
    setConfirmDemolish(false);
  }, [facility.id, state.facilityNames]);

  const commitName = () => {
    setEditingName(false);
    const trimmed = nameDraft.trim();
    if (trimmed !== customName && onRenameFacility) {
      onRenameFacility(facility.id, trimmed);
    }
  };

  // Connected hub lookup
  const connectedHub = useMemo(
    () => (facility.hubId ? state.placedFacilities.find((f) => f.id === facility.hubId) ?? null : null),
    [facility.hubId, state.placedFacilities]
  );

  // Tier upgrade calculation
  const curTier = FACILITY_TIER_MAP[facility.tierKey];
  const nextTierKey = getNextUpgradeTierKey(facility.tierKey);
  const nextTier = nextTierKey ? FACILITY_TIER_MAP[nextTierKey] : undefined;
  const upgradeCostEur =
    nextTierKey && nextTier ? getUpgradeCostEur(facility.tierKey, nextTierKey) : 0;
  const upgradeUnlockNode = nextTier?.unlockNodeId
    ? NODE_MAP[nextTier.unlockNodeId]
    : undefined;
  const upgradeUnlocked =
    !nextTier?.unlockNodeId || state.unlockedNodes.includes(nextTier.unlockNodeId);
  const canAffordUpgrade = state.eur >= upgradeCostEur;
  const canUpgrade = Boolean(nextTierKey && nextTier && upgradeUnlocked && canAffordUpgrade && onUpgradeFacility);
  const sameTierCountInRegion = useMemo(
    () =>
      state.placedFacilities.filter(
        (f) => f.regionId === facility.regionId && f.tierKey === facility.tierKey
      ).length,
    [state.placedFacilities, facility.regionId, facility.tierKey]
  );
  const maxBulkUpgradeCount =
    upgradeCostEur > 0 ? Math.min(sameTierCountInRegion, Math.floor(state.eur / upgradeCostEur)) : 0;

  // Specializations allowed for this role (never expose undiscovered secret domains!)
  const discoveredSecretSet = useMemo(
    () => new Set(state.discoveredSecrets ?? []),
    [state.discoveredSecrets]
  );
  const roleSpecializations = useMemo(
    () =>
      FACILITY_SPECIALIZATIONS.filter((spec) => {
        if (spec.id === 'none' || !spec.allowedRoles.includes(facility.role)) return false;
        if (spec.id === currentSpecId) return true;
        if (spec.unlockDomain && !discoveredSecretSet.has(spec.unlockDomain)) return false;
        return true;
      }),
    [facility.role, currentSpecId, discoveredSecretSet]
  );
  const visibleSpecializations = useMemo(() => {
    const unlocked: typeof roleSpecializations = [];
    const locked: typeof roleSpecializations = [];
    for (const spec of roleSpecializations) {
      const isActive = currentSpecId === spec.id;
      const unlock = isSpecializationUnlocked(
        spec,
        state.unlockedNodes,
        state.mods.activeTags,
        state.discoveredSecrets ?? []
      );
      if (isActive || unlock.unlocked) unlocked.push(spec);
      else locked.push(spec);
    }
    return { unlocked, locked };
  }, [roleSpecializations, currentSpecId, state.unlockedNodes, state.mods.activeTags, state.discoveredSecrets]);

  // Modules compatible with this role (never expose undiscovered secret domains!)
  const roleModules = useMemo(
    () =>
      FACILITY_MODULES.filter((mod) => {
        if (!mod.allowedRoles.includes(facility.role) || installedModules.includes(mod.id)) {
          return false;
        }
        if (mod.unlockDomain && !discoveredSecretSet.has(mod.unlockDomain)) return false;
        return true;
      }),
    [facility.role, installedModules, discoveredSecretSet]
  );
  const visibleModules = useMemo(() => {
    const unlocked: typeof roleModules = [];
    const locked: typeof roleModules = [];
    for (const mod of roleModules) {
      const unlock = isModuleUnlocked(
        mod,
        state.unlockedNodes,
        state.mods.activeTags,
        state.discoveredSecrets ?? []
      );
      if (unlock.unlocked) unlocked.push(mod);
      else locked.push(mod);
    }
    return { unlocked, locked };
  }, [roleModules, state.unlockedNodes, state.mods.activeTags, state.discoveredSecrets]);

  const demolishRefundEur = getDemolishRefundEur(facility);
  const canDemolish = state.placedFacilities.length > 1 && Boolean(onDemolishFacility);
  const supplyPct = Math.round((facility.supplyRatio ?? 1) * 100);
  const utilizationPct = Math.round((facility.utilization ?? 0) * 100);
  const spoilagePct = Math.round((facility.dailySpoilageRate ?? 0) * 100);
  const cannibPct = Math.round(facility.cannibalizationPct ?? 0);
  const mafiaSys = state.domainSystems?.mafia;
  const dirtyCashStalled = Boolean(
    mafiaSys &&
      mafiaSys.dirtyEur >= 500 &&
      mafiaSys.dailyDirtyIncomeEur > 0 &&
      mafiaSys.launderingCapacityPerDay < mafiaSys.dailyDirtyIncomeEur * 0.9
  );

  const drawerContent = (
    <>
      {/* Header */}
      <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-4 py-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-[var(--accent-brass)]">
              <span>{ROLE_LABELS[facility.role] ?? facility.role}</span>
              {facility.isAuto && (
                <span className="rounded border border-[var(--status-info)]/55 bg-[var(--status-info-soft)] px-1 py-px text-[9px] font-bold tracking-normal text-[var(--status-info)]">
                  Auto-Bau
                </span>
              )}
              {currentSpecId !== 'none' && currentSpec && (
                <span
                  className="inline-flex items-center gap-0.5 rounded border px-1.5 py-px text-[9px] font-bold tracking-normal"
                  style={{
                    color: currentSpec.color,
                    backgroundColor: currentSpec.accentBg,
                    borderColor: `${currentSpec.color}66`,
                  }}
                >
                  <Sparkles className="h-2.5 w-2.5" />
                  {currentSpec.shortLabel}
                </span>
              )}
            </div>

            {/* Inline Editable Name */}
            {editingName ? (
              <div className="mt-1 flex items-center gap-1">
                <input
                  type="text"
                  value={nameDraft}
                  maxLength={40}
                  autoFocus
                  placeholder={tierLabel}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onBlur={commitName}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitName();
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setEditingName(false);
                      setNameDraft(customName);
                    }
                  }}
                  className="w-full rounded-md border border-[var(--accent-brass)] bg-[var(--bg-surface-recessed)] px-2 py-0.5 text-sm font-bold text-[var(--text-primary)] outline-none"
                />
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={commitName}
                  className="rounded-md bg-amber-500 p-1 text-slate-950 hover:bg-amber-400 cursor-pointer"
                  title="Namen speichern"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="mt-0.5 flex items-center gap-1.5">
                <h2 className="truncate text-sm font-black text-[var(--text-primary)]" title={displayName}>
                  {displayName}
                </h2>
                {onRenameFacility && (
                  <button
                    type="button"
                    onClick={() => {
                      setNameDraft(customName);
                      setEditingName(true);
                    }}
                    className="shrink-0 rounded p-0.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--accent-brass)] cursor-pointer"
                    title="Standort umbenennen"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}

            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--text-primary)]">{tierLabel}</span>
              <span>·</span>
              <span className="truncate">{regionName}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="shrink-0  border border-[var(--border-subtle)] bg-[var(--bg-surface-hover)] p-1.5 text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] cursor-pointer"
            title="Schließen"
            aria-label="Inspektor schließen"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Exact Coordinates & Built Day */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-[var(--text-secondary)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded bg-[var(--bg-surface-recessed)] px-1.5 py-0.5 font-mono text-[var(--accent-brass)]">
              <Crosshair className="h-2.5 w-2.5" />
              {formatLonLat(coords.lon, coords.lat)}
            </span>
            {facility.hexCol !== undefined && facility.hexRow !== undefined && (
              <span className="inline-flex items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-1.5 py-0.5 font-mono text-[var(--status-info)]">
                Hex {facility.hexCol},{facility.hexRow}
              </span>
            )}
          </div>
          <span className="shrink-0">Gebaut Tag {facility.builtDay}</span>
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain touch-pan-y p-3.5 pb-14 md:pb-6">
        {/* Live 64×64 Pixel-Art Building Preview & Active Visual Upgrades */}
        <section className=" border border-[var(--border-subtle)] bg-gradient-to-br from-[var(--bg-surface-recessed)] via-[var(--bg-surface-recessed)] to-[var(--bg-surface)] p-2.5 shadow-inner">
          <div className="flex items-start gap-3">
            <div
              className="relative shrink-0 overflow-hidden  border border-[var(--border-strong)] bg-[var(--bg-surface-recessed)] shadow-md ring-1 ring-amber-400/15"
              title="Live-Ansicht inkl. aktiver Upgrades, Rollen & Module"
            >
              <canvas
                ref={previewCanvasRef}
                width={128}
                height={128}
                style={{ width: 96, height: 96, imageRendering: 'pixelated' }}
                className="block"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  Live-Ansicht
                </span>
                <span className="rounded bg-[var(--bg-surface-recessed)] px-1.5 py-px text-[9px] font-semibold text-[var(--text-secondary)]">
                  {activeVisualBadges.length} {activeVisualBadges.length === 1 ? 'Effekt' : 'Effekte'}
                </span>
              </div>

              {activeVisualBadges.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {activeVisualBadges.map((badge) => (
                    <span
                      key={badge.id}
                      title={`${badge.label} (${VISUAL_SOURCE_LABELS[badge.source]})`}
                      className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold leading-tight"
                      style={{
                        color: badge.color,
                        backgroundColor: `${badge.color}1a`,
                        borderColor: `${badge.color}55`,
                      }}
                    >
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: badge.color }}
                      />
                      <span className="truncate">{badge.label}</span>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[10px] leading-snug text-[var(--text-muted)]">
                  Keine zusätzlichen Optik-Upgrades aktiv.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Live P&L & Metrics */}
        <section className="space-y-2  border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-3">
          <div className="flex items-center justify-between  border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2.5 py-2">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-primary)]">
              {facility.dailyProfitEur >= 0 ? (
                <TrendingUp className="h-3.5 w-3.5 text-[var(--status-success)]" />
              ) : (
                <TrendingDown className="h-3.5 w-3.5 text-red-400" />
              )}
              Tagesgewinn
            </span>
            <span
              className={`text-sm font-black ${
                facility.dailyProfitEur >= 0 ? 'text-[var(--status-success)]' : 'text-red-400'
              }`}
            >
              {formatSignedEur(facility.dailyProfitEur)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <div className="flex items-center justify-between  bg-[var(--bg-surface-recessed)] px-2 py-1.5">
              <span className="text-[var(--text-secondary)]">Portionen/T.</span>
              <span className="font-bold text-[var(--text-primary)]">
                {NUM_INT.format(facility.dailyPortions)}
              </span>
            </div>
            <div className="flex items-center justify-between  bg-[var(--bg-surface-recessed)] px-2 py-1.5">
              <span className="text-[var(--text-secondary)]">Auslastung</span>
              <span
                className={`font-bold ${
                  utilizationPct > 100
                    ? 'text-orange-300'
                    : utilizationPct >= 65
                    ? 'text-[var(--status-success)]'
                    : 'text-[var(--text-primary)]'
                }`}
              >
                {utilizationPct} %
              </span>
            </div>
            <div className="flex items-center justify-between  bg-[var(--bg-surface-recessed)] px-2 py-1.5">
              <span className="text-[var(--text-secondary)]">Verderb</span>
              <span
                className={`font-bold ${
                  spoilagePct > 20 ? 'text-red-400' : spoilagePct > 10 ? 'text-[var(--accent-brass)]' : 'text-[var(--status-success)]'
                }`}
              >
                {spoilagePct} %
              </span>
            </div>
            <div className="flex items-center justify-between  bg-[var(--bg-surface-recessed)] px-2 py-1.5">
              <span className="text-[var(--text-secondary)]">Kannibalis.</span>
              <span
                className={`font-bold ${
                  cannibPct > 25 ? 'text-orange-400' : 'text-[var(--text-primary)]'
                }`}
              >
                {cannibPct} %
              </span>
            </div>
            <div className="flex items-center justify-between  bg-[var(--bg-surface-recessed)] px-2 py-1.5">
              <span className="text-[var(--text-secondary)]">Lieferzeit</span>
              <span className="font-bold text-[var(--text-primary)]">
                {NUM_DEC1.format(facility.deliveryDays)} T.
              </span>
            </div>
            <div className="flex items-center justify-between  bg-[var(--bg-surface-recessed)] px-2 py-1.5">
              <span className="text-[var(--text-secondary)]">Versorgung</span>
              <span
                className={`font-bold ${
                  supplyPct < 90 ? 'text-red-400' : 'text-[var(--status-success)]'
                }`}
              >
                {supplyPct} %
              </span>
            </div>
            <div className="col-span-2 flex items-center justify-between  bg-[var(--bg-surface-recessed)] px-2 py-1.5">
              <span className="text-[var(--text-secondary)]">Standort-Aufsicht</span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  (facility.exposureScore ?? 0) >= 72
                    ? 'text-red-400'
                    : (facility.exposureScore ?? 0) >= 50
                    ? 'text-[var(--accent-brass)]'
                    : 'text-[var(--text-primary)]'
                }`}
              >
                Exponiertheit {Math.round(facility.exposureScore ?? 0)} / 100
              </span>
            </div>
          </div>

          {((facility.citationDays ?? 0) > 0 || (facility.dailyFineEur ?? 0) > 0) && (
            <div className="flex items-start gap-1.5  border border-red-500/45 bg-red-950/40 px-2 py-1.5 text-[10px] leading-snug text-red-200">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-red-400" />
              <span>
                Ordnungsauflage aktiv: Tag {facility.citationDays ?? 0}/8
                {(facility.dailyFineEur ?? 0) > 0
                  ? ` · Bußgeld −${formatEur(facility.dailyFineEur ?? 0)}/Tag`
                  : ''}
              </span>
            </div>
          )}

          {facility.supplyBlockedReason && (
            <div className="flex items-start gap-1.5  border border-red-500/40 bg-red-950/35 px-2 py-1.5 text-[10px] leading-snug text-red-200">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-red-400" />
              <span>{facility.supplyBlockedReason}</span>
            </div>
          )}

          {/* Connected Hub */}
          {connectedHub && (
            <button
              type="button"
              onClick={() => onJumpToFacility?.(connectedHub.id)}
              disabled={!onJumpToFacility}
              className="flex w-full items-center justify-between gap-2  border border-orange-500/35 bg-orange-500/10 px-2.5 py-1.5 text-left text-[10px] transition hover:border-orange-400/70 hover:bg-orange-500/18 disabled:cursor-default cursor-pointer"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <Link2 className="h-3 w-3 shrink-0 text-orange-400" />
                <span className="truncate text-[var(--text-primary)]">
                  Hub:{' '}
                  <strong className="text-orange-200">
                    {state.facilityNames?.[connectedHub.id] ||
                      FACILITY_TIER_LABELS[connectedHub.tierKey] ||
                      connectedHub.tierKey}
                  </strong>
                </span>
              </span>
              {facility.hubDistanceDeg !== undefined && facility.hubDistanceDeg > 0 && (
                <span className="shrink-0 font-mono text-[9.5px] text-orange-300/90">
                  {NUM_DEC1.format(facility.hubDistanceDeg)}°
                </span>
              )}
            </button>
          )}
        </section>

        {/* Tier Upgrade Card */}
        <section className=" border border-amber-500/30 bg-[#121622] p-3">
          <div className="flex items-center justify-between text-[11px] font-bold text-[var(--accent-brass)]">
            <span className="flex items-center gap-1.5">
              <ArrowUpCircle className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
              Ausbaustufe
            </span>
            <span className="text-[10px] font-semibold text-[var(--text-secondary)]">{tierLabel}</span>
          </div>

          {nextTierKey && nextTier ? (
            <div className="mt-2 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[var(--text-primary)]">
                  → {FACILITY_TIER_LABELS[nextTierKey] ?? nextTierKey}
                </span>
                <span
                  className={`font-extrabold ${
                    canAffordUpgrade ? 'text-[var(--accent-brass)]' : 'text-red-400'
                  }`}
                >
                  {formatEur(upgradeCostEur)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                <div className="rounded bg-[var(--bg-surface-recessed)] px-2 py-1">
                  <span className="text-[var(--text-secondary)]">Kapazität: </span>
                  <span className="font-bold text-[var(--status-success)]">
                    +{NUM_INT.format(nextTier.capacity - (curTier?.capacity ?? 0))}
                  </span>
                </div>
                <div className="rounded bg-[var(--bg-surface-recessed)] px-2 py-1">
                  <span className="text-[var(--text-secondary)]">Unterhalt: </span>
                  <span className="font-bold text-[var(--text-primary)]">
                    {formatSignedEur(nextTier.upkeepEur - (curTier?.upkeepEur ?? 0))}/T.
                  </span>
                </div>
              </div>

              {!upgradeUnlocked && (
                <div className="flex items-start gap-1.5  border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2 py-1.5 text-[10px] text-[var(--text-primary)]">
                  <Lock className="mt-0.5 h-3 w-3 shrink-0 text-[var(--accent-brass)]" />
                  <span>
                    Benötigt Upgrade „{upgradeUnlockNode?.name ?? nextTier.unlockNodeId}“.
                  </span>
                </div>
              )}

              <button
                type="button"
                disabled={!canUpgrade}
                onClick={() => onUpgradeFacility?.(facility.id)}
                className={`flex w-full items-center justify-center gap-1.5  px-3 py-2 text-xs font-extrabold transition ${
                  canUpgrade
                    ? 'cursor-pointer bg-amber-500 text-slate-950 shadow hover:bg-amber-400'
                    : 'cursor-not-allowed border border-[var(--border-subtle)] bg-[var(--bg-surface-hover)] text-[var(--text-muted)]'
                }`}
              >
                <ArrowUpCircle className="h-3.5 w-3.5" />
                Aufwerten
              </button>

              {sameTierCountInRegion > 1 && upgradeUnlocked && onBulkUpgradeFacilities && (
                <button
                  type="button"
                  disabled={maxBulkUpgradeCount <= 1}
                  onClick={() => onBulkUpgradeFacilities(facility.regionId, facility.tierKey)}
                  className={`flex w-full items-center justify-center gap-1.5  px-3 py-1.5 text-[11px] font-bold transition ${
                    maxBulkUpgradeCount > 1
                      ? 'cursor-pointer border border-amber-400/60 bg-[var(--accent-brass-soft)] text-[var(--accent-brass)] hover:bg-amber-500/25'
                      : 'cursor-not-allowed border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] text-[var(--text-muted)]'
                  }`}
                >
                  <ArrowUpCircle className="h-3 w-3" />
                  {maxBulkUpgradeCount > 1
                    ? `${maxBulkUpgradeCount}× im Land aufwerten (${formatEur(maxBulkUpgradeCount * upgradeCostEur)})`
                    : `Alle im Land aufwerten (${sameTierCountInRegion}×)`}
                </button>
              )}
            </div>
          ) : (
            <p className="mt-1.5 text-[10px] text-[var(--text-secondary)]">
              Maximale Ausbaustufe erreicht.
            </p>
          )}
        </section>

        {/* Specialization Selection */}
        {roleSpecializations.length > 0 && (
          <section className="space-y-2  border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-primary)]">
                <Sparkles className="h-3.5 w-3.5 text-purple-400" />
                Spezialrolle
              </span>
              {currentSpecId !== 'none' && onAssignSpecialization && (
                <button
                  type="button"
                  onClick={() => onAssignSpecialization(facility.id, 'none')}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-hover)] px-1.5 py-0.5 text-[9.5px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Standard
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              {(showLockedSpecs
                ? [...visibleSpecializations.unlocked, ...visibleSpecializations.locked]
                : visibleSpecializations.unlocked
              ).map((spec) => {
                const isActive = currentSpecId === spec.id;
                const unlock = isSpecializationUnlocked(
                  spec,
                  state.unlockedNodes,
                  state.mods.activeTags,
                  state.discoveredSecrets ?? []
                );
                const globalUsed =
                  spec.maxGlobal !== undefined
                    ? state.placedFacilities.filter(
                        (f) => f.id !== facility.id && f.specialization === spec.id
                      ).length
                    : 0;
                const regionUsed =
                  spec.maxPerRegion !== undefined
                    ? state.placedFacilities.filter(
                        (f) =>
                          f.id !== facility.id &&
                          f.regionId === facility.regionId &&
                          f.specialization === spec.id
                      ).length
                    : 0;
                const limitHit =
                  (spec.maxGlobal !== undefined && globalUsed >= spec.maxGlobal) ||
                  (spec.maxPerRegion !== undefined && regionUsed >= spec.maxPerRegion);
                const canAfford = state.eur >= spec.costEur;
                const canAssign =
                  !isActive && unlock.unlocked && !limitHit && canAfford && Boolean(onAssignSpecialization);

                return (
                  <div
                    key={spec.id}
                    className={` border p-2 transition ${
                      isActive
                        ? 'bg-[var(--bg-surface-recessed)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)]'
                    }`}
                    style={
                      isActive
                        ? { borderColor: `${spec.color}99`, backgroundColor: spec.accentBg }
                        : undefined
                    }
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: spec.color }}
                          />
                          <span className="text-[11px] font-bold text-[var(--text-primary)]">
                            {spec.name}
                          </span>
                          {isActive && (
                            <span className="rounded bg-emerald-500/20 px-1 py-px text-[9px] font-bold text-[var(--status-success)]">
                              Aktiv
                            </span>
                          )}
                          {!isActive && dirtyCashStalled && spec.id === 'schatten_waschkueche' && (
                            <span className="rounded border border-amber-400/60 bg-[var(--accent-brass-soft)] px-1 py-px text-[9px] font-bold text-[var(--accent-brass)]">
                              Löst Stau
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[9.5px] leading-snug text-[var(--text-secondary)]">
                          {spec.description}
                        </p>
                      </div>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 text-[9.5px]">
                      <div className="flex flex-wrap items-center gap-1.5 text-[var(--text-primary)]">
                        <span className={state.eur >= spec.costEur ? 'text-[var(--accent-brass)]' : 'text-red-400'}>
                          {formatEur(spec.costEur)}
                        </span>
                        {spec.maxGlobal !== undefined && (
                          <span className="rounded bg-[var(--bg-surface-hover)] px-1 py-px text-[9px] text-[var(--text-secondary)]">
                            Global {globalUsed + (isActive ? 1 : 0)}/{spec.maxGlobal}
                          </span>
                        )}
                        {spec.maxPerRegion !== undefined && (
                          <span className="rounded bg-[var(--bg-surface-hover)] px-1 py-px text-[9px] text-[var(--text-secondary)]">
                            Region {regionUsed + (isActive ? 1 : 0)}/{spec.maxPerRegion}
                          </span>
                        )}
                      </div>

                      {!isActive && (
                        <button
                          type="button"
                          disabled={!canAssign}
                          onClick={() => onAssignSpecialization?.(facility.id, spec.id)}
                          className={`rounded-md px-2 py-1 text-[10px] font-bold transition ${
                            canAssign
                              ? 'cursor-pointer bg-amber-500 text-slate-950 hover:bg-amber-400'
                              : 'cursor-not-allowed border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] text-[var(--text-muted)]'
                          }`}
                        >
                          Zuweisen
                        </button>
                      )}
                    </div>

                    {!unlock.unlocked && !isActive && (
                      <div className="mt-1 flex items-center gap-1 text-[9.5px] text-[var(--text-secondary)]">
                        <Lock className="h-2.5 w-2.5 shrink-0 text-[var(--accent-brass)]/80" />
                        <span>{unlock.reason ?? 'Noch nicht freigeschaltet.'}</span>
                      </div>
                    )}
                    {unlock.unlocked && limitHit && !isActive && (
                      <div className="mt-1 text-[9.5px] text-orange-300">
                        Limit bereits ausgeschöpft.
                      </div>
                    )}
                  </div>
                );
              })}
              {visibleSpecializations.unlocked.length === 0 && !showLockedSpecs && (
                <p className="text-[10px] text-[var(--text-secondary)]">
                  Noch keine Spezialrolle freigeschaltet.
                </p>
              )}
              {visibleSpecializations.locked.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowLockedSpecs((v) => !v)}
                  className="w-full  border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2 py-1 text-[10px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--border-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {showLockedSpecs
                    ? 'Gesperrte ausblenden'
                    : `${visibleSpecializations.locked.length} gesperrte Vorschau anzeigen`}
                </button>
              )}
            </div>
          </section>
        )}

        {/* Module Slots */}
        {slotLimit > 0 && (
          <section className="space-y-2  border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-3">
            <div className="flex items-center justify-between text-[11px] font-bold text-[var(--text-primary)]">
              <span className="flex items-center gap-1.5">
                <Puzzle className="h-3.5 w-3.5 text-[var(--status-info)]" />
                Modul-Slots
              </span>
              <span
                className={`rounded border px-1.5 py-px text-[10px] font-bold ${
                  installedModules.length >= slotLimit
                    ? 'border-[var(--accent-brass)] bg-[var(--accent-brass-soft)] text-[var(--accent-brass)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] text-[var(--text-primary)]'
                }`}
              >
                {installedModules.length} / {slotLimit}
              </span>
            </div>

            {/* Installed Modules */}
            {installedModules.length > 0 && (
              <div className="space-y-1.5">
                {installedModules.map((modId) => {
                  const mod = FACILITY_MODULE_MAP[modId];
                  if (!mod) return null;
                  const refundEur = Math.round(mod.costEur * 0.35);
                  return (
                    <div
                      key={modId}
                      className="flex items-start justify-between gap-2  border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2.5 py-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-primary)]">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: mod.color }}
                          />
                          <span className="truncate">{mod.name}</span>
                        </div>
                        <p className="mt-0.5 text-[9.5px] leading-snug text-[var(--text-secondary)]">
                          {mod.description}
                        </p>
                      </div>
                      {onRemoveModule && (
                        <button
                          type="button"
                          onClick={() => onRemoveModule(facility.id, modId)}
                          className="shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2 py-1 text-[9.5px] font-semibold text-[var(--text-primary)] transition hover:border-red-500/60 hover:text-red-300 cursor-pointer"
                          title={`Entfernen (+${formatEur(refundEur)} Rückerstattung)`}
                        >
                          +{formatEur(refundEur)}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Available Modules */}
            {roleModules.length > 0 && (
              <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Verfügbare Module
                </div>
                {(showLockedMods
                  ? [...visibleModules.unlocked, ...visibleModules.locked]
                  : visibleModules.unlocked
                ).map((mod) => {
                  const unlock = isModuleUnlocked(
                    mod,
                    state.unlockedNodes,
                    state.mods.activeTags,
                    state.discoveredSecrets ?? []
                  );
                  const slotsFull = installedModules.length >= slotLimit;
                  const canAfford = state.eur >= mod.costEur;
                  const canInstall =
                    unlock.unlocked && !slotsFull && canAfford && Boolean(onInstallModule);

                  return (
                    <div
                      key={mod.id}
                      className=" border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-primary)]">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: mod.color }}
                            />
                            <span className="truncate">{mod.name}</span>
                            {dirtyCashStalled && mod.id === 'hinterzimmer_safe' && (
                              <span className="shrink-0 rounded border border-amber-400/60 bg-[var(--accent-brass-soft)] px-1 py-px text-[9px] font-bold text-[var(--accent-brass)]">
                                Löst Stau
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[9.5px] leading-snug text-[var(--text-secondary)]">
                            {mod.description}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={!canInstall}
                          onClick={() => onInstallModule?.(facility.id, mod.id)}
                          className={`inline-flex shrink-0 items-center gap-0.5 rounded-md px-2 py-1 text-[10px] font-bold transition ${
                            canInstall
                              ? 'cursor-pointer bg-sky-500 text-slate-950 hover:bg-sky-400'
                              : 'cursor-not-allowed border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] text-[var(--text-muted)]'
                          }`}
                        >
                          <Plus className="h-3 w-3" />
                          Einbau
                        </button>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[9.5px]">
                        <span className={state.eur >= mod.costEur ? 'text-[var(--accent-brass)]' : 'text-red-400'}>
                          {formatEur(mod.costEur)}
                        </span>
                      </div>
                      {!unlock.unlocked && (
                        <div className="mt-1 flex items-center gap-1 text-[9.5px] text-[var(--text-secondary)]">
                          <Lock className="h-2.5 w-2.5 shrink-0 text-[var(--accent-brass)]/80" />
                          <span>{unlock.reason ?? 'Noch gesperrt.'}</span>
                        </div>
                      )}
                      {unlock.unlocked && slotsFull && (
                        <div className="mt-1 text-[9.5px] text-[var(--accent-brass)]/90">
                          Alle Slots belegt – erst aufwerten oder Modul entfernen.
                        </div>
                      )}
                    </div>
                  );
                })}
                {visibleModules.unlocked.length === 0 && !showLockedMods && (
                  <p className="text-[10px] text-[var(--text-secondary)]">
                    Noch keine Module freigeschaltet.
                  </p>
                )}
                {visibleModules.locked.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowLockedMods((v) => !v)}
                    className="w-full  border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2 py-1 text-[10px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--border-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {showLockedMods
                      ? 'Gesperrte ausblenden'
                      : `${visibleModules.locked.length} gesperrte Vorschau anzeigen`}
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {/* Demolish (2-Click Confirmation) */}
        <section className=" border border-red-500/25 bg-red-950/15 p-3">
          {!confirmDemolish ? (
            <button
              type="button"
              disabled={!canDemolish}
              onClick={() => setConfirmDemolish(true)}
              className={`flex w-full items-center justify-center gap-1.5  border px-3 py-2 text-xs font-bold transition ${
                canDemolish
                  ? 'cursor-pointer border-red-500/45 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                  : 'cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] text-[var(--text-muted)]'
              }`}
              title={
                state.placedFacilities.length <= 1
                  ? 'Die letzte Filiale kann nicht abgerissen werden.'
                  : 'Standort abreißen (55 % Rückerstattung)'
              }
            >
              <Trash2 className="h-3.5 w-3.5" />
              Abreißen (+{formatEur(demolishRefundEur)})
            </button>
          ) : (
            <div className="space-y-2">
              <p className="text-[10.5px] leading-snug text-red-200">
                Standort wirklich abreißen? Du erhältst{' '}
                <strong>{formatEur(demolishRefundEur)}</strong> (55 % Rückerstattung).
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDemolish(false)}
                  className="flex-1  border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Abbrechen
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDemolish(false);
                    onDemolishFacility?.(facility.id);
                  }}
                  className="flex-1  bg-red-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-red-500 cursor-pointer"
                >
                  Bestätigen
                </button>
              </div>
            </div>
          )}
          {state.placedFacilities.length <= 1 && (
            <p className="mt-1.5 text-center text-[9.5px] text-[var(--text-muted)]">
              Die letzte verbleibende Filiale kann nicht abgerissen werden.
            </p>
          )}
        </section>
      </div>
    </>
  );

  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 md:hidden">
        <DraggableBottomSheet
          compactRatio={0.42}
          expandedRatio={0.82}
          resetKey={facility.id}
          className="pointer-events-auto"
        >
          {drawerContent}
        </DraggableBottomSheet>
      </div>

      <aside
        data-tour="facility-inspector"
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className="hidden md:flex md:absolute md:right-3 md:top-3 md:bottom-3 md:z-30 md:w-[336px] md:flex-col md:overflow-hidden md:border md:border-[var(--border-subtle)] md:bg-[var(--bg-surface)] md:text-[var(--text-primary)] md:shadow-2xl"
      >
        {drawerContent}
      </aside>
    </>
  );
};

export default FacilityInspectorDrawer;
