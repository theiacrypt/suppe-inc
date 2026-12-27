import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  Building2,
  CheckCircle2,
  Compass,
  Crown,
  Flame,
  Layers,
  Lock,
  MapPin,
  Minus,
  Navigation,
  Plane,
  Plus,
  Rocket,
  ShieldAlert,
  Sparkles,
  Thermometer,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  ALL_FACILITY_TIERS,
  FACILITY_TIER_LABELS,
  FACILITY_TIER_MAP,
  REGIONS,
  REGION_MAP,
} from '../data';
import { computeBuildPreview } from '../engine/expansion';
import type {
  BuildPreview,
  FacilityTier,
  GameState,
  RegionData,
  RegionState,
  RouteType,
} from '../types/game';

export interface WorldMapProps {
  state: GameState;
  selectedRegionId: string | null;
  onSelectRegion: (regionId: string | null) => void;
  onBuildFacility: (regionId: string, tierKey: string) => void;
  onSelectTier: (tierKey: string) => void;
  onClaimMilestone: (regionId: string) => void;
  onConfirmHq?: (regionId: string) => void;
  isHqSelection?: boolean;
}

const SVG_WIDTH = 1000;
const SVG_HEIGHT = 500;
const MIN_ZOOM = 0.7;
const MAX_ZOOM = 4.5;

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

const CLIMATE_META: Record<
  RegionData['climate'],
  { label: string; color: string; badgeClass: string }
> = {
  cold: {
    label: 'Kalt',
    color: '#38bdf8',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  },
  temperate: {
    label: 'Gemäßigt',
    color: '#a3e635',
    badgeClass: 'bg-lime-500/15 text-lime-300 border-lime-500/30',
  },
  hot: {
    label: 'Heiß',
    color: '#fb923c',
    badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  },
  tropical: {
    label: 'Tropisch',
    color: '#34d399',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
};

const WEALTH_META: Record<RegionData['wealth'], { label: string; badgeClass: string }> = {
  low: {
    label: 'Niedrig',
    badgeClass: 'bg-slate-600/30 text-slate-300 border-slate-500/30',
  },
  medium: {
    label: 'Mittel',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  high: {
    label: 'Hoch',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
};

const ROUTE_STYLE: Record<
  RouteType,
  {
    label: string;
    color: string;
    strokeWidth: number;
    dashArray?: string;
    animClass: string;
    glow?: boolean;
    arcLift: number;
  }
> = {
  land: {
    label: 'Landweg',
    color: '#f59e0b',
    strokeWidth: 2,
    animClass: '',
    arcLift: 0.08,
  },
  sea: {
    label: 'Seeweg',
    color: '#38bdf8',
    strokeWidth: 1.8,
    dashArray: '6 4',
    animClass: 'route-flow-slow',
    arcLift: 0.16,
  },
  air: {
    label: 'Luftweg',
    color: '#e2e8f0',
    strokeWidth: 1.4,
    dashArray: '2 5',
    animClass: 'route-flow',
    arcLift: 0.24,
  },
  ant: {
    label: 'Ameisen-Schwarm',
    color: '#10b981',
    strokeWidth: 1.9,
    dashArray: '1.5 3.5',
    animClass: 'route-flow-fast',
    arcLift: 0.12,
  },
  military: {
    label: 'Militär-Konvoi',
    color: '#84cc16',
    strokeWidth: 2.1,
    dashArray: '8 3',
    animClass: 'route-flow',
    arcLift: 0.18,
  },
  rocket: {
    label: 'Orbital-Rakete',
    color: '#22d3ee',
    strokeWidth: 2.4,
    dashArray: '10 4',
    animClass: 'route-flow-fast',
    glow: true,
    arcLift: 0.42,
  },
};

const EXPANSION_MODE_LABELS: Record<GameState['mods']['expansionMode'], string> = {
  manual: 'Manuell',
  semi_auto: 'Halb-Auto',
  full_auto: 'Voll-Auto',
};

interface TerritoryVisual {
  path: string;
  shortLabel: string;
  labelDx?: number;
  labelDy?: number;
  extraPaths?: string[];
}

/**
 * Hand-tuned stylized continent silhouettes behind the 28 interactive territories
 * to give the world map a crisp Plague Inc.-inspired operations table look.
 */
const CONTINENT_SILHOUETTES: string[] = [
  // Grönland
  'M 332 34 L 368 20 L 424 22 L 452 38 L 444 64 L 418 90 L 382 106 L 360 94 L 352 68 L 330 52 Z',
  // Nord- & Mittelamerika
  'M 64 90 L 98 68 L 138 66 L 166 56 L 210 54 L 246 46 L 284 54 L 298 76 L 274 96 L 296 108 L 328 118 L 340 132 L 320 148 L 304 166 L 284 186 L 270 202 L 266 218 L 254 206 L 238 204 L 230 220 L 234 238 L 246 254 L 266 266 L 274 282 L 252 276 L 232 260 L 208 248 L 184 234 L 162 214 L 146 196 L 128 176 L 116 150 L 106 126 L 78 118 L 58 106 Z',
  // Karibik-Inseln
  'M 244 236 L 268 232 L 278 240 L 252 246 Z M 274 248 L 290 246 L 294 252 L 278 256 Z',
  // Südamerika
  'M 272 274 L 308 268 L 338 278 L 366 296 L 386 318 L 374 344 L 352 368 L 334 394 L 318 422 L 304 454 L 288 462 L 276 438 L 274 402 L 268 364 L 258 332 L 252 298 Z',
  // Island
  'M 418 82 L 434 74 L 456 78 L 460 92 L 444 98 L 422 94 Z',
  // Großbritannien & Irland
  'M 458 112 L 474 106 L 484 122 L 488 142 L 472 150 L 458 142 L 462 128 Z M 446 130 L 456 128 L 456 142 L 446 142 Z',
  // Eurasien + Nahost + Südostasien Hauptmasse
  'M 494 74 L 522 60 L 560 66 L 598 54 L 656 48 L 728 46 L 792 52 L 856 62 L 908 78 L 892 104 L 866 122 L 844 150 L 826 168 L 826 198 L 810 226 L 792 252 L 800 282 L 784 304 L 762 294 L 748 270 L 732 254 L 714 274 L 696 300 L 680 278 L 664 252 L 642 238 L 636 254 L 608 264 L 584 258 L 568 238 L 558 214 L 542 204 L 526 206 L 512 198 L 496 190 L 484 198 L 464 206 L 448 200 L 448 180 L 466 166 L 474 148 L 494 142 L 498 122 L 484 106 Z',
  // Afrika
  'M 448 212 L 486 206 L 528 214 L 558 220 L 574 252 L 604 282 L 598 308 L 576 344 L 564 382 L 544 412 L 520 412 L 508 378 L 502 342 L 484 316 L 456 304 L 434 286 L 428 258 L 436 232 Z',
  // Madagaskar
  'M 594 348 L 610 344 L 614 374 L 602 400 L 588 394 L 586 368 Z',
  // Japan
  'M 838 166 L 854 162 L 860 182 L 848 204 L 834 218 L 826 210 L 836 188 Z',
  // Indonesien / Philippinen Archipel
  'M 810 264 L 822 262 L 824 284 L 814 288 Z M 748 306 L 784 312 L 806 320 L 798 330 L 764 326 L 742 316 Z M 812 314 L 842 312 L 848 326 L 818 328 Z',
  // Australien & Tasmanien
  'M 762 362 L 794 344 L 832 340 L 862 352 L 882 378 L 876 410 L 852 426 L 824 418 L 790 414 L 762 400 L 754 382 Z M 850 434 L 862 432 L 860 444 L 848 442 Z',
  // Neuseeland
  'M 896 402 L 910 398 L 914 416 L 902 422 Z M 886 426 L 902 422 L 896 446 L 878 448 Z',
];

/**
 * Interactive clickable region territories aligned to each region's `mapCoords`.
 */
const TERRITORY_SHAPES: Record<string, TerritoryVisual> = {
  reg_gl: {
    path: 'M 340 38 L 372 24 L 420 26 L 446 42 L 438 66 L 414 88 L 382 100 L 364 90 L 354 66 L 336 52 Z',
    shortLabel: 'Grönland',
    labelDy: 20,
  },
  reg_ca: {
    path: 'M 72 90 L 106 72 L 154 66 L 210 58 L 248 52 L 280 58 L 292 78 L 270 96 L 292 108 L 324 120 L 330 132 L 308 144 L 248 144 L 182 144 L 122 142 L 106 122 L 78 112 Z',
    shortLabel: 'Kanada',
    labelDy: 19,
  },
  reg_us: {
    path: 'M 122 145 L 182 145 L 248 145 L 306 145 L 296 168 L 278 186 L 266 202 L 264 214 L 252 204 L 236 200 L 188 202 L 152 202 L 132 182 L 120 162 Z',
    shortLabel: 'USA',
    labelDy: 20,
  },
  reg_mx: {
    path: 'M 152 204 L 194 204 L 232 204 L 230 220 L 234 238 L 248 256 L 264 268 L 270 278 L 250 272 L 230 256 L 204 244 L 178 228 Z',
    shortLabel: 'Mexiko',
    labelDx: -6,
    labelDy: 21,
  },
  reg_car: {
    path: 'M 244 234 L 272 230 L 286 242 L 284 254 L 256 254 L 242 246 Z',
    shortLabel: 'Karibik',
    labelDx: 28,
    labelDy: 4,
  },
  reg_sa_n: {
    path: 'M 272 276 L 308 272 L 338 282 L 366 300 L 380 320 L 368 344 L 348 358 L 272 356 L 260 330 L 256 298 Z',
    shortLabel: 'Brasilien & N-SA',
    labelDy: 22,
  },
  reg_sa_s: {
    path: 'M 272 358 L 348 360 L 332 394 L 316 424 L 302 454 L 288 456 L 278 434 L 276 398 Z',
    shortLabel: 'Süd-SA',
    labelDy: 20,
  },
  reg_is: {
    path: 'M 420 82 L 434 76 L 454 80 L 458 92 L 442 97 L 424 94 Z',
    shortLabel: 'Island',
    labelDx: -22,
    labelDy: 4,
  },
  reg_uk: {
    path: 'M 458 116 L 474 110 L 484 124 L 486 142 L 472 148 L 458 142 L 460 128 Z',
    shortLabel: 'UK',
    labelDx: -20,
    labelDy: 2,
    extraPaths: ['M 448 130 L 456 128 L 456 142 L 448 142 Z'],
  },
  reg_scand: {
    path: 'M 498 78 L 522 64 L 552 72 L 560 98 L 550 124 L 522 126 L 502 120 L 490 104 Z',
    shortLabel: 'Skand.',
    labelDy: -16,
  },
  reg_fr: {
    path: 'M 466 150 L 498 146 L 500 172 L 484 178 L 464 172 Z',
    shortLabel: 'FR',
    labelDx: -20,
    labelDy: 5,
  },
  reg_de: {
    path: 'M 500 130 L 532 128 L 536 160 L 516 168 L 500 164 Z',
    shortLabel: 'DE',
    labelDy: -14,
  },
  reg_es: {
    path: 'M 450 178 L 484 176 L 484 196 L 466 204 L 450 198 Z',
    shortLabel: 'ES/PT',
    labelDx: -20,
    labelDy: 10,
  },
  reg_it: {
    path: 'M 504 168 L 526 168 L 534 192 L 520 202 L 510 190 Z',
    shortLabel: 'IT',
    labelDx: 18,
    labelDy: 12,
  },
  reg_east_eu: {
    path: 'M 534 128 L 580 128 L 586 164 L 570 192 L 538 188 L 536 160 Z',
    shortLabel: 'Ost-EU',
    labelDx: 2,
    labelDy: 18,
  },
  reg_ru: {
    path: 'M 556 70 L 604 58 L 664 52 L 732 50 L 792 56 L 854 66 L 898 82 L 882 104 L 856 122 L 838 148 L 788 152 L 722 152 L 660 152 L 606 154 L 582 138 L 560 122 Z',
    shortLabel: 'Russland & Sibirien',
    labelDy: 20,
  },
  reg_me: {
    path: 'M 556 192 L 608 188 L 638 202 L 636 244 L 606 258 L 582 250 L 562 224 Z',
    shortLabel: 'Naher Osten',
    labelDy: 22,
  },
  reg_nafr: {
    path: 'M 446 214 L 490 210 L 532 216 L 558 224 L 560 264 L 498 266 L 436 264 L 438 232 Z',
    shortLabel: 'Nordafrika',
    labelDy: 19,
  },
  reg_wafr: {
    path: 'M 434 266 L 530 268 L 538 308 L 528 342 L 496 340 L 478 314 L 450 302 L 432 284 Z',
    shortLabel: 'Westafrika',
    labelDy: 20,
  },
  reg_eafr: {
    path: 'M 532 268 L 570 268 L 598 288 L 590 316 L 572 348 L 560 382 L 542 408 L 522 408 L 512 374 L 516 344 L 538 320 Z',
    shortLabel: 'Ost-/Südafr.',
    labelDy: 22,
  },
  reg_mg: {
    path: 'M 594 352 L 608 348 L 612 374 L 602 396 L 590 390 L 588 370 Z',
    shortLabel: 'Madag.',
    labelDx: 26,
    labelDy: 6,
  },
  reg_casia: {
    path: 'M 606 156 L 664 154 L 706 156 L 702 198 L 642 200 L 608 188 Z',
    shortLabel: 'Zentralasien',
    labelDy: 18,
  },
  reg_in: {
    path: 'M 650 202 L 722 204 L 738 236 L 722 264 L 698 296 L 680 274 L 664 246 L 644 232 Z',
    shortLabel: 'Indien',
    labelDy: 22,
  },
  reg_cn: {
    path: 'M 708 154 L 788 154 L 832 156 L 822 192 L 808 222 L 786 244 L 734 242 L 724 202 L 704 198 Z',
    shortLabel: 'China & Ostasien',
    labelDy: 21,
  },
  reg_jp: {
    path: 'M 838 168 L 854 166 L 858 184 L 848 204 L 836 216 L 828 208 L 836 188 Z',
    shortLabel: 'Japan',
    labelDx: 26,
    labelDy: 4,
  },
  reg_sea: {
    path: 'M 740 246 L 788 246 L 798 278 L 786 300 L 762 292 L 748 268 Z',
    shortLabel: 'SO-Asien',
    labelDx: 4,
    labelDy: 22,
    extraPaths: [
      'M 810 266 L 822 264 L 824 282 L 814 286 Z',
      'M 750 306 L 784 312 L 804 320 L 796 328 L 762 324 L 744 314 Z',
    ],
  },
  reg_au: {
    path: 'M 766 364 L 796 346 L 832 344 L 860 356 L 878 380 L 872 408 L 850 422 L 822 416 L 792 412 L 764 398 L 758 382 Z',
    shortLabel: 'Australien',
    labelDy: 22,
  },
  reg_nz: {
    path: 'M 896 404 L 908 400 L 912 416 L 902 422 Z',
    shortLabel: 'Neuseeland',
    labelDx: 2,
    labelDy: 22,
    extraPaths: ['M 886 426 L 900 422 L 896 444 L 880 446 Z'],
  },
};

function getChoroplethFill(marketShare: number): string {
  if (marketShare <= 0) return '#1e293b';
  if (marketShare < 25) return '#6b4423';
  if (marketShare < 60) return '#d97706';
  if (marketShare < 100) return '#ea580c';
  return '#f59e0b';
}

function getChoroplethStroke(marketShare: number, isSelected: boolean, isHovered: boolean): string {
  if (isSelected) return '#fef3c7';
  if (isHovered) return '#fbbf24';
  if (marketShare >= 100) return '#ef4444';
  if (marketShare >= 60) return '#fdba74';
  if (marketShare >= 25) return '#f59e0b';
  if (marketShare > 0) return '#b45309';
  return '#334155';
}

function getNodeRadius(populationM: number): number {
  if (populationM >= 1000) return 10;
  if (populationM >= 300) return 8.2;
  if (populationM >= 100) return 6.8;
  if (populationM >= 30) return 5.6;
  return 4.6;
}

function getHighestTierRank(regionState: RegionState | undefined, tierRanks: Record<string, number>): number {
  if (!regionState || regionState.facilities.length === 0) return -1;
  let best = -1;
  for (const fac of regionState.facilities) {
    if (fac.count > 0) {
      const rank = tierRanks[fac.tierKey] ?? 0;
      if (rank > best) best = rank;
    }
  }
  return best;
}

function getTotalFacilities(regionState: RegionState | undefined): number {
  if (!regionState) return 0;
  return regionState.facilities.reduce((sum, f) => sum + f.count, 0);
}

function buildCurvedArcPath(
  from: { x: number; y: number },
  to: { x: number; y: number },
  liftFactor: number
): { d: string; midX: number; midY: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy) || 1;

  // Lift arc consistently upward relative to world view so long routes read cleanly
  const curveAmount = Math.min(125, dist * liftFactor + 14);
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;

  // Slight perpendicular deflection biased upward
  let nx = -dy / dist;
  let ny = dx / dist;
  if (ny > 0.25) {
    nx = -nx;
    ny = -ny;
  }

  const cx = mx + nx * curveAmount * 0.45;
  const cy = Math.max(18, my + ny * curveAmount - curveAmount * 0.35);

  const midX = 0.25 * from.x + 0.5 * cx + 0.25 * to.x;
  const midY = 0.25 * from.y + 0.5 * cy + 0.25 * to.y;

  return {
    d: `M ${from.x} ${from.y} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x} ${to.y}`,
    midX,
    midY,
  };
}

function getWarningKind(regionState: RegionState | undefined): 'none' | 'milestone' | 'warn' | 'crisis' {
  if (!regionState) return 'none';
  if (regionState.warningLevel === 'crisis' || regionState.isBlocked) return 'crisis';
  if (regionState.milestoneClaimable) return 'milestone';
  if (regionState.warningLevel === 'warn' || regionState.spoilageRate >= 0.2) return 'warn';
  return 'none';
}

export const WorldMap: React.FC<WorldMapProps> = ({
  state,
  selectedRegionId,
  onSelectRegion,
  onBuildFacility,
  onSelectTier,
  onClaimMilestone,
  onConfirmHq,
  isHqSelection = false,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [hoveredRegionId, setHoveredRegionId] = useState<string | null>(null);
  const [showFacilities, setShowFacilities] = useState(true);
  const [showRoutes, setShowRoutes] = useState(true);
  const [showWarnings, setShowWarnings] = useState(true);

  const [viewTransform, setViewTransform] = useState<{ scale: number; tx: number; ty: number }>({
    scale: 1,
    tx: 0,
    ty: 0,
  });
  const [isDragging, setIsDragging] = useState(false);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startTx: number;
    startTy: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, startTx: 0, startTy: 0 });

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    active: boolean;
    initialDist: number;
    initialScale: number;
    centerSvgX: number;
    centerSvgY: number;
    initialTx: number;
    initialTy: number;
  }>({
    active: false,
    initialDist: 1,
    initialScale: 1,
    centerSvgX: 0,
    centerSvgY: 0,
    initialTx: 0,
    initialTy: 0,
  });

  const clampPan = useCallback((scale: number, tx: number, ty: number) => {
    const maxTx = SVG_WIDTH * Math.max(0.55, scale * 0.65);
    const maxTy = SVG_HEIGHT * Math.max(0.55, scale * 0.65);
    return {
      scale,
      tx: Math.max(-maxTx, Math.min(maxTx, tx)),
      ty: Math.max(-maxTy, Math.min(maxTy, ty)),
    };
  }, []);

  const clientToSvgCoords = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: SVG_WIDTH / 2, y: SVG_HEIGHT / 2 };
    const rect = svg.getBoundingClientRect();
    const scaleX = SVG_WIDTH / Math.max(1, rect.width);
    const scaleY = SVG_HEIGHT / Math.max(1, rect.height);
    const fitScale = Math.max(scaleX, scaleY);
    const renderedW = SVG_WIDTH / fitScale;
    const renderedH = SVG_HEIGHT / fitScale;
    const offsetX = (rect.width - renderedW) / 2;
    const offsetY = (rect.height - renderedH) / 2;
    return {
      x: (clientX - rect.left - offsetX) * fitScale,
      y: (clientY - rect.top - offsetY) * fitScale,
    };
  }, []);

  const zoomAtPoint = useCallback(
    (factor: number, svgX = SVG_WIDTH / 2, svgY = SVG_HEIGHT / 2) => {
      setViewTransform((prev) => {
        const nextScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev.scale * factor));
        const ratio = nextScale / prev.scale;
        const nextTx = svgX - (svgX - prev.tx) * ratio;
        const nextTy = svgY - (svgY - prev.ty) * ratio;
        return clampPan(nextScale, nextTx, nextTy);
      });
    },
    [clampPan]
  );

  const resetView = useCallback(() => {
    setViewTransform({ scale: 1, tx: 0, ty: 0 });
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const pt = clientToSvgCoords(e.clientX, e.clientY);
      const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
      zoomAtPoint(factor, pt.x, pt.y);
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [clientToSvgCoords, zoomAtPoint]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const mid = clientToSvgCoords((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      pinchRef.current = {
        active: true,
        initialDist: dist,
        initialScale: viewTransform.scale,
        centerSvgX: mid.x,
        centerSvgY: mid.y,
        initialTx: viewTransform.tx,
        initialTy: viewTransform.ty,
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
      startTx: viewTransform.tx,
      startTy: viewTransform.ty,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pinchRef.current.active && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const factor = dist / pinchRef.current.initialDist;
      const nextScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, pinchRef.current.initialScale * factor));
      const ratio = nextScale / pinchRef.current.initialScale;
      const { centerSvgX, centerSvgY, initialTx, initialTy } = pinchRef.current;
      const nextTx = centerSvgX - (centerSvgX - initialTx) * ratio;
      const nextTy = centerSvgY - (centerSvgY - initialTy) * ratio;
      setViewTransform(clampPan(nextScale, nextTx, nextTy));
      return;
    }

    if (!dragRef.current.active) return;
    const dxPx = e.clientX - dragRef.current.startX;
    const dyPx = e.clientY - dragRef.current.startY;
    if (!dragRef.current.moved && Math.hypot(dxPx, dyPx) > 5) {
      dragRef.current.moved = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }

    if (dragRef.current.moved && svgRef.current) {
      const rect = svgRef.current.getBoundingClientRect();
      const fitScale = Math.max(
        SVG_WIDTH / Math.max(1, rect.width),
        SVG_HEIGHT / Math.max(1, rect.height)
      );
      const nextTx = dragRef.current.startTx + dxPx * fitScale;
      const nextTy = dragRef.current.startTy + dyPx * fitScale;
      setViewTransform((prev) => clampPan(prev.scale, nextTx, nextTy));
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<SVGSVGElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }
    }
    if (pointersRef.current.size < 2) {
      pinchRef.current.active = false;
    }
    if (pointersRef.current.size === 0) {
      dragRef.current.active = false;
      setIsDragging(false);
    }
  };

  const handleRegionClick = (e: React.MouseEvent, regionId: string) => {
    e.stopPropagation();
    if (dragRef.current.moved) {
      dragRef.current.moved = false;
      return;
    }
    onSelectRegion(regionId);
  };

  const handleCanvasClick = () => {
    if (dragRef.current.moved) {
      dragRef.current.moved = false;
      return;
    }
    onSelectRegion(null);
  };

  const tierRanks = useMemo(() => {
    const map: Record<string, number> = {};
    ALL_FACILITY_TIERS.forEach((ft, idx) => {
      map[ft.key] = idx;
    });
    return map;
  }, []);

  const unlockedTiers: FacilityTier[] = state.mods.unlockedFacilityTiers;

  const activeTierKey = useMemo(() => {
    if (unlockedTiers.some((t) => t.key === state.selectedFacilityTierKey)) {
      return state.selectedFacilityTierKey;
    }
    return unlockedTiers[0]?.key ?? 'stand';
  }, [state.selectedFacilityTierKey, unlockedTiers]);

  const selectedRegion: RegionData | null = selectedRegionId
    ? REGION_MAP[selectedRegionId] ?? null
    : null;
  const selectedRegionState: RegionState | undefined = selectedRegionId
    ? state.regions[selectedRegionId]
    : undefined;

  const hoveredRegion: RegionData | null = hoveredRegionId
    ? REGION_MAP[hoveredRegionId] ?? null
    : null;

  const buildPreview: BuildPreview | null = useMemo(() => {
    if (isHqSelection || !selectedRegion || unlockedTiers.length === 0) return null;
    try {
      return computeBuildPreview(state, selectedRegion.id, activeTierKey);
    } catch {
      return null;
    }
  }, [isHqSelection, selectedRegion, state, activeTierKey, unlockedTiers.length]);

  const activeRoutes = useMemo(() => {
    const routes: Array<{
      id: string;
      from: RegionData;
      to: RegionData;
      routeType: RouteType;
      isBlocked: boolean;
      d: string;
      midX: number;
      midY: number;
    }> = [];

    for (const region of REGIONS) {
      const rs = state.regions[region.id];
      if (!rs || !rs.connectedFromId || !rs.activeRouteType) continue;
      const from = REGION_MAP[rs.connectedFromId];
      if (!from || from.id === region.id) continue;
      const style = ROUTE_STYLE[rs.activeRouteType];
      const arc = buildCurvedArcPath(from.mapCoords, region.mapCoords, style.arcLift);
      routes.push({
        id: `${from.id}->${region.id}`,
        from,
        to: region,
        routeType: rs.activeRouteType,
        isBlocked: rs.isBlocked,
        ...arc,
      });
    }
    return routes;
  }, [state.regions]);

  const previewConnectionLines = useMemo(() => {
    const focusId = hoveredRegionId ?? selectedRegionId;
    if (!focusId || !showRoutes) return [];
    const focus = REGION_MAP[focusId];
    if (!focus) return [];

    const lines: Array<{
      id: string;
      d: string;
      kind: 'land' | 'sea' | 'air';
    }> = [];
    const seen = new Set<string>();

    const add = (targetId: string, kind: 'land' | 'sea' | 'air') => {
      const key = `${focusId}-${targetId}-${kind}`;
      if (seen.has(key)) return;
      seen.add(key);
      const target = REGION_MAP[targetId];
      if (!target) return;
      const lift = kind === 'land' ? 0.06 : kind === 'sea' ? 0.14 : 0.24;
      const { d } = buildCurvedArcPath(focus.mapCoords, target.mapCoords, lift);
      lines.push({ id: key, d, kind });
    };

    focus.neighbors.forEach((id) => add(id, 'land'));
    focus.seaRoutes.forEach((id) => add(id, 'sea'));
    focus.airRoutes.forEach((id) => add(id, 'air'));
    return lines;
  }, [hoveredRegionId, selectedRegionId, showRoutes]);

  const regionAlerts = useMemo(() => {
    const milestones: RegionData[] = [];
    const crises: RegionData[] = [];
    const warnings: RegionData[] = [];

    for (const r of REGIONS) {
      const rs = state.regions[r.id];
      if (!rs) continue;
      if (rs.milestoneClaimable) milestones.push(r);
      if (rs.isBlocked || rs.warningLevel === 'crisis') {
        crises.push(r);
      } else if (rs.warningLevel === 'warn' || rs.spoilageRate >= 0.2) {
        warnings.push(r);
      }
    }
    return { milestones, crises, warnings };
  }, [state.regions]);

  const labelFontScale = Math.max(0.55, Math.min(1, 1 / Math.pow(viewTransform.scale, 0.45)));

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-[#060b14] text-slate-100 select-none">
      {/* Main Map Viewport */}
      <div
        ref={containerRef}
        className={`relative flex-1 min-w-0 h-full overflow-hidden ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {/* HQ Selection Top Banner */}
        {isHqSelection && (
          <div className="pointer-events-none absolute top-3 left-1/2 z-30 -translate-x-1/2 px-4 w-full max-w-2xl">
            <div className="pointer-events-auto flex items-center justify-center gap-3 rounded-2xl border border-amber-400/50 bg-slate-950/90 px-5 py-3 shadow-[0_0_32px_rgba(245,158,11,0.22)] backdrop-blur-md">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 border border-amber-400/40">
                <Crown className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm sm:text-base font-bold tracking-tight text-amber-200">
                  Wähle deine Startregion (1. Suppenstand kostenlos)
                </p>
                <p className="text-xs text-slate-300/90">
                  Klicke eine Region auf der Weltkarte an, um Klima, Kaufkraft und Konkurrenz zu prüfen.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Top-Left Compact Layer Toggle Toolbar */}
        <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-950/85 p-1.5 shadow-xl backdrop-blur-md">
          <div className="flex items-center gap-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <Layers className="h-3.5 w-3.5 text-amber-400" />
            <span className="hidden sm:inline">Ebenen</span>
          </div>
          <button
            type="button"
            onClick={() => setShowFacilities((v) => !v)}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
              showFacilities
                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40 shadow-sm'
                : 'bg-slate-900/60 text-slate-400 border border-transparent hover:border-slate-700 hover:text-slate-200'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>Filial-Pins</span>
          </button>
          <button
            type="button"
            onClick={() => setShowRoutes((v) => !v)}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
              showRoutes
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 shadow-sm'
                : 'bg-slate-900/60 text-slate-400 border border-transparent hover:border-slate-700 hover:text-slate-200'
            }`}
          >
            <Navigation className="h-3.5 w-3.5" />
            <span>Lieferrouten</span>
          </button>
          <button
            type="button"
            onClick={() => setShowWarnings((v) => !v)}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
              showWarnings
                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 shadow-sm'
                : 'bg-slate-900/60 text-slate-400 border border-transparent hover:border-slate-700 hover:text-slate-200'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Warn-Pins</span>
          </button>
        </div>

        {/* Hover Quick Tooltip (Top-Right of Map Canvas) */}
        {hoveredRegion && !isDragging && (
          <div className="pointer-events-none absolute top-3 right-3 z-20 hidden md:block min-w-[205px] rounded-xl border border-slate-700/80 bg-slate-950/90 px-3.5 py-2.5 shadow-xl backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-100">{hoveredRegion.name}</span>
              {state.hqRegionId === hoveredRegion.id && (
                <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              )}
            </div>
            <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
              <span>{CLIMATE_META[hoveredRegion.climate].label}</span>
              <span>·</span>
              <span>{NUM_INT.format(hoveredRegion.populationM)} Mio.</span>
              <span>·</span>
              <span className="text-amber-300 font-semibold">
                {NUM_DEC1.format(state.regions[hoveredRegion.id]?.marketShare ?? 0)} %
              </span>
            </div>
          </div>
        )}

        {/* Stylized High-Resolution SVG World Map */}
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          className="h-full w-full touch-none"
          preserveAspectRatio="xMidYMid meet"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUpOrCancel}
          onPointerCancel={handlePointerUpOrCancel}
          onClick={handleCanvasClick}
        >
          <defs>
            <radialGradient id="wm-ocean-bg" cx="50%" cy="46%" r="65%">
              <stop offset="0%" stopColor="#122136" />
              <stop offset="60%" stopColor="#0a1322" />
              <stop offset="100%" stopColor="#050911" />
            </radialGradient>

            <linearGradient id="wm-land-base" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#1a273b" />
              <stop offset="100%" stopColor="#111b2a" />
            </linearGradient>

            <linearGradient id="wm-rocket-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#a855f7" />
              <stop offset="50%" stopColor="#22d3ee" />
              <stop offset="100%" stopColor="#f0abfc" />
            </linearGradient>

            <filter id="wm-land-shadow" x="-5%" y="-5%" width="110%" height="110%">
              <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#020617" floodOpacity="0.85" />
            </filter>

            <filter id="wm-route-glow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="2.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <filter id="wm-selection-glow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <pattern id="wm-ocean-dots" width="24" height="24" patternUnits="userSpaceOnUse">
              <circle cx="12" cy="12" r="0.6" fill="#334155" fillOpacity="0.28" />
            </pattern>
          </defs>

          {/* Fixed Ocean Background */}
          <rect x="0" y="0" width={SVG_WIDTH} height={SVG_HEIGHT} fill="url(#wm-ocean-bg)" />
          <rect x="0" y="0" width={SVG_WIDTH} height={SVG_HEIGHT} fill="url(#wm-ocean-dots)" />

          {/* Zoomable & Pannable World Group */}
          <g
            transform={`translate(${viewTransform.tx.toFixed(2)}, ${viewTransform.ty.toFixed(
              2
            )}) scale(${viewTransform.scale.toFixed(4)})`}
          >
            {/* Graticule Grid (Latitude & Longitude) */}
            <g opacity={0.32} stroke="#334155" strokeWidth={0.55}>
              {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((x) => (
                <line key={`lon-${x}`} x1={x} y1={0} x2={x} y2={SVG_HEIGHT} />
              ))}
              {[62.5, 125, 187.5, 250, 312.5, 375, 437.5].map((y) => (
                <line
                  key={`lat-${y}`}
                  x1={0}
                  y1={y}
                  x2={SVG_WIDTH}
                  y2={y}
                  strokeDasharray={y === 250 ? '4 4' : undefined}
                  stroke={y === 250 ? '#475569' : '#334155'}
                />
              ))}
              {/* Polar Circles */}
              <line
                x1={0}
                y1={86}
                x2={SVG_WIDTH}
                y2={86}
                stroke="#38bdf8"
                strokeOpacity={0.22}
                strokeDasharray="2 6"
              />
              <line
                x1={0}
                y1={420}
                x2={SVG_WIDTH}
                y2={420}
                stroke="#38bdf8"
                strokeOpacity={0.18}
                strokeDasharray="2 6"
              />
            </g>

            {/* Equator micro-label */}
            <text
              x={14}
              y={246}
              fill="#64748b"
              fontSize={7.5}
              letterSpacing="0.14em"
              opacity={0.55}
              className="pointer-events-none uppercase"
            >
              Äquator
            </text>

            {/* Stylized Continent Silhouettes */}
            <g filter="url(#wm-land-shadow)" className="pointer-events-none">
              {CONTINENT_SILHOUETTES.map((d, idx) => (
                <path
                  key={`cont-${idx}`}
                  d={d}
                  fill="url(#wm-land-base)"
                  stroke="#334155"
                  strokeWidth={1.1}
                  strokeLinejoin="round"
                />
              ))}
            </g>

            {/* Dormant Trade Connection Preview Lines for Hovered / Selected Region */}
            {showRoutes && previewConnectionLines.length > 0 && (
              <g className="pointer-events-none">
                {previewConnectionLines.map((line) => (
                  <path
                    key={line.id}
                    d={line.d}
                    fill="none"
                    stroke={
                      line.kind === 'land'
                        ? '#f59e0b'
                        : line.kind === 'sea'
                        ? '#38bdf8'
                        : '#cbd5e1'
                    }
                    strokeOpacity={0.24}
                    strokeWidth={0.9}
                    strokeDasharray={
                      line.kind === 'land' ? undefined : line.kind === 'sea' ? '4 4' : '1.5 4'
                    }
                  />
                ))}
              </g>
            )}

            {/* 28 Clickable Territory Polygons */}
            <g>
              {REGIONS.map((region) => {
                const rs = state.regions[region.id];
                const share = rs?.marketShare ?? 0;
                const isSelected = selectedRegionId === region.id;
                const isHovered = hoveredRegionId === region.id;
                const isBlocked = Boolean(rs?.isBlocked);
                const isHq = state.hqRegionId === region.id;
                const shape = TERRITORY_SHAPES[region.id];
                if (!shape) return null;

                const fill = getChoroplethFill(share);
                const stroke = getChoroplethStroke(share, isSelected, isHovered);
                const strokeWidth = isSelected ? 2 : isHovered ? 1.5 : share >= 100 ? 1.6 : 0.9;

                return (
                  <g
                    key={`terr-${region.id}`}
                    className="cursor-pointer transition-opacity"
                    onMouseEnter={() => setHoveredRegionId(region.id)}
                    onMouseLeave={() =>
                      setHoveredRegionId((prev) => (prev === region.id ? null : prev))
                    }
                    onClick={(e) => handleRegionClick(e, region.id)}
                  >
                    <path
                      d={shape.path}
                      fill={fill}
                      fillOpacity={isHovered || isSelected ? 0.96 : share > 0 ? 0.88 : 0.82}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                      strokeLinejoin="round"
                      filter={isSelected || share >= 100 ? 'url(#wm-selection-glow)' : undefined}
                    />
                    {shape.extraPaths?.map((ep, i) => (
                      <path
                        key={`extra-${region.id}-${i}`}
                        d={ep}
                        fill={fill}
                        fillOpacity={isHovered || isSelected ? 0.96 : share > 0 ? 0.88 : 0.82}
                        stroke={stroke}
                        strokeWidth={strokeWidth}
                        strokeLinejoin="round"
                      />
                    ))}

                    {/* Blocked Dashed Cyan Overlay */}
                    {isBlocked && (
                      <>
                        <path
                          d={shape.path}
                          fill="rgba(14, 165, 233, 0.14)"
                          stroke="#38bdf8"
                          strokeWidth={1.7}
                          strokeDasharray="4 2.5"
                          strokeLinejoin="round"
                          className="pointer-events-none"
                        />
                        {shape.extraPaths?.map((ep, i) => (
                          <path
                            key={`blk-extra-${region.id}-${i}`}
                            d={ep}
                            fill="rgba(14, 165, 233, 0.14)"
                            stroke="#38bdf8"
                            strokeWidth={1.5}
                            strokeDasharray="4 2.5"
                            className="pointer-events-none"
                          />
                        ))}
                      </>
                    )}

                    {/* Subtle pulsing gold ring when selecting HQ */}
                    {isHqSelection && isHovered && (
                      <path
                        d={shape.path}
                        fill="rgba(245, 158, 11, 0.22)"
                        stroke="#fbbf24"
                        strokeWidth={2}
                        strokeLinejoin="round"
                        className="pointer-events-none"
                      />
                    )}

                    {/* Subtle inner highlight for HQ region */}
                    {isHq && (
                      <path
                        d={shape.path}
                        fill="none"
                        stroke="#fef08a"
                        strokeWidth={1.6}
                        strokeLinejoin="round"
                        strokeOpacity={0.8}
                        className="pointer-events-none"
                      />
                    )}
                  </g>
                );
              })}
            </g>

            {/* Active Delivery Route Arcs */}
            {showRoutes && (
              <g className="pointer-events-none">
                {activeRoutes.map((route) => {
                  const style = ROUTE_STYLE[route.routeType];
                  const isRocket = route.routeType === 'rocket';
                  const isRelated =
                    selectedRegionId === route.from.id ||
                    selectedRegionId === route.to.id ||
                    hoveredRegionId === route.from.id ||
                    hoveredRegionId === route.to.id;
                  const strokeColor = route.isBlocked
                    ? '#38bdf8'
                    : isRocket
                    ? 'url(#wm-rocket-grad)'
                    : style.color;

                  return (
                    <g
                      key={route.id}
                      opacity={isRelated ? 1 : selectedRegionId ? 0.45 : 0.85}
                      filter={style.glow || isRelated ? 'url(#wm-route-glow)' : undefined}
                    >
                      {/* Soft under-stroke for contrast */}
                      <path
                        d={route.d}
                        fill="none"
                        stroke="#020617"
                        strokeOpacity={0.55}
                        strokeWidth={style.strokeWidth + 1.4}
                        strokeLinecap="round"
                      />
                      <path
                        d={route.d}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={style.strokeWidth * (isRelated ? 1.25 : 1)}
                        strokeDasharray={style.dashArray}
                        strokeLinecap="round"
                        className={style.animClass}
                      />
                      {/* Rocket arc highlight core */}
                      {isRocket && (
                        <path
                          d={route.d}
                          fill="none"
                          stroke="#f0f9ff"
                          strokeWidth={0.8}
                          strokeDasharray="3 11"
                          className="route-flow-fast"
                        />
                      )}
                      {/* Midpoint glyph indicator for rocket / ant / blocked */}
                      <circle
                        cx={route.midX}
                        cy={route.midY}
                        r={isRocket ? 2.4 : 1.7}
                        fill={route.isBlocked ? '#38bdf8' : isRocket ? '#a5f3fc' : style.color}
                      />
                    </g>
                  );
                })}
              </g>
            )}

            {/* Region Center Nodes, Facility Pins, Warning Pins & Labels */}
            <g>
              {REGIONS.map((region) => {
                const rs = state.regions[region.id];
                const share = rs?.marketShare ?? 0;
                const isSelected = selectedRegionId === region.id;
                const isHovered = hoveredRegionId === region.id;
                const isHq = state.hqRegionId === region.id;
                const isBlocked = Boolean(rs?.isBlocked);
                const totalFac = getTotalFacilities(rs);
                const tierRank = getHighestTierRank(rs, tierRanks);
                const warningKind = getWarningKind(rs);
                const shape = TERRITORY_SHAPES[region.id];

                const { x, y } = region.mapCoords;
                const baseR = getNodeRadius(region.populationM);
                // Facility pin scales subtly with highest built tier in the region
                const pinScale = tierRank >= 0 ? 1 + Math.min(tierRank, 8) * 0.08 : 0.85;
                const pinR = showFacilities && totalFac > 0 ? Math.max(baseR, 6.2 * pinScale) : baseR;

                const labelText = shape?.shortLabel ?? region.name;
                const labelX = x + (shape?.labelDx ?? 0);
                const labelY = y + (shape?.labelDy ?? pinR + 10);

                return (
                  <g
                    key={`node-${region.id}`}
                    transform={`translate(${x}, ${y})`}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredRegionId(region.id)}
                    onMouseLeave={() =>
                      setHoveredRegionId((prev) => (prev === region.id ? null : prev))
                    }
                    onClick={(e) => handleRegionClick(e, region.id)}
                  >
                    {/* Active Selection / HQ Halo Ring */}
                    {isSelected && (
                      <circle
                        r={pinR + 6}
                        fill="none"
                        stroke="#fde68a"
                        strokeWidth={1.6}
                        strokeDasharray="3 2"
                        className="pointer-events-none"
                      />
                    )}
                    {isHq && (
                      <circle
                        r={pinR + 3.5}
                        fill="rgba(245, 158, 11, 0.22)"
                        stroke="#fbbf24"
                        strokeWidth={1.3}
                        className="pointer-events-none"
                      />
                    )}
                    {share >= 100 && (
                      <circle
                        r={pinR + 3.5}
                        fill="none"
                        stroke="#ef4444"
                        strokeWidth={1.4}
                        strokeOpacity={0.9}
                        className="pointer-events-none"
                      />
                    )}

                    {/* Main Clickable Node Bubble */}
                    <circle
                      r={pinR}
                      fill={
                        totalFac > 0
                          ? share >= 100
                            ? '#f59e0b'
                            : share >= 60
                            ? '#ea580c'
                            : share >= 25
                            ? '#d97706'
                            : '#92400e'
                          : '#0f172a'
                      }
                      stroke={
                        isSelected
                          ? '#fef3c7'
                          : isBlocked
                          ? '#38bdf8'
                          : isHovered
                          ? '#fbbf24'
                          : share >= 100
                          ? '#ef4444'
                          : totalFac > 0
                          ? '#fde68a'
                          : '#64748b'
                      }
                      strokeWidth={isSelected ? 2 : isBlocked ? 1.8 : 1.2}
                      strokeDasharray={isBlocked ? '2.5 1.8' : undefined}
                    />

                    {/* Facility Pin Count Badge / Inner Dot */}
                    {showFacilities && totalFac > 0 ? (
                      <text
                        y={0.6}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#fffbeb"
                        fontSize={Math.max(5.8, Math.min(8.8, pinR * 0.92))}
                        fontWeight={800}
                        className="pointer-events-none"
                      >
                        {totalFac}
                      </text>
                    ) : (
                      <circle
                        r={isHovered || isSelected ? 2.4 : 1.7}
                        fill={isHqSelection && isHovered ? '#fbbf24' : '#94a3b8'}
                        className="pointer-events-none"
                      />
                    )}

                    {/* HQ Mini Crown Marker */}
                    {isHq && (
                      <g transform={`translate(0, ${-pinR - 4.5})`} className="pointer-events-none">
                        <polygon
                          points="-4,2 -4.5,-2 -1.5,0 0,-3 1.5,0 4.5,-2 4,2"
                          fill="#fbbf24"
                          stroke="#78350f"
                          strokeWidth={0.5}
                        />
                      </g>
                    )}

                    {/* Blocked Lock Badge */}
                    {isBlocked && (
                      <g transform={`translate(${-pinR - 1}, ${-pinR - 1})`} className="pointer-events-none">
                        <circle r={4.8} fill="#0c4a6e" stroke="#38bdf8" strokeWidth={0.9} />
                        <rect x={-2.2} y={-0.3} width={4.4} height={3} rx={0.6} fill="#7dd3fc" />
                        <path
                          d="M -1.3 -0.3 V -1.6 A 1.3 1.3 0 0 1 1.3 -1.6 V -0.3"
                          fill="none"
                          stroke="#7dd3fc"
                          strokeWidth={0.9}
                        />
                      </g>
                    )}

                    {/* Warning / Milestone / Crisis Pin */}
                    {showWarnings && warningKind !== 'none' && (
                      <g
                        transform={`translate(${pinR + 1.5}, ${-pinR - 1.5})`}
                        className="pointer-events-none"
                      >
                        <circle
                          r={warningKind === 'crisis' ? 5.6 : 4.8}
                          fill={
                            warningKind === 'milestone'
                              ? '#10b981'
                              : warningKind === 'crisis'
                              ? '#ef4444'
                              : '#f59e0b'
                          }
                          stroke="#020617"
                          strokeWidth={0.9}
                          className={warningKind === 'milestone' ? 'hex-buyable-pulse' : undefined}
                        />
                        <text
                          y={0.4}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill={warningKind === 'warn' ? '#0f172a' : '#ffffff'}
                          fontSize={6.2}
                          fontWeight={900}
                        >
                          {warningKind === 'milestone' ? '★' : '!'}
                        </text>
                      </g>
                    )}

                    {/* Readable Region Label */}
                    <text
                      x={labelX - x}
                      y={labelY - y}
                      textAnchor="middle"
                      fill={isSelected ? '#fef3c7' : isHovered ? '#fde68a' : '#cbd5e1'}
                      fontSize={(isSelected || isHovered ? 8.4 : 7.1) * labelFontScale}
                      fontWeight={isSelected || isHovered ? 700 : 600}
                      paintOrder="stroke"
                      stroke="#020617"
                      strokeWidth={2.4 * labelFontScale}
                      strokeLinejoin="round"
                      className="pointer-events-none"
                    >
                      {labelText}
                    </text>
                  </g>
                );
              })}
            </g>
          </g>
        </svg>

        {/* Bottom-Left Manual Build Bar (Gameplay only) */}
        {!isHqSelection && (
          <div className="pointer-events-none absolute bottom-3 left-3 right-3 sm:right-[244px] z-20 flex flex-col gap-1.5">
            <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-slate-700/80 bg-slate-950/90 p-2 shadow-2xl backdrop-blur-md">
              <div className="hidden sm:flex shrink-0 flex-col justify-center border-r border-slate-800 pr-2.5 pl-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                  Bau-Modus
                </span>
                <span className="text-[11px] font-medium text-slate-400">
                  {EXPANSION_MODE_LABELS[state.mods.expansionMode]}
                </span>
              </div>

              <div className="flex flex-1 items-stretch gap-1.5 overflow-x-auto pb-0.5">
                {unlockedTiers.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-slate-400">
                    Noch keine Filialtypen freigeschaltet.
                  </div>
                ) : (
                  unlockedTiers.map((tier) => {
                    const isActive = tier.key === activeTierKey;
                    const canAfford = state.eur >= tier.buildCostEur;
                    const label = FACILITY_TIER_LABELS[tier.key] ?? tier.key;
                    return (
                      <button
                        key={tier.key}
                        type="button"
                        onClick={() => onSelectTier(tier.key)}
                        className={`shrink-0 flex flex-col items-start rounded-xl border px-3 py-1.5 text-left transition cursor-pointer min-w-[128px] ${
                          isActive
                            ? 'border-amber-400 bg-amber-500/18 shadow-[0_0_16px_rgba(245,158,11,0.2)]'
                            : 'border-slate-700/70 bg-slate-900/80 hover:border-slate-500 hover:bg-slate-800/80'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span
                            className={`text-xs font-bold truncate ${
                              isActive ? 'text-amber-200' : 'text-slate-100'
                            }`}
                          >
                            {label}
                          </span>
                          <span
                            className={`text-[10px] font-bold tabular-nums ${
                              canAfford ? 'text-emerald-300' : 'text-rose-400'
                            }`}
                          >
                            {formatEur(tier.buildCostEur)}
                          </span>
                        </div>
                        <div className="mt-1 flex w-full items-center justify-between gap-2 text-[10px] text-slate-400 tabular-nums">
                          <span>Kap. {NUM_INT.format(tier.capacity)}</span>
                          <span>-{formatEur(tier.upkeepEur)}/T</span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* Bottom-Right Floating Zoom Controls + Compact Color Legend */}
        <div
          className={`absolute right-3 z-20 flex flex-col items-end gap-2 ${
            isHqSelection ? 'bottom-3' : 'bottom-24 sm:bottom-3'
          }`}
        >
          {/* Zoom Controls */}
          <div className="flex items-center gap-1 rounded-xl border border-slate-700/75 bg-slate-950/88 p-1 shadow-xl backdrop-blur-md">
            <button
              type="button"
              onClick={() => zoomAtPoint(1.28)}
              title="Hineinzoomen"
              aria-label="Hineinzoomen"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-200 hover:bg-slate-800 hover:text-amber-300 transition cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => zoomAtPoint(1 / 1.28)}
              title="Herauszoomen"
              aria-label="Herauszoomen"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-200 hover:bg-slate-800 hover:text-amber-300 transition cursor-pointer"
            >
              <Minus className="h-4 w-4" />
            </button>
            <div className="h-4 w-px bg-slate-700/80" />
            <button
              type="button"
              onClick={resetView}
              title="Ansicht zentrieren"
              className="flex items-center gap-1 rounded-lg px-2 h-7 text-[11px] font-medium text-slate-200 hover:bg-slate-800 hover:text-amber-300 transition cursor-pointer"
            >
              <Compass className="h-3.5 w-3.5" />
              <span>Zentrieren</span>
            </button>
            <span className="px-1.5 text-[10px] font-mono text-slate-400">
              {Math.round(viewTransform.scale * 100)}%
            </span>
          </div>

          {/* Compact Choropleth Color Legend */}
          <div className="hidden sm:flex flex-col gap-1.5 rounded-xl border border-slate-700/75 bg-slate-950/88 px-3 py-2 shadow-xl backdrop-blur-md">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Marktanteil
              </span>
              <span className="flex items-center gap-1 text-[10px] text-sky-300">
                <span className="inline-block h-2.5 w-3.5 rounded-[3px] border border-dashed border-sky-400 bg-sky-500/15" />
                Blockiert
              </span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-slate-300">
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-[2px] bg-[#1e293b] border border-slate-600" />
                0%
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-[2px] bg-[#6b4423]" />
                1–25%
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-[2px] bg-[#d97706]" />
                25–60%
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-[2px] bg-[#ea580c]" />
                60–99%
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-[2px] bg-[#f59e0b] ring-1 ring-red-500" />
                100%
              </span>
            </div>
            {showRoutes && (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 border-t border-slate-800/80 pt-1 text-[9.5px] text-slate-400">
                <span className="flex items-center gap-1">
                  <span className="h-0.5 w-2.5 bg-amber-500" />
                  Land
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-0.5 w-2.5 border-b border-dashed border-sky-400" />
                  See
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-0.5 w-2.5 border-b border-dotted border-slate-200" />
                  Luft
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-0.5 w-2.5 border-b border-dotted border-emerald-400" />
                  Ameise
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-0.5 w-2.5 border-b border-dashed border-lime-400" />
                  Militär
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-0.5 w-2.5 bg-gradient-to-r from-purple-400 to-cyan-300" />
                  Rakete
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right Region Inspector Sidebar */}
      <aside className="flex w-[320px] xl:w-[364px] shrink-0 flex-col border-l border-slate-800 bg-slate-950/95 backdrop-blur-xl h-full overflow-y-auto z-30">
        {selectedRegion ? (
          <RegionInspector
            state={state}
            region={selectedRegion}
            regionState={selectedRegionState}
            buildPreview={buildPreview}
            isHqSelection={isHqSelection}
            onClose={() => onSelectRegion(null)}
            onBuildFacility={onBuildFacility}
            onClaimMilestone={onClaimMilestone}
            onConfirmHq={onConfirmHq}
          />
        ) : (
          <EmptyInspector
            state={state}
            isHqSelection={isHqSelection}
            milestones={regionAlerts.milestones}
            crises={regionAlerts.crises}
            warnings={regionAlerts.warnings}
            onSelectRegion={onSelectRegion}
          />
        )}
      </aside>
    </div>
  );
};

interface RegionInspectorProps {
  state: GameState;
  region: RegionData;
  regionState: RegionState | undefined;
  buildPreview: BuildPreview | null;
  isHqSelection: boolean;
  onClose: () => void;
  onBuildFacility: (regionId: string, tierKey: string) => void;
  onClaimMilestone: (regionId: string) => void;
  onConfirmHq?: (regionId: string) => void;
}

const RegionInspector: React.FC<RegionInspectorProps> = ({
  state,
  region,
  regionState,
  buildPreview,
  isHqSelection,
  onClose,
  onBuildFacility,
  onClaimMilestone,
  onConfirmHq,
}) => {
  const climateMeta = CLIMATE_META[region.climate];
  const wealthMeta = WEALTH_META[region.wealth];
  const isHq = state.hqRegionId === region.id;
  const share = regionState?.marketShare ?? 0;
  const isBlocked = Boolean(regionState?.isBlocked);
  const connectedFrom = regionState?.connectedFromId
    ? REGION_MAP[regionState.connectedFromId]
    : null;
  const totalFacilities = getTotalFacilities(regionState);

  const shareBarColor =
    share >= 100
      ? 'from-amber-400 via-orange-400 to-red-500'
      : share >= 60
      ? 'from-amber-500 to-orange-600'
      : share >= 25
      ? 'from-amber-700 to-amber-400'
      : share > 0
      ? 'from-stone-600 to-amber-600'
      : 'from-slate-700 to-slate-600';

  return (
    <div className="flex flex-col gap-3.5 p-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {region.continent}
            </span>
            {isHq && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                <Crown className="h-2.5 w-2.5" />
                Hauptsitz
              </span>
            )}
            {isBlocked && (
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/50 bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-200">
                <Lock className="h-2.5 w-2.5" />
                Blockiert ({regionState?.blockadeDaysLeft ?? 0} T)
              </span>
            )}
          </div>
          <h2 className="text-base font-bold leading-snug text-slate-50">{region.name}</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Schließen"
          aria-label="Inspektor schließen"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* HQ Selection CTA */}
      {isHqSelection ? (
        <div className="flex flex-col gap-3">
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-100/90 leading-relaxed">
            <p className="font-semibold text-amber-300 mb-1 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              Standort-Analyse für Hauptsitz
            </p>
            <p>
              Dein erster Suppenstand startet hier{' '}
              <span className="font-bold text-amber-200">kostenlos</span>. Wähle einen Markt mit
              moderater Fast-Food-Resistenz und guten Verbindungen.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <StatTile
              icon={<Thermometer className="h-3.5 w-3.5 text-sky-300" />}
              label="Klima"
              value={climateMeta.label}
              accent={climateMeta.badgeClass}
            />
            <StatTile
              icon={<Wallet className="h-3.5 w-3.5 text-emerald-300" />}
              label="Wohlstand"
              value={wealthMeta.label}
              accent={wealthMeta.badgeClass}
            />
            <StatTile
              icon={<Users className="h-3.5 w-3.5 text-amber-300" />}
              label="Bevölkerung"
              value={`${NUM_INT.format(region.populationM)} Mio.`}
            />
            <StatTile
              icon={<ShieldAlert className="h-3.5 w-3.5 text-rose-300" />}
              label="Fast-Food-Resistenz"
              value={`${region.fastFoodResistance} %`}
            />
            <StatTile
              icon={<Building2 className="h-3.5 w-3.5 text-slate-300" />}
              label="Basis-Miete"
              value={`${formatEur(region.baseRentEur)}/T`}
            />
            <StatTile
              icon={<Navigation className="h-3.5 w-3.5 text-cyan-300" />}
              label="Anbindung"
              value={`${region.neighbors.length} Land · ${region.seaRoutes.length} See · ${region.airRoutes.length} Luft`}
              compact
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {region.isIsland && (
              <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-300">
                Insel-Markt
              </span>
            )}
            {region.hasPort && (
              <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] text-cyan-300">
                <Anchor className="h-3 w-3" />
                Hafen
              </span>
            )}
            {region.hasAirport && (
              <span className="inline-flex items-center gap-1 rounded-md border border-slate-600 bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-200">
                <Plane className="h-3 w-3" />
                Flughafen
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onConfirmHq?.(region.id)}
            className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-3 text-sm font-extrabold text-slate-950 shadow-[0_0_24px_rgba(245,158,11,0.35)] hover:from-amber-400 hover:to-orange-400 active:scale-[0.99] transition cursor-pointer"
          >
            <Crown className="h-4 w-4" />
            <span>Hauptsitz gründen</span>
          </button>
        </div>
      ) : (
        <>
          {/* Milestone Claim Button */}
          {regionState?.milestoneClaimable && (
            <button
              type="button"
              onClick={() => onClaimMilestone(region.id)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/60 bg-gradient-to-r from-emerald-600 to-teal-500 px-3.5 py-2.5 text-sm font-bold text-white shadow-[0_0_20px_rgba(16,185,129,0.35)] hover:from-emerald-500 hover:to-teal-400 transition cursor-pointer"
            >
              <Trophy className="h-4 w-4 text-amber-200" />
              <span>Meilenstein abholen</span>
            </button>
          )}

          {/* Market Share Progress Bar */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-3">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-semibold text-slate-300">Marktanteil</span>
              <span className="font-bold tabular-nums text-amber-300">
                {NUM_DEC1.format(share)} %
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full bg-gradient-to-r ${shareBarColor} transition-all duration-300`}
                style={{ width: `${Math.min(100, Math.max(0, share))}%` }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
              <span>{NUM_INT.format(regionState?.dailyPortions ?? 0)} Portionen/Tag</span>
              <span>{totalFacilities} Filiale(n)</span>
            </div>
          </div>

          {/* Core Region Metadata Grid */}
          <div className="grid grid-cols-2 gap-2">
            <StatTile
              icon={<Thermometer className="h-3.5 w-3.5 text-sky-300" />}
              label="Klima"
              value={climateMeta.label}
              accent={climateMeta.badgeClass}
            />
            <StatTile
              icon={<Wallet className="h-3.5 w-3.5 text-emerald-300" />}
              label="Wohlstand"
              value={wealthMeta.label}
              accent={wealthMeta.badgeClass}
            />
            <StatTile
              icon={<Users className="h-3.5 w-3.5 text-amber-300" />}
              label="Bevölkerung"
              value={`${NUM_INT.format(region.populationM)} Mio.`}
            />
            <StatTile
              icon={<ShieldAlert className="h-3.5 w-3.5 text-rose-300" />}
              label="Fast-Food-Resist."
              value={`${region.fastFoodResistance} %`}
            />
          </div>

          {/* Operations & Finance Breakdown */}
          {regionState && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/65 p-3 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Betrieb & Logistik
              </div>
              <div className="grid grid-cols-2 gap-y-1.5 gap-x-3 text-xs">
                <span className="text-slate-400">Route</span>
                <span className="text-right font-medium text-slate-200 truncate">
                  {regionState.activeRouteType
                    ? ROUTE_STYLE[regionState.activeRouteType].label
                    : '—'}
                </span>
                {connectedFrom && (
                  <>
                    <span className="text-slate-400">Versorgt von</span>
                    <span className="text-right font-medium text-slate-200 truncate">
                      {connectedFrom.name}
                    </span>
                  </>
                )}
                <span className="text-slate-400">Lieferzeit</span>
                <span className="text-right font-medium tabular-nums text-slate-200">
                  {NUM_DEC1.format(regionState.effectiveDeliveryDays)} Tage
                </span>
                <span className="text-slate-400">Verderb</span>
                <span
                  className={`text-right font-semibold tabular-nums ${
                    regionState.spoilageRate >= 0.2
                      ? 'text-rose-400'
                      : regionState.spoilageRate >= 0.08
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {NUM_DEC1.format(regionState.spoilageRate * 100)} %
                </span>
                <span className="text-slate-400">Tagesumsatz</span>
                <span className="text-right font-medium tabular-nums text-slate-100">
                  {formatEur(regionState.dailyRevenueEur)}
                </span>
                <span className="text-slate-400">Tageskosten</span>
                <span className="text-right font-medium tabular-nums text-rose-300">
                  -{formatEur(regionState.dailyUpkeepEur)}
                </span>
                <span className="border-t border-slate-800 pt-1.5 font-semibold text-slate-300">
                  Tagesgewinn
                </span>
                <span
                  className={`border-t border-slate-800 pt-1.5 text-right font-bold tabular-nums flex items-center justify-end gap-1 ${
                    regionState.dailyProfitEur >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {regionState.dailyProfitEur >= 0 ? (
                    <TrendingUp className="h-3.5 w-3.5" />
                  ) : (
                    <TrendingDown className="h-3.5 w-3.5" />
                  )}
                  {formatSignedEur(regionState.dailyProfitEur)}
                </span>
              </div>
            </div>
          )}

          {/* Active Facilities Breakdown */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/65 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Aktive Filialen
              </span>
              <span className="text-[11px] font-semibold text-amber-300 tabular-nums">
                {totalFacilities} gesamt
              </span>
            </div>
            {!regionState || regionState.facilities.filter((f) => f.count > 0).length === 0 ? (
              <p className="text-xs text-slate-500 italic">Noch keine Filialen in dieser Region.</p>
            ) : (
              <div className="space-y-1">
                {regionState.facilities
                  .filter((f) => f.count > 0)
                  .map((fac) => {
                    const tierMeta = FACILITY_TIER_MAP[fac.tierKey];
                    return (
                      <div
                        key={fac.tierKey}
                        className="flex items-center justify-between rounded-lg bg-slate-950/70 px-2.5 py-1.5 text-xs border border-slate-800/80"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                          <span className="truncate font-medium text-slate-200">
                            {FACILITY_TIER_LABELS[fac.tierKey] ?? fac.tierKey}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          {tierMeta && (
                            <span className="text-[10px] text-slate-500">
                              {NUM_INT.format(tierMeta.capacity * fac.count)} P/T
                            </span>
                          )}
                          <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-bold text-amber-200">
                            {fac.count}×
                          </span>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Infrastructure Badges */}
          <div className="flex flex-wrap gap-1.5">
            {region.isIsland && (
              <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] text-sky-300">
                Insel
              </span>
            )}
            {region.hasPort && (
              <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] text-cyan-300">
                <Anchor className="h-2.5 w-2.5" />
                Hafen
              </span>
            )}
            {region.hasAirport && (
              <span className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] text-slate-300">
                <Plane className="h-2.5 w-2.5" />
                Flughafen
              </span>
            )}
          </div>

          {/* Build Preview Card */}
          {buildPreview && (
            <div className="rounded-xl border border-amber-500/35 bg-gradient-to-b from-amber-500/10 to-slate-900/90 p-3.5 space-y-2.5 shadow-lg">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Flame className="h-4 w-4 text-amber-400" />
                  <span className="text-xs font-bold text-amber-200">
                    Bau-Vorschau: {FACILITY_TIER_LABELS[buildPreview.tier.key] ?? buildPreview.tier.key}
                  </span>
                </div>
                <span className="rounded-md border border-slate-700 bg-slate-950/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-300 flex items-center gap-1">
                  {buildPreview.routeType === 'rocket' && <Rocket className="h-2.5 w-2.5 text-cyan-300" />}
                  {ROUTE_STYLE[buildPreview.routeType].label}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-y-1.5 gap-x-3 text-xs">
                <span className="text-slate-400">Baukosten</span>
                <span
                  className={`text-right font-bold tabular-nums ${
                    buildPreview.canAfford ? 'text-emerald-300' : 'text-rose-400'
                  }`}
                >
                  {formatEur(buildPreview.buildCostEur)}
                </span>

                <span className="text-slate-400">Klima-Eignung</span>
                <span className="text-right font-medium text-slate-200">
                  {buildPreview.climateFitLabel}
                  {buildPreview.climatePenaltyPct > 0
                    ? ` (-${Math.round(buildPreview.climatePenaltyPct)} %)`
                    : ''}
                </span>

                <span className="text-slate-400">Effekt. Resistenz</span>
                <span className="text-right font-medium tabular-nums text-slate-200">
                  {Math.round(buildPreview.effectiveResistance)} %
                </span>

                <span className="text-slate-400">Lieferzeit</span>
                <span className="text-right font-medium tabular-nums text-slate-200">
                  {NUM_DEC1.format(buildPreview.deliveryDays)} Tage
                </span>

                <span className="text-slate-400">Verderb</span>
                <span
                  className={`text-right font-semibold tabular-nums ${
                    buildPreview.spoilagePct >= 20
                      ? 'text-rose-400'
                      : buildPreview.spoilagePct >= 8
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {NUM_DEC1.format(buildPreview.spoilagePct)} %
                </span>

                <span className="text-slate-400">Progn. Tagesgewinn</span>
                <span
                  className={`text-right font-bold tabular-nums ${
                    buildPreview.estimatedDailyProfitEur >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatSignedEur(buildPreview.estimatedDailyProfitEur)}/Tag
                </span>
              </div>

              {buildPreview.warnings.length > 0 && (
                <div className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-950/35 p-2">
                  {buildPreview.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-1.5 text-[11px] text-amber-200/95">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={!buildPreview.canAfford}
                onClick={() => onBuildFacility(region.id, buildPreview.tier.key)}
                className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-extrabold transition ${
                  buildPreview.canAfford
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-[0_0_18px_rgba(245,158,11,0.3)] hover:from-amber-400 hover:to-orange-400 cursor-pointer active:scale-[0.99]'
                    : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                }`}
              >
                <Building2 className="h-4 w-4" />
                <span>
                  {buildPreview.canAfford ? 'Filiale bauen' : 'Nicht genug Kapital'}
                </span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

interface EmptyInspectorProps {
  state: GameState;
  isHqSelection: boolean;
  milestones: RegionData[];
  crises: RegionData[];
  warnings: RegionData[];
  onSelectRegion: (regionId: string) => void;
}

const EmptyInspector: React.FC<EmptyInspectorProps> = ({
  state,
  isHqSelection,
  milestones,
  crises,
  warnings,
  onSelectRegion,
}) => {
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="border-b border-slate-800 pb-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">
          Regions-Inspektor
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          {isHqSelection
            ? 'Wähle eine Region auf der Karte, um ihre Startbedingungen zu vergleichen.'
            : 'Klicke eine der 28 Regionen auf der Karte an, um Details, Logistik und Bauoptionen zu sehen.'}
        </p>
      </div>

      {!isHqSelection && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <StatTile
              icon={<MapPin className="h-3.5 w-3.5 text-amber-400" />}
              label="Aktive Regionen"
              value={`${state.finance.activeRegions} / ${REGIONS.length}`}
            />
            <StatTile
              icon={<Building2 className="h-3.5 w-3.5 text-cyan-400" />}
              label="Filialen gesamt"
              value={NUM_INT.format(state.finance.totalFacilities)}
            />
          </div>

          {milestones.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                <Trophy className="h-3.5 w-3.5" />
                <span>Meilensteine ({milestones.length})</span>
              </div>
              {milestones.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectRegion(r.id)}
                  className="flex w-full items-center justify-between rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-left text-xs text-emerald-200 hover:bg-emerald-500/20 transition cursor-pointer"
                >
                  <span className="truncate font-semibold">{r.name}</span>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                </button>
              ))}
            </div>
          )}

          {crises.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-400">
                <Lock className="h-3.5 w-3.5" />
                <span>Blockaden & Krisen ({crises.length})</span>
              </div>
              {crises.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectRegion(r.id)}
                  className="flex w-full items-center justify-between rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-left text-xs text-rose-200 hover:bg-rose-500/20 transition cursor-pointer"
                >
                  <span className="truncate font-semibold">{r.name}</span>
                  <span className="text-[10px] text-rose-300">
                    {state.regions[r.id]?.isBlocked ? 'Blockiert' : 'Krise'}
                  </span>
                </button>
              ))}
            </div>
          )}

          {warnings.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Warnungen ({warnings.length})</span>
              </div>
              {warnings.slice(0, 6).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectRegion(r.id)}
                  className="flex w-full items-center justify-between rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-left text-xs text-amber-200 hover:bg-amber-500/20 transition cursor-pointer"
                >
                  <span className="truncate font-medium">{r.name}</span>
                  <span className="text-[10px] tabular-nums text-amber-300">
                    {NUM_DEC1.format((state.regions[r.id]?.spoilageRate ?? 0) * 100)} % Verd.
                  </span>
                </button>
              ))}
            </div>
          )}

          {milestones.length === 0 && crises.length === 0 && warnings.length === 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-emerald-400/80" />
              <p className="text-xs font-medium text-slate-300">Alle Regionen stabil</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Keine offenen Blockaden oder Verderb-Warnungen.
              </p>
            </div>
          )}
        </>
      )}

      {isHqSelection && (
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
            Empfohlene Startregionen
          </div>
          {['reg_de', 'reg_in', 'reg_east_eu', 'reg_sea'].map((id) => {
            const r = REGION_MAP[id];
            if (!r) return null;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectRegion(id)}
                className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-900/75 px-3 py-2.5 text-left hover:border-amber-400/50 hover:bg-slate-800/80 transition cursor-pointer"
              >
                <div>
                  <div className="text-xs font-bold text-slate-100">{r.name}</div>
                  <div className="text-[10px] text-slate-400">
                    {CLIMATE_META[r.climate].label} · {NUM_INT.format(r.populationM)} Mio. · Resist.{' '}
                    {r.fastFoodResistance}%
                  </div>
                </div>
                <Crown className="h-3.5 w-3.5 text-amber-400/70" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface StatTileProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  accent?: string;
  compact?: boolean;
}

const StatTile: React.FC<StatTileProps> = ({ icon, label, value, accent, compact }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-2.5 py-2">
    <div className="flex items-center gap-1.5 text-[10px] font-medium text-slate-400">
      {icon}
      <span className="truncate">{label}</span>
    </div>
    {accent ? (
      <span
        className={`mt-1 inline-block rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${accent}`}
      >
        {value}
      </span>
    ) : (
      <div
        className={`mt-1 font-bold text-slate-100 tabular-nums ${
          compact ? 'text-[11px] leading-tight' : 'text-xs'
        }`}
      >
        {value}
      </div>
    )}
  </div>
);

export default WorldMap;
