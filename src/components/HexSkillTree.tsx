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
import { ALL_NODES, NODE_MAP, NODE_PATH_MAP, UPGRADE_PATHS } from '../data';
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
import type {
  DomainId,
  GameSettings,
  GameState,
  NodeMods,
  PathRevealItem,
  SkillNodeData,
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
  animSpeed?: GameSettings['animSpeed'];
  onRevealReturnDone?: () => void;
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

const TILE_KIND_LABELS: Record<TileKind, { label: string; color: string; bg: string; border: string }> = {
  core: {
    label: 'Kern-Anker',
    color: '#fde68a',
    bg: 'rgba(245, 158, 11, 0.16)',
    border: 'rgba(245, 158, 11, 0.45)',
  },
  standard: {
    label: 'Upgrade',
    color: '#cbd5e1',
    bg: 'rgba(148, 163, 184, 0.12)',
    border: 'rgba(148, 163, 184, 0.3)',
  },
  keystone: {
    label: 'Schlüsselkachel',
    color: '#fef08a',
    bg: 'rgba(234, 179, 8, 0.2)',
    border: 'rgba(250, 204, 21, 0.55)',
  },
  bridge: {
    label: 'Brücke',
    color: '#67e8f9',
    bg: 'rgba(6, 182, 212, 0.18)',
    border: 'rgba(34, 211, 238, 0.5)',
  },
  secret: {
    label: 'Geheimpfad',
    color: '#d8b4fe',
    bg: 'rgba(168, 85, 247, 0.16)',
    border: 'rgba(192, 132, 252, 0.45)',
  },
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

interface EffectBullet {
  label: string;
  tone: 'good' | 'warn' | 'info';
}

function getHumanEffectBullets(node: SkillNodeData): EffectBullet[] {
  const out: EffectBullet[] = [];
  const p = node.physics;
  const m = node.mods;

  if (p?.shelfLifeDays) {
    out.push({
      label:
        p.shelfLifeDays > 0
          ? `Längere Haltbarkeit (+${p.shelfLifeDays} Tage)`
          : `Kürzere Haltbarkeit (${p.shelfLifeDays} Tage)`,
      tone: p.shelfLifeDays > 0 ? 'good' : 'warn',
    });
  }
  if (p?.temp === 'dual') {
    out.push({ label: 'Beliebt bei Hitze & Kälte', tone: 'good' });
  } else if (p?.temp === 'cold') {
    out.push({ label: 'Beliebter bei Hitze', tone: 'info' });
  } else if (p?.temp === 'hot') {
    out.push({ label: 'Beliebter bei Kälte', tone: 'info' });
  }
  if (p?.stability && p.stability > 0) {
    out.push({ label: 'Sicherer beim Transport', tone: 'good' });
  }
  if (p?.nutrition && p.nutrition > 0) {
    out.push({ label: 'Nahrhaftere Rezeptur', tone: 'good' });
  }
  if (p?.naturalness) {
    out.push({
      label: p.naturalness > 0 ? 'Natürlicherer Geschmack' : 'Künstlichere Zutaten',
      tone: p.naturalness > 0 ? 'good' : 'warn',
    });
  }
  if (p?.addiction && p.addiction > 0) {
    out.push({ label: 'Gäste kommen häufiger wieder', tone: 'info' });
  }

  if (m) {
    const modEntries: Array<[keyof NodeMods, number | undefined]> = [
      ['spoilageReduction', m.spoilageReduction],
      ['fastFoodBreak', m.fastFoodBreak],
      ['opCostMult', m.opCostMult],
      ['revenueMult', m.revenueMult],
      ['demand', m.demand],
      ['prestige', m.prestige],
      ['infRate', m.infRate],
      ['rndRate', m.rndRate],
      ['expansionSpeed', m.expansionSpeed],
    ];

    for (const [k, v] of modEntries) {
      if (!v) continue;
      if (k === 'spoilageReduction') {
        out.push({ label: v > 0 ? 'Weniger Verderb' : 'Mehr Verderb', tone: v > 0 ? 'good' : 'warn' });
      } else if (k === 'fastFoodBreak') {
        out.push({ label: 'Gegen Fast-Food-Widerstand', tone: 'good' });
      } else if (k === 'opCostMult') {
        out.push({
          label: v < 0 ? 'Geringere Betriebskosten' : 'Höhere Betriebskosten',
          tone: v < 0 ? 'good' : 'warn',
        });
      } else if (k === 'revenueMult') {
        out.push({ label: v > 0 ? 'Höhere Umsätze' : 'Geringere Umsätze', tone: v > 0 ? 'good' : 'warn' });
      } else if (k === 'demand') {
        out.push({ label: v > 0 ? 'Mehr Nachfrage' : 'Weniger Nachfrage', tone: v > 0 ? 'good' : 'warn' });
      } else if (k === 'prestige') {
        out.push({ label: v > 0 ? 'Besserer Ruf' : 'Schlechterer Ruf', tone: v > 0 ? 'good' : 'warn' });
      } else if (k === 'infRate') {
        out.push({ label: 'Mehr Einfluss', tone: 'good' });
      } else if (k === 'rndRate') {
        out.push({ label: 'Schnellere Forschung', tone: 'good' });
      } else if (k === 'expansionSpeed') {
        out.push({ label: 'Schnelleres Wachstum', tone: 'good' });
      }
    }
  }

  if (node.riskMitigation) {
    const map: Record<string, string> = {
      hygieneDruck: 'Stärkerer Schutz vor Kontrollen',
      fahndungsDruck: 'Weniger Aufmerksamkeit der Ermittler',
      kostenDruck: 'Dämpft steigende Kosten',
      konkurrenzDruck: 'Schwächt gegnerische Ketten',
    };
    const text = map[node.riskMitigation.targetPressure];
    if (text) out.push({ label: text, tone: 'good' });
  }

  if (node.facilityTier) {
    out.push({ label: 'Schaltet neuen Standort-Typ frei', tone: 'info' });
  }
  if (node.expansionMode === 'full_auto') {
    out.push({ label: 'Automatische weltweite Expansion', tone: 'good' });
  } else if (node.expansionMode === 'semi_auto') {
    out.push({ label: 'Unterstützt automatisches Wachstum', tone: 'info' });
  }

  // Deduplicate & cap at 3 concise human bullets
  const seen = new Set<string>();
  return out
    .filter((item) => {
      if (seen.has(item.label)) return false;
      seen.add(item.label);
      return true;
    })
    .slice(0, 3);
}

export const HexSkillTree: React.FC<HexSkillTreeProps> = ({
  state,
  focusNodeId,
  onFocusConsumed,
  onBuyNode,
  activeReveal = null,
  revealReservedBottomPx = 0,
  revealReturnToken = 0,
  animSpeed = 'normal',
  onRevealReturnDone,
}) => {
  const nodes = useMemo(() => ALL_NODES as V3SkillNode[], []);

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
      if (!activeReveal) {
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
      if (activeReveal) return;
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
  }, [clientToSvg, activeReveal, cancelCameraAnimation]);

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

  const selectedEffects = useMemo(
    () => (selectedNode ? getHumanEffectBullets(selectedNode) : []),
    [selectedNode]
  );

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

  // Keyboard shortcut: Enter buys selected node if affordable; Escape closes detail/popover
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeReveal) return;
      if (e.key === 'Escape') {
        if (searchOpen) {
          setSearchOpen(false);
        } else if (selectedId) {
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
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeReveal, selectedNode, selectedCheck, searchOpen, selectedId, onBuyNode]);

  // Pointer drag + 2-finger pinch zoom handlers
  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activeReveal) return;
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

  // Render clean nameless detail content (reused by desktop sidebar and mobile bottom-sheet)
  const renderDetailBody = () => {
    if (!selectedNode || !selectedCheck) return null;
    const pal = getNodePalette(selectedNode.id);
    const NodeIcon = getNodeIcon(selectedNode);

    const missingPrereqs = selectedCheck.missingPrereqs ?? [];
    const missingAnyOf = selectedCheck.missingUnlockAnyOf ?? [];
    const dirtyCashAvailable = state.domainSystems?.mafia?.dirtyEur ?? 0;

    return (
      <>
        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5">
          {/* Header: Icon + accent dot + Title (ZERO path/domain names!) */}
          <div className="flex items-start gap-3">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border shadow-inner"
              style={{
                backgroundColor: pal.bg,
                borderColor: pal.border,
                color: pal.text,
              }}
            >
              <NodeIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: pal.color }}
                  aria-hidden="true"
                />
                {selectedNode.tileKind &&
                  selectedNode.tileKind !== 'standard' &&
                  selectedNode.tileKind !== 'secret' && (
                    <span
                      className="inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-bold"
                      style={{
                        color: TILE_KIND_LABELS[selectedNode.tileKind].color,
                        backgroundColor: TILE_KIND_LABELS[selectedNode.tileKind].bg,
                        borderColor: TILE_KIND_LABELS[selectedNode.tileKind].border,
                      }}
                    >
                      {selectedNode.tileKind === 'bridge' && <GitMerge className="h-2.5 w-2.5" />}
                      {selectedNode.tileKind === 'keystone' && <Star className="h-2.5 w-2.5" />}
                      {TILE_KIND_LABELS[selectedNode.tileKind].label}
                    </span>
                  )}
                {selectedOwned && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                    <Check className="h-2.5 w-2.5" />
                    Aktiv
                  </span>
                )}
              </div>
              <h2 className="mt-0.5 text-base font-extrabold leading-snug text-slate-50">
                {selectedNode.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setPreviousSelectedId(null);
              }}
              className="shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
              aria-label="Schließen"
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
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:border-amber-400/60 hover:text-amber-200"
            >
              <ArrowRight className="h-3 w-3 rotate-180" />
              Zurück zu {NODE_MAP[previousSelectedId].name}
            </button>
          )}

          {/* Natural German Description + optional humor flavorText */}
          <div className="space-y-1.5">
            <p className="text-[13px] leading-relaxed text-slate-300">{selectedNode.desc}</p>
            {selectedNode.flavorText && (
              <p className="border-l-2 border-amber-500/40 pl-2.5 text-[11.5px] italic leading-snug text-amber-200/75">
                „{selectedNode.flavorText}“
              </p>
            )}
          </div>

          {/* 1-3 Brief Human-Readable Effect Bullets */}
          {selectedEffects.length > 0 && (
            <ul className="space-y-1.5">
              {selectedEffects.map((eff, idx) => (
                <li
                  key={idx}
                  className="flex items-center gap-2 rounded-lg bg-slate-950/65 px-2.5 py-1.5 text-xs font-medium text-slate-200"
                >
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      eff.tone === 'good'
                        ? 'bg-emerald-400'
                        : eff.tone === 'warn'
                        ? 'bg-rose-400'
                        : 'bg-amber-400'
                    }`}
                  />
                  <span>{eff.label}</span>
                </li>
              ))}
            </ul>
          )}

          {/* Unlocked Facility Modules / Specializations */}
          {NODE_FACILITY_UNLOCK_MAP[selectedNode.id] && (
            <div className="space-y-1 rounded-lg border border-sky-500/30 bg-sky-950/20 px-2.5 py-2 text-[11px]">
              <div className="flex items-center gap-1.5 font-semibold text-sky-200">
                <Package className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                <span>Schaltet Filial-Upgrade frei</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {NODE_FACILITY_UNLOCK_MAP[selectedNode.id].specs.map((label) => (
                  <span
                    key={`spec_${label}`}
                    className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-200"
                  >
                    Rolle: {label}
                  </span>
                ))}
                {NODE_FACILITY_UNLOCK_MAP[selectedNode.id].modules.map((label) => (
                  <span
                    key={`mod_${label}`}
                    className="rounded border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-200"
                  >
                    Modul: {label}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Active Symbiosen */}
          {selectedPositiveSynergies.length > 0 && (
            <div className="space-y-1">
              {selectedPositiveSynergies.map((entry) => (
                <div
                  key={entry.synergy.id}
                  className="flex items-start gap-2 rounded-lg border border-teal-400/35 bg-teal-950/25 px-2.5 py-1.5 text-xs text-teal-100"
                >
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-300" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-semibold">{entry.synergy.name}</span>
                      <span className="shrink-0 rounded bg-teal-500/20 px-1 py-0.5 text-[9px] font-bold uppercase tracking-wide text-teal-300">
                        Symbiose
                      </span>
                    </div>
                    {entry.synergy.comboName && (
                      <div className="truncate text-[10px] text-amber-300/80">
                        Kombo: {entry.synergy.comboName}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Active Absurde Reibungen */}
          {selectedFrictions.length > 0 && (
            <div className="space-y-1">
              {selectedFrictions.map((entry) => (
                <div
                  key={entry.synergy.id}
                  className="flex items-start gap-2 rounded-lg border border-rose-400/40 bg-rose-950/30 px-2.5 py-1.5 text-xs text-rose-200"
                >
                  <Flame className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-semibold">{entry.synergy.name}</span>
                      <span className="shrink-0 rounded bg-rose-500/20 px-1 py-0.5 text-[9px] font-bold uppercase tracking-wide text-rose-300">
                        Absurde Reibung
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10.5px] leading-snug text-rose-200/80">
                      {entry.synergy.desc}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Clickable Symbiose / Reibung Partner Jump Buttons (same 1-tab canvas) */}
          {selectedPartners.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-cyan-500/25 bg-cyan-950/20 px-3 py-2 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-cyan-200">
                <GitMerge className="h-3.5 w-3.5 text-cyan-400" />
                Symbiosen &amp; Reibungen
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedPartners.map(({ node: target, isFriction, isActive }) => (
                  <button
                    key={target.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      jumpToPartnerNode(target.id);
                    }}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                      isFriction
                        ? 'border-rose-400/40 bg-rose-950/40 text-rose-200 hover:border-rose-300'
                        : isActive
                        ? 'border-teal-400/50 bg-teal-950/40 text-teal-100 hover:border-teal-300'
                        : 'border-cyan-400/35 bg-slate-900/90 text-cyan-100 hover:border-cyan-300'
                    }`}
                  >
                    <span className="max-w-[165px] truncate">{target.name}</span>
                    <ArrowRight className="h-3 w-3 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Missing Convergence Path (unlockAnyOf) */}
          {!selectedOwned && missingAnyOf.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-amber-500/30 bg-amber-950/15 px-3 py-2 text-xs text-slate-300">
              <div className="font-semibold text-amber-200">
                Freischaltbar über einen beliebigen Weg:
              </div>
              <div className="flex flex-wrap gap-1.5">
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
                        className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/90 px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:border-amber-400/70 hover:text-amber-200"
                      >
                        {target.name}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Missing Intra-Path Prerequisites */}
          {!selectedOwned && missingPrereqs.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
              <div className="font-semibold text-slate-400">Benötigt vorher:</div>
              <div className="flex flex-wrap gap-1.5">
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
                      className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:border-amber-400/60 hover:text-amber-200"
                    >
                      {target.name}
                    </button>
                  ) : (
                    <span
                      key={pid}
                      className="rounded-md bg-slate-900/70 px-2 py-1 text-[11px] text-slate-400"
                    >
                      Vorherige Entwicklung
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Soft Physics Warnings */}
          {!selectedOwned && selectedCheck.physicsWarnings.length > 0 && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-[11px] leading-snug text-amber-200/90">
              {selectedCheck.physicsWarnings[0]}
            </div>
          )}

          {/* Clean Cost Row */}
          {!selectedOwned && (
            <div className="space-y-1.5 pt-0.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                {selectedNode.cost.eur > 0 && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 ${
                      (selectedCheck.usesDirtyCash
                        ? state.eur + dirtyCashAvailable
                        : state.eur) >= selectedNode.cost.eur
                        ? selectedCheck.usesDirtyCash
                          ? 'border-rose-500/45 bg-rose-950/35 text-rose-200'
                          : 'border-slate-700 bg-slate-950/80 text-slate-100'
                        : 'border-rose-500/40 bg-rose-950/25 text-rose-300'
                    }`}
                  >
                    <Euro className="h-3.5 w-3.5 text-amber-400" />
                    {selectedNode.cost.eur.toLocaleString('de-DE')}
                  </span>
                )}
                {selectedNode.cost.rnd > 0 && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 ${
                      state.rnd >= selectedNode.cost.rnd
                        ? 'border-slate-700 bg-slate-950/80 text-slate-100'
                        : 'border-rose-500/40 bg-rose-950/25 text-rose-300'
                    }`}
                  >
                    <FlaskConical className="h-3.5 w-3.5 text-cyan-400" />
                    {selectedNode.cost.rnd}
                  </span>
                )}
                {selectedNode.cost.inf > 0 && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 ${
                      state.inf >= selectedNode.cost.inf
                        ? 'border-slate-700 bg-slate-950/80 text-slate-100'
                        : 'border-rose-500/40 bg-rose-950/25 text-rose-300'
                    }`}
                  >
                    <Megaphone className="h-3.5 w-3.5 text-purple-400" />
                    {selectedNode.cost.inf}
                  </span>
                )}
              </div>
              {selectedCheck.usesDirtyCash && (
                <div className="text-[11px] font-medium text-rose-300">
                  Schattengeld aus der Unterwelt-Kasse kann genutzt werden.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Primary Action */}
        <div className="shrink-0 border-t border-slate-800/80 bg-slate-950/75 px-4 py-3">
          {selectedOwned ? (
            <div className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 py-2.5 text-sm font-bold text-emerald-300">
              <Check className="h-4 w-4" />
              Aktiv
            </div>
          ) : (
            <button
              type="button"
              disabled={!selectedCheck.canBuy}
              onClick={() => {
                soundEngine.playBubble();
                onBuyNode(selectedNode.id);
              }}
              className={`flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-extrabold transition ${
                selectedCheck.canBuy
                  ? 'cursor-pointer bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20 hover:bg-amber-400 active:scale-[0.99]'
                  : 'cursor-not-allowed bg-slate-800/90 text-slate-500'
              }`}
            >
              {selectedCheck.canBuy ? (
                'Erforschen'
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  {missingPrereqs.length > 0 || missingAnyOf.length > 0
                    ? 'Noch gesperrt'
                    : 'Zu wenig Mittel'}
                </>
              )}
            </button>
          )}
        </div>
      </>
    );
  };

  return (
    <div className="relative flex h-full min-h-0 w-full overflow-hidden bg-transparent text-slate-100">
      <style>{`
        @keyframes hexFogReveal {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes hexRevealPulse {
          0%, 100% { transform: scale(1.12); opacity: 0.72; }
          50% { transform: scale(1.24); opacity: 1; }
        }
        .hex-fog-node {
          animation: hexFogReveal 380ms ease-out both;
        }
        .hex-reveal-halo {
          transform-origin: center;
          animation: hexRevealPulse 1.6s ease-in-out infinite;
        }
      `}</style>

      {/* Main Full-Height Spacious Single-Tab Hex Canvas */}
      <div
        ref={svgWrapRef}
        data-tour="skill-tree-canvas"
        className={`canvas-zoom-surface relative min-h-0 flex-1 select-none overflow-hidden ${
          activeReveal ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
        }`}
        style={{
          backgroundColor: 'rgba(8, 13, 24, 0.24)',
          backgroundImage:
            'radial-gradient(ellipse at 50% 48%, rgba(30,41,59,0.22) 0%, rgba(2,6,23,0.52) 80%), linear-gradient(rgba(148,163,184,0.055) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.055) 1px, transparent 1px)',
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
            if (!activeReveal && !gestureRef.current.moved) {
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

          <g transform={`translate(${camera.tx}, ${camera.ty}) scale(${camera.scale})`}>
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
            {interactionThreads.length > 0 && (
              <g pointerEvents="none">
                {interactionThreads.map((t) => (
                  <path
                    key={t.id}
                    d={t.d}
                    fill="none"
                    stroke={t.kind === 'friction' ? '#fb7185' : '#22d3ee'}
                    strokeWidth={2.4}
                    strokeDasharray={t.kind === 'friction' ? '6 5' : '8 5'}
                    strokeOpacity={0.85}
                    strokeLinecap="round"
                  />
                ))}
              </g>
            )}

            {/* Intra-path edges (only between visible nodes) */}
            <g pointerEvents="none">
              {edges.map((edge) => {
                const isAnyOf = edge.kind === 'anyOf';
                const stroke =
                  edge.state === 'owned'
                    ? edge.color
                    : edge.state === 'available'
                    ? '#94a3b8'
                    : '#334155';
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

            {/* Visible Icon-First Hex Nodes */}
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
                const tileScale = kind === 'keystone' ? 1.1 : 1.0;

                const fill = owned
                  ? pal.color
                  : isRevealTarget
                  ? pal.color
                  : isAffordable
                  ? '#1e293b'
                  : kind === 'bridge'
                  ? '#13202e'
                  : '#141c2b';
                const fillOpacity = owned
                  ? 0.28
                  : isRevealTarget
                  ? 0.22
                  : isAffordable
                  ? 0.96
                  : 0.92;
                const stroke = owned
                  ? pal.border
                  : isRevealTarget
                  ? pal.color
                  : isAffordable
                  ? '#fef08a'
                  : kind === 'bridge'
                  ? '#22d3ee'
                  : kind === 'keystone'
                  ? '#facc15'
                  : kind === 'core'
                  ? pal.border
                  : '#475569';
                const strokeWidth = isRevealTarget
                  ? 3.4
                  : owned
                  ? kind === 'keystone'
                    ? 3.2
                    : 2.8
                  : isAffordable
                  ? 2.8
                  : kind === 'core' || kind === 'keystone'
                  ? 2.3
                  : kind === 'bridge'
                  ? 2.0
                  : 1.7;

                const labelLines = showLabels || isRevealTarget ? shortenLabel(node.name) : [];

                return (
                  <g
                    key={node.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    opacity={dimmed ? (activeReveal ? 0.28 : 0.16) : 1}
                    className="hex-fog-node cursor-pointer transition-opacity duration-300"
                    onMouseEnter={() => {
                      if (!activeReveal) setHoveredId(node.id);
                    }}
                    onMouseLeave={() => {
                      if (!activeReveal) setHoveredId((prev) => (prev === node.id ? null : prev));
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (activeReveal || gestureRef.current.moved) return;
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
                        strokeWidth={4.2}
                        className="hex-reveal-halo"
                        filter="url(#hex-node-glow)"
                        pointerEvents="none"
                      />
                    )}

                    {/* Crisp selection halo */}
                    {isSelected && !isRevealTarget && (
                      <polygon
                        points={HEX_POINTS}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth={4}
                        strokeOpacity={0.92}
                        transform={`scale(${(tileScale * 1.14).toFixed(2)})`}
                        filter="url(#hex-node-glow)"
                      />
                    )}

                    {/* Symbiose / Absurde Reibung Interaction Highlight Ring */}
                    {interactionKind && !isSelected && !activeReveal && (
                      <polygon
                        points={HEX_POINTS}
                        fill="none"
                        stroke={interactionKind === 'friction' ? '#fb7185' : '#22d3ee'}
                        strokeWidth={3.4}
                        strokeOpacity={0.9}
                        strokeDasharray={interactionKind === 'friction' ? '5 3' : undefined}
                        transform={`scale(${(tileScale * 1.16).toFixed(2)})`}
                        filter="url(#hex-node-glow)"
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
                      className={isAffordable && !activeReveal ? 'hex-buyable-pulse' : undefined}
                      filter={owned || isRevealTarget ? 'url(#hex-node-glow)' : undefined}
                    />

                    {/* Subtle inner rim */}
                    <polygon
                      points={HEX_POINTS_INNER}
                      fill={owned || isRevealTarget ? pal.color : 'none'}
                      fillOpacity={owned || isRevealTarget ? 0.16 : 0}
                      stroke={
                        owned || isRevealTarget
                          ? '#ffffff'
                          : isAffordable
                          ? '#f59e0b'
                          : kind === 'keystone'
                          ? '#facc15'
                          : kind === 'core'
                          ? pal.border
                          : '#334155'
                      }
                      strokeOpacity={
                        owned || isRevealTarget
                          ? 0.28
                          : isAffordable
                          ? 0.45
                          : kind === 'keystone' || kind === 'core'
                          ? 0.55
                          : 0.35
                      }
                      strokeWidth={kind === 'keystone' || kind === 'core' ? 1.4 : 0.9}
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
                            ? '#f8fafc'
                            : isAffordable
                            ? '#fde68a'
                            : '#94a3b8'
                        }
                        strokeWidth={owned || isAffordable || isRevealTarget ? 2.1 : 1.8}
                      />
                    </g>

                    {/* Tiny Bridge badge dot */}
                    {kind === 'bridge' && (
                      <g transform="translate(0, 26)" pointerEvents="none">
                        <circle r={6.5} fill="#0e7490" stroke="#0b111c" strokeWidth={1.6} />
                        <GitMerge className="h-3 w-3" x={-4.5} y={-4.5} width={9} height={9} color="#cffafe" />
                      </g>
                    )}

                    {/* Tiny Keystone badge dot */}
                    {kind === 'keystone' && (
                      <g transform="translate(0, 28)" pointerEvents="none">
                        <circle r={7} fill="#a16207" stroke="#0b111c" strokeWidth={1.6} />
                        <Star className="h-3 w-3" x={-4.5} y={-4.5} width={9} height={9} color="#fef08a" fill="#fef08a" />
                      </g>
                    )}

                    {/* Tiny top-right check dot when owned */}
                    {owned && (
                      <g transform="translate(22, -22)" pointerEvents="none">
                        <circle r={7} fill={pal.color} stroke="#0b111c" strokeWidth={2} />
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

                    {/* Tiny top-right amber dot when ready to research */}
                    {isAffordable && (
                      <circle
                        cx={22}
                        cy={-22}
                        r={5}
                        fill="#f59e0b"
                        stroke="#0b111c"
                        strokeWidth={2}
                        pointerEvents="none"
                      />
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
                            fill={hasSpec ? '#b45309' : '#0369a1'}
                            stroke="#0b111c"
                            strokeWidth={1.6}
                          />
                          {hasSpec ? (
                            <Award
                              className="h-3 w-3"
                              x={-4.2}
                              y={-4.2}
                              width={8.4}
                              height={8.4}
                              color="#fef3c7"
                            />
                          ) : (
                            <Package
                              className="h-3 w-3"
                              x={-4.2}
                              y={-4.2}
                              width={8.4}
                              height={8.4}
                              color="#e0f2fe"
                            />
                          )}
                        </g>
                      );
                    })()}

                    {/* Text Label when zoomed in OR highlighted by PathRevealSpotlight */}
                    {(showLabels || isRevealTarget) && (
                      <g pointerEvents="none">
                        {labelLines.map((line, idx) => (
                          <text
                            key={idx}
                            y={HEX_SIZE + 13 + idx * 11.5}
                            textAnchor="middle"
                            fill={
                              isRevealTarget
                                ? '#ffffff'
                                : owned
                                ? '#f8fafc'
                                : isAffordable
                                ? '#fef3c7'
                                : '#cbd5e1'
                            }
                            fontSize={10.5}
                            fontWeight={isRevealTarget ? 700 : 600}
                            stroke="#0b111c"
                            strokeWidth={3.5}
                            paintOrder="stroke"
                            strokeLinejoin="round"
                          >
                            {line}
                          </text>
                        ))}
                      </g>
                    )}
                  </g>
                );
              })}
            </g>
          </g>
        </svg>

        {/* Minimal Floating Search Button & Status-Filter Popover (Top-Left, hidden during reveal) */}
        {!activeReveal && (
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
              className={`flex h-10 w-10 items-center justify-center rounded-xl border shadow-lg backdrop-blur-md transition ${
                searchOpen || hasActiveFilter
                  ? 'border-amber-400/70 bg-slate-900/95 text-amber-300'
                  : 'border-slate-700/70 bg-slate-900/80 text-slate-200 hover:border-slate-500 hover:text-white'
              }`}
              aria-label="Suchen und filtern"
              title="Suchen & Filtern"
            >
              <Search className="h-4 w-4" />
            </button>

            {searchOpen && (
              <div className="mt-2 w-[264px] max-w-[calc(100vw-24px)] rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3 shadow-2xl backdrop-blur-md">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Entwicklung suchen…"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-7 text-xs text-slate-100 outline-none placeholder:text-slate-500 focus:border-amber-400"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                      aria-label="Suche leeren"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Nameless Status Filter Chips */}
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
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                        statusFilter === chip.id
                          ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                          : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:text-white'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>

                <div className="mt-2.5 flex items-center justify-between border-t border-slate-800 pt-2 text-[11px] text-slate-400">
                  <span>
                    Aktiv: <strong className="text-emerald-300">{ownedCount}</strong>
                  </span>
                  <span>
                    Bereit: <strong className="text-amber-300">{buyableCount}</strong>
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tiny Floating Zoom Controls (Bottom-Left, hidden during reveal) */}
        {!activeReveal && (
          <div
            className="absolute bottom-3 left-3 z-20 flex items-center gap-0.5 rounded-xl border border-slate-700/75 bg-slate-900/85 p-1 shadow-lg backdrop-blur-md"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => zoomAtCenter(1.25)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-200 transition hover:bg-slate-800 hover:text-amber-300"
              title="Hineinzoomen"
              aria-label="Hineinzoomen"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => zoomAtCenter(0.8)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-200 transition hover:bg-slate-800 hover:text-amber-300"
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
              className="ml-0.5 inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-slate-200 transition hover:bg-slate-800 hover:text-amber-200"
              title="Zentrieren"
            >
              <Compass className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Zentrieren</span>
            </button>
          </div>
        )}

        {/* Compact Minimap (Bottom-Right, hidden during reveal or on small portrait screens) */}
        {!activeReveal && (
          <div
            className="absolute bottom-3 right-3 z-20 hidden overflow-hidden rounded-xl border border-slate-700/75 bg-slate-950/88 p-1 shadow-xl backdrop-blur-md md:block"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            title="Übersicht — klicken oder ziehen"
          >
            <svg
              ref={minimapRef}
              width={142}
              height={88}
              viewBox={`${visibleBounds.minX} ${visibleBounds.minY} ${visibleBounds.w} ${visibleBounds.h}`}
              className="block cursor-crosshair rounded-lg bg-slate-900/75 touch-none"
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
                    fill={owned ? pal.color : canBuy ? '#fbbf24' : '#475569'}
                    opacity={owned ? 1 : canBuy ? 0.95 : 0.72}
                    stroke={isSel ? '#ffffff' : 'none'}
                    strokeWidth={8}
                  />
                );
              })}
              <rect
                x={svgViewportWorld.x}
                y={svgViewportWorld.y}
                width={Math.max(10, svgViewportWorld.w)}
                height={Math.max(10, svgViewportWorld.h)}
                fill="rgba(245, 158, 11, 0.08)"
                stroke="#fbbf24"
                strokeWidth={Math.max(4, visibleBounds.w * 0.012)}
                rx={10}
                pointerEvents="none"
              />
            </svg>
          </div>
        )}

        {/* Portrait Bottom-Sheet Detail Card (< 768px) */}
        {selectedNode && !activeReveal && (
          <div
            className="absolute inset-x-0 bottom-0 z-30 flex max-h-[62%] flex-col rounded-t-2xl border-t border-slate-700/90 bg-slate-900/97 shadow-2xl backdrop-blur-lg md:hidden"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center pt-2 pb-1">
              <div className="h-1 w-10 rounded-full bg-slate-700" />
            </div>
            {renderDetailBody()}
          </div>
        )}
      </div>

      {/* Landscape Fixed 300px Right Dark-Glass Inspector Panel */}
      {selectedNode && !activeReveal && (
        <aside className="hidden w-[300px] shrink-0 flex-col border-l border-slate-700/80 bg-slate-950/86 shadow-2xl backdrop-blur-md md:flex">
          {renderDetailBody()}
        </aside>
      )}
    </div>
  );
};

export default HexSkillTree;
