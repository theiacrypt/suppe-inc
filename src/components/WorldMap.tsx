import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Anchor,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Crown,
  Gauge,
  Globe2,
  Layers,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Radio,
  Rocket,
  ShieldAlert,
  Sparkles,
  Store,
  Thermometer,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  FACILITY_TIER_MAP,
  FACILITY_TIER_LABELS,
  REGIONS,
  REGION_MAP,
  getFacilityRoleForTierKey,
} from '../data';
import { computeBuildPreviewAtCell } from '../engine/expansion';
import { getDiscoveredDomains } from '../engine/gearEngine';
import {
  GRID_H,
  GRID_SIZE,
  GRID_W,
  WORLD_LAND_POLYGONS,
  WORLD_SVG_H,
  WORLD_SVG_W,
  canBuildOnCell,
  computeOperationalGridLayers,
  getCellIndex,
  getCellSeasonalTempC,
  getCellTerrainInfo,
  getNearestRegionId,
  getRegionIdAtCell,
  getSeasonInfo,
  getWorldGrid,
  gridToSvg,
  polygonToSvgPath,
  svgToGrid,
  type OperationalGridLayers,
} from '../engine/worldGrid';
import {
  HEATMAP_META,
  type BuildPreview,
  type DomainId,
  type FacilityRole,
  type FacilityTier,
  type GameState,
  type HeatmapId,
  type PlacedFacility,
  type RegionData,
  type RegionState,
  type RouteType,
  type TerrainType,
} from '../types/game';

export interface WorldMapProps {
  state: GameState;
  selectedRegionId: string | null;
  onSelectRegion: (regionId: string | null) => void;
  onBuildFacility: (regionId: string, tierKey: string, gx?: number, gy?: number) => void;
  onSelectTier: (tierKey: string) => void;
  onSetRegionPrice?: (regionId: string, multiplier: number) => void;
  onClaimMilestone: (regionId: string) => void;
  onConfirmHq?: (regionId: string, gx?: number, gy?: number) => void;
  isHqSelection?: boolean;
}

interface CameraState {
  tx: number;
  ty: number;
  scale: number;
}

interface GridCoord {
  gx: number;
  gy: number;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 8.0;
const DRAG_THRESHOLD_PX = 5;
const MINIMAP_W = 168;
const MINIMAP_H = 84;

const NUM_INT = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const NUM_DEC1 = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const EUR_FMT = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

function formatEur(value: number): string {
  return `${EUR_FMT.format(Math.round(value))} €`;
}

function formatSignedEur(value: number): string {
  const rounded = Math.round(value);
  const prefix = rounded > 0 ? '+' : '';
  return `${prefix}${EUR_FMT.format(rounded)} €`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

// Precompute razor-sharp SVG land paths once from the single source of truth
const WORLD_LAND_PATHS = WORLD_LAND_POLYGONS.map((poly) => ({
  name: poly.name,
  d: polygonToSvgPath(poly.pts),
}));

const BASE_LAYER_ITEMS: Array<{ id: HeatmapId; label: string; hint: string }> = [
  { id: 'climate', label: 'Klima', hint: 'Saisonale Temperaturen weltweit' },
  { id: 'wealth', label: 'Städte & Mieten', hint: 'Kaufkraft & Standortkosten' },
  { id: 'logistics', label: 'Versorgung & Verderb', hint: 'Lieferwege & Frische' },
];

const DOMAIN_LAYER_ITEMS: Array<{
  id: HeatmapId;
  domain: DomainId;
  label: string;
  hint: string;
}> = [
  { id: 'underworld', domain: 'mafia', label: 'Unterwelt', hint: 'Schattenmärkte & Häfen' },
  { id: 'ecosystem', domain: 'biologie', label: 'Ökosystem', hint: 'Lebensräume & Wege' },
  { id: 'military', domain: 'militaer', label: 'Militär', hint: 'Stützpunkte & Engpässe' },
  { id: 'burnout', domain: 'guru', label: 'Resonanz', hint: 'Offenheit für Gemeinschaften' },
  { id: 'orbital', domain: 'raumfahrt', label: 'Orbital', hint: 'Startzonen am Äquator' },
];

type MapLayerMode = HeatmapId | 'clean';

const HEATMAP_LEGEND_GRADIENTS: Record<HeatmapId, string> = {
  terrain:
    'linear-gradient(90deg, #0b1c30 0%, #3d5649 25%, #2b4536 45%, #8a6539 65%, #5b5550 82%, #86a3b8 100%)',
  population:
    'linear-gradient(90deg, #16202e 0%, #0f766e 38%, #d97706 72%, #fef08a 100%)',
  climate:
    'linear-gradient(90deg, #1e3a8a 0%, #38bdf8 26%, #14b8a6 46%, #a3e635 64%, #f59e0b 82%, #dc2626 100%)',
  wealth:
    'linear-gradient(90deg, #1e293b 0%, #2563eb 36%, #10b981 68%, #fbbf24 100%)',
  competition:
    'linear-gradient(90deg, #14532d 0%, #ca8a04 48%, #dc2626 100%)',
  authority:
    'linear-gradient(90deg, #1e3a3a 0%, #d97706 52%, #e11d48 100%)',
  coverage:
    'linear-gradient(90deg, #15803d 0%, #14b8a6 40%, #eab308 70%, #ef4444 100%)',
  logistics:
    'linear-gradient(90deg, #15803d 0%, #84cc16 32%, #f59e0b 65%, #dc2626 100%)',
  underworld:
    'linear-gradient(90deg, #1e1b24 0%, #7f1d1d 48%, #ef4444 100%)',
  ecosystem:
    'linear-gradient(90deg, #112218 0%, #15803d 48%, #a3e635 100%)',
  military:
    'linear-gradient(90deg, #161d14 0%, #4d7c0f 50%, #bef264 100%)',
  burnout:
    'linear-gradient(90deg, #191426 0%, #7e22ce 52%, #e9d5ff 100%)',
  orbital:
    'linear-gradient(90deg, #0b1930 0%, #0891b2 55%, #67e8f9 100%)',
};

const ROLE_META: Record<
  FacilityRole,
  {
    label: string;
    short: string;
    color: string;
    stroke: string;
    badgeClass: string;
  }
> = {
  retail: {
    label: 'Filiale',
    short: 'Filiale',
    color: '#f59e0b',
    stroke: '#fef3c7',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  },
  hub: {
    label: 'Produktions-Hub',
    short: 'Hub',
    color: '#ea580c',
    stroke: '#fed7aa',
    badgeClass: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
  },
  launder: {
    label: 'Geldwäsche',
    short: 'Wäsche',
    color: '#ef4444',
    stroke: '#fecaca',
    badgeClass: 'bg-red-500/20 text-red-300 border-red-500/40',
  },
  temple: {
    label: 'Tempel',
    short: 'Tempel',
    color: '#a855f7',
    stroke: '#f3e8ff',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  },
  military: {
    label: 'Militär',
    short: 'Militär',
    color: '#84cc16',
    stroke: '#ecfccb',
    badgeClass: 'bg-lime-500/20 text-lime-300 border-lime-500/40',
  },
  spaceport: {
    label: 'Weltraumbahnhof',
    short: 'Startplatz',
    color: '#06b6d4',
    stroke: '#cffafe',
    badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
  },
  satellite: {
    label: 'Satellit',
    short: 'Satellit',
    color: '#22d3ee',
    stroke: '#ecfeff',
    badgeClass: 'bg-cyan-400/20 text-cyan-200 border-cyan-400/40',
  },
  carrier: {
    label: 'Suppen-Träger',
    short: 'Träger',
    color: '#38bdf8',
    stroke: '#e0f2fe',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  },
};

const ROUTE_STYLE: Record<
  RouteType,
  { color: string; strokeWidth: number; dashArray?: string; animClass: string; arcLift: number }
> = {
  land: { color: '#f59e0b', strokeWidth: 1.5, animClass: '', arcLift: 0.08 },
  sea: {
    color: '#38bdf8',
    strokeWidth: 1.4,
    dashArray: '5 4',
    animClass: 'route-flow-slow',
    arcLift: 0.16,
  },
  air: {
    color: '#e2e8f0',
    strokeWidth: 1.2,
    dashArray: '2 4',
    animClass: 'route-flow',
    arcLift: 0.24,
  },
  ant: {
    color: '#10b981',
    strokeWidth: 1.4,
    dashArray: '1.5 3',
    animClass: 'route-flow-fast',
    arcLift: 0.12,
  },
  military: {
    color: '#84cc16',
    strokeWidth: 1.6,
    dashArray: '7 3',
    animClass: 'route-flow',
    arcLift: 0.18,
  },
  rocket: {
    color: '#22d3ee',
    strokeWidth: 1.9,
    dashArray: '9 4',
    animClass: 'route-flow-fast',
    arcLift: 0.38,
  },
};

type RGB = [number, number, number];

const RAMP_POP: Array<[number, RGB]> = [
  [0.0, [22, 32, 46]],
  [0.25, [18, 72, 78]],
  [0.52, [15, 118, 110]],
  [0.75, [217, 119, 6]],
  [1.0, [254, 240, 138]],
];

const RAMP_CLIMATE: Array<[number, RGB]> = [
  [0.0, [30, 58, 138]], // -25 C
  [0.25, [56, 189, 248]], // -9 C
  [0.45, [20, 184, 166]], // +4 C
  [0.64, [163, 230, 53]], // +17 C
  [0.82, [245, 158, 11]], // +28 C
  [1.0, [220, 38, 38]], // +40 C
];

const RAMP_WEALTH: Array<[number, RGB]> = [
  [0.0, [30, 41, 59]],
  [0.35, [37, 99, 235]],
  [0.68, [16, 185, 129]],
  [1.0, [251, 191, 36]],
];

const RAMP_COMP: Array<[number, RGB]> = [
  [0.0, [20, 83, 45]],
  [0.48, [202, 138, 4]],
  [0.8, [234, 88, 12]],
  [1.0, [220, 38, 38]],
];

const RAMP_AUTH: Array<[number, RGB]> = [
  [0.0, [30, 58, 58]],
  [0.45, [161, 98, 7]],
  [0.76, [217, 119, 6]],
  [1.0, [225, 29, 72]],
];

const RAMP_LOGISTICS: Array<[number, RGB]> = [
  [0.0, [21, 128, 61]],
  [0.25, [132, 204, 22]],
  [0.55, [245, 158, 11]],
  [1.0, [220, 38, 38]],
];

const RAMP_UNDERWORLD: Array<[number, RGB]> = [
  [0.0, [28, 24, 34]],
  [0.45, [127, 29, 29]],
  [0.8, [220, 38, 38]],
  [1.0, [252, 165, 165]],
];

const RAMP_ECO: Array<[number, RGB]> = [
  [0.0, [17, 34, 24]],
  [0.45, [21, 128, 61]],
  [0.82, [132, 204, 22]],
  [1.0, [217, 249, 157]],
];

const RAMP_MIL: Array<[number, RGB]> = [
  [0.0, [22, 29, 20]],
  [0.45, [77, 124, 15]],
  [0.8, [163, 230, 53]],
  [1.0, [236, 252, 203]],
];

const RAMP_BURNOUT: Array<[number, RGB]> = [
  [0.0, [25, 20, 38]],
  [0.45, [107, 33, 168]],
  [0.78, [192, 132, 252]],
  [1.0, [243, 232, 255]],
];

const RAMP_ORBITAL: Array<[number, RGB]> = [
  [0.0, [11, 25, 48]],
  [0.45, [8, 145, 178]],
  [0.82, [34, 211, 238]],
  [1.0, [207, 250, 254]],
];

function writeRamp(data: Uint8ClampedArray, offset: number, ramp: Array<[number, RGB]>, tRaw: number, dim = 1) {
  const t = tRaw <= 0 ? 0 : tRaw >= 1 ? 1 : tRaw;
  let i = 0;
  while (i < ramp.length - 2 && t > ramp[i + 1][0]) i++;
  const [t0, c0] = ramp[i];
  const [t1, c1] = ramp[i + 1];
  const f = (t - t0) / (t1 - t0 || 1);
  data[offset] = Math.round((c0[0] + (c1[0] - c0[0]) * f) * dim);
  data[offset + 1] = Math.round((c0[1] + (c1[1] - c0[1]) * f) * dim);
  data[offset + 2] = Math.round((c0[2] + (c1[2] - c0[2]) * f) * dim);
  data[offset + 3] = 255;
}

function buildCurvedArcPath(
  from: { x: number; y: number },
  to: { x: number; y: number },
  liftFactor: number
): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy) || 1;
  const curve = Math.min(95, dist * liftFactor + 10);
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;
  let nx = -dy / dist;
  let ny = dx / dist;
  if (ny > 0.25) {
    nx = -nx;
    ny = -ny;
  }
  const cx = mx + nx * curve * 0.42;
  const cy = Math.max(14, my + ny * curve - curve * 0.3);
  return `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
}

function getPriceSentiment(mult: number): { label: string; colorClass: string } {
  if (mult < 0.85) return { label: 'Kampfpreis', colorClass: 'text-emerald-300' };
  if (mult <= 1.08) return { label: 'Marktgerecht', colorClass: 'text-amber-300' };
  if (mult <= 1.32) return { label: 'Premium', colorClass: 'text-orange-300' };
  return { label: 'Luxus / Risiko', colorClass: 'text-rose-300' };
}

function getTierIcon(role: FacilityRole) {
  switch (role) {
    case 'hub':
      return <Building2 className="h-3.5 w-3.5" />;
    case 'launder':
      return <ShieldAlert className="h-3.5 w-3.5" />;
    case 'temple':
      return <Sparkles className="h-3.5 w-3.5" />;
    case 'military':
      return <Crosshair className="h-3.5 w-3.5" />;
    case 'spaceport':
      return <Rocket className="h-3.5 w-3.5" />;
    case 'satellite':
      return <Radio className="h-3.5 w-3.5" />;
    case 'carrier':
      return <Anchor className="h-3.5 w-3.5" />;
    default:
      return <Store className="h-3.5 w-3.5" />;
  }
}

function getRegionTotalFacilities(rs: RegionState | undefined, placed: PlacedFacility[], regionId: string): number {
  const fromPlaced = placed.filter((f) => f.regionId === regionId).length;
  if (fromPlaced > 0) return fromPlaced;
  if (!rs) return 0;
  return rs.facilities.reduce((sum, f) => sum + f.count, 0);
}

/** Distinct crisp geometric pin markers per FacilityRole */
const FacilityPinSvg: React.FC<{
  x: number;
  y: number;
  role: FacilityRole;
  size: number;
  selected?: boolean;
  alert?: boolean;
}> = ({ x, y, role, size, selected = false, alert = false }) => {
  const meta = ROLE_META[role] ?? ROLE_META.retail;
  const stroke = alert ? '#ef4444' : selected ? '#fef3c7' : meta.stroke;
  const strokeW = selected ? 1.8 : alert ? 1.6 : 1.0;

  switch (role) {
    case 'hub': {
      const h = size * 1.15;
      return (
        <rect
          x={x - h}
          y={y - h}
          width={h * 2}
          height={h * 2}
          rx={h * 0.28}
          fill={meta.color}
          stroke={stroke}
          strokeWidth={strokeW}
          vectorEffect="non-scaling-stroke"
        />
      );
    }
    case 'launder': {
      const r = size * 1.2;
      const pts = Array.from({ length: 6 }, (_, i) => {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        return `${(x + Math.cos(a) * r).toFixed(2)},${(y + Math.sin(a) * r).toFixed(2)}`;
      }).join(' ');
      return (
        <polygon
          points={pts}
          fill={meta.color}
          stroke={stroke}
          strokeWidth={strokeW}
          vectorEffect="non-scaling-stroke"
        />
      );
    }
    case 'temple': {
      const r = size * 1.25;
      const pts = `${x.toFixed(2)},${(y - r).toFixed(2)} ${(x + r * 0.95).toFixed(2)},${(y + r * 0.8).toFixed(2)} ${(x - r * 0.95).toFixed(2)},${(y + r * 0.8).toFixed(2)}`;
      return (
        <polygon
          points={pts}
          fill={meta.color}
          stroke={stroke}
          strokeWidth={strokeW}
          vectorEffect="non-scaling-stroke"
        />
      );
    }
    case 'military': {
      const r = size * 1.2;
      const pts = `${x.toFixed(2)},${(y - r).toFixed(2)} ${(x + r).toFixed(2)},${y.toFixed(2)} ${x.toFixed(2)},${(y + r).toFixed(2)} ${(x - r).toFixed(2)},${y.toFixed(2)}`;
      return (
        <polygon
          points={pts}
          fill={meta.color}
          stroke={stroke}
          strokeWidth={strokeW}
          vectorEffect="non-scaling-stroke"
        />
      );
    }
    case 'spaceport': {
      const rOuter = size * 1.45;
      const rInner = size * 0.62;
      const pts = Array.from({ length: 10 }, (_, i) => {
        const a = (Math.PI / 5) * i - Math.PI / 2;
        const r = i % 2 === 0 ? rOuter : rInner;
        return `${(x + Math.cos(a) * r).toFixed(2)},${(y + Math.sin(a) * r).toFixed(2)}`;
      }).join(' ');
      return (
        <polygon
          points={pts}
          fill={meta.color}
          stroke={stroke}
          strokeWidth={strokeW}
          vectorEffect="non-scaling-stroke"
        />
      );
    }
    case 'satellite': {
      const r = size * 1.25;
      return (
        <g>
          <circle
            cx={x}
            cy={y}
            r={r}
            fill="rgba(6,182,212,0.22)"
            stroke={meta.color}
            strokeWidth={strokeW}
            vectorEffect="non-scaling-stroke"
          />
          <circle cx={x} cy={y} r={r * 0.36} fill="#ecfeff" />
        </g>
      );
    }
    case 'carrier': {
      const w = size * 1.6;
      const h = size * 0.85;
      return (
        <path
          d={`M ${(x - w).toFixed(2)} ${(y - h * 0.4).toFixed(2)} L ${(x + w * 0.65).toFixed(2)} ${(y - h * 0.4).toFixed(2)} L ${(x + w).toFixed(2)} ${(y + h * 0.1).toFixed(2)} L ${(x + w * 0.6).toFixed(2)} ${(y + h * 0.7).toFixed(2)} L ${(x - w * 0.85).toFixed(2)} ${(y + h * 0.7).toFixed(2)} Z`}
          fill={meta.color}
          stroke={stroke}
          strokeWidth={strokeW}
          vectorEffect="non-scaling-stroke"
        />
      );
    }
    default:
      return (
        <circle
          cx={x}
          cy={y}
          r={size}
          fill={meta.color}
          stroke={stroke}
          strokeWidth={strokeW}
          vectorEffect="non-scaling-stroke"
        />
      );
  }
};

export const WorldMap: React.FC<WorldMapProps> = ({
  state,
  selectedRegionId,
  onSelectRegion,
  onBuildFacility,
  onSelectTier,
  onSetRegionPrice,
  onClaimMilestone,
  onConfirmHq,
  isHqSelection = false,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapRef = useRef<SVGSVGElement | null>(null);

  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 1000, h: 500 });
  const [camera, setCamera] = useState<CameraState>({ tx: 0, ty: 0, scale: 1 });
  const [isDragging, setIsDragging] = useState(false);

  // v3.0 Minimal Default View: clean living world map with opt-in Ebenen popover
  const [activeHeatmap, setActiveHeatmap] = useState<MapLayerMode>('clean');
  const [heatmapOpen, setHeatmapOpen] = useState(false);
  const [showRoutes, setShowRoutes] = useState(true);

  // Spatial cursor & selection
  const [hoverCoord, setHoverCoord] = useState<{ gx: number; gy: number; clientX: number; clientY: number } | null>(null);
  const [selectedCell, setSelectedCell] = useState<GridCoord | null>(null);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startTx: number;
    startTy: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, startTx: 0, startTy: 0 });

  const minimapDragRef = useRef(false);

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    active: boolean;
    initialDist: number;
    initialScale: number;
    initialTx: number;
    initialTy: number;
    anchorSvgX: number;
    anchorSvgY: number;
  }>({
    active: false,
    initialDist: 1,
    initialScale: 1,
    initialTx: 0,
    initialTy: 0,
    anchorSvgX: 500,
    anchorSvgY: 250,
  });

  const grid = useMemo(() => getWorldGrid(), []);
  const placedFacilities: PlacedFacility[] = state.placedFacilities ?? [];
  const facilityById = useMemo(() => {
    const map = new Map<string, PlacedFacility>();
    for (const f of placedFacilities) map.set(f.id, f);
    return map;
  }, [placedFacilities]);

  const seasonInfo = useMemo(() => getSeasonInfo(state.day), [state.day]);

  const discoveredDomains = useMemo(() => getDiscoveredDomains(state), [state]);
  const visibleDomainLayers = useMemo(
    () => DOMAIN_LAYER_ITEMS.filter((item) => discoveredDomains.includes(item.domain)),
    [discoveredDomains]
  );

  // If a domain layer is somehow no longer discovered (e.g. new run), fall back to clean map
  useEffect(() => {
    const domItem = DOMAIN_LAYER_ITEMS.find((d) => d.id === activeHeatmap);
    if (domItem && !discoveredDomains.includes(domItem.domain)) {
      setActiveHeatmap('clean');
    }
  }, [activeHeatmap, discoveredDomains]);

  const unlockedTiers: FacilityTier[] = state.mods.unlockedFacilityTiers;

  const activeTierKey = useMemo(() => {
    if (unlockedTiers.some((t) => t.key === state.selectedFacilityTierKey)) {
      return state.selectedFacilityTierKey;
    }
    return unlockedTiers[0]?.key ?? 'stand';
  }, [state.selectedFacilityTierKey, unlockedTiers]);

  const activeTier: FacilityTier = useMemo(() => {
    return (
      unlockedTiers.find((t) => t.key === activeTierKey) ??
      FACILITY_TIER_MAP[activeTierKey] ??
      FACILITY_TIER_MAP['stand'] ?? {
        key: 'stand',
        buildCostEur: 180,
        capacity: 120,
        upkeepEur: 15,
        reachRadius: 2,
        role: 'retail' as FacilityRole,
      }
    );
  }, [unlockedTiers, activeTierKey]);

  const activeRole: FacilityRole = isHqSelection
    ? 'retail'
    : activeTier.role ?? getFacilityRoleForTierKey(activeTier.key);

  // Measure viewport via ResizeObserver
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Derived projection parameters (exact lockstep between <canvas> and <svg>)
  const fitScale = Math.max(
    0.01,
    Math.min(viewportSize.w / WORLD_SVG_W, viewportSize.h / WORLD_SVG_H)
  );
  const ox = (viewportSize.w - WORLD_SVG_W * fitScale) / 2;
  const oy = (viewportSize.h - WORLD_SVG_H * fitScale) / 2;
  const pxPerSvg = camera.scale * fitScale;
  const worldLeftPx = ox + camera.tx * fitScale;
  const worldTopPx = oy + camera.ty * fitScale;
  const worldWPx = WORLD_SVG_W * pxPerSvg;
  const worldHPx = WORLD_SVG_H * pxPerSvg;

  // Dynamic viewBox covers the full container at native resolution (razor sharp at 8x!)
  const viewBoxStr = useMemo(() => {
    const vx = -worldLeftPx / pxPerSvg;
    const vy = -worldTopPx / pxPerSvg;
    const vw = viewportSize.w / pxPerSvg;
    const vh = viewportSize.h / pxPerSvg;
    return `${vx.toFixed(2)} ${vy.toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}`;
  }, [worldLeftPx, worldTopPx, pxPerSvg, viewportSize.w, viewportSize.h]);

  // Keep latest projection metrics in a ref for native wheel handler
  const projRef = useRef({ fitScale, ox, oy, camera });
  projRef.current = { fitScale, ox, oy, camera };

  const clampCamera = useCallback((scale: number, tx: number, ty: number): CameraState => {
    const clampedScale = clamp(scale, MIN_ZOOM, MAX_ZOOM);
    // Keep world comfortably reachable in viewport
    const minTx = 180 - WORLD_SVG_W * clampedScale;
    const maxTx = WORLD_SVG_W - 180;
    const minTy = 90 - WORLD_SVG_H * clampedScale;
    const maxTy = WORLD_SVG_H - 90;
    return {
      scale: clampedScale,
      tx: clamp(tx, minTx, maxTx),
      ty: clamp(ty, minTy, maxTy),
    };
  }, []);

  const clientToSvg = useCallback((clientX: number, clientY: number): { sx: number; sy: number } => {
    const el = viewportRef.current;
    if (!el) return { sx: WORLD_SVG_W / 2, sy: WORLD_SVG_H / 2 };
    const rect = el.getBoundingClientRect();
    const { fitScale: fs, ox: curOx, oy: curOy, camera: cam } = projRef.current;
    const curPxPerSvg = cam.scale * fs;
    const left = curOx + cam.tx * fs;
    const top = curOy + cam.ty * fs;
    return {
      sx: (clientX - rect.left - left) / curPxPerSvg,
      sy: (clientY - rect.top - top) / curPxPerSvg,
    };
  }, []);

  const zoomAtSvgPoint = useCallback(
    (factor: number, svgX: number, svgY: number) => {
      setCamera((prev) => {
        const nextScale = clamp(prev.scale * factor, MIN_ZOOM, MAX_ZOOM);
        const nextTx = prev.tx + svgX * (prev.scale - nextScale);
        const nextTy = prev.ty + svgY * (prev.scale - nextScale);
        return clampCamera(nextScale, nextTx, nextTy);
      });
    },
    [clampCamera]
  );

  const resetCamera = useCallback(() => {
    setCamera({ tx: 0, ty: 0, scale: 1 });
  }, []);

  const centerCameraOnSvg = useCallback(
    (svgX: number, svgY: number) => {
      setCamera((prev) => {
        const nextTx = WORLD_SVG_W / 2 - svgX * prev.scale;
        const nextTy = WORLD_SVG_H / 2 - svgY * prev.scale;
        return clampCamera(prev.scale, nextTx, nextTy);
      });
    },
    [clampCamera]
  );

  // Native non-passive wheel listener: ISOLATES scroll/pinch zoom so browser tab NEVER zooms
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const { sx, sy } = clientToSvg(e.clientX, e.clientY);
      // Smooth exponential zoom sensitivity works well for both mouse wheel and trackpad pinch
      const delta = clamp(e.deltaY, -120, 120);
      const factor = Math.exp(-delta * (e.ctrlKey ? 0.0085 : 0.0022));
      zoomAtSvgPoint(factor, sx, sy);
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [clientToSvg, zoomAtSvgPoint]);

  // Compute dynamic operational layers when relevant layer or clean coverage shading needs them
  const needsOpsLayers =
    activeHeatmap === 'clean' ||
    activeHeatmap === 'competition' ||
    activeHeatmap === 'coverage' ||
    activeHeatmap === 'logistics';

  const opsLayers: OperationalGridLayers | null = useMemo(() => {
    if (!needsOpsLayers) return null;
    return computeOperationalGridLayers(state);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    needsOpsLayers,
    state.placedFacilities,
    state.day,
    state.physics.shelfLifeDays,
    state.physics.temp,
    state.unlockedNodes,
    state.mods.expansionSpeed,
    state.mods.spoilageReduction,
    state.mods.fastFoodBreak,
    state.regions,
  ]);

  // Render active heatmap onto 240x120 <canvas> via fast ImageData (<3ms)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(GRID_W, GRID_H);
    const data = img.data;
    const satellites = placedFacilities.filter((f) => f.role === 'satellite');
    const hasFacilities = placedFacilities.length > 0;

    for (let i = 0; i < GRID_SIZE; i++) {
      const off = i * 4;
      const t = grid.terrain[i] as TerrainType;
      const isWater = t === 0;

      if (activeHeatmap === 'clean') {
        if (isWater) {
          const gy = Math.floor(i / GRID_W);
          const lat = Math.abs(gy / GRID_H - 0.5) * 2;
          data[off] = Math.round(8 - lat * 2);
          data[off + 1] = Math.round(21 - lat * 6);
          data[off + 2] = Math.round(37 - lat * 10);
          data[off + 3] = 255;
        } else {
          // Calm, rich atmospheric landmass base (Rebel Inc. clarity)
          let r = 46;
          let g = 60;
          let b = 64;
          if (t === 1) { r = 56; g = 73; b = 74; }
          else if (t === 2) { r = 44; g = 62; b = 60; }
          else if (t === 3) { r = 74; g = 76; b = 80; }
          else if (t === 4) { r = 88; g = 78; b = 62; }
          else if (t === 5) { r = 92; g = 112; b = 128; }

          // Subtle warm amber soup-coverage shading where your reach > 0%
          const cov = opsLayers ? opsLayers.coverage[i] : 0;
          if (cov > 1) {
            const blend = clamp((cov / 100) * 0.52 + 0.14, 0.14, 0.58);
            r = Math.round(r * (1 - blend) + 245 * blend);
            g = Math.round(g * (1 - blend) + 158 * blend);
            b = Math.round(b * (1 - blend) + 11 * blend);
          }

          data[off] = r;
          data[off + 1] = g;
          data[off + 2] = b;
          data[off + 3] = 255;
        }
        continue;
      }

      if (activeHeatmap === 'terrain') {
        if (isWater) {
          const gy = Math.floor(i / GRID_W);
          const lat = Math.abs(gy / GRID_H - 0.5) * 2;
          data[off] = Math.round(9 - lat * 3);
          data[off + 1] = Math.round(23 - lat * 8);
          data[off + 2] = Math.round(42 - lat * 12);
          data[off + 3] = 255;
        } else if (t === 1) {
          data[off] = 61;
          data[off + 1] = 86;
          data[off + 2] = 73;
          data[off + 3] = 255;
        } else if (t === 2) {
          data[off] = 43;
          data[off + 1] = 69;
          data[off + 2] = 54;
          data[off + 3] = 255;
        } else if (t === 3) {
          data[off] = 96;
          data[off + 1] = 88;
          data[off + 2] = 82;
          data[off + 3] = 255;
        } else if (t === 4) {
          data[off] = 138;
          data[off + 1] = 101;
          data[off + 2] = 57;
          data[off + 3] = 255;
        } else {
          data[off] = 134;
          data[off + 1] = 163;
          data[off + 2] = 184;
          data[off + 3] = 255;
        }
        continue;
      }

      if (activeHeatmap === 'climate') {
        const tempC = getCellSeasonalTempC(i, state.day);
        const norm = (tempC + 25) / 65;
        writeRamp(data, off, RAMP_CLIMATE, norm, isWater ? 0.42 : 1);
        continue;
      }

      if (activeHeatmap === 'orbital') {
        let val = grid.orbital[i] / 100;
        if (satellites.length > 0) {
          const gx = i % GRID_W;
          const gy = Math.floor(i / GRID_W);
          for (const sat of satellites) {
            const dx = gx - sat.gx;
            const dy = gy - sat.gy;
            if (dx * dx + dy * dy <= 14 * 14) {
              val = Math.min(1, val + 0.35);
            }
          }
        }
        writeRamp(data, off, RAMP_ORBITAL, val, isWater ? 0.62 : 1);
        continue;
      }

      if (activeHeatmap === 'underworld') {
        writeRamp(data, off, RAMP_UNDERWORLD, grid.underworld[i] / 100, isWater ? 0.55 : 1);
        continue;
      }

      if (activeHeatmap === 'military') {
        writeRamp(data, off, RAMP_MIL, grid.military[i] / 100, isWater ? 0.6 : 1);
        continue;
      }

      // Ocean background for land-focused layers
      if (isWater) {
        data[off] = 7;
        data[off + 1] = 16;
        data[off + 2] = 30;
        data[off + 3] = 255;
        continue;
      }

      switch (activeHeatmap) {
        case 'population':
          writeRamp(data, off, RAMP_POP, grid.population[i]);
          break;
        case 'wealth':
          writeRamp(data, off, RAMP_WEALTH, (grid.wealthPrice[i] - 0.32) / 1.53);
          break;
        case 'competition': {
          const val = opsLayers ? opsLayers.dynamicComp[i] : grid.baseCompetition[i];
          writeRamp(data, off, RAMP_COMP, val / 100);
          break;
        }
        case 'authority':
          writeRamp(data, off, RAMP_AUTH, grid.authorityControl[i] / 100);
          break;
        case 'coverage': {
          const cov = opsLayers ? opsLayers.coverage[i] : 0;
          const cann = opsLayers ? opsLayers.cannibalization[i] : 0;
          if (cann > 8) {
            // Yellow -> Orange -> Red cannibalization overlap
            const f = clamp((cann - 8) / 82, 0, 1);
            data[off] = Math.round(234 + (239 - 234) * f);
            data[off + 1] = Math.round(179 - 125 * f);
            data[off + 2] = Math.round(8 + (68 - 8) * f);
            data[off + 3] = 255;
          } else if (cov > 1) {
            // Covered cleanly: emerald -> teal
            const f = clamp(cov / 100, 0, 1);
            data[off] = Math.round(22 - 8 * f);
            data[off + 1] = Math.round(120 + 64 * f);
            data[off + 2] = Math.round(78 + 88 * f);
            data[off + 3] = 255;
          } else {
            // Unreached fertile land tinted by population density (brighter green where demand lives)
            const p = grid.population[i];
            data[off] = Math.round(18 + p * 20);
            data[off + 1] = Math.round(58 + p * 98);
            data[off + 2] = Math.round(36 + p * 28);
            data[off + 3] = 255;
          }
          break;
        }
        case 'logistics': {
          if (!hasFacilities || !opsLayers) {
            data[off] = 36;
            data[off + 1] = 48;
            data[off + 2] = 64;
            data[off + 3] = 255;
          } else {
            writeRamp(data, off, RAMP_LOGISTICS, opsLayers.spoilage[i] / 70);
          }
          break;
        }
        case 'ecosystem':
          writeRamp(data, off, RAMP_ECO, grid.ecosystem[i] / 100);
          break;
        case 'burnout':
          writeRamp(data, off, RAMP_BURNOUT, grid.burnout[i] / 100);
          break;
      }
    }

    ctx.putImageData(img, 0, 0);
  }, [activeHeatmap, grid, opsLayers, placedFacilities, state.day]);

  // Sync fallback selectedCell ONLY when selectedRegionId changes externally
  const lastClickedRegionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedRegionId) {
      lastClickedRegionRef.current = null;
      return;
    }
    if (lastClickedRegionRef.current === selectedRegionId) return;
    lastClickedRegionRef.current = selectedRegionId;
    const region = REGION_MAP[selectedRegionId];
    if (region) {
      setSelectedCell(svgToGrid(region.mapCoords.x, region.mapCoords.y));
    }
  }, [selectedRegionId]);

  // Pointer handlers on main viewport
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if unavailable
      }
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const midSvg = clientToSvg((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      pinchRef.current = {
        active: true,
        initialDist: dist,
        initialScale: camera.scale,
        initialTx: camera.tx,
        initialTy: camera.ty,
        anchorSvgX: midSvg.sx,
        anchorSvgY: midSvg.sy,
      };
      dragRef.current.active = false;
      setIsDragging(false);
      return;
    }

    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startTx: camera.tx,
      startTy: camera.ty,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // 2-finger pinch zoom
    if (pinchRef.current.active && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const factor = dist / pinchRef.current.initialDist;
      const nextScale = clamp(pinchRef.current.initialScale * factor, MIN_ZOOM, MAX_ZOOM);
      const { anchorSvgX, anchorSvgY, initialScale, initialTx, initialTy } = pinchRef.current;
      const nextTx = initialTx + anchorSvgX * (initialScale - nextScale);
      const nextTy = initialTy + anchorSvgY * (initialScale - nextScale);
      setCamera(clampCamera(nextScale, nextTx, nextTy));
      return;
    }

    // Update hover grid coordinate when not dragging
    const { sx, sy } = clientToSvg(e.clientX, e.clientY);
    if (sx >= 0 && sx <= WORLD_SVG_W && sy >= 0 && sy <= WORLD_SVG_H) {
      const { gx, gy } = svgToGrid(sx, sy);
      setHoverCoord((prev) =>
        prev && prev.gx === gx && prev.gy === gy && Math.abs(prev.clientX - e.clientX) < 3 && Math.abs(prev.clientY - e.clientY) < 3
          ? prev
          : { gx, gy, clientX: e.clientX, clientY: e.clientY }
      );
    } else {
      setHoverCoord(null);
    }

    if (!dragRef.current.active) return;
    const dxPx = e.clientX - dragRef.current.startX;
    const dyPx = e.clientY - dragRef.current.startY;
    if (!dragRef.current.moved && Math.hypot(dxPx, dyPx) > DRAG_THRESHOLD_PX) {
      dragRef.current.moved = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if unavailable
      }
    }

    if (dragRef.current.moved) {
      const nextTx = dragRef.current.startTx + dxPx / fitScale;
      const nextTy = dragRef.current.startTy + dyPx / fitScale;
      setCamera((prev) => clampCamera(prev.scale, nextTx, nextTy));
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
    if (pointersRef.current.size < 2) {
      pinchRef.current.active = false;
    }

    const wasMoved = dragRef.current.moved;
    const wasActive = dragRef.current.active;
    if (pointersRef.current.size === 0) {
      dragRef.current.active = false;
      dragRef.current.moved = false;
      setIsDragging(false);
    }

    // Crisp click selection if below drag threshold
    if (wasActive && !wasMoved && e.type === 'pointerup') {
      const { sx, sy } = clientToSvg(e.clientX, e.clientY);
      if (sx < 0 || sx > WORLD_SVG_W || sy < 0 || sy > WORLD_SVG_H) {
        return;
      }
      const { gx, gy } = svgToGrid(sx, sy);
      setSelectedCell({ gx, gy });
      setHeatmapOpen(false);
      const exactRegion = getRegionIdAtCell(gx, gy);
      const resolvedRegion =
        exactRegion ?? (isHqSelection ? null : getNearestRegionId(gx, gy));
      lastClickedRegionRef.current = resolvedRegion;
      onSelectRegion(resolvedRegion);
    }
  };

  // Interactive Minimap jump / drag
  const jumpMinimapFromEvent = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      const svg = minimapRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const nx = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      const ny = clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
      centerCameraOnSvg(nx * WORLD_SVG_W, ny * WORLD_SVG_H);
    },
    [centerCameraOnSvg]
  );

  // Derived info for hovered cell
  const hoverDetails = useMemo(() => {
    if (!hoverCoord || isDragging) return null;
    const idx = getCellIndex(hoverCoord.gx, hoverCoord.gy);
    const terrain = grid.terrain[idx] as TerrainType;
    const terrainInfo = getCellTerrainInfo(terrain);
    const tempC = getCellSeasonalTempC(idx, state.day);
    const popPct = Math.round(grid.population[idx] * 100);
    const regId = getRegionIdAtCell(hoverCoord.gx, hoverCoord.gy);
    const regName = regId ? REGION_MAP[regId]?.name ?? regId : 'Offener Ozean';
    const check = canBuildOnCell(hoverCoord.gx, hoverCoord.gy, activeRole, state.unlockedNodes);
    const svgPt = gridToSvg(hoverCoord.gx, hoverCoord.gy);
    return {
      ...hoverCoord,
      ...svgPt,
      terrain,
      terrainLabel: terrainInfo.label,
      tempC,
      popPct,
      regId,
      regName,
      valid: check.valid,
      reason: check.reason,
    };
  }, [hoverCoord, isDragging, grid, state.day, activeRole, state.unlockedNodes]);

  // Derived selected cell & region details
  const selectedRegion: RegionData | null = selectedRegionId
    ? REGION_MAP[selectedRegionId] ?? null
    : null;
  const selectedRegionState: RegionState | undefined = selectedRegionId
    ? state.regions[selectedRegionId]
    : undefined;

  const activeCell: GridCoord | null = useMemo(() => {
    if (selectedCell) return selectedCell;
    if (selectedRegion) return svgToGrid(selectedRegion.mapCoords.x, selectedRegion.mapCoords.y);
    return null;
  }, [selectedCell, selectedRegion]);

  const activeCellInfo = useMemo(() => {
    if (!activeCell) return null;
    const idx = getCellIndex(activeCell.gx, activeCell.gy);
    const terrain = grid.terrain[idx] as TerrainType;
    const terrainInfo = getCellTerrainInfo(terrain);
    const tempC = getCellSeasonalTempC(idx, state.day);
    const popPct = Math.round(grid.population[idx] * 100);
    const rentMult = grid.wealthPrice[idx];
    const controlPct = Math.round(grid.authorityControl[idx]);
    const compPct = Math.round(grid.baseCompetition[idx]);
    const hqCheck = canBuildOnCell(activeCell.gx, activeCell.gy, 'retail', state.unlockedNodes);
    return {
      gx: activeCell.gx,
      gy: activeCell.gy,
      terrain,
      terrainLabel: terrainInfo.label,
      tempC,
      popPct,
      rentMult,
      controlPct,
      compPct,
      hqValid: hqCheck.valid,
      hqReason: hqCheck.reason,
    };
  }, [activeCell, grid, state.day, state.unlockedNodes]);

  // Live cell-level build preview from expansion engine
  const buildPreview: BuildPreview | null = useMemo(() => {
    if (isHqSelection || !activeCell || unlockedTiers.length === 0) return null;
    try {
      return computeBuildPreviewAtCell(state, activeCell.gx, activeCell.gy, activeTierKey);
    } catch {
      return null;
    }
  }, [isHqSelection, activeCell, state, activeTierKey, unlockedTiers.length]);

  const activeRegionFacilities = useMemo(() => {
    if (!selectedRegionId) return [];
    return placedFacilities.filter((f) => f.regionId === selectedRegionId);
  }, [placedFacilities, selectedRegionId]);

  // Legacy / macro regional supply arcs (subtle at low zoom)
  const regionRoutes = useMemo(() => {
    const out: Array<{ id: string; d: string; routeType: RouteType; isBlocked: boolean }> = [];
    for (const r of REGIONS) {
      const rs = state.regions[r.id];
      if (!rs || !rs.connectedFromId || !rs.activeRouteType) continue;
      const from = REGION_MAP[rs.connectedFromId];
      if (!from || from.id === r.id) continue;
      const style = ROUTE_STYLE[rs.activeRouteType];
      out.push({
        id: `${from.id}->${r.id}`,
        d: buildCurvedArcPath(from.mapCoords, r.mapCoords, style.arcLift),
        routeType: rs.activeRouteType,
        isBlocked: rs.isBlocked,
      });
    }
    return out;
  }, [state.regions]);

  // Hub -> Retail supply lines (LOD >= 1.3 animated, >= 2.5 red dashed when supplyRatio < 0.9)
  const facilitySupplyLines = useMemo(() => {
    const lines: Array<{
      id: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      undersupplied: boolean;
      supplyRatio: number;
    }> = [];
    for (const fac of placedFacilities) {
      if (!fac.hubId) continue;
      const hub = facilityById.get(fac.hubId);
      if (!hub) continue;
      const p1 = gridToSvg(hub.gx, hub.gy);
      const p2 = gridToSvg(fac.gx, fac.gy);
      lines.push({
        id: `${hub.id}->${fac.id}`,
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
        undersupplied: fac.supplyRatio < 0.9,
        supplyRatio: fac.supplyRatio,
      });
    }
    return lines;
  }, [placedFacilities, facilityById]);

  // Aggregated clusters for low zoom (< 1.3x)
  const regionClusters = useMemo(() => {
    const counts = new Map<string, { count: number; hubs: number; x: number; y: number }>();
    for (const f of placedFacilities) {
      const reg = REGION_MAP[f.regionId];
      const existing = counts.get(f.regionId);
      if (existing) {
        existing.count += 1;
        if (f.role === 'hub' || f.role === 'spaceport' || f.role === 'carrier') existing.hubs += 1;
      } else if (reg) {
        counts.set(f.regionId, {
          count: 1,
          hubs: f.role === 'hub' || f.role === 'spaceport' || f.role === 'carrier' ? 1 : 0,
          x: reg.mapCoords.x,
          y: reg.mapCoords.y,
        });
      }
    }
    return Array.from(counts.entries()).map(([regionId, data]) => ({ regionId, ...data }));
  }, [placedFacilities]);

  // Current active heatmap metadata (null when on clean default map)
  const activeHeatmapMeta =
    activeHeatmap === 'clean'
      ? null
      : HEATMAP_META.find((h) => h.id === activeHeatmap) ?? null;
  const activeLayerLabel =
    activeHeatmap === 'clean'
      ? 'Ebenen'
      : BASE_LAYER_ITEMS.find((b) => b.id === activeHeatmap)?.label ??
        DOMAIN_LAYER_ITEMS.find((d) => d.id === activeHeatmap)?.label ??
        activeHeatmapMeta?.short ??
        'Ebenen';

  // Minimap viewport rect in minimap coords (0..MINIMAP_W x 0..MINIMAP_H)
  const minimapViewport = useMemo(() => {
    const vx = (-worldLeftPx / pxPerSvg) / WORLD_SVG_W * MINIMAP_W;
    const vy = (-worldTopPx / pxPerSvg) / WORLD_SVG_H * MINIMAP_H;
    const vw = (viewportSize.w / pxPerSvg) / WORLD_SVG_W * MINIMAP_W;
    const vh = (viewportSize.h / pxPerSvg) / WORLD_SVG_H * MINIMAP_H;
    return {
      x: clamp(vx, 0, MINIMAP_W),
      y: clamp(vy, 0, MINIMAP_H),
      w: clamp(vw, 4, MINIMAP_W),
      h: clamp(vh, 3, MINIMAP_H),
    };
  }, [worldLeftPx, worldTopPx, pxPerSvg, viewportSize.w, viewportSize.h]);

  // LOD tiers
  const lod = camera.scale < 1.3 ? 'macro' : camera.scale < 2.5 ? 'mid' : 'detail';
  const pinSizeSvg = clamp(4.2 / Math.pow(camera.scale, 0.72), 1.3, 4.4);
  const catchmentRadiusSvg = ((activeTier.reachRadius ?? 2) / GRID_W) * WORLD_SVG_W;

  const canBuildAtSelected = Boolean(
    !isHqSelection &&
      selectedRegionId &&
      activeCell &&
      buildPreview &&
      buildPreview.terrainValid &&
      buildPreview.canAfford
  );

  const canConfirmHqHere = Boolean(
    isHqSelection &&
      selectedRegionId &&
      activeCell &&
      activeCellInfo?.hqValid &&
      onConfirmHq
  );

  // Tooltip screen position clamped inside viewport
  const tooltipPos = useMemo(() => {
    if (!hoverDetails || !viewportRef.current) return null;
    const rect = viewportRef.current.getBoundingClientRect();
    const x = hoverDetails.clientX - rect.left + 14;
    const y = hoverDetails.clientY - rect.top + 14;
    const clampedX = x + 195 > rect.width ? Math.max(8, x - 210) : x;
    const clampedY = y + 92 > rect.height ? Math.max(8, y - 104) : y;
    return { left: clampedX, top: clampedY };
  }, [hoverDetails]);

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-[#060a12] text-slate-100 select-none">
      {/* Main Interactive Map Viewport (Isolated Wheel/Pinch Zoom Surface) */}
      <div
        ref={viewportRef}
        className={`canvas-zoom-surface relative flex-1 min-w-0 h-full overflow-hidden bg-[#060d18] ${
          isDragging ? 'cursor-grabbing' : 'cursor-crosshair'
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onPointerLeave={() => {
          if (!isDragging) setHoverCoord(null);
        }}
      >
        {/* Hybrid Layer 1: 240x120 Crisp Nearest-Neighbor Heatmap Canvas */}
        <canvas
          ref={canvasRef}
          width={GRID_W}
          height={GRID_H}
          className="heatmap-canvas pointer-events-none absolute"
          style={{
            left: `${worldLeftPx}px`,
            top: `${worldTopPx}px`,
            width: `${worldWPx}px`,
            height: `${worldHPx}px`,
          }}
        />

        {/* Hybrid Layer 2: Razor-Sharp Native-Resolution SVG Vector Overlay */}
        <svg
          viewBox={viewBoxStr}
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <defs>
            <radialGradient id="wm2-sat-cone" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.32" />
              <stop offset="70%" stopColor="#06b6d4" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#06b6d4" stopOpacity="0" />
            </radialGradient>
            <filter id="wm2-glow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="1.8" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Subtle Graticule & Equator */}
          <g stroke="#94a3b8" strokeOpacity={0.14} vectorEffect="non-scaling-stroke">
            {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((x) => (
              <line
                key={`lon-${x}`}
                x1={x}
                y1={0}
                x2={x}
                y2={WORLD_SVG_H}
                strokeWidth={0.6}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {[62.5, 125, 187.5, 312.5, 375, 437.5].map((y) => (
              <line
                key={`lat-${y}`}
                x1={0}
                y1={y}
                x2={WORLD_SVG_W}
                y2={y}
                strokeWidth={0.6}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {/* Equator */}
            <line
              x1={0}
              y1={250}
              x2={WORLD_SVG_W}
              y2={250}
              stroke="#fbbf24"
              strokeOpacity={0.32}
              strokeWidth={0.85}
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
          </g>
          <text
            x={10}
            y={246}
            fill="#fbbf24"
            fillOpacity={0.5}
            fontSize={clamp(7 / Math.pow(camera.scale, 0.35), 3.5, 7)}
            letterSpacing="0.14em"
            fontWeight={600}
            className="uppercase"
          >
            Äquator
          </text>

          {/* Razor-sharp Vector Coastlines (shared WORLD_LAND_POLYGONS) */}
          <g>
            {WORLD_LAND_PATHS.map((land) => (
              <path
                key={land.name}
                d={land.d}
                fill="none"
                stroke="#cbd5e1"
                strokeOpacity={activeHeatmap === 'clean' || activeHeatmap === 'terrain' ? 0.56 : 0.4}
                strokeWidth={camera.scale >= 2.5 ? 1.25 : 0.9}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>

          {/* Satellite coverage cones (visible mid & detail, strongest at detail) */}
          {placedFacilities
            .filter((f) => f.role === 'satellite')
            .map((sat) => {
              const p = gridToSvg(sat.gx, sat.gy);
              const rad = (12 / GRID_W) * WORLD_SVG_W;
              return (
                <g key={`cone-${sat.id}`}>
                  <circle cx={p.x} cy={p.y} r={rad} fill="url(#wm2-sat-cone)" />
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={rad}
                    fill="none"
                    stroke="#22d3ee"
                    strokeOpacity={lod === 'detail' ? 0.65 : 0.3}
                    strokeWidth={0.9}
                    strokeDasharray="4 3"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              );
            })}

          {/* Detail LOD: Catchment Footprint Rings & Rat Sighting Pulsing Rings */}
          {lod === 'detail' &&
            placedFacilities.map((fac) => {
              if (fac.role === 'satellite') return null;
              const p = gridToSvg(fac.gx, fac.gy);
              const tier = FACILITY_TIER_MAP[fac.tierKey];
              const rad = ((tier?.reachRadius ?? 2) / GRID_W) * WORLD_SVG_W;
              const roleMeta = ROLE_META[fac.role] ?? ROLE_META.retail;
              const highOverlap = fac.cannibalizationPct > 25;
              return (
                <g key={`fp-${fac.id}`}>
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={rad}
                    fill={highOverlap ? '#ef4444' : roleMeta.color}
                    fillOpacity={highOverlap ? 0.14 : 0.08}
                    stroke={highOverlap ? '#ef4444' : roleMeta.color}
                    strokeOpacity={highOverlap ? 0.68 : 0.42}
                    strokeWidth={highOverlap ? 1.1 : 0.75}
                    strokeDasharray={highOverlap ? '3 2' : undefined}
                    vectorEffect="non-scaling-stroke"
                  />
                  {fac.sightingScore > 0 && (
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={rad * (0.55 + clamp(fac.sightingScore / 100, 0, 1) * 0.9)}
                      fill="none"
                      stroke={fac.sightingScore > 45 ? '#ef4444' : '#84cc16'}
                      strokeWidth={1.3}
                      strokeOpacity={0.75}
                      vectorEffect="non-scaling-stroke"
                      className="animate-pulse"
                    />
                  )}
                </g>
              );
            })}

          {/* Macro Regional Trade Routes */}
          {showRoutes && lod === 'macro' && (
            <g>
              {regionRoutes.map((route) => {
                const st = ROUTE_STYLE[route.routeType];
                return (
                  <path
                    key={route.id}
                    d={route.d}
                    fill="none"
                    stroke={route.isBlocked ? '#38bdf8' : st.color}
                    strokeOpacity={0.58}
                    strokeWidth={st.strokeWidth}
                    strokeDasharray={st.dashArray}
                    className={st.animClass}
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
            </g>
          )}

          {/* Hub-to-Retail Supply Lines (Mid & Detail LOD) */}
          {showRoutes && lod !== 'macro' && (
            <g>
              {facilitySupplyLines.map((line) => (
                <line
                  key={line.id}
                  x1={line.x1}
                  y1={line.y1}
                  x2={line.x2}
                  y2={line.y2}
                  stroke={line.undersupplied ? '#ef4444' : '#f59e0b'}
                  strokeOpacity={lod === 'detail' ? (line.undersupplied ? 0.9 : 0.65) : 0.45}
                  strokeWidth={line.undersupplied ? 1.55 : 1.05}
                  strokeDasharray={line.undersupplied ? '5 3' : '3 3'}
                  className={line.undersupplied ? 'route-flow-fast' : 'route-flow'}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>
          )}

          {/* Macro LOD: Subtle Region Labels & Major Cluster Counters */}
          {lod === 'macro' && (
            <g>
              {REGIONS.map((region) => {
                const rs = state.regions[region.id];
                const share = rs?.marketShare ?? 0;
                const isHq = state.hqRegionId === region.id;
                const isSel = selectedRegionId === region.id;
                const isBlocked = Boolean(rs?.isBlocked);
                const fontSize = clamp(8.2 / Math.pow(camera.scale, 0.35), 5, 9);
                return (
                  <g key={`lbl-${region.id}`}>
                    {isHq && (
                      <circle
                        cx={region.mapCoords.x}
                        cy={region.mapCoords.y}
                        r={8}
                        fill="rgba(245,158,11,0.18)"
                        stroke="#fbbf24"
                        strokeWidth={1.3}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {isBlocked && (
                      <circle
                        cx={region.mapCoords.x}
                        cy={region.mapCoords.y}
                        r={10}
                        fill="rgba(56,189,248,0.14)"
                        stroke="#38bdf8"
                        strokeWidth={1.2}
                        strokeDasharray="2 2"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    <text
                      x={region.mapCoords.x}
                      y={region.mapCoords.y + (share > 0 ? -7 : 3)}
                      textAnchor="middle"
                      fontSize={fontSize}
                      fontWeight={isSel || isHq ? 700 : 600}
                      fill={isSel ? '#fef3c7' : share > 0 ? '#fde68a' : '#e2e8f0'}
                      stroke="#020617"
                      strokeWidth={2.2}
                      paintOrder="stroke"
                      opacity={isSel || share > 0 || isHq ? 0.96 : 0.65}
                    >
                      {region.name.length > 14 ? region.name.split(' ')[0] : region.name}
                    </text>
                    {share > 0 && (
                      <text
                        x={region.mapCoords.x}
                        y={region.mapCoords.y + 12}
                        textAnchor="middle"
                        fontSize={fontSize * 0.85}
                        fontWeight={700}
                        fill="#f59e0b"
                        stroke="#020617"
                        strokeWidth={2}
                        paintOrder="stroke"
                      >
                        {Math.round(share)}%
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Cluster count badges */}
              {regionClusters.map((c) => (
                <g key={`cl-${c.regionId}`}>
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r={clamp(4 + Math.sqrt(c.count) * 1.4, 4.5, 9)}
                    fill={c.hubs > 0 ? '#ea580c' : '#f59e0b'}
                    fillOpacity={0.92}
                    stroke="#fef3c7"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                  <text
                    x={c.x}
                    y={c.y + 2.2}
                    textAnchor="middle"
                    fontSize={5.5}
                    fontWeight={800}
                    fill="#0f172a"
                  >
                    {c.count}
                  </text>
                </g>
              ))}
            </g>
          )}

          {/* Mid & Detail LOD: Individual PlacedFacility Pins */}
          {lod !== 'macro' && (
            <g>
              {placedFacilities.map((fac) => {
                const p = gridToSvg(fac.gx, fac.gy);
                const isAlert = fac.supplyRatio < 0.9 || fac.dailySpoilageRate > 0.25;
                const isSelectedFac =
                  selectedCell !== null &&
                  selectedCell.gx === fac.gx &&
                  selectedCell.gy === fac.gy;
                return (
                  <FacilityPinSvg
                    key={fac.id}
                    x={p.x}
                    y={p.y}
                    role={fac.role}
                    size={pinSizeSvg}
                    selected={isSelectedFac}
                    alert={isAlert}
                  />
                );
              })}
            </g>
          )}

          {/* Selected Cell Crosshair Marker */}
          {activeCell && (() => {
            const sp = gridToSvg(activeCell.gx, activeCell.gy);
            const r = clamp(7 / Math.pow(camera.scale, 0.72), 2, 7.5);
            return (
              <g>
                <circle
                  cx={sp.x}
                  cy={sp.y}
                  r={r}
                  fill="rgba(245, 158, 11, 0.14)"
                  stroke="#fbbf24"
                  strokeWidth={1.6}
                  vectorEffect="non-scaling-stroke"
                />
                <line
                  x1={sp.x - r * 1.45}
                  y1={sp.y}
                  x2={sp.x + r * 1.45}
                  y2={sp.y}
                  stroke="#fef3c7"
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                />
                <line
                  x1={sp.x}
                  y1={sp.y - r * 1.45}
                  x2={sp.x}
                  y2={sp.y + r * 1.45}
                  stroke="#fef3c7"
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            );
          })()}

          {/* Hover Reticle & Tier Catchment Preview Circle */}
          {hoverDetails && (
            <g>
              <circle
                cx={hoverDetails.x}
                cy={hoverDetails.y}
                r={catchmentRadiusSvg}
                fill={hoverDetails.valid ? '#10b981' : '#ef4444'}
                fillOpacity={0.12}
                stroke={hoverDetails.valid ? '#34d399' : '#f87171'}
                strokeWidth={1.25}
                strokeDasharray="4 3"
                vectorEffect="non-scaling-stroke"
              />
              <rect
                x={hoverDetails.x - WORLD_SVG_W / GRID_W / 2}
                y={hoverDetails.y - WORLD_SVG_H / GRID_H / 2}
                width={WORLD_SVG_W / GRID_W}
                height={WORLD_SVG_H / GRID_H}
                fill="none"
                stroke={hoverDetails.valid ? '#fef08a' : '#fca5a5'}
                strokeWidth={1.3}
                vectorEffect="non-scaling-stroke"
              />
            </g>
          )}
        </svg>

        {/* HQ Selection Top Banner */}
        {isHqSelection && (
          <div className="pointer-events-none absolute top-14 left-1/2 z-30 w-[calc(100%-24px)] max-w-md -translate-x-1/2 md:top-3">
            <div className="pointer-events-auto flex items-center gap-2.5 rounded-2xl border border-amber-400/45 bg-[#0d121d]/92 px-3.5 py-2 shadow-[0_0_24px_rgba(245,158,11,0.18)] backdrop-blur-md">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/20 text-amber-300">
                <Crown className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold tracking-tight text-amber-200 sm:text-sm">
                  Wähle deinen Startort auf der Karte
                </p>
                <p className="text-[11px] text-slate-300/85">
                  Dein erster Suppenstand ist kostenlos.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Top-Left Minimal Opt-In "Ebenen" Button & Popover */}
        <div
          className="absolute top-3 left-3 z-20"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setHeatmapOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold shadow-xl backdrop-blur-md transition cursor-pointer ${
              heatmapOpen || activeHeatmap !== 'clean'
                ? 'border-amber-400/65 bg-[#0c111b]/95 text-amber-200'
                : 'border-slate-700/75 bg-[#0c111b]/82 text-slate-100 hover:border-slate-500'
            }`}
          >
            <Layers className="h-3.5 w-3.5 text-amber-400" />
            <span>{activeLayerLabel}</span>
            {heatmapOpen ? (
              <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>

          {heatmapOpen && (
            <div className="mt-2 w-[252px] max-w-[calc(100vw-24px)] rounded-2xl border border-slate-700/85 bg-[#0c111b]/96 p-2.5 shadow-2xl backdrop-blur-md space-y-2">
              {/* Standard / Clean Map */}
              <button
                type="button"
                onClick={() => {
                  setActiveHeatmap('clean');
                  setHeatmapOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition cursor-pointer ${
                  activeHeatmap === 'clean'
                    ? 'border-amber-400/65 bg-amber-500/18 text-amber-100'
                    : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-slate-600'
                }`}
              >
                <span>Standardkarte</span>
                <span className="text-[10px] font-medium text-slate-400">{seasonInfo.monthName}</span>
              </button>

              {/* 3 Clear Base Layers + optional Abdeckung */}
              <div className="space-y-1">
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Ansichten
                </div>
                {BASE_LAYER_ITEMS.map((item) => {
                  const active = activeHeatmap === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveHeatmap(item.id)}
                      className={`flex w-full flex-col rounded-lg border px-2.5 py-1.5 text-left transition cursor-pointer ${
                        active
                          ? 'border-amber-400/65 bg-amber-500/18 text-amber-100'
                          : 'border-slate-800/80 bg-slate-900/55 text-slate-200 hover:border-slate-600'
                      }`}
                    >
                      <span className="text-xs font-semibold">{item.label}</span>
                      <span className="text-[10px] text-slate-400">{item.hint}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setActiveHeatmap('coverage')}
                  className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs font-medium transition cursor-pointer ${
                    activeHeatmap === 'coverage'
                      ? 'border-amber-400/65 bg-amber-500/18 text-amber-100'
                      : 'border-slate-800/80 bg-slate-900/55 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <span>Abdeckung</span>
                  <span className="text-[10px] text-slate-500">Überschneidung</span>
                </button>
              </div>

              {/* Discovered-Only Domain Layers (NO spoiler locks!) */}
              {visibleDomainLayers.length > 0 && (
                <div className="space-y-1 border-t border-slate-800/80 pt-2">
                  <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Entdeckte Zweige
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {visibleDomainLayers.map((item) => {
                      const active = activeHeatmap === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          title={item.hint}
                          onClick={() => setActiveHeatmap(item.id)}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                            active
                              ? 'border-amber-400/65 bg-amber-500/20 text-amber-100'
                              : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-600 hover:text-white'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Compact Scale Legend when an analytical layer is active */}
              {activeHeatmap !== 'clean' && activeHeatmapMeta && (
                <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 px-2.5 py-2">
                  <div
                    className="h-1.5 w-full rounded-full"
                    style={{ background: HEATMAP_LEGEND_GRADIENTS[activeHeatmap] }}
                  />
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                    <span>{activeHeatmapMeta.legendLow}</span>
                    <span>{activeHeatmapMeta.legendHigh}</span>
                  </div>
                </div>
              )}

              {/* Route toggle */}
              <div className="flex items-center justify-between border-t border-slate-800/80 pt-2 text-[10px] text-slate-400">
                <button
                  type="button"
                  onClick={() => setShowRoutes((v) => !v)}
                  className={`flex items-center gap-1 rounded-md border px-2 py-1 font-semibold transition cursor-pointer ${
                    showRoutes
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400'
                  }`}
                >
                  <Navigation className="h-3 w-3" />
                  Routen {showRoutes ? 'an' : 'aus'}
                </button>
                <span className="truncate">{seasonInfo.seasonLabel}</span>
              </div>
            </div>
          )}
        </div>

        {/* Floating Hover Tooltip */}
        {hoverDetails && tooltipPos && (
          <div
            className="pointer-events-none absolute z-30 w-[192px] rounded-xl border border-slate-700/90 bg-[#0b1019]/94 px-3 py-2 shadow-2xl backdrop-blur-md"
            style={{ left: `${tooltipPos.left}px`, top: `${tooltipPos.top}px` }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[11px] font-bold text-slate-100">
                {hoverDetails.regName}
              </span>
              <span className="shrink-0 font-mono text-[9px] text-slate-400">
                {hoverDetails.gx},{hoverDetails.gy}
              </span>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-slate-300">
              <span className="text-slate-400">Terrain:</span>
              <span className="text-right font-medium truncate">{hoverDetails.terrainLabel}</span>
              <span className="text-slate-400">Temp.:</span>
              <span className="text-right font-medium text-amber-200">
                {NUM_DEC1.format(hoverDetails.tempC)} °C
              </span>
              <span className="text-slate-400">Dichte:</span>
              <span className="text-right font-medium">{hoverDetails.popPct} %</span>
            </div>
            {!hoverDetails.valid && (
              <div className="mt-1.5 rounded bg-red-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-red-300 border border-red-500/40">
                Gesperrt für {ROLE_META[activeRole].label}
              </div>
            )}
          </div>
        )}

        {/* Top-Right Compact Zoom Controls */}
        <div
          className="absolute top-3 right-3 z-20 flex items-center gap-1 rounded-xl border border-slate-700/80 bg-[#0c111b]/90 p-1 shadow-xl backdrop-blur-md"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => zoomAtSvgPoint(1 / 1.35, WORLD_SVG_W / 2, WORLD_SVG_H / 2)}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-200 transition hover:bg-slate-800 hover:text-amber-300 cursor-pointer"
            title="Herauszoomen"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[46px] text-center font-mono text-[11px] font-bold text-amber-300">
            {Math.round(camera.scale * 100)} %
          </span>
          <button
            type="button"
            onClick={() => zoomAtSvgPoint(1.35, WORLD_SVG_W / 2, WORLD_SVG_H / 2)}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-200 transition hover:bg-slate-800 hover:text-amber-300 cursor-pointer"
            title="Hineinzoomen"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetCamera}
            className="ml-0.5 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-slate-300 transition hover:border-amber-500/50 hover:text-amber-200 cursor-pointer"
            title="Ansicht zentrieren"
          >
            Zentrieren
          </button>
          <span className="hidden sm:inline-block rounded bg-slate-800/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-400">
            {lod === 'macro' ? 'Übersicht' : lod === 'mid' ? 'Pins' : 'Detail'}
          </span>
        </div>

        {/* Bottom-Right Interactive Minimap (hidden on portrait mobile so canvas breathes) */}
        <div
          className="absolute bottom-3 right-3 z-20 hidden md:block overflow-hidden rounded-xl border border-slate-700/80 bg-[#090e17]/92 p-1 shadow-2xl backdrop-blur-md"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <svg
            ref={minimapRef}
            width={MINIMAP_W}
            height={MINIMAP_H}
            viewBox={`0 0 ${MINIMAP_W} ${MINIMAP_H}`}
            className="block cursor-pointer rounded-lg bg-[#07111e]"
            onPointerDown={(e) => {
              minimapDragRef.current = true;
              e.currentTarget.setPointerCapture?.(e.pointerId);
              jumpMinimapFromEvent(e);
            }}
            onPointerMove={(e) => {
              if (!minimapDragRef.current) return;
              jumpMinimapFromEvent(e);
            }}
            onPointerUp={(e) => {
              minimapDragRef.current = false;
              e.currentTarget.releasePointerCapture?.(e.pointerId);
            }}
          >
            <g transform={`scale(${MINIMAP_W / WORLD_SVG_W}, ${MINIMAP_H / WORLD_SVG_H})`}>
              {WORLD_LAND_PATHS.map((p) => (
                <path key={`mm-${p.name}`} d={p.d} fill="#263447" stroke="#475569" strokeWidth={1.6} />
              ))}
              {placedFacilities.map((f) => {
                const pt = gridToSvg(f.gx, f.gy);
                const roleMeta = ROLE_META[f.role] ?? ROLE_META.retail;
                return <circle key={`mmf-${f.id}`} cx={pt.x} cy={pt.y} r={5.5} fill={roleMeta.color} />;
              })}
              {state.hqRegionId && REGION_MAP[state.hqRegionId] && (
                <circle
                  cx={REGION_MAP[state.hqRegionId].mapCoords.x}
                  cy={REGION_MAP[state.hqRegionId].mapCoords.y}
                  r={10}
                  fill="none"
                  stroke="#fef08a"
                  strokeWidth={4}
                />
              )}
            </g>
            {/* Live Viewport Rectangle */}
            <rect
              x={minimapViewport.x}
              y={minimapViewport.y}
              width={minimapViewport.w}
              height={minimapViewport.h}
              fill="rgba(245,158,11,0.12)"
              stroke="#fbbf24"
              strokeWidth={1.5}
              rx={1.5}
            />
          </svg>
        </div>

        {/* Bottom-Left Horizontal Build Bar (Hidden in HQ Selection Mode) */}
        {!isHqSelection && unlockedTiers.length > 0 && (
          <div
            className="absolute bottom-3 left-3 z-20 flex max-w-[calc(100%-24px)] md:max-w-[calc(100%-198px)] items-stretch gap-1.5 overflow-x-auto rounded-xl border border-slate-700/80 bg-[#0c111b]/92 p-1.5 shadow-2xl backdrop-blur-md"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {unlockedTiers.map((tier) => {
              const role: FacilityRole = tier.role ?? getFacilityRoleForTierKey(tier.key);
              const roleMeta = ROLE_META[role] ?? ROLE_META.retail;
              const selected = tier.key === activeTierKey;
              const isDirty = role === 'launder';
              const canAfford = isDirty
                ? (state.domainSystems?.mafia?.dirtyEur ?? 0) >= tier.buildCostEur ||
                  state.eur >= tier.buildCostEur
                : state.eur >= tier.buildCostEur;
              return (
                <button
                  key={tier.key}
                  type="button"
                  onClick={() => onSelectTier(tier.key)}
                  className={`flex shrink-0 flex-col justify-between rounded-lg border px-2.5 py-1.5 text-left transition cursor-pointer min-w-[122px] ${
                    selected
                      ? 'border-amber-400/80 bg-amber-500/20 shadow-[0_0_14px_rgba(245,158,11,0.22)]'
                      : 'border-slate-800 bg-slate-900/75 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="flex items-center gap-1 text-[11px] font-bold text-slate-100">
                      <span className={selected ? 'text-amber-300' : 'text-slate-400'}>
                        {getTierIcon(role)}
                      </span>
                      <span className="truncate max-w-[92px]">
                        {FACILITY_TIER_LABELS[tier.key] ?? tier.key}
                      </span>
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <span
                      className={`rounded border px-1 py-px text-[9px] font-semibold ${roleMeta.badgeClass}`}
                    >
                      {roleMeta.short}
                    </span>
                    <span className="text-[9px] text-slate-400">
                      Kap. {NUM_INT.format(tier.capacity)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[10px]">
                    <span
                      className={`font-bold ${
                        !canAfford
                          ? 'text-red-400'
                          : isDirty
                          ? 'text-rose-300'
                          : 'text-amber-300'
                      }`}
                    >
                      {EUR_FMT.format(tier.buildCostEur)} {isDirty ? 'Schatten-€' : '€'}
                    </span>
                    <span className="text-[9px] text-slate-500">
                      -{tier.upkeepEur} €/T
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Responsive Inspector: Desktop Sidebar (md+) & Portrait Bottom-Sheet (<768px) — shown only when a cell/region is selected */}
      {(activeCell || selectedRegion) && (
        <aside
          className="fixed inset-x-0 bottom-0 z-40 flex max-h-[58vh] flex-col rounded-t-2xl border-t border-slate-700/90 bg-[#0b1018]/97 shadow-2xl backdrop-blur-lg md:static md:inset-auto md:z-auto md:h-full md:max-h-none md:w-[300px] md:shrink-0 md:rounded-none md:border-l md:border-t-0 md:border-slate-800/90 lg:w-[320px]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex justify-center pt-2 pb-0.5 md:hidden">
            <div className="h-1 w-10 rounded-full bg-slate-700" />
          </div>
          <div className="flex items-center justify-between border-b border-slate-800/90 bg-[#0e141f] px-4 py-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-amber-400">
                <Globe2 className="h-3.5 w-3.5" />
                <span>{isHqSelection ? 'Startort' : 'Standort'}</span>
              </div>
              <h2 className="mt-0.5 truncate text-sm font-black text-slate-100">
                {selectedRegion
                  ? selectedRegion.name
                  : activeCell
                  ? 'Offener Ozean'
                  : 'Standort wählen'}
              </h2>
            </div>
          {(selectedRegion || activeCell) && (
            <button
              type="button"
              onClick={() => {
                onSelectRegion(null);
                setSelectedCell(null);
              }}
              className="rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-400 hover:text-white cursor-pointer"
              title="Schließen"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {/* Empty state */}
          {!activeCell && !selectedRegion && (
            <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-900/40 p-5 text-center">
              <MapPin className="mx-auto h-7 w-7 text-amber-400/70" />
              <p className="mt-2 text-xs font-semibold text-slate-200">
                Keine Koordinate ausgewählt
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                Klicke auf einen beliebigen Punkt der Weltkarte, um Terrain, Klima,
                Hub-Versorgung, Kannibalisierung und Bau-Vorschau exakt zu prüfen.
              </p>
            </div>
          )}

          {/* Active Cell Coordinate Summary */}
          {activeCellInfo && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
                  <Crosshair className="h-3.5 w-3.5 text-amber-400" />
                  <span>{activeCellInfo.terrainLabel}</span>
                </div>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                  {activeCellInfo.gx}, {activeCellInfo.gy}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                <div className="rounded-lg bg-slate-950/70 px-1.5 py-1.5">
                  <div className="flex items-center justify-center gap-0.5 text-[9px] text-slate-400">
                    <Thermometer className="h-2.5 w-2.5 text-amber-400" />
                    Temp.
                  </div>
                  <div className="mt-0.5 text-[11px] font-bold text-slate-100">
                    {NUM_DEC1.format(activeCellInfo.tempC)} °C
                  </div>
                </div>
                <div className="rounded-lg bg-slate-950/70 px-1.5 py-1.5">
                  <div className="flex items-center justify-center gap-0.5 text-[9px] text-slate-400">
                    <Users className="h-2.5 w-2.5 text-teal-400" />
                    Dichte
                  </div>
                  <div className="mt-0.5 text-[11px] font-bold text-slate-100">
                    {activeCellInfo.popPct} %
                  </div>
                </div>
                <div className="rounded-lg bg-slate-950/70 px-1.5 py-1.5">
                  <div className="flex items-center justify-center gap-0.5 text-[9px] text-slate-400">
                    <Wallet className="h-2.5 w-2.5 text-emerald-400" />
                    Miete
                  </div>
                  <div className="mt-0.5 text-[11px] font-bold text-slate-100">
                    {activeCellInfo.rentMult.toFixed(2)}×
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* HQ SELECTION MODE */}
          {isHqSelection && activeCellInfo && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-3.5 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Behörden-Kontrolle</span>
                <span className="font-bold text-amber-200">{activeCellInfo.controlPct} %</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Konkurrenz vor Ort</span>
                <span className="font-bold text-orange-300">{activeCellInfo.compPct} %</span>
              </div>
              {selectedRegion && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Region-Bevölkerung</span>
                  <span className="font-bold text-slate-100">
                    {NUM_INT.format(selectedRegion.populationM)} Mio.
                  </span>
                </div>
              )}

              {!activeCellInfo.hqValid && (
                <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 p-2 text-[11px] text-red-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                  <span>{activeCellInfo.hqReason ?? 'Auf Wasser kann kein Hauptsitz gegründet werden.'}</span>
                </div>
              )}

              <button
                type="button"
                disabled={!canConfirmHqHere}
                onClick={() => {
                  if (selectedRegionId && activeCell && onConfirmHq) {
                    onConfirmHq(selectedRegionId, activeCell.gx, activeCell.gy);
                  }
                }}
                className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
                  canConfirmHqHere
                    ? 'cursor-pointer bg-amber-500 text-slate-950 shadow-lg hover:bg-amber-400'
                    : 'cursor-not-allowed border border-slate-700 bg-slate-800 text-slate-500'
                }`}
              >
                <Crown className="h-4 w-4" />
                Hauptsitz gründen
              </button>
            </div>
          )}

          {/* GAMEPLAY MODE: Region Metrics + Price Slider + Build Preview */}
          {!isHqSelection && selectedRegion && selectedRegionState && (
            <>
              {/* Region Overview Card */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-200">Region-Status</span>
                  <div className="flex items-center gap-1">
                    {state.hqRegionId === selectedRegion.id && (
                      <span className="inline-flex items-center gap-0.5 rounded border border-amber-400/50 bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                        <Crown className="h-2.5 w-2.5" /> HQ
                      </span>
                    )}
                    {selectedRegionState.isBlocked && (
                      <span className="rounded border border-sky-400/50 bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold text-sky-200">
                        Blockiert ({selectedRegionState.blockadeDaysLeft} T.)
                      </span>
                    )}
                  </div>
                </div>

                {/* Market Share Progress */}
                <div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Marktanteil</span>
                    <span className="font-bold text-amber-300">
                      {NUM_DEC1.format(selectedRegionState.marketShare)} %
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all"
                      style={{ width: `${clamp(selectedRegionState.marketShare, 0, 100)}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className="rounded-lg bg-slate-950/60 px-2 py-1.5">
                    <div className="text-[9px] text-slate-400">Standorte</div>
                    <div className="font-bold text-slate-100">
                      {getRegionTotalFacilities(
                        selectedRegionState,
                        placedFacilities,
                        selectedRegion.id
                      )}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 px-2 py-1.5">
                    <div className="text-[9px] text-slate-400">Tagesprofit</div>
                    <div
                      className={`font-bold ${
                        selectedRegionState.dailyProfitEur >= 0
                          ? 'text-emerald-300'
                          : 'text-red-400'
                      }`}
                    >
                      {formatSignedEur(selectedRegionState.dailyProfitEur)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 px-2 py-1.5">
                    <div className="text-[9px] text-slate-400">Versorgung</div>
                    <div
                      className={`font-bold ${
                        (selectedRegionState.hubSupplyRatio ?? 1) < 0.9
                          ? 'text-red-400'
                          : 'text-emerald-300'
                      }`}
                    >
                      {Math.round((selectedRegionState.hubSupplyRatio ?? 1) * 100)} %
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 px-2 py-1.5">
                    <div className="text-[9px] text-slate-400">Überschneidung</div>
                    <div
                      className={`font-bold ${
                        (selectedRegionState.cannibalizationPct ?? 0) > 25
                          ? 'text-orange-400'
                          : 'text-slate-200'
                      }`}
                    >
                      {Math.round(selectedRegionState.cannibalizationPct ?? 0)} %
                    </div>
                  </div>
                </div>

                {/* Regional Price Multiplier Slider (0.70x - 1.60x) */}
                {(() => {
                  const mult = selectedRegionState.priceMultiplier ?? 1.0;
                  const sentiment = getPriceSentiment(mult);
                  return (
                    <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="flex items-center gap-1 font-semibold text-slate-300">
                          <Gauge className="h-3 w-3 text-amber-400" />
                          Regions-Preis
                        </span>
                        <span className={`font-mono font-bold ${sentiment.colorClass}`}>
                          {mult.toFixed(2)}× · {sentiment.label}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.7}
                        max={1.6}
                        step={0.05}
                        value={mult}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          onSetRegionPrice?.(selectedRegion.id, val);
                        }}
                        className="mt-1.5 h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-amber-500"
                      />
                      <div className="mt-0.5 flex justify-between text-[9px] text-slate-500">
                        <span>0,70×</span>
                        <span>1,00×</span>
                        <span>1,60×</span>
                      </div>
                    </div>
                  );
                })()}

                {/* Milestone Claim Button */}
                {selectedRegionState.milestoneClaimable && (
                  <button
                    type="button"
                    onClick={() => onClaimMilestone(selectedRegion.id)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400/70 bg-amber-500/20 px-3 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500 hover:text-slate-950 cursor-pointer"
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    Regions-Meilenstein einfordern
                  </button>
                )}
              </div>

              {/* Live computeBuildPreviewAtCell Card */}
              {buildPreview && (
                <div className="rounded-xl border border-amber-500/35 bg-[#121622] p-3 space-y-2.5 shadow-inner">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-200">
                        {getTierIcon(buildPreview.role ?? activeRole)}
                        <span className="truncate">
                          {FACILITY_TIER_LABELS[buildPreview.tier.key] ?? buildPreview.tier.key}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span
                          className={`rounded border px-1 py-px text-[9px] font-semibold ${
                            (ROLE_META[buildPreview.role ?? activeRole] ?? ROLE_META.retail)
                              .badgeClass
                          }`}
                        >
                          {(ROLE_META[buildPreview.role ?? activeRole] ?? ROLE_META.retail).label}
                        </span>
                        <span
                          className={`rounded px-1.5 py-px text-[9px] font-bold ${
                            buildPreview.terrainValid
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-red-500/20 text-red-300'
                          }`}
                        >
                          {buildPreview.terrainValid ? 'Bebaubar' : 'Gesperrt'}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[9px] text-slate-400">Baukosten</div>
                      <div
                        className={`text-xs font-extrabold ${
                          buildPreview.payWithDirtyCash
                            ? 'text-rose-300'
                            : buildPreview.canAfford
                            ? 'text-amber-300'
                            : 'text-red-400'
                        }`}
                      >
                        {formatEur(buildPreview.buildCostEur)}
                        {buildPreview.payWithDirtyCash ? ' (Sch.)' : ''}
                      </div>
                    </div>
                  </div>

                  {/* Detailed Cell-Level Metrics Grid */}
                  <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                    <div className="flex justify-between rounded bg-slate-950/70 px-2 py-1">
                      <span className="text-slate-400">Terrain</span>
                      <span className="font-semibold text-slate-200 truncate max-w-[74px]">
                        {buildPreview.terrainLabel}
                      </span>
                    </div>
                    <div className="flex justify-between rounded bg-slate-950/70 px-2 py-1">
                      <span className="text-slate-400">Temp.</span>
                      <span className="font-semibold text-amber-200">
                        {NUM_DEC1.format(buildPreview.localTempC)} °C
                      </span>
                    </div>
                    <div className="flex justify-between rounded bg-slate-950/70 px-2 py-1">
                      <span className="text-slate-400">Preisniveau</span>
                      <span className="font-semibold text-slate-200">
                        {buildPreview.localRentMult.toFixed(2)}×
                      </span>
                    </div>
                    <div className="flex justify-between rounded bg-slate-950/70 px-2 py-1">
                      <span className="text-slate-400">Kontrolle</span>
                      <span className="font-semibold text-slate-200">
                        {Math.round(buildPreview.localControlPct)} %
                      </span>
                    </div>
                    <div className="flex justify-between rounded bg-slate-950/70 px-2 py-1">
                      <span className="text-slate-400">Versorgung</span>
                      <span
                        className={`font-bold ${
                          buildPreview.hubSupplyRatio < 0.9 ? 'text-red-400' : 'text-emerald-300'
                        }`}
                      >
                        {Math.round(buildPreview.hubSupplyRatio * 100)} %
                      </span>
                    </div>
                    <div className="flex justify-between rounded bg-slate-950/70 px-2 py-1">
                      <span className="text-slate-400">Überschneid.</span>
                      <span
                        className={`font-bold ${
                          buildPreview.cannibalizationPct > 25
                            ? 'text-orange-400'
                            : 'text-slate-200'
                        }`}
                      >
                        {Math.round(buildPreview.cannibalizationPct)} %
                      </span>
                    </div>
                    <div className="flex justify-between rounded bg-slate-950/70 px-2 py-1">
                      <span className="text-slate-400">Verderb</span>
                      <span
                        className={`font-bold ${
                          buildPreview.spoilagePct > 20 ? 'text-red-400' : 'text-emerald-300'
                        }`}
                      >
                        {Math.round(buildPreview.spoilagePct)} %
                      </span>
                    </div>
                    <div className="flex justify-between rounded bg-slate-950/70 px-2 py-1">
                      <span className="text-slate-400">Lieferzeit</span>
                      <span className="font-semibold text-slate-200">
                        {NUM_DEC1.format(buildPreview.deliveryDays)} T.
                      </span>
                    </div>
                  </div>

                  {/* Estimated Profit Banner */}
                  <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-2">
                    <span className="flex items-center gap-1 text-[11px] text-slate-400">
                      {buildPreview.estimatedDailyProfitEur >= 0 ? (
                        <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <TrendingDown className="h-3.5 w-3.5 text-red-400" />
                      )}
                      Erw. Gewinn/Tag
                    </span>
                    <span
                      className={`text-xs font-extrabold ${
                        buildPreview.estimatedDailyProfitEur >= 0
                          ? 'text-emerald-300'
                          : 'text-red-400'
                      }`}
                    >
                      {formatSignedEur(buildPreview.estimatedDailyProfitEur)}
                    </span>
                  </div>

                  {/* Warnings */}
                  {buildPreview.warnings.length > 0 && (
                    <div className="space-y-1">
                      {buildPreview.warnings.map((w, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-1.5 rounded-lg border border-amber-500/35 bg-amber-950/30 px-2 py-1 text-[10px] leading-snug text-amber-200"
                        >
                          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Build Action */}
                  <button
                    type="button"
                    disabled={!canBuildAtSelected}
                    onClick={() => {
                      if (selectedRegionId && activeCell) {
                        onBuildFacility(selectedRegionId, activeTierKey, activeCell.gx, activeCell.gy);
                      }
                    }}
                    className={`flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
                      canBuildAtSelected
                        ? 'cursor-pointer bg-amber-500 text-slate-950 shadow-lg hover:bg-amber-400'
                        : 'cursor-not-allowed border border-slate-700 bg-slate-800 text-slate-500'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Hier bauen ({activeCell?.gx}, {activeCell?.gy})
                  </button>
                </div>
              )}

              {/* Regional Placed Facilities List */}
              {activeRegionFacilities.length > 0 && (
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-slate-300">
                    <span className="flex items-center gap-1">
                      <Activity className="h-3.5 w-3.5 text-amber-400" />
                      Anlagen ({activeRegionFacilities.length})
                    </span>
                  </div>
                  <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                    {activeRegionFacilities.slice(0, 20).map((f) => {
                      const rm = ROLE_META[f.role] ?? ROLE_META.retail;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            setSelectedCell({ gx: f.gx, gy: f.gy });
                            const p = gridToSvg(f.gx, f.gy);
                            centerCameraOnSvg(p.x, p.y);
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-2 py-1.5 text-left transition hover:border-amber-500/40 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1 text-[10px] font-bold text-slate-200">
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: rm.color }}
                              />
                              <span className="truncate">
                                {FACILITY_TIER_LABELS[f.tierKey] ?? f.tierKey}
                              </span>
                            </div>
                            <div className="font-mono text-[9px] text-slate-500">
                              ({f.gx},{f.gy}) · Vers. {Math.round(f.supplyRatio * 100)}%
                              {f.sightingScore > 0 ? ` · Ratten ${Math.round(f.sightingScore)}` : ''}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 text-[10px] font-bold ${
                              f.dailyProfitEur >= 0 ? 'text-emerald-300' : 'text-red-400'
                            }`}
                          >
                            {formatSignedEur(f.dailyProfitEur)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </aside>
      )}
    </div>
  );
};

export default WorldMap;
