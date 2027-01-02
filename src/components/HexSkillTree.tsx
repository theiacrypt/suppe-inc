import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Anchor,
  ArrowRight,
  Award,
  Bike,
  Brain,
  Bug,
  Building2,
  Check,
  Clapperboard,
  Coffee,
  Coins,
  Compass,
  Cpu,
  Crosshair,
  Crown,
  Droplets,
  Euro,
  Eye,
  Factory,
  Flame,
  FlaskConical,
  Gavel,
  GitMerge,
  Globe,
  Handshake,
  Heart,
  KeyRound,
  Landmark,
  Leaf,
  Lock,
  Megaphone,
  Mic,
  Minus,
  Moon,
  Newspaper,
  Orbit,
  Package,
  Pill,
  Plane,
  Plus,
  QrCode,
  Radar,
  Radio,
  Rat,
  Recycle,
  Rocket,
  Satellite,
  Scale,
  Search,
  Shield,
  ShieldCheck,
  Ship,
  Skull,
  Smartphone,
  Snowflake,
  Soup,
  Sparkles,
  Sprout,
  Star,
  Store,
  Sun,
  Target,
  TrainFront,
  TrendingUp,
  Truck,
  Tv,
  Users,
  Utensils,
  Warehouse,
  Wheat,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { ALL_NODES, NODE_MAP, NODE_PATH_MAP, POOL_DEF_MAP, SYNERGY_MAP, UPGRADE_PATHS } from '../data';
import {
  FACILITY_MODULES,
  FACILITY_SPECIALIZATIONS,
} from '../data/facilityUpgrades';
import {
  checkNodePurchase,
  isNodeVisibleInFog,
} from '../engine/gearEngine';
import {
  getConnectedInteractionNodeIds,
  getSynergiesForNode,
} from '../engine/synergyEngine';
import { soundEngine } from '../engine/sound';
import { DraggableBottomSheet } from './DraggableBottomSheet';
import type {
  DomainId,
  GameSettings,
  GameState,
  PathRevealItem,
  SkillNodeData,
  StoryModalItem,
  TileKind,
} from '../types/game';

interface NodeFacilityUnlockInfo {
  specs: string[];
  modules: string[];
}

const NODE_FACILITY_UNLOCK_MAP: Record<string, NodeFacilityUnlockInfo> = (() => {
  const map: Record<string, NodeFacilityUnlockInfo> = {};
  for (const spec of FACILITY_SPECIALIZATIONS) {
    for (const nodeId of spec.unlockNodeIds ?? []) {
      if (!map[nodeId]) map[nodeId] = { specs: [], modules: [] };
      map[nodeId].specs.push(spec.shortLabel);
    }
  }
  for (const mod of FACILITY_MODULES) {
    for (const nodeId of mod.unlockNodeIds ?? []) {
      if (!map[nodeId]) map[nodeId] = { specs: [], modules: [] };
      map[nodeId].modules.push(mod.shortLabel);
    }
  }
  return map;
})();

export interface HexSkillTreeProps {
  state: GameState;
  focusNodeId?: string | null;
  onFocusConsumed?: () => void;
  onBuyNode: (nodeId: string) => void;
  activeReveal?: PathRevealItem | null;
  revealReservedBottomPx?: number;
  revealReturnToken?: number;
  activeSynergy?: StoryModalItem | null;
  synergyReservedBottomPx?: number;
  animSpeed?: GameSettings['animSpeed'];
  onRevealReturnDone?: () => void;
  keyboardEnabled?: boolean;
}

/** Local extension so v3/v4/v5 tree fields typecheck cleanly */
type V3SkillNode = SkillNodeData & {
  unlockAnyOf?: string[];
  tileKind?: TileKind;
  flavorText?: string;
  clusterId?: string;
};

interface CameraState {
  tx: number;
  ty: number;
  scale: number;
}

const HEX_SIZE = 42;
const HEX_SPACING = 1.28;
const SQRT3 = Math.sqrt(3);
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4.0;
const LABEL_ZOOM_THRESHOLD = 1.35;

const ANIM_SPEED_CAMERA_MULT: Record<GameSettings['animSpeed'], number> = {
  slow: 1.35,
  normal: 1.0,
  fast: 0.65,
};

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getNodePalette(nodeId: string): {
  color: string;
  border: string;
  bg: string;
  text: string;
} {
  const path = NODE_PATH_MAP[nodeId];
  if (path) {
    return {
      color: path.color,
      border: path.border,
      bg: path.bg,
      text: path.text,
    };
  }
  return {
    color: '#f59e0b',
    border: '#fbbf24',
    bg: 'rgba(245, 158, 11, 0.16)',
    text: '#fde68a',
  };
}

const HEX_POINTS = Array.from({ length: 6 }, (_, i) => {
  const angle = (Math.PI / 180) * (60 * i - 30);
  return `${(HEX_SIZE * Math.cos(angle)).toFixed(2)},${(HEX_SIZE * Math.sin(angle)).toFixed(2)}`;
}).join(' ');

const HEX_POINTS_INNER = Array.from({ length: 6 }, (_, i) => {
  const angle = (Math.PI / 180) * (60 * i - 30);
  const r = HEX_SIZE - 4.5;
  return `${(r * Math.cos(angle)).toFixed(2)},${(r * Math.sin(angle)).toFixed(2)}`;
}).join(' ');

function axialToPixel(q: number, r: number): { x: number; y: number } {
  return {
    x: HEX_SIZE * HEX_SPACING * SQRT3 * (q + r / 2),
    y: HEX_SIZE * HEX_SPACING * 1.5 * r,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function shortenLabel(name: string): string[] {
  const clean = name.replace(/\s*\([^)]*\)\s*/g, '').trim();
  const words = clean.split(/\s+/);
  if (words.length <= 1) {
    return [clean.length > 14 ? clean.slice(0, 13) + '…' : clean];
  }
  const line1 = words[0];
  const rest = words.slice(1).join(' ');
  const t1 = line1.length > 13 ? line1.slice(0, 12) + '…' : line1;
  const t2 = rest.length > 14 ? rest.slice(0, 13) + '…' : rest;
  return [t1, t2];
}

type IconComp = React.ComponentType<React.SVGProps<SVGSVGElement> & { strokeWidth?: number }>;

const DOMAIN_ICONS: Record<DomainId, IconComp> = {
  gastro: Soup,
  industrie: Factory,
  militaer: Shield,
  mafia: Eye,
  biologie: Leaf,
  guru: Sparkles,
  raumfahrt: Rocket,
  pyro: Flame,
  explosiv: Zap,
  tiefsee: Anchor,
  tech: Cpu,
  medien: Clapperboard,
};

function getNodeIcon(node: SkillNodeData): IconComp {
  const key = `${node.id} ${node.name}`.toLowerCase();

  if (key.includes('ratte')) return Rat;
  if (key.includes('ameise') || key.includes('schwarm') || key.includes('maulwurf') || key.includes('insekt')) return Bug;
  if (key.includes('satellit') || key.includes('sat_')) return Satellite;
  if (key.includes('orbit') || key.includes('auslagerung') || key.includes('weltraum')) return Orbit;
  if (key.includes('raket') || key.includes('startplatz') || key.includes('mond')) return Rocket;
  if (key.includes('radar') || key.includes('funk')) return Radar;
  if (key.includes('flug') || key.includes('luft') || key.includes('ballon') || key.includes('drohne')) return Plane;
  if (key.includes('traeger') || key.includes('schiff') || key.includes('fracht')) return Ship;
  if (key.includes('hafen') || key.includes('see') || key.includes('anker')) return Anchor;
  if (key.includes('dreirad')) return Bike;
  if (key.includes('truck') || key.includes('lkw') || key.includes('kuehl') || key.includes('liefer')) return Truck;
  if (key.includes('bahn') || key.includes('zug') || key.includes('tunnel')) return TrainFront;
  if (key.includes('espresso') || key.includes('kaffee') || key.includes('tee')) return Coffee;
  if (key.includes('taurin') || key.includes('energie') || key.includes('strom') || key.includes('blitz')) return Zap;
  if (key.includes('gefrier') || key.includes('frost') || key.includes('eis') || key.includes('kalt')) return Snowflake;
  if (key.includes('ultra') || key.includes('flamm') || key.includes('roest') || key.includes('hitze') || key.includes('koch')) return Flame;
  if (key.includes('pilz') || key.includes('myzel') || key.includes('spross') || key.includes('keim')) return Sprout;
  if (key.includes('alge') || key.includes('kompost') || key.includes('kraeut') || key.includes('bio') || key.includes('blatt')) return Leaf;
  if (key.includes('weizen') || key.includes('getreide') || key.includes('nudel') || key.includes('kartoffel')) return Wheat;
  if (key.includes('tomate') || key.includes('gemuese') || key.includes('bruehe') || key.includes('suppe')) return Soup;
  if (key.includes('wasser') || key.includes('fluess') || key.includes('destill')) return Droplets;
  if (key.includes('pille') || key.includes('labor') || key.includes('konserv') || key.includes('msg')) return Pill;
  if (key.includes('recyc') || key.includes('kreislauf')) return Recycle;
  if (key.includes('staatsgeheim') || key.includes('bunker') || key.includes('geheim')) return KeyRound;
  if (key.includes('wehr') || key.includes('kaserne') || key.includes('feld') || key.includes('mil')) return Crosshair;
  if (key.includes('streik') || key.includes('pruefer') || key.includes('zoll') || key.includes('bestech')) return Gavel;
  if (key.includes('recht') || key.includes('gesetz') || key.includes('patent') || key.includes('anwalt')) return Scale;
  if (key.includes('hygiene') || key.includes('schutz') || key.includes('siegel')) return ShieldCheck;
  if (key.includes('religion') || key.includes('glauben') || key.includes('tempel') || key.includes('kult')) return Sun;
  if (key.includes('mondkraeut') || key.includes('traum') || key.includes('medit')) return Moon;
  if (key.includes('brain') || key.includes('psycho') || key.includes('hypno') || key.includes('resonanz')) return Brain;
  if (key.includes('zeitung') || key.includes('presse') || key.includes('mag') || key.includes('suop')) return Newspaper;
  if (key.includes('tv') || key.includes('fernseh') || key.includes('kino')) return Tv;
  if (key.includes('radio') || key.includes('podcast') || key.includes('werb')) return Radio;
  if (key.includes('blog') || key.includes('rede') || key.includes('botschaft')) return Mic;
  if (key.includes('app') || key.includes('social') || key.includes('viral')) return Smartphone;
  if (key.includes('qr') || key.includes('stempel') || key.includes('code')) return QrCode;
  if (key.includes('flyer') || key.includes('lokal') || key.includes('pr') || key.includes('marketing')) return Megaphone;
  if (key.includes('monopol') || key.includes('krone') || key.includes('imperium') || key.includes('flagship')) return Crown;
  if (key.includes('franchise') || key.includes('vertrag') || key.includes('kooperat')) return Handshake;
  if (key.includes('spende') || key.includes('kasse') || key.includes('steuer') || key.includes('wasch')) return Coins;
  if (key.includes('uni') || key.includes('messe') || key.includes('award') || key.includes('preis')) return Award;
  if (key.includes('lager') || key.includes('depot') || key.includes('hub') || key.includes('container')) return Warehouse;
  if (key.includes('fabrik') || key.includes('grosskueche') || key.includes('zentral') || key.includes('industrie')) return Factory;
  if (key.includes('stand') || key.includes('bistro') || key.includes('diner') || key.includes('drive')) return Store;
  if (key.includes('bank') || key.includes('amt') || key.includes('lobby')) return Landmark;
  if (key.includes('gruppe') || key.includes('gemeinschaft') || key.includes('team')) return Users;
  if (key.includes('herz') || key.includes('wohl') || key.includes('naehr')) return Heart;
  if (key.includes('duft') || key.includes('wind') || key.includes('aroma')) return Wind;
  if (key.includes('ziel') || key.includes('fokus')) return Target;
  if (key.includes('paket') || key.includes('dose') || key.includes('beutel')) return Package;
  if (key.includes('welt') || key.includes('global')) return Globe;
  if (key.includes('stern') || key.includes('luxus') || key.includes('vip')) return Star;
  if (key.includes('mafia') || key.includes('kartell') || key.includes('schatten')) return Skull;
  if (key.includes('gabel') || key.includes('restaurant') || key.includes('kantine')) return Utensils;
  if (key.includes('haus') || key.includes('turm') || key.includes('kuppel')) return Building2;
  if (key.includes('trend') || key.includes('wachs')) return TrendingUp;

  return DOMAIN_ICONS[node.domain] ?? Sparkles;
}

// Diegetic prose discipline: upgrades never display pre-chewed effect preview bullets.

export const HexSkillTree: React.FC<HexSkillTreeProps> = ({
  state,
  focusNodeId,
  onFocusConsumed,
  onBuyNode,
  activeReveal = null,
  revealReservedBottomPx = 0,
  revealReturnToken = 0,
  activeSynergy = null,
  synergyReservedBottomPx = 0,
  animSpeed = 'normal',
  onRevealReturnDone,
  keyboardEnabled = true,
}) => {
  const nodes = useMemo(() => ALL_NODES as V3SkillNode[], []);
  const isSpotlightLocked = Boolean(activeReveal || activeSynergy);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previousSelectedId, setPreviousSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'buyable' | 'owned'>('all');

  const [camera, setCamera] = useState<CameraState>({ tx: 0, ty: 0, scale: 0.72 });
  const cameraRef = useRef<CameraState>(camera);
  cameraRef.current = camera;

  const animRafRef = useRef<number | null>(null);
  const preRevealCameraRef = useRef<CameraState | null>(null);
  const preRevealSelectedRef = useRef<string | null>(null);
  const wasRevealingRef = useRef<boolean>(false);
  const lastReturnTokenRef = useRef<number>(revealReturnToken);
  const revealHighlightIds = useMemo(
    () => new Set<string>(activeReveal?.nodeIds ?? []),
    [activeReveal]
  );

  const [containerSize, setContainerSize] = useState<{ w: number; h: number }>({ w: 1000, h: 640 });
  const [svgViewportWorld, setSvgViewportWorld] = useState({ x: -600, y: -380, w: 1200, h: 760 });

  const svgWrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const minimapRef = useRef<SVGSVGElement | null>(null);
  const minimapDraggingRef = useRef(false);
  const didInitialFitRef = useRef<boolean>(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    mode: 'none' | 'pan' | 'pinch';
    startSvgX: number;
    startSvgY: number;
    startClientX: number;
    startClientY: number;
    origCamera: CameraState;
    startDist: number;
    startMidSvgX: number;
    startMidSvgY: number;
    moved: boolean;
  }>({
    mode: 'none',
    startSvgX: 0,
    startSvgY: 0,
    startClientX: 0,
    startClientY: 0,
    origCamera: { tx: 0, ty: 0, scale: 0.72 },
    startDist: 1,
    startMidSvgX: 0,
    startMidSvgY: 0,
    moved: false,
  });

  const cancelCameraAnimation = useCallback(() => {
    if (animRafRef.current !== null) {
      window.cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
  }, []);

  const animateCameraTo = useCallback(
    (target: CameraState, durationMs = 700, onDone?: () => void) => {
      cancelCameraAnimation();
      const mult = ANIM_SPEED_CAMERA_MULT[animSpeed] ?? 1.0;
      const effectiveMs = prefersReducedMotion() ? 0 : Math.round(durationMs * mult);
      if (effectiveMs <= 0) {
        setCamera(target);
        onDone?.();
        return;
      }

      const start = cameraRef.current;
      const startTime = performance.now();

      const step = (now: number) => {
        const elapsed = now - startTime;
        const t = clamp(elapsed / effectiveMs, 0, 1);
        const eased = easeInOutCubic(t);
        setCamera({
          tx: start.tx + (target.tx - start.tx) * eased,
          ty: start.ty + (target.ty - start.ty) * eased,
          scale: start.scale + (target.scale - start.scale) * eased,
        });
        if (t < 1) {
          animRafRef.current = window.requestAnimationFrame(step);
        } else {
          animRafRef.current = null;
          onDone?.();
        }
      };
      animRafRef.current = window.requestAnimationFrame(step);
    },
    [animSpeed, cancelCameraAnimation]
  );

  useEffect(() => () => cancelCameraAnimation(), [cancelCameraAnimation]);

  const ownedSet = useMemo(() => new Set(state.unlockedNodes), [state.unlockedNodes]);

  // Precompute axial coordinates for every node across the single canvas
  const nodePosMap = useMemo(() => {
    const map: Record<string, { x: number; y: number }> = {};
    for (const n of nodes) {
      map[n.id] = axialToPixel(n.q, n.r);
    }
    return map;
  }, [nodes]);

  // Anti-spoiler Fog of War: ONLY visible nodes exist in the rendered graph
  const visibleNodes = useMemo(
    () => nodes.filter((n) => isNodeVisibleInFog(state, n)),
    [nodes, state]
  );

  const visibleIdSet = useMemo(
    () => new Set(visibleNodes.map((n) => n.id)),
    [visibleNodes]
  );

  // Purchase checks only for visible nodes
  const nodeCheckMap = useMemo(() => {
    const map: Record<string, ReturnType<typeof checkNodePurchase>> = {};
    for (const n of visibleNodes) {
      map[n.id] = checkNodePurchase(state, n.id);
    }
    return map;
  }, [visibleNodes, state]);

  // Bounding box of visible islands for auto-fit & minimap
  const visibleBounds = useMemo(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of visibleNodes) {
      const p = nodePosMap[n.id];
      if (!p) continue;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    if (!Number.isFinite(minX)) {
      return { minX: -520, maxX: 520, minY: -360, maxY: 360, w: 1040, h: 720, cx: 0, cy: 0 };
    }
    const pad = HEX_SIZE * 2.6;
    minX -= pad;
    maxX += pad;
    minY -= pad;
    maxY += pad;
    return {
      minX,
      maxX,
      minY,
      maxY,
      w: Math.max(320, maxX - minX),
      h: Math.max(240, maxY - minY),
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    };
  }, [visibleNodes, nodePosMap]);

  // Soft nameless radial halos behind each visible multi-node path cluster (ZERO text!)
  const pathHalos = useMemo(() => {
    const list: Array<{ id: string; color: string; cx: number; cy: number; r: number }> = [];
    for (const path of UPGRADE_PATHS) {
      const pts: Array<{ x: number; y: number }> = [];
      for (const n of path.nodes) {
        if (!visibleIdSet.has(n.id)) continue;
        const p = nodePosMap[n.id];
        if (p) pts.push(p);
      }
      if (pts.length < 2) continue;
      let sumX = 0;
      let sumY = 0;
      for (const p of pts) {
        sumX += p.x;
        sumY += p.y;
      }
      const cx = sumX / pts.length;
      const cy = sumY / pts.length;
      let maxD = HEX_SIZE * 2.0;
      for (const p of pts) {
        const d = Math.hypot(p.x - cx, p.y - cy) + HEX_SIZE * 1.45;
        if (d > maxD) maxD = d;
      }
      list.push({ id: path.id, color: path.color, cx, cy, r: maxD });
    }
    return list;
  }, [visibleIdSet, nodePosMap]);

  // SVG viewBox centered at (0,0) matching actual container aspect ratio
  const viewBox = useMemo(() => {
    const w = Math.max(320, containerSize.w);
    const h = Math.max(240, containerSize.h);
    return { x: -w / 2, y: -h / 2, w, h };
  }, [containerSize]);

  const clientToSvg = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const out = pt.matrixTransform(ctm.inverse());
    return { x: out.x, y: out.y };
  }, []);

  const fitVisibleIslands = useCallback(
    (animate = false) => {
      const w = Math.max(320, containerSize.w);
      const h = Math.max(240, containerSize.h);
      const padFactor = w < 640 ? 0.86 : 0.8;
      const scaleX = (w * padFactor) / visibleBounds.w;
      const scaleY = (h * padFactor) / visibleBounds.h;
      const nextScale = clamp(Math.min(scaleX, scaleY), 0.35, 1.18);
      const target: CameraState = {
        scale: nextScale,
        tx: -visibleBounds.cx * nextScale,
        ty: -visibleBounds.cy * nextScale,
      };
      if (animate) {
        animateCameraTo(target, 520);
      } else {
        cancelCameraAnimation();
        setCamera(target);
      }
    },
    [containerSize.w, containerSize.h, visibleBounds, animateCameraTo, cancelCameraAnimation]
  );

  // Measure canvas container via ResizeObserver
  useEffect(() => {
    const el = svgWrapRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerSize({ w: rect.width, h: rect.height });
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Track visible world viewport for minimap rectangle
  const updateViewportRect = useCallback(() => {
    const cam = cameraRef.current;
    const x = (viewBox.x - cam.tx) / cam.scale;
    const y = (viewBox.y - cam.ty) / cam.scale;
    const w = viewBox.w / cam.scale;
    const h = viewBox.h / cam.scale;
    setSvgViewportWorld({ x, y, w, h });
  }, [viewBox]);

  useEffect(() => {
    updateViewportRect();
  }, [camera, updateViewportRect]);

  // Initial auto-fit once when container settles (never fights PathRevealSpotlight!)
  useEffect(() => {
    if (containerSize.w <= 0 || containerSize.h <= 0) return;

    if (focusNodeId && nodes.some((n) => n.id === focusNodeId)) {
      const pos = nodePosMap[focusNodeId];
      if (visibleIdSet.has(focusNodeId)) {
        setSelectedId(focusNodeId);
      }
      if (pos) {
        const nextScale = clamp(Math.max(cameraRef.current.scale, 1.05), MIN_ZOOM, MAX_ZOOM);
        animateCameraTo(
          {
            scale: nextScale,
            tx: -pos.x * nextScale,
            ty: -pos.y * nextScale,
          },
          520
        );
      }
      didInitialFitRef.current = true;
      onFocusConsumed?.();
      return;
    }

    if (!didInitialFitRef.current) {
      if (!activeReveal && !activeSynergy) {
        fitVisibleIslands(false);
      }
      didInitialFitRef.current = true;
    }
  }, [
    focusNodeId,
    nodes,
    nodePosMap,
    visibleIdSet,
    containerSize.w,
    containerSize.h,
    fitVisibleIslands,
    animateCameraTo,
    onFocusConsumed,
    activeReveal,
    activeSynergy,
  ]);

  // Frame newly unlocked path centered in the FREE UPPER AREA above the PathRevealSpotlight card
  useEffect(() => {
    if (activeReveal) {
      if (!wasRevealingRef.current) {
        wasRevealingRef.current = true;
        preRevealCameraRef.current = cameraRef.current;
        preRevealSelectedRef.current = selectedId;
        setSearchOpen(false);
      }

      const ids =
        activeReveal.nodeIds && activeReveal.nodeIds.length > 0
          ? activeReveal.nodeIds
          : [activeReveal.anchorNodeId];
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const id of ids) {
        const p = nodePosMap[id];
        if (!p) continue;
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      if (!Number.isFinite(minX)) {
        const anchor = nodePosMap[activeReveal.anchorNodeId];
        if (!anchor) return;
        minX = anchor.x;
        maxX = anchor.x;
        minY = anchor.y;
        maxY = anchor.y;
      }

      const pad = HEX_SIZE * 2.1;
      const boxW = Math.max(220, maxX - minX + pad * 2);
      const boxH = Math.max(180, maxY - minY + pad * 2);
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;

      const w = Math.max(320, containerSize.w);
      const h = Math.max(240, containerSize.h);
      const reserved = revealReservedBottomPx > 0 ? revealReservedBottomPx : Math.min(260, h * 0.4);
      const freeTop = 18;
      const freeH = Math.max(160, h - reserved - freeTop - 16);
      const freeW = Math.max(240, Math.min(w * 0.82, 740));

      const scaleX = freeW / boxW;
      const scaleY = freeH / boxH;
      const targetScale = clamp(Math.min(scaleX, scaleY), 0.72, 1.38);

      // Center of free upper viewport in SVG coordinates (viewBox origin is -w/2, -h/2)
      const freeCenterYFromTop = freeTop + freeH / 2;
      const offsetY = freeCenterYFromTop - h / 2;

      animateCameraTo(
        {
          scale: targetScale,
          tx: -cx * targetScale,
          ty: offsetY - cy * targetScale,
        },
        700
      );
    } else if (wasRevealingRef.current) {
      wasRevealingRef.current = false;
      // On OK we deliberately stay at the EXACT current camera position (no snap/refit!).
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeReveal?.id, revealReservedBottomPx, containerSize.w, containerSize.h, nodePosMap, animateCameraTo]);

  // Smooth return animation ONLY when user clicks "Zurück" (App increments revealReturnToken)
  useEffect(() => {
    if (revealReturnToken === lastReturnTokenRef.current) return;
    lastReturnTokenRef.current = revealReturnToken;
    const savedCam = preRevealCameraRef.current;
    const savedSel = preRevealSelectedRef.current;
    preRevealCameraRef.current = null;
    preRevealSelectedRef.current = null;
    if (savedSel !== undefined) {
      setSelectedId(savedSel);
    }
    if (savedCam) {
      animateCameraTo(savedCam, 620, () => {
        onRevealReturnDone?.();
      });
    } else {
      onRevealReturnDone?.();
    }
  }, [revealReturnToken, animateCameraTo, onRevealReturnDone]);

  // Focus search input when opening popover
  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [searchOpen]);

  // Native non-passive wheel listener for isolated cursor-centered zoom
  useEffect(() => {
    const el = svgWrapRef.current;
    if (!el) return;
    const onNativeWheel = (e: WheelEvent) => {
      if (isSpotlightLocked) return;
      e.preventDefault();
      e.stopPropagation();
      cancelCameraAnimation();

      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 16;
      else if (e.deltaMode === 2) dy *= 400;

      const sensitivity = e.ctrlKey || e.metaKey ? 0.009 : 0.0018;
      const factor = clamp(Math.exp(-dy * sensitivity), 0.72, 1.38);
      const anchor = clientToSvg(e.clientX, e.clientY);

      setCamera((prev) => {
        const nextScale = clamp(prev.scale * factor, MIN_ZOOM, MAX_ZOOM);
        if (Math.abs(nextScale - prev.scale) < 0.0001) return prev;
        const worldX = (anchor.x - prev.tx) / prev.scale;
        const worldY = (anchor.y - prev.ty) / prev.scale;
        return {
          scale: nextScale,
          tx: anchor.x - worldX * nextScale,
          ty: anchor.y - worldY * nextScale,
        };
      });
    };

    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [clientToSvg, isSpotlightLocked, cancelCameraAnimation]);

  // Edges ONLY between visible nodes (solid intra-path prereqs)
  const edges = useMemo(() => {
    const list: Array<{
      id: string;
      from: { x: number; y: number };
      to: { x: number; y: number };
      color: string;
      kind: 'prereq' | 'anyOf';
      state: 'owned' | 'available' | 'locked';
    }> = [];

    for (const target of visibleNodes) {
      const toPos = nodePosMap[target.id];
      if (!toPos) continue;
      const targetOwned = ownedSet.has(target.id);
      const pal = getNodePalette(target.id);

      for (const pid of target.prereq ?? []) {
        if (!visibleIdSet.has(pid)) continue;
        const fromPos = nodePosMap[pid];
        if (!fromPos) continue;
        const pOwned = ownedSet.has(pid);
        list.push({
          id: `p:${pid}->${target.id}`,
          from: fromPos,
          to: toPos,
          color: pal.color,
          kind: 'prereq',
          state: targetOwned && pOwned ? 'owned' : pOwned ? 'available' : 'locked',
        });
      }

      for (const aid of target.unlockAnyOf ?? []) {
        if (!visibleIdSet.has(aid)) continue;
        const fromPos = nodePosMap[aid];
        if (!fromPos) continue;
        const aOwned = ownedSet.has(aid);
        list.push({
          id: `a:${aid}->${target.id}`,
          from: fromPos,
          to: toPos,
          color: pal.color,
          kind: 'anyOf',
          state: targetOwned && aOwned ? 'owned' : aOwned ? 'available' : 'locked',
        });
      }
    }
    return list;
  }, [visibleNodes, visibleIdSet, nodePosMap, ownedSet]);

  const query = searchQuery.trim().toLowerCase();
  const hasActiveFilter = statusFilter !== 'all' || query.length > 0;

  const matchesFilter = useCallback(
    (node: V3SkillNode) => {
      if (statusFilter === 'owned' && !ownedSet.has(node.id)) return false;
      if (statusFilter === 'buyable' && (ownedSet.has(node.id) || !nodeCheckMap[node.id]?.canBuy)) {
        return false;
      }
      if (!query) return true;
      return (
        node.name.toLowerCase().includes(query) ||
        node.desc.toLowerCase().includes(query)
      );
    },
    [statusFilter, ownedSet, nodeCheckMap, query]
  );

  const selectedNode = useMemo(
    () => (selectedId ? visibleNodes.find((n) => n.id === selectedId) ?? null : null),
    [visibleNodes, selectedId]
  );

  const selectedCheck = selectedNode ? nodeCheckMap[selectedNode.id] : null;
  const selectedOwned = selectedNode ? ownedSet.has(selectedNode.id) : false;

  const selectedSynergyEntries = useMemo(() => {
    if (!selectedNode) return [];
    return getSynergiesForNode(selectedNode.id, state.unlockedNodes).filter((s) => s.active);
  }, [selectedNode, state.unlockedNodes]);

  const selectedPositiveSynergies = useMemo(
    () => selectedSynergyEntries.filter((e) => e.synergy.kind !== 'friction'),
    [selectedSynergyEntries]
  );

  const selectedFrictions = useMemo(
    () => selectedSynergyEntries.filter((e) => e.synergy.kind === 'friction'),
    [selectedSynergyEntries]
  );

  const activeInteractionNodeId = hoveredId ?? selectedId;

  // All visible/owned Symbiose & Absurde Reibung partners (single canvas — both sameTab & crossTab!)
  const interactionPartnerMap = useMemo(() => {
    const map = new Map<string, 'synergy' | 'friction'>();
    if (!activeInteractionNodeId) return map;
    const summary = getConnectedInteractionNodeIds(activeInteractionNodeId, state.unlockedNodes);
    const entries = getSynergiesForNode(activeInteractionNodeId, state.unlockedNodes);
    const allPartnerIds = new Set<string>([
      ...summary.sameTabPartnerIds,
      ...summary.crossTabPartners.map((cp) => cp.nodeId),
    ]);
    for (const pid of allPartnerIds) {
      if (!visibleIdSet.has(pid) && !ownedSet.has(pid)) continue;
      const isFriction = entries.some(
        (e) => e.synergy.kind === 'friction' && e.synergy.requiredNodes.includes(pid)
      );
      const hasSynergy = entries.some(
        (e) => e.synergy.kind !== 'friction' && e.synergy.requiredNodes.includes(pid)
      );
      map.set(pid, hasSynergy ? 'synergy' : isFriction ? 'friction' : 'synergy');
    }
    return map;
  }, [activeInteractionNodeId, state.unlockedNodes, visibleIdSet, ownedSet]);

  // Curved quadratic Bézier Symbiose-Fäden drawn on hover/selection
  const interactionThreads = useMemo(() => {
    if (!activeInteractionNodeId || interactionPartnerMap.size === 0) return [];
    const from = nodePosMap[activeInteractionNodeId];
    if (!from) return [];
    const out: Array<{ id: string; d: string; kind: 'synergy' | 'friction' }> = [];
    for (const [pid, kind] of interactionPartnerMap.entries()) {
      const to = nodePosMap[pid];
      if (!to) continue;
      const mx = (from.x + to.x) / 2;
      const my = (from.y + to.y) / 2;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const curveOffset = clamp(len * 0.14, 18, 90);
      const cx = mx - (dy / len) * curveOffset;
      const cy = my + (dx / len) * curveOffset;
      out.push({
        id: `thread:${activeInteractionNodeId}->${pid}`,
        d: `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`,
        kind,
      });
    }
    return out;
  }, [activeInteractionNodeId, interactionPartnerMap, nodePosMap]);

  const selectedPartners = useMemo(() => {
    if (!selectedNode) return [];
    const summary = getConnectedInteractionNodeIds(selectedNode.id, state.unlockedNodes);
    const entries = getSynergiesForNode(selectedNode.id, state.unlockedNodes);
    const allPartnerIds = Array.from(
      new Set<string>([
        ...summary.sameTabPartnerIds,
        ...summary.crossTabPartners.map((cp) => cp.nodeId),
      ])
    );
    return allPartnerIds
      .filter((pid) => visibleIdSet.has(pid) || ownedSet.has(pid))
      .map((pid) => {
        const target = NODE_MAP[pid];
        if (!target) return null;
        const isFriction =
          entries.some((e) => e.synergy.kind === 'friction' && e.synergy.requiredNodes.includes(pid)) &&
          !entries.some((e) => e.synergy.kind !== 'friction' && e.synergy.requiredNodes.includes(pid));
        const isActive = entries.some(
          (e) => e.active && e.synergy.requiredNodes.includes(pid)
        );
        return { node: target, isFriction, isActive };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [selectedNode, state.unlockedNodes, visibleIdSet, ownedSet]);

  const jumpToPartnerNode = useCallback(
    (targetId: string) => {
      const p = nodePosMap[targetId];
      if (!p) return;
      if (selectedId && selectedId !== targetId) {
        setPreviousSelectedId(selectedId);
      }
      setSelectedId(targetId);
      const nextScale = clamp(Math.max(cameraRef.current.scale, 0.95), MIN_ZOOM, MAX_ZOOM);
      animateCameraTo(
        {
          scale: nextScale,
          tx: -p.x * nextScale,
          ty: -p.y * nextScale,
        },
        460
      );
    },
    [nodePosMap, selectedId, animateCameraTo]
  );

  // Keyboard shortcut: Enter buys selected node if affordable; Escape closes detail/popover first
  useEffect(() => {
    if (!keyboardEnabled || isSpotlightLocked) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (searchOpen) {
          e.preventDefault();
          e.stopPropagation();
          setSearchOpen(false);
        } else if (selectedId) {
          e.preventDefault();
          e.stopPropagation();
          setSelectedId(null);
          setPreviousSelectedId(null);
        }
        return;
      }
      if (e.key !== 'Enter') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      if (selectedNode && selectedCheck?.canBuy) {
        e.preventDefault();
        soundEngine.playBubble();
        onBuyNode(selectedNode.id);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [keyboardEnabled, isSpotlightLocked, selectedNode, selectedCheck, searchOpen, selectedId, onBuyNode]);

  // Pointer drag + 2-finger pinch zoom handlers
  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isSpotlightLocked) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    cancelCameraAnimation();
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pts = Array.from(pointersRef.current.values());
    if (pts.length === 1) {
      const svgPt = clientToSvg(e.clientX, e.clientY);
      gestureRef.current = {
        mode: 'pan',
        startSvgX: svgPt.x,
        startSvgY: svgPt.y,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origCamera: cameraRef.current,
        startDist: 1,
        startMidSvgX: 0,
        startMidSvgY: 0,
        moved: false,
      };
    } else if (pts.length >= 2) {
      const [p1, p2] = pts;
      const dist = Math.max(8, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midSvg = clientToSvg((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
      gestureRef.current = {
        mode: 'pinch',
        startSvgX: midSvg.x,
        startSvgY: midSvg.y,
        startClientX: (p1.x + p2.x) / 2,
        startClientY: (p1.y + p2.y) / 2,
        origCamera: cameraRef.current,
        startDist: dist,
        startMidSvgX: midSvg.x,
        startMidSvgY: midSvg.y,
        moved: true,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const g = gestureRef.current;
    const pts = Array.from(pointersRef.current.values());

    if (g.mode === 'pinch' && pts.length >= 2) {
      const [p1, p2] = pts;
      const curDist = Math.max(8, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const curMidSvg = clientToSvg((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
      const nextScale = clamp(g.origCamera.scale * (curDist / g.startDist), MIN_ZOOM, MAX_ZOOM);
      const worldX = (g.startMidSvgX - g.origCamera.tx) / g.origCamera.scale;
      const worldY = (g.startMidSvgY - g.origCamera.ty) / g.origCamera.scale;
      setCamera({
        scale: nextScale,
        tx: curMidSvg.x - worldX * nextScale,
        ty: curMidSvg.y - worldY * nextScale,
      });
      return;
    }

    if (g.mode === 'pan' && pts.length === 1) {
      if (!g.moved && Math.hypot(e.clientX - g.startClientX, e.clientY - g.startClientY) > 5) {
        g.moved = true;
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      }
      const curSvg = clientToSvg(e.clientX, e.clientY);
      setCamera({
        scale: g.origCamera.scale,
        tx: g.origCamera.tx + (curSvg.x - g.startSvgX),
        ty: g.origCamera.ty + (curSvg.y - g.startSvgY),
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const remaining = Array.from(pointersRef.current.values());
    if (remaining.length === 0) {
      gestureRef.current.mode = 'none';
    } else if (remaining.length === 1) {
      const p = remaining[0];
      const svgPt = clientToSvg(p.x, p.y);
      gestureRef.current = {
        mode: 'pan',
        startSvgX: svgPt.x,
        startSvgY: svgPt.y,
        startClientX: p.x,
        startClientY: p.y,
        origCamera: cameraRef.current,
        startDist: 1,
        startMidSvgX: 0,
        startMidSvgY: 0,
        moved: true,
      };
    }
  };

  const zoomAtCenter = (factor: number) => {
    cancelCameraAnimation();
    setCamera((prev) => {
      const nextScale = clamp(prev.scale * factor, MIN_ZOOM, MAX_ZOOM);
      const worldX = -prev.tx / prev.scale;
      const worldY = -prev.ty / prev.scale;
      return {
        scale: nextScale,
        tx: -worldX * nextScale,
        ty: -worldY * nextScale,
      };
    });
  };

  const jumpToMinimapClient = useCallback(
    (clientX: number, clientY: number) => {
      const mm = minimapRef.current;
      if (!mm) return;
      cancelCameraAnimation();
      const rect = mm.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = clamp((clientX - rect.left) / rect.width, 0, 1);
      const ny = clamp((clientY - rect.top) / rect.height, 0, 1);
      const worldX = visibleBounds.minX + nx * visibleBounds.w;
      const worldY = visibleBounds.minY + ny * visibleBounds.h;
      setCamera((prev) => ({
        scale: prev.scale,
        tx: -worldX * prev.scale,
        ty: -worldY * prev.scale,
      }));
    },
    [visibleBounds, cancelCameraAnimation]
  );

  const showLabels = camera.scale >= LABEL_ZOOM_THRESHOLD;
  const ownedCount = visibleNodes.filter((n) => ownedSet.has(n.id)).length;
  const buyableCount = visibleNodes.filter((n) => !ownedSet.has(n.id) && nodeCheckMap[n.id]?.canBuy).length;

  // Isolated Synergy Spotlight layout (2 or 3+ involved nodes centered in free viewport above bottom sheet)
  const synergySpotlight = useMemo(() => {
    if (!activeSynergy || !activeSynergy.synergyId) return null;
    const def = SYNERGY_MAP[activeSynergy.synergyId];
    if (!def) return null;

    const involvedNodes = def.requiredNodes
      .map((id) => NODE_MAP[id] as V3SkillNode | undefined)
      .filter((n): n is V3SkillNode => Boolean(n));

    if (involvedNodes.length === 0) return null;

    const isFriction = def.kind === 'friction';
    const rawPts = involvedNodes.map((n) => nodePosMap[n.id] ?? { x: 0, y: 0 });
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of rawPts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const rawCx = (minX + maxX) / 2;
    const rawCy = (minY + maxY) / 2;
    const rawSpan = Math.hypot(maxX - minX, maxY - minY);

    let layoutPositions: Array<{ node: V3SkillNode; x: number; y: number }>;
    if (involvedNodes.length === 1) {
      layoutPositions = [{ node: involvedNodes[0], x: 0, y: 0 }];
    } else if (involvedNodes.length === 2) {
      // Bring far-apart or overlapping nodes comfortably close so both + connecting line are crisp on mobile
      if (rawSpan > 240 || rawSpan < 130) {
        layoutPositions = [
          { node: involvedNodes[0], x: -102, y: 0 },
          { node: involvedNodes[1], x: 102, y: 0 },
        ];
      } else {
        layoutPositions = involvedNodes.map((n, i) => ({
          node: n,
          x: rawPts[i].x - rawCx,
          y: rawPts[i].y - rawCy,
        }));
      }
    } else {
      // 3+ nodes: use balanced polygon when real tree positions are too wide or cramped
      if (rawSpan > 280 || rawSpan < 150) {
        const radius = involvedNodes.length === 3 ? 102 : 114;
        layoutPositions = involvedNodes.map((n, i) => {
          const angle = -Math.PI / 2 + (i * 2 * Math.PI) / involvedNodes.length;
          return {
            node: n,
            x: Math.cos(angle) * radius,
            y: Math.sin(angle) * radius,
          };
        });
      } else {
        layoutPositions = involvedNodes.map((n, i) => ({
          node: n,
          x: rawPts[i].x - rawCx,
          y: rawPts[i].y - rawCy,
        }));
      }
    }

    // Bounding box of placed spotlight nodes (including labels below)
    let bxMin = Infinity;
    let bxMax = -Infinity;
    let byMin = Infinity;
    let byMax = -Infinity;
    for (const item of layoutPositions) {
      if (item.x < bxMin) bxMin = item.x;
      if (item.x > bxMax) bxMax = item.x;
      if (item.y < byMin) byMin = item.y;
      if (item.y > byMax) byMax = item.y;
    }

    const padX = HEX_SIZE * 2.1;
    const padTop = HEX_SIZE * 1.5;
    const padBottom = HEX_SIZE * 2.35; // leave room for crisp 2-line node labels
    const boxW = Math.max(220, bxMax - bxMin + padX * 2);
    const boxH = Math.max(150, byMax - byMin + padTop + padBottom);
    const boxCx = (bxMin + bxMax) / 2;
    const boxCy = (byMin - padTop + byMax + padBottom) / 2;

    const w = Math.max(300, containerSize.w);
    const h = Math.max(240, containerSize.h);
    const reserved = synergyReservedBottomPx > 0 ? synergyReservedBottomPx : Math.round(h * 0.38);
    const freeTop = 16;
    const freeH = Math.max(140, h - reserved - freeTop - 12);
    const freeW = Math.max(240, w - 28);

    const scale = clamp(Math.min(freeW / boxW, freeH / boxH), 0.62, 1.32);
    const freeCenterYFromTop = freeTop + freeH / 2;
    const offsetY = freeCenterYFromTop - h / 2;

    // Connect all involved nodes cleanly (pair = single line, triple = triangle)
    const connections: Array<{ id: string; x1: number; y1: number; x2: number; y2: number }> = [];
    for (let i = 0; i < layoutPositions.length; i++) {
      for (let j = i + 1; j < layoutPositions.length; j++) {
        connections.push({
          id: `${layoutPositions[i].node.id}--${layoutPositions[j].node.id}`,
          x1: layoutPositions[i].x,
          y1: layoutPositions[i].y,
          x2: layoutPositions[j].x,
          y2: layoutPositions[j].y,
        });
      }
    }

    return {
      isFriction,
      nodes: layoutPositions,
      connections,
      camera: {
        scale,
        tx: -boxCx * scale,
        ty: offsetY - boxCy * scale,
      },
    };
  }, [activeSynergy, nodePosMap, containerSize.w, containerSize.h, synergyReservedBottomPx]);

  // Render Editorial Upgrade Detail Sheet (starts directly with icon + title, NO "Nach ..." or category label)
  const renderDetailBody = () => {
    if (!selectedNode || !selectedCheck) return null;
    const NodeIcon = getNodeIcon(selectedNode);

    const missingPrereqs = selectedCheck.missingPrereqs ?? [];
    const missingAnyOf = selectedCheck.missingUnlockAnyOf ?? [];
    const effCost = selectedCheck.effectiveCost ?? selectedNode.cost;

    const poolId = selectedCheck.poolPaymentPoolId ?? null;
    const poolAvailable = selectedCheck.poolPaymentAvailable ?? 0;
    const poolLabel = poolId ? POOL_DEF_MAP[poolId]?.label ?? poolId : null;
    const totalAvailableEur = state.eur + poolAvailable;

    return (
      <>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-[var(--text-primary)]">
          {/* Clean header starting directly with the upgrade title */}
          <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-start gap-2.5">
                <NodeIcon className="mt-0.5 h-5 w-5 shrink-0 text-[var(--text-secondary)]" />
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-bold leading-snug text-[var(--text-primary)]">
                    {selectedNode.name}
                  </h2>
                  {selectedOwned && (
                    <div className="mt-1 font-mono text-[11px] font-semibold tracking-wide text-[var(--status-success)]">
                      Freigeschaltet
                    </div>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setPreviousSelectedId(null);
              }}
              className="shrink-0 p-1 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-recessed)] hover:text-[var(--text-primary)]"
              aria-label="Details schließen"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {previousSelectedId && NODE_MAP[previousSelectedId] && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                const backId = previousSelectedId;
                setPreviousSelectedId(null);
                jumpToPartnerNode(backId);
              }}
              className="inline-flex items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
            >
              <ArrowRight className="h-3 w-3 rotate-180" />
              Zurück zu {NODE_MAP[previousSelectedId].name}
            </button>
          )}

          {/* Pure Editorial Prose */}
          <div className="space-y-3">
            <p className="font-prose text-[15px] leading-[1.68] text-[var(--text-primary)]">
              {selectedNode.desc}
            </p>
            {selectedNode.flavorText && (
              <p className="border-t border-[var(--border-subtle)] pt-2.5 font-prose text-[14px] italic leading-relaxed text-[var(--text-secondary)]">
                „{selectedNode.flavorText}“
              </p>
            )}
          </div>

          {/* Unlocked Facility Specializations / Modules */}
          {NODE_FACILITY_UNLOCK_MAP[selectedNode.id] && (
            <div className="border-t border-[var(--border-subtle)] pt-3 text-xs">
              <div className="font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                Bau- &amp; Ausstattungsfreigabe
              </div>
              <div className="mt-1 font-prose text-[14px] text-[var(--text-primary)]">
                {[
                  ...NODE_FACILITY_UNLOCK_MAP[selectedNode.id].specs.map(
                    (label) => `Standortrolle ${label}`
                  ),
                  ...NODE_FACILITY_UNLOCK_MAP[selectedNode.id].modules.map(
                    (label) => `Ausbaumodul ${label}`
                  ),
                ].join(' · ')}
              </div>
            </div>
          )}

          {/* Active Symbiosen & Reibungen */}
          {(selectedPositiveSynergies.length > 0 || selectedFrictions.length > 0) && (
            <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
              {selectedPositiveSynergies.map((entry) => (
                <div key={entry.synergy.id} className="text-xs">
                  <div className="font-mono text-[11px] text-[var(--status-success)]">
                    Aktive Wechselwirkung · {entry.synergy.name}
                  </div>
                  {entry.synergy.comboName && (
                    <div className="mt-0.5 font-prose text-[13.5px] italic text-[var(--text-secondary)]">
                      Hausrezeptur: {entry.synergy.comboName}
                    </div>
                  )}
                </div>
              ))}
              {selectedFrictions.map((entry) => (
                <div key={entry.synergy.id} className="text-xs">
                  <div className="font-mono text-[11px] font-semibold text-[var(--status-danger)]">
                    Betriebliche Reibung · {entry.synergy.name}
                  </div>
                  <p className="mt-0.5 font-prose text-[13.5px] leading-snug text-[var(--text-primary)]">
                    {entry.synergy.desc}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Partner Cross-References */}
          {selectedPartners.length > 0 && (
            <div className="border-t border-[var(--border-subtle)] pt-3 text-xs">
              <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                Verknüpfte Upgrades
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {selectedPartners.map(({ node: target, isFriction, isActive }) => (
                  <button
                    key={target.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      jumpToPartnerNode(target.id);
                    }}
                    className={`inline-flex items-center gap-1 border bg-[var(--bg-surface-recessed)] px-2 py-1 text-xs font-medium transition ${
                      isFriction
                        ? 'border-[var(--status-danger)]/50 text-[var(--status-danger)] hover:border-[var(--status-danger)]'
                        : isActive
                        ? 'border-[var(--status-success)]/50 text-[var(--status-success)] hover:border-[var(--status-success)]'
                        : 'border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-brass)]'
                    }`}
                  >
                    <span className="max-w-[180px] truncate">{target.name}</span>
                    <ArrowRight className="h-3 w-3 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Missing Convergence Path (unlockAnyOf) */}
          {!selectedOwned && missingAnyOf.length > 0 && (
            <div className="border-t border-[var(--border-subtle)] pt-3 text-xs">
              <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                Benötigtes Upgrade (einer der Wege genügt)
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {missingAnyOf
                  .filter((id) => visibleIdSet.has(id) || ownedSet.has(id))
                  .map((id) => {
                    const target = NODE_MAP[id];
                    if (!target) return null;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          jumpToPartnerNode(id);
                        }}
                        className="inline-flex items-center gap-1 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2 py-1 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
                      >
                        {target.name}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Missing Prerequisites */}
          {!selectedOwned && missingPrereqs.length > 0 && (
            <div className="border-t border-[var(--border-subtle)] pt-3 text-xs">
              <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                {selectedNode.prereq.length > 1
                  ? 'Voraussetzungen (beide erforderlich)'
                  : 'Voraussetzungen'}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {missingPrereqs.map((pid) => {
                  const target = NODE_MAP[pid];
                  const canJump = visibleIdSet.has(pid) && Boolean(target);
                  return canJump && target ? (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        jumpToPartnerNode(pid);
                      }}
                      className="border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2 py-1 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
                    >
                      {target.name}
                    </button>
                  ) : (
                    <span
                      key={pid}
                      className="font-prose text-[13.5px] italic text-[var(--text-secondary)]"
                    >
                      Vorgelagerte Entwicklungsstufe erforderlich
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Soft Physics Advisory */}
          {!selectedOwned && selectedCheck.physicsWarnings.length > 0 && (
            <div className="border-t border-[var(--border-subtle)] pt-3 font-prose text-[13.5px] italic text-[var(--accent-brass)]">
              Laborhinweis: {selectedCheck.physicsWarnings[0]}
            </div>
          )}

          {/* Asymmetric Effective Cost Ledger */}
          {!selectedOwned && (
            <div className="border-t border-[var(--border-subtle)] pt-3">
              <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                Kosten
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-sm font-semibold tabular-nums">
                {effCost.eur > 0 && (
                  <span
                    className={
                      totalAvailableEur >= effCost.eur
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--status-danger)]'
                    }
                  >
                    {effCost.eur.toLocaleString('de-DE')} €
                  </span>
                )}
              </div>
              {poolLabel && poolAvailable > 0 && (
                <p className="mt-1 font-prose text-[13px] italic text-[var(--text-secondary)]">
                  Nebenkasse anrechenbar ({poolLabel}: bis zu{' '}
                  {Math.round(poolAvailable).toLocaleString('de-DE')} €).
                </p>
              )}
            </div>
          )}
        </div>

        {/* Sticky Primary Upgrade Action */}
        <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-5 py-3.5">
          {selectedOwned ? (
            <div className="flex w-full items-center justify-center gap-2 border border-[var(--status-success)]/50 py-2 font-mono text-xs font-semibold tracking-wide text-[var(--status-success)]">
              <Check className="h-4 w-4" />
              FREIGESCHALTET
            </div>
          ) : (
            <button
              type="button"
              disabled={!selectedCheck.canBuy}
              onClick={() => {
                soundEngine.playBubble();
                onBuyNode(selectedNode.id);
              }}
              className={`flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold transition ${
                selectedCheck.canBuy
                  ? 'cursor-pointer bg-[var(--accent-brass)] text-[var(--text-on-accent)] hover:bg-[var(--accent-brass-hover)] active:scale-[0.99]'
                  : 'cursor-not-allowed border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              {selectedCheck.canBuy ? (
                'Upgrade freischalten'
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  {missingPrereqs.length > 0 || missingAnyOf.length > 0
                    ? 'Voraussetzungen offen'
                    : 'Mittel unzureichend'}
                </>
              )}
            </button>
          )}
        </div>
      </>
    );
  };

  return (
    <div className="relative isolate z-0 flex h-full min-h-0 w-full overflow-hidden bg-transparent text-[var(--text-primary)]">
      <style>{`
        @keyframes hexFogReveal {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes hexRevealPulse {
          0%, 100% { opacity: 0.6; }
          50% { opacity: 1; }
        }
        @keyframes synergyLineDraw {
          from { opacity: 0; stroke-dashoffset: 24; }
          to { opacity: 0.92; stroke-dashoffset: 0; }
        }
        .hex-fog-node {
          animation: hexFogReveal 340ms ease-out both;
        }
        .hex-reveal-halo {
          animation: hexRevealPulse 1.6s ease-in-out infinite;
        }
        .synergy-spotlight-line {
          animation: synergyLineDraw 420ms ease-out both;
        }
      `}</style>

      {/* Main Full-Height Spacious Single-Tab Hex Canvas */}
      <div
        ref={svgWrapRef}
        data-tour="skill-tree-canvas"
        className={`canvas-zoom-surface relative min-h-0 flex-1 select-none overflow-hidden ${
          isSpotlightLocked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
        }`}
        style={{
          backgroundColor: 'var(--bg-canvas-backdrop)',
          backgroundImage:
            'radial-gradient(ellipse at 50% 48%, var(--hex-vignette-center) 0%, var(--hex-vignette-edge) 82%), linear-gradient(var(--hex-grid-line) 1px, transparent 1px), linear-gradient(90deg, var(--hex-grid-line) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 48px 48px, 48px 48px',
        }}
      >
        <svg
          ref={svgRef}
          className="block h-full w-full touch-none"
          viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onClick={() => {
            if (!isSpotlightLocked && !gestureRef.current.moved) {
              setSelectedId(null);
              setPreviousSelectedId(null);
              setSearchOpen(false);
            }
          }}
        >
          <defs>
            {pathHalos.map((halo) => (
              <radialGradient
                key={`grad_${halo.id}`}
                id={`path-halo-${halo.id}`}
                cx="50%"
                cy="50%"
                r="50%"
              >
                <stop offset="0%" stopColor={halo.color} stopOpacity="0.14" />
                <stop offset="68%" stopColor={halo.color} stopOpacity="0.05" />
                <stop offset="100%" stopColor={halo.color} stopOpacity="0" />
              </radialGradient>
            ))}
            <filter id="hex-node-glow" x="-35%" y="-35%" width="170%" height="170%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Normal Hex-Tree Graph (hidden completely while Synergy Spotlight is active) */}
          <g
            transform={`translate(${camera.tx}, ${camera.ty}) scale(${camera.scale})`}
            style={{
              opacity: synergySpotlight ? 0 : 1,
              pointerEvents: synergySpotlight ? 'none' : 'auto',
              transition: 'opacity 220ms ease',
            }}
          >
            {/* Nameless soft radial halos grouping related path clusters without any labels */}
            <g pointerEvents="none">
              {pathHalos.map((halo) => (
                <circle
                  key={`halo_${halo.id}`}
                  cx={halo.cx}
                  cy={halo.cy}
                  r={halo.r}
                  fill={`url(#path-halo-${halo.id})`}
                />
              ))}
            </g>

            {/* On-demand Symbiose-Fäden (dashed quadratic Bézier curves on hover/select) */}
            {interactionThreads.length > 0 && !synergySpotlight && (
              <g pointerEvents="none">
                {interactionThreads.map((t) => (
                  <path
                    key={t.id}
                    d={t.d}
                    fill="none"
                    stroke={t.kind === 'friction' ? 'var(--status-danger)' : 'var(--status-info)'}
                    strokeWidth={2.4}
                    strokeDasharray={t.kind === 'friction' ? '6 5' : '8 5'}
                    strokeOpacity={0.85}
                    strokeLinecap="round"
                  />
                ))}
              </g>
            )}

            {/* Intra-path edges (strictly between visible nodes only) */}
            <g pointerEvents="none">
              {edges.map((edge) => {
                const isAnyOf = edge.kind === 'anyOf';
                const stroke =
                  edge.state === 'owned'
                    ? edge.color
                    : edge.state === 'available'
                    ? 'var(--hex-edge-available)'
                    : 'var(--hex-edge-locked)';
                const width = edge.state === 'owned' ? 2.8 : edge.state === 'available' ? 2.0 : 1.4;
                return (
                  <line
                    key={edge.id}
                    x1={edge.from.x}
                    y1={edge.from.y}
                    x2={edge.to.x}
                    y2={edge.to.y}
                    stroke={stroke}
                    strokeWidth={width}
                    strokeLinecap="round"
                    strokeDasharray={isAnyOf ? '6 5' : edge.state === 'available' ? '4 4' : undefined}
                    strokeOpacity={edge.state === 'owned' ? 0.92 : edge.state === 'available' ? 0.78 : 0.45}
                  />
                );
              })}
            </g>

            {/* Visible Icon-First Hex Nodes (strict 1-ahead: owned, buyable glow, or unaffordable matte) */}
            <g>
              {visibleNodes.map((node) => {
                const pos = nodePosMap[node.id];
                if (!pos) return null;
                const check = nodeCheckMap[node.id];
                const owned = ownedSet.has(node.id);
                const pal = getNodePalette(node.id);
                const isSelected = node.id === selectedId;
                const isRevealTarget = revealHighlightIds.has(node.id);
                const interactionKind = interactionPartnerMap.get(node.id) ?? null;
                const isAffordable = Boolean(!owned && check?.canBuy);
                const dimmed =
                  activeReveal
                    ? !isRevealTarget
                    : hasActiveFilter && !matchesFilter(node);
                const Icon = getNodeIcon(node);
                const kind: TileKind = node.tileKind ?? 'standard';
                const tileScale = 1.0;

                const fill = owned
                  ? pal.color
                  : isRevealTarget
                  ? pal.color
                  : isAffordable
                  ? 'var(--hex-node-affordable-bg)'
                  : kind === 'bridge'
                  ? 'var(--hex-node-bridge-bg)'
                  : 'var(--hex-node-bg)';
                const fillOpacity = owned ? 0.28 : isRevealTarget ? 0.24 : 0.96;
                const stroke = owned
                  ? pal.border
                  : isRevealTarget
                  ? pal.color
                  : isAffordable
                  ? 'var(--accent-brass)'
                  : kind === 'bridge'
                  ? 'var(--status-info)'
                  : 'var(--hex-node-stroke)';
                const strokeWidth = isRevealTarget ? 3.4 : owned ? 2.4 : isAffordable ? 2.8 : 1.5;

                return (
                  <g
                    key={node.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    opacity={dimmed ? (activeReveal ? 0.25 : 0.16) : 1}
                    className="hex-fog-node cursor-pointer transition-opacity duration-300"
                    onMouseEnter={() => {
                      if (!isSpotlightLocked) setHoveredId(node.id);
                    }}
                    onMouseLeave={() => {
                      if (!isSpotlightLocked) setHoveredId((prev) => (prev === node.id ? null : prev));
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isSpotlightLocked || gestureRef.current.moved) return;
                      soundEngine.playClick();
                      setPreviousSelectedId(null);
                      setSelectedId(node.id);
                      setSearchOpen(false);
                    }}
                  >
                    {/* Spotlight Reveal Pulsing Halo */}
                    {isRevealTarget && (
                      <polygon
                        points={HEX_POINTS}
                        fill="none"
                        stroke={activeReveal?.accentColor ?? pal.color}
                        strokeWidth={3.6}
                        transform={`scale(${(tileScale * 1.1).toFixed(3)})`}
                        filter="url(#hex-node-glow)"
                        pointerEvents="none"
                        className="hex-reveal-halo"
                      >
                        <animateTransform
                          attributeName="transform"
                          type="scale"
                          values={`${(tileScale * 1.07).toFixed(3)};${(tileScale * 1.15).toFixed(3)};${(tileScale * 1.07).toFixed(3)}`}
                          dur="1.6s"
                          repeatCount="indefinite"
                        />
                      </polygon>
                    )}

                    {/* Crisp selection halo */}
                    {isSelected && !isRevealTarget && (
                      <polygon
                        points={HEX_POINTS}
                        fill="none"
                        stroke="var(--text-primary)"
                        strokeWidth={3.2}
                        strokeOpacity={0.92}
                        transform={`scale(${(tileScale * 1.14).toFixed(2)})`}
                      />
                    )}

                    {/* Symbiose / Absurde Reibung Interaction Highlight Ring */}
                    {interactionKind && !isSelected && !isSpotlightLocked && (
                      <polygon
                        points={HEX_POINTS}
                        fill="none"
                        stroke={interactionKind === 'friction' ? 'var(--status-danger)' : 'var(--status-info)'}
                        strokeWidth={3.2}
                        strokeOpacity={0.9}
                        strokeDasharray={interactionKind === 'friction' ? '5 3' : undefined}
                        transform={`scale(${(tileScale * 1.16).toFixed(2)})`}
                        pointerEvents="none"
                      />
                    )}

                    {/* Main Hex Tile */}
                    <polygon
                      points={HEX_POINTS}
                      fill={fill}
                      fillOpacity={fillOpacity}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                      strokeDasharray={kind === 'bridge' && !owned ? '6 3' : undefined}
                      transform={tileScale !== 1 ? `scale(${tileScale})` : undefined}
                      className={isAffordable && !isSpotlightLocked ? 'hex-buyable-pulse' : undefined}
                      filter={isAffordable && !isSpotlightLocked ? 'url(#hex-node-glow)' : undefined}
                    />

                    {/* Subtle inner rim */}
                    <polygon
                      points={HEX_POINTS_INNER}
                      fill={owned || isRevealTarget ? pal.color : 'none'}
                      fillOpacity={owned || isRevealTarget ? 0.16 : 0}
                      stroke={
                        owned || isRevealTarget
                          ? 'var(--text-primary)'
                          : isAffordable
                          ? 'var(--accent-brass)'
                          : 'var(--border-subtle)'
                      }
                      strokeOpacity={owned || isRevealTarget ? 0.25 : isAffordable ? 0.55 : 0.6}
                      strokeWidth={0.9}
                      transform={tileScale !== 1 ? `scale(${tileScale})` : undefined}
                      pointerEvents="none"
                    />

                    {/* Centered Lucide Icon */}
                    <g transform="translate(-12, -12)" pointerEvents="none">
                      <Icon
                        className="h-6 w-6"
                        width={24}
                        height={24}
                        color={
                          owned || isRevealTarget
                            ? 'var(--text-primary)'
                            : isAffordable
                            ? 'var(--accent-brass)'
                            : 'var(--hex-icon-muted)'
                        }
                        strokeWidth={owned || isAffordable || isRevealTarget ? 2.1 : 1.75}
                      />
                    </g>

                    {/* Tiny Bridge badge dot */}
                    {kind === 'bridge' && (
                      <g transform="translate(0, 26)" pointerEvents="none">
                        <circle r={6.5} fill="var(--status-info)" stroke="var(--bg-canvas)" strokeWidth={1.6} />
                        <GitMerge className="h-3 w-3" x={-4.5} y={-4.5} width={9} height={9} color="var(--bg-surface)" />
                      </g>
                    )}

                    {/* Tiny top-right check dot when owned */}
                    {owned && (
                      <g transform="translate(22, -22)" pointerEvents="none">
                        <circle r={7} fill={pal.color} stroke="var(--bg-canvas)" strokeWidth={2} />
                        <path
                          d="M -3 0.2 L -0.8 2.4 L 3.2 -2.2"
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth={1.8}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </g>
                    )}

                    {/* Facility Module/Role badge */}
                    {NODE_FACILITY_UNLOCK_MAP[node.id] && (() => {
                      const unlockInfo = NODE_FACILITY_UNLOCK_MAP[node.id];
                      const hasSpec = unlockInfo.specs.length > 0;
                      const tooltipParts: string[] = [];
                      if (unlockInfo.specs.length > 0) {
                        tooltipParts.push(`Rolle: ${unlockInfo.specs.join(', ')}`);
                      }
                      if (unlockInfo.modules.length > 0) {
                        tooltipParts.push(`Modul: ${unlockInfo.modules.join(', ')}`);
                      }
                      return (
                        <g transform="translate(-22, -22)" pointerEvents="none">
                          <title>{tooltipParts.join(' · ')}</title>
                          <circle
                            r={6.5}
                            fill={hasSpec ? 'var(--accent-brass)' : 'var(--status-info)'}
                            stroke="var(--bg-canvas)"
                            strokeWidth={1.6}
                          />
                          {hasSpec ? (
                            <Award
                              className="h-3 w-3"
                              x={-4.2}
                              y={-4.2}
                              width={8.4}
                              height={8.4}
                              color="var(--text-on-accent)"
                            />
                          ) : (
                            <Package
                              className="h-3 w-3"
                              x={-4.2}
                              y={-4.2}
                              width={8.4}
                              height={8.4}
                              color="var(--text-on-accent)"
                            />
                          )}
                        </g>
                      );
                    })()}
                  </g>
                );
              })}
            </g>

            {/* Top Label Pass so node text is never clipped behind neighboring hex tiles */}
            <g pointerEvents="none">
              {visibleNodes.map((node) => {
                const pos = nodePosMap[node.id];
                if (!pos) return null;
                const isRevealTarget = revealHighlightIds.has(node.id);
                if (!(showLabels || isRevealTarget)) return null;
                const owned = ownedSet.has(node.id);
                const check = nodeCheckMap[node.id];
                const isAffordable = Boolean(!owned && check?.canBuy);
                const dimmed =
                  activeReveal
                    ? !isRevealTarget
                    : hasActiveFilter && !matchesFilter(node);
                const labelLines = shortenLabel(node.name);
                return (
                  <g
                    key={`lbl-${node.id}`}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    opacity={dimmed ? (activeReveal ? 0.25 : 0.16) : 1}
                  >
                    {labelLines.map((line, idx) => (
                      <text
                        key={idx}
                        y={HEX_SIZE + (isRevealTarget ? 10 : 12) + idx * (isRevealTarget ? 10.5 : 11.5)}
                        textAnchor="middle"
                        fill={
                          isRevealTarget || owned
                            ? 'var(--hex-label-fill)'
                            : isAffordable
                            ? 'var(--accent-brass)'
                            : 'var(--hex-label-muted)'
                        }
                        fontSize={isRevealTarget ? 9.5 : 10.5}
                        fontWeight={isRevealTarget || isAffordable ? 700 : 600}
                        stroke="var(--hex-label-stroke)"
                        strokeWidth={3.5}
                        paintOrder="stroke"
                        strokeLinejoin="round"
                      >
                        {line}
                      </text>
                    ))}
                  </g>
                );
              })}
            </g>
          </g>

          {/* ISOLATED SYNERGY SPOTLIGHT — renders ONLY involved nodes and direct connecting line(s) */}
          {synergySpotlight && (
            <g
              transform={`translate(${synergySpotlight.camera.tx}, ${synergySpotlight.camera.ty}) scale(${synergySpotlight.camera.scale})`}
              className="hex-fog-node"
              pointerEvents="none"
            >
              {/* Connecting lines between involved nodes */}
              {synergySpotlight.connections.map((conn) => (
                <g key={conn.id}>
                  <line
                    x1={conn.x1}
                    y1={conn.y1}
                    x2={conn.x2}
                    y2={conn.y2}
                    stroke={
                      synergySpotlight.isFriction
                        ? 'var(--status-danger)'
                        : 'var(--accent-brass)'
                    }
                    strokeWidth={6}
                    strokeOpacity={0.2}
                    strokeLinecap="round"
                  />
                  <line
                    x1={conn.x1}
                    y1={conn.y1}
                    x2={conn.x2}
                    y2={conn.y2}
                    stroke={
                      synergySpotlight.isFriction
                        ? 'var(--status-danger)'
                        : 'var(--accent-brass)'
                    }
                    strokeWidth={2.6}
                    strokeDasharray={synergySpotlight.isFriction ? '8 6' : undefined}
                    strokeLinecap="round"
                    className="synergy-spotlight-line"
                  />
                </g>
              ))}

              {/* Involved Hex Nodes */}
              {synergySpotlight.nodes.map(({ node, x, y }) => {
                const pal = getNodePalette(node.id);
                const Icon = getNodeIcon(node);
                const labelLines = shortenLabel(node.name);
                const accentStroke = synergySpotlight.isFriction
                  ? 'var(--status-danger)'
                  : 'var(--accent-brass)';
                return (
                  <g key={`syn-spot-${node.id}`} transform={`translate(${x}, ${y})`}>
                    <polygon
                      points={HEX_POINTS}
                      fill="none"
                      stroke={accentStroke}
                      strokeWidth={3}
                      strokeOpacity={0.7}
                      transform="scale(1.16)"
                      className="hex-reveal-halo"
                    />
                    <polygon
                      points={HEX_POINTS}
                      fill="var(--bg-surface)"
                      fillOpacity={0.98}
                      stroke={accentStroke}
                      strokeWidth={2.8}
                      filter="url(#hex-node-glow)"
                    />
                    <polygon
                      points={HEX_POINTS_INNER}
                      fill={pal.color}
                      fillOpacity={0.18}
                      stroke={accentStroke}
                      strokeOpacity={0.5}
                      strokeWidth={1}
                    />
                    <g transform="translate(-13, -13)">
                      <Icon
                        className="h-[26px] w-[26px]"
                        width={26}
                        height={26}
                        color="var(--text-primary)"
                        strokeWidth={2.1}
                      />
                    </g>
                    {labelLines.map((line, idx) => (
                      <text
                        key={idx}
                        y={HEX_SIZE + 16 + idx * 13}
                        textAnchor="middle"
                        fill="var(--hex-label-fill)"
                        fontSize={11.5}
                        fontWeight={700}
                        fontFamily="var(--font-display)"
                        stroke="var(--hex-label-stroke)"
                        strokeWidth={4}
                        paintOrder="stroke"
                        strokeLinejoin="round"
                      >
                        {line}
                      </text>
                    ))}
                  </g>
                );
              })}
            </g>
          )}
        </svg>

        {/* Minimal Floating Search Button & Status-Filter Popover (Top-Left, hidden during spotlight) */}
        {!isSpotlightLocked && (
          <div
            className="absolute left-3 top-3 z-20"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setSearchOpen((v) => !v);
              }}
              className={`flex h-10 w-10 items-center justify-center border shadow-md backdrop-blur-md transition ${
                searchOpen || hasActiveFilter
                  ? 'border-[var(--accent-brass)] bg-[var(--bg-surface)] text-[var(--accent-brass)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 text-[var(--text-secondary)] hover:border-[var(--accent-brass)] hover:text-[var(--text-primary)]'
              }`}
              aria-label="Suchen und filtern"
              title="Suchen & Filtern"
            >
              <Search className="h-4 w-4" />
            </button>

            {searchOpen && (
              <div className="mt-2 w-[264px] max-w-[calc(100vw-24px)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-xl">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Entwicklung suchen…"
                    className="w-full border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] py-1.5 pl-8 pr-7 text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent-brass)]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      aria-label="Suche leeren"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Nameless Status Filter Buttons */}
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Alle' },
                      { id: 'buyable', label: 'Kaufbar' },
                      { id: 'owned', label: 'Aktiv' },
                    ] as const
                  ).map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setStatusFilter(chip.id);
                      }}
                      className={`border px-2.5 py-1 text-[11px] font-semibold transition ${
                        statusFilter === chip.id
                          ? 'border-[var(--accent-brass)] bg-[var(--accent-brass-soft)] text-[var(--accent-brass)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>

                <div className="mt-2.5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                  <span>
                    Aktiv: <strong className="text-[var(--status-success)]">{ownedCount}</strong>
                  </span>
                  <span>
                    Bereit: <strong className="text-[var(--accent-brass)]">{buyableCount}</strong>
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tiny Floating Zoom Controls (Bottom-Left, hidden during spotlight) */}
        {!isSpotlightLocked && (
          <div
            className="absolute bottom-3 left-3 z-20 flex items-center gap-0.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 p-1 shadow-md backdrop-blur-md"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => zoomAtCenter(1.25)}
              className="flex h-8 w-8 items-center justify-center text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-recessed)] hover:text-[var(--accent-brass)]"
              title="Hineinzoomen"
              aria-label="Hineinzoomen"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => zoomAtCenter(0.8)}
              className="flex h-8 w-8 items-center justify-center text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-recessed)] hover:text-[var(--accent-brass)]"
              title="Herauszoomen"
              aria-label="Herauszoomen"
            >
              <Minus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                fitVisibleIslands(true);
              }}
              className="ml-0.5 inline-flex h-8 items-center gap-1 px-2 text-[11px] font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-recessed)] hover:text-[var(--text-primary)]"
              title="Zentrieren"
            >
              <Compass className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Zentrieren</span>
            </button>
          </div>
        )}

        {/* Compact Minimap (Bottom-Right, hidden during spotlight or on small portrait screens) */}
        {!isSpotlightLocked && (
          <div
            className="absolute bottom-3 right-3 z-20 hidden overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 p-1 shadow-md backdrop-blur-md md:block"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            title="Übersicht — klicken oder ziehen"
          >
            <svg
              ref={minimapRef}
              width={142}
              height={88}
              viewBox={`${visibleBounds.minX} ${visibleBounds.minY} ${visibleBounds.w} ${visibleBounds.h}`}
              className="block cursor-crosshair bg-[var(--bg-surface-recessed)] touch-none"
              onPointerDown={(e) => {
                e.stopPropagation();
                minimapDraggingRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                jumpToMinimapClient(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (!minimapDraggingRef.current) return;
                e.stopPropagation();
                jumpToMinimapClient(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                minimapDraggingRef.current = false;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
              onPointerCancel={() => {
                minimapDraggingRef.current = false;
              }}
            >
              {visibleNodes.map((n) => {
                const p = nodePosMap[n.id];
                if (!p) return null;
                const owned = ownedSet.has(n.id);
                const canBuy = Boolean(!owned && nodeCheckMap[n.id]?.canBuy);
                const pal = getNodePalette(n.id);
                const isSel = n.id === selectedId;
                return (
                  <circle
                    key={n.id}
                    cx={p.x}
                    cy={p.y}
                    r={isSel ? 28 : owned ? 22 : 17}
                    fill={owned ? pal.color : canBuy ? 'var(--accent-brass)' : 'var(--border-strong)'}
                    opacity={owned ? 1 : canBuy ? 0.95 : 0.72}
                    stroke={isSel ? 'var(--text-primary)' : 'none'}
                    strokeWidth={8}
                  />
                );
              })}
              <rect
                x={svgViewportWorld.x}
                y={svgViewportWorld.y}
                width={Math.max(10, svgViewportWorld.w)}
                height={Math.max(10, svgViewportWorld.h)}
                fill="var(--accent-brass-soft)"
                stroke="var(--accent-brass)"
                strokeWidth={Math.max(4, visibleBounds.w * 0.012)}
                pointerEvents="none"
              />
            </svg>
          </div>
        )}

        {/* Portrait Draggable Bottom-Sheet Upgrade Details (< 768px) */}
        {selectedNode && !isSpotlightLocked && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 md:hidden">
            <DraggableBottomSheet
              compactRatio={0.38}
              expandedRatio={0.82}
              resetKey={selectedNode.id}
              className="pointer-events-auto"
            >
              {renderDetailBody()}
            </DraggableBottomSheet>
          </div>
        )}
      </div>

      {/* Landscape Fixed 340px Right Editorial Upgrade Details */}
      {selectedNode && !isSpotlightLocked && (
        <aside className="dossier-sheet dossier-modal-enter hidden w-[340px] shrink-0 flex-col border-l border-[var(--border-subtle)] md:flex">
          {renderDetailBody()}
        </aside>
      )}
    </div>
  );
};

export default HexSkillTree;
