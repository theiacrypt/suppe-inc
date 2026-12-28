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
import { NODE_MAP, TREES_BY_TAB } from '../data';
import {
  FACILITY_MODULES,
  FACILITY_SPECIALIZATIONS,
} from '../data/facilityUpgrades';
import {
  checkNodePurchase,
  getDiscoveredDomains,
  isNodeVisibleInFog,
} from '../engine/gearEngine';
import {
  getConnectedInteractionNodeIds,
  getSynergiesForNode,
} from '../engine/synergyEngine';
import { soundEngine } from '../engine/sound';
import { DOMAIN_META } from '../types/game';
import type {
  DomainId,
  GameState,
  NodeMods,
  SkillNodeData,
  TabId,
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
  tab: TabId;
  focusNodeId?: string | null;
  onFocusConsumed?: () => void;
  onBuyNode: (nodeId: string) => void;
  onJumpToNode: (tab: TabId, nodeId: string) => void;
}

/** Local extension so v3/v4 tree fields typecheck cleanly */
type V3SkillNode = SkillNodeData & {
  unlockAnyOf?: string[];
  revealCondition?: {
    nodes?: string[];
    minFacilities?: number;
    minTotalRevenue?: number;
    eventGate?: string;
  };
  hiddenIslandId?: string;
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
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 4.0;
const LABEL_ZOOM_THRESHOLD = 1.6;

const LEGAL_SHIELD_IDS = [
  'spc_mil_staatsgeheimnis',
  'spc_mafia_streik',
  'spc_guru_religion',
  'spc_raum_auslagerung',
] as const;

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

const TAB_LABELS: Record<TabId, string> = {
  rezept: 'Rezeptur',
  infrastruktur: 'Netzwerk',
  specials: 'Strategie',
};

const EVENT_GATE_HINTS: Record<string, string> = {
  evt_militaer_anfrage: 'Wartet auf eine Anfrage des Beschaffungsamts.',
  evt_unterwelt_angebot: 'Wartet auf ein vertrauliches Angebot.',
  evt_guru_resonanz: 'Wartet auf besondere Medienresonanz.',
  evt_raumfahrt_interesse: 'Wartet auf ein Forschungsinteresse.',
  evt_tipping_pyro: 'Wartet auf auffälligen Laborbericht.',
  evt_tipping_explosiv: 'Wartet auf Überdruck-Untersuchung.',
  evt_tipping_biologie: 'Wartet auf Feldnotiz aus der Logistik.',
};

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
  tab,
  focusNodeId,
  onFocusConsumed,
  onBuyNode,
  onJumpToNode,
}) => {
  const tree = TREES_BY_TAB[tab];
  const nodes = useMemo(() => tree.nodes as V3SkillNode[], [tree.nodes]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [domainFilter, setDomainFilter] = useState<'all' | DomainId>('all');

  const [camera, setCamera] = useState<CameraState>({ tx: 0, ty: 0, scale: 0.9 });
  const cameraRef = useRef<CameraState>(camera);
  cameraRef.current = camera;

  const [containerSize, setContainerSize] = useState<{ w: number; h: number }>({ w: 1000, h: 640 });
  const [svgViewportWorld, setSvgViewportWorld] = useState({ x: -600, y: -380, w: 1200, h: 760 });

  const svgWrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const minimapRef = useRef<SVGSVGElement | null>(null);
  const minimapDraggingRef = useRef(false);
  const didInitialFitRef = useRef<Record<string, boolean>>({});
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
    origCamera: { tx: 0, ty: 0, scale: 0.9 },
    startDist: 1,
    startMidSvgX: 0,
    startMidSvgY: 0,
    moved: false,
  });

  const ownedSet = useMemo(() => new Set(state.unlockedNodes), [state.unlockedNodes]);
  const discoveredDomains = useMemo(() => getDiscoveredDomains(state), [state]);

  // Reset domain filter if domain somehow disappears (e.g. new game)
  useEffect(() => {
    if (domainFilter !== 'all' && !discoveredDomains.includes(domainFilter)) {
      setDomainFilter('all');
    }
  }, [domainFilter, discoveredDomains]);

  // Precompute axial coordinates for every node in this tab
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
      return { minX: -480, maxX: 480, minY: -320, maxY: 320, w: 960, h: 640, cx: 0, cy: 0 };
    }
    const pad = HEX_SIZE * 2.4;
    minX -= pad;
    maxX += pad;
    minY -= pad;
    maxY += pad;
    return {
      minX,
      maxX,
      minY,
      maxY,
      w: Math.max(260, maxX - minX),
      h: Math.max(220, maxY - minY),
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    };
  }, [visibleNodes, nodePosMap]);

  // Legal Shield cluster clue on specials tab
  const legalShieldCluster = useMemo(() => {
    if (tab !== 'specials') return null;
    const shieldNodes = LEGAL_SHIELD_IDS.map((id) => ({
      id,
      node: nodes.find((n) => n.id === id),
      pos: nodePosMap[id],
    })).filter((entry) => entry.node && entry.pos && (ownedSet.has(entry.id) || visibleIdSet.has(entry.id)));

    if (shieldNodes.length < 2) return null;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const s of shieldNodes) {
      if (!s.pos) continue;
      if (s.pos.x < minX) minX = s.pos.x;
      if (s.pos.x > maxX) maxX = s.pos.x;
      if (s.pos.y < minY) minY = s.pos.y;
      if (s.pos.y > maxY) maxY = s.pos.y;
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const radius = Math.max(
      HEX_SIZE * 2.1,
      ...shieldNodes.map((s) => Math.hypot((s.pos?.x ?? cx) - cx, (s.pos?.y ?? cy) - cy) + HEX_SIZE * 1.45)
    );
    return { cx, cy, r: radius, count: shieldNodes.length };
  }, [tab, nodes, nodePosMap, ownedSet, visibleIdSet]);

  // SVG viewBox centered at (0,0) matching actual container aspect ratio so camera math is always crisp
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

  const fitVisibleIslands = useCallback(() => {
    const w = Math.max(320, containerSize.w);
    const h = Math.max(240, containerSize.h);
    const padFactor = w < 640 ? 0.86 : 0.82;
    const scaleX = (w * padFactor) / visibleBounds.w;
    const scaleY = (h * padFactor) / visibleBounds.h;
    const nextScale = clamp(Math.min(scaleX, scaleY), 0.45, 1.35);
    setCamera({
      scale: nextScale,
      tx: -visibleBounds.cx * nextScale,
      ty: -visibleBounds.cy * nextScale,
    });
  }, [containerSize.w, containerSize.h, visibleBounds]);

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

  // Auto-fit once per tab when container size settles (or when switching tabs)
  useEffect(() => {
    if (containerSize.w <= 0 || containerSize.h <= 0) return;
    if (focusNodeId && nodes.some((n) => n.id === focusNodeId)) {
      const pos = nodePosMap[focusNodeId];
      if (visibleIdSet.has(focusNodeId)) {
        setSelectedId(focusNodeId);
      }
      if (pos) {
        const nextScale = clamp(Math.max(cameraRef.current.scale, 1.15), MIN_ZOOM, MAX_ZOOM);
        setCamera({
          scale: nextScale,
          tx: -pos.x * nextScale,
          ty: -pos.y * nextScale,
        });
      }
      didInitialFitRef.current[tab] = true;
      onFocusConsumed?.();
      return;
    }

    if (!didInitialFitRef.current[tab]) {
      fitVisibleIslands();
      didInitialFitRef.current[tab] = true;
    }
  }, [tab, focusNodeId, nodes, nodePosMap, visibleIdSet, containerSize.w, containerSize.h, fitVisibleIslands, onFocusConsumed]);

  // Clear selection if switching tabs and selected node does not belong to current tab
  useEffect(() => {
    if (selectedId && !nodes.some((n) => n.id === selectedId)) {
      setSelectedId(null);
    }
  }, [tab, nodes, selectedId]);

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
      e.preventDefault();
      e.stopPropagation();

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
  }, [clientToSvg]);

  // Edges ONLY between visible nodes (solid prereqs + dashed amber unlockAnyOf convergence links)
  const edges = useMemo(() => {
    const list: Array<{
      id: string;
      from: { x: number; y: number };
      to: { x: number; y: number };
      kind: 'prereq' | 'anyOf';
      state: 'owned' | 'available' | 'locked';
    }> = [];

    for (const target of visibleNodes) {
      const toPos = nodePosMap[target.id];
      if (!toPos) continue;
      const targetOwned = ownedSet.has(target.id);

      for (const pid of target.prereq ?? []) {
        if (!visibleIdSet.has(pid)) continue;
        const fromPos = nodePosMap[pid];
        if (!fromPos) continue;
        const pOwned = ownedSet.has(pid);
        list.push({
          id: `p:${pid}->${target.id}`,
          from: fromPos,
          to: toPos,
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
          kind: 'anyOf',
          state: targetOwned && aOwned ? 'owned' : aOwned ? 'available' : 'locked',
        });
      }
    }
    return list;
  }, [visibleNodes, visibleIdSet, nodePosMap, ownedSet]);

  const query = searchQuery.trim().toLowerCase();
  const hasActiveFilter = domainFilter !== 'all' || query.length > 0;

  const matchesFilter = useCallback(
    (node: V3SkillNode) => {
      if (domainFilter !== 'all' && node.domain !== domainFilter) return false;
      if (!query) return true;
      return (
        node.name.toLowerCase().includes(query) ||
        node.desc.toLowerCase().includes(query) ||
        DOMAIN_META[node.domain].label.toLowerCase().includes(query)
      );
    },
    [domainFilter, query]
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

  const interactionPartnerMap = useMemo(() => {
    const map = new Map<string, 'synergy' | 'friction'>();
    if (!activeInteractionNodeId) return map;
    const summary = getConnectedInteractionNodeIds(activeInteractionNodeId, state.unlockedNodes);
    const entries = getSynergiesForNode(activeInteractionNodeId, state.unlockedNodes);
    for (const pid of summary.sameTabPartnerIds) {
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

  const selectedCrossTabPartners = useMemo(() => {
    if (!selectedNode) return [];
    const summary = getConnectedInteractionNodeIds(selectedNode.id, state.unlockedNodes);
    const seen = new Set<string>();
    return summary.crossTabPartners.filter((cp) => {
      if (seen.has(cp.nodeId)) return false;
      const target = NODE_MAP[cp.nodeId];
      if (!target) return false;
      // Strict anti-spoiler: only show already owned or visible partner nodes
      if (!ownedSet.has(cp.nodeId) && !isNodeVisibleInFog(state, target)) return false;
      seen.add(cp.nodeId);
      return true;
    });
  }, [selectedNode, state, ownedSet]);

  const sectorLabels = useMemo(() => {
    const groups = new Map<DomainId, { sumX: number; minY: number; count: number }>();
    for (const node of visibleNodes) {
      if (!discoveredDomains.includes(node.domain)) continue;
      const pos = nodePosMap[node.id];
      if (!pos) continue;
      const prev = groups.get(node.domain) ?? { sumX: 0, minY: Infinity, count: 0 };
      prev.sumX += pos.x;
      if (pos.y < prev.minY) prev.minY = pos.y;
      prev.count += 1;
      groups.set(node.domain, prev);
    }
    const labels: Array<{ domain: DomainId; cx: number; cy: number; count: number }> = [];
    for (const [domain, g] of groups.entries()) {
      if (g.count < 2) continue;
      labels.push({
        domain,
        cx: g.sumX / g.count,
        cy: g.minY - HEX_SIZE - 18,
        count: g.count,
      });
    }
    return labels;
  }, [visibleNodes, discoveredDomains, nodePosMap]);

  const jumpToCluster = useCallback(
    (domain: DomainId) => {
      const clusterNodes = visibleNodes.filter((n) => n.domain === domain);
      if (clusterNodes.length === 0) return;
      let sumX = 0;
      let sumY = 0;
      for (const n of clusterNodes) {
        const p = nodePosMap[n.id];
        if (!p) continue;
        sumX += p.x;
        sumY += p.y;
      }
      const cx = sumX / clusterNodes.length;
      const cy = sumY / clusterNodes.length;
      const nextScale = clamp(Math.max(cameraRef.current.scale, 0.9), MIN_ZOOM, MAX_ZOOM);
      setCamera({
        scale: nextScale,
        tx: -cx * nextScale,
        ty: -cy * nextScale,
      });
    },
    [visibleNodes, nodePosMap]
  );

  // Keyboard shortcut: Enter buys selected node if affordable; Escape closes detail/popover
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (searchOpen) {
          setSearchOpen(false);
        } else if (selectedId) {
          setSelectedId(null);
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
  }, [selectedNode, selectedCheck, searchOpen, selectedId, onBuyNode]);

  // Pointer drag + 2-finger pinch zoom handlers
  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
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
    [visibleBounds]
  );

  const showLabels = camera.scale >= LABEL_ZOOM_THRESHOLD;
  const ownedInTab = visibleNodes.filter((n) => ownedSet.has(n.id)).length;
  const buyableInTab = visibleNodes.filter((n) => nodeCheckMap[n.id]?.canBuy).length;

  // Render clean detail content (reused by desktop sidebar and mobile bottom-sheet)
  const renderDetailBody = () => {
    if (!selectedNode || !selectedCheck) return null;
    const meta = DOMAIN_META[selectedNode.domain];
    const NodeIcon = getNodeIcon(selectedNode);

    const missingPrereqs = selectedCheck.missingPrereqs ?? [];
    const missingAnyOf = selectedCheck.missingUnlockAnyOf ?? [];
    const missingCrossTab = selectedCheck.missingCrossTabPrereqs ?? [];
    const missingGate = selectedCheck.missingEventGate;
    const dirtyCashAvailable = state.domainSystems?.mafia?.dirtyEur ?? 0;

    return (
      <>
        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5">
          {/* Header: Icon + Domain accent + Title */}
          <div className="flex items-start gap-3">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border shadow-inner"
              style={{
                backgroundColor: meta.bg,
                borderColor: meta.border,
                color: meta.text,
              }}
            >
              <NodeIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span
                  className="text-[10px] font-bold uppercase tracking-wider"
                  style={{ color: meta.text }}
                >
                  {meta.label}
                </span>
                {selectedNode.tileKind && selectedNode.tileKind !== 'standard' && (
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
              onClick={() => setSelectedId(null)}
              className="shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
              aria-label="Schließen"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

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

          {/* Active Synergy Bonus (never spoils undiscovered ones) */}
          {selectedPositiveSynergies.length > 0 && (
            <div className="space-y-1">
              {selectedPositiveSynergies.map((entry) => (
                <div
                  key={entry.synergy.id}
                  className="flex items-center gap-2 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{entry.synergy.name}</div>
                    {entry.synergy.comboName && (
                      <div className="truncate text-[10px] text-amber-300/75">
                        Kombo: {entry.synergy.comboName}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Active Soft Friction Reactions (never locks tiles!) */}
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
                        Weiche Reibung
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

          {/* Visible Cross-Tab Synergy/Friction Partners (anti-spoiler safe) */}
          {selectedCrossTabPartners.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-cyan-500/25 bg-cyan-950/20 px-3 py-2 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-cyan-200">
                <GitMerge className="h-3.5 w-3.5 text-cyan-400" />
                Wechselwirkungen in anderen Bereichen
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedCrossTabPartners.map((cp) => {
                  const target = NODE_MAP[cp.nodeId];
                  if (!target) return null;
                  return (
                    <button
                      key={cp.nodeId}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onJumpToNode(target.tab, target.id);
                      }}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                        cp.isFriction
                          ? 'border-rose-400/40 bg-rose-950/40 text-rose-200 hover:border-rose-300'
                          : 'border-cyan-400/35 bg-slate-900/90 text-cyan-100 hover:border-cyan-300'
                      }`}
                    >
                      <span className="truncate max-w-[140px]">{target.name}</span>
                      <span className="text-[10px] opacity-70">({TAB_LABELS[target.tab]})</span>
                      <ArrowRight className="h-3 w-3 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Event Gate Hint (plain German) */}
          {!selectedOwned && missingGate && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-950/25 px-3 py-2 text-xs text-amber-200">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>{EVENT_GATE_HINTS[missingGate] ?? 'Wird durch ein Ereignis freigeschaltet.'}</span>
            </div>
          )}

          {/* Missing Convergence Path (unlockAnyOf) — plain German, no raw IDs */}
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
                          if (target.tab === tab) {
                            setSelectedId(id);
                            const p = nodePosMap[id];
                            if (p) {
                              setCamera((prev) => ({
                                scale: prev.scale,
                                tx: -p.x * prev.scale,
                                ty: -p.y * prev.scale,
                              }));
                            }
                          } else {
                            onJumpToNode(target.tab, target.id);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/90 px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:border-amber-400/70 hover:text-amber-200"
                      >
                        {target.name}
                      </button>
                    );
                  })}
                {missingAnyOf.some((id) => !visibleIdSet.has(id) && !ownedSet.has(id)) && (
                  <span className="self-center text-[11px] italic text-slate-400">
                    oder einen noch unentdeckten Zweig
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Missing Standard Prerequisites (same tab) */}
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
                        setSelectedId(pid);
                        const p = nodePosMap[pid];
                        if (p) {
                          setCamera((prev) => ({
                            scale: prev.scale,
                            tx: -p.x * prev.scale,
                            ty: -p.y * prev.scale,
                          }));
                        }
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

          {/* Missing Cross-Tab Requirements (clickable jump pill if visible/owned) */}
          {!selectedOwned && missingCrossTab.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
              <div className="font-semibold text-slate-400">Aus anderem Bereich benötigt:</div>
              {missingCrossTab.map((cid) => {
                const target = NODE_MAP[cid];
                const isRevealedCross =
                  target && (ownedSet.has(cid) || isNodeVisibleInFog(state, target));
                return isRevealedCross && target ? (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onJumpToNode(target.tab, target.id);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-left text-[11px] font-medium text-slate-200 transition hover:border-amber-400/60 hover:text-amber-200"
                  >
                    <span className="truncate">
                      {target.name}
                      <span className="ml-1 text-slate-400">({TAB_LABELS[target.tab]})</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  </button>
                ) : (
                  <div
                    key={cid}
                    className="rounded-md bg-slate-900/70 px-2.5 py-1.5 text-[11px] text-slate-400"
                  >
                    Fortschritt in{' '}
                    <span className="text-slate-300">
                      {target ? TAB_LABELS[target.tab] : 'einem anderen Bereich'}
                    </span>{' '}
                    nötig
                  </div>
                );
              })}
            </div>
          )}

          {/* Soft Physics Warnings (natural German) */}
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
              {selectedCheck.canBuy ? 'Erforschen' : (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  {missingGate
                    ? 'Ereignis fehlt'
                    : missingCrossTab.length > 0 || missingPrereqs.length > 0 || missingAnyOf.length > 0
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
        .hex-fog-node {
          animation: hexFogReveal 380ms ease-out both;
        }
      `}</style>

      {/* Main Full-Height Spacious Hex Canvas over shimmering live WorldMap */}
      <div
        ref={svgWrapRef}
        data-tour="skill-tree-canvas"
        className="canvas-zoom-surface relative min-h-0 flex-1 cursor-grab select-none overflow-hidden active:cursor-grabbing"
        style={{
          backgroundColor: 'rgba(8, 13, 24, 0.22)',
          backgroundImage:
            'radial-gradient(ellipse at 50% 48%, rgba(30,41,59,0.22) 0%, rgba(2,6,23,0.48) 80%), linear-gradient(rgba(148,163,184,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.06) 1px, transparent 1px)',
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
            if (!gestureRef.current.moved) {
              setSelectedId(null);
              setSearchOpen(false);
            }
          }}
        >
          <defs>
            <radialGradient id="hex-shield-halo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.16" />
              <stop offset="72%" stopColor="#f59e0b" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
            </radialGradient>
            <filter id="hex-node-glow" x="-35%" y="-35%" width="170%" height="170%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <g transform={`translate(${camera.tx}, ${camera.ty}) scale(${camera.scale})`}>
            {/* Single calm halo around the central Gastro/Industrie core (no spoiler island rings!) */}
            <g fill="none" stroke="rgba(148,163,184,0.08)" strokeWidth={1.2} pointerEvents="none">
              <circle cx={0} cy={0} r={215} strokeDasharray="4 6" />
              <circle cx={0} cy={0} r={345} strokeOpacity={0.5} />
            </g>

            {/* Special Visual Clue on specials tab: Legal Shield Cluster */}
            {legalShieldCluster && (
              <g pointerEvents="none" className="hex-fog-node">
                <circle
                  cx={legalShieldCluster.cx}
                  cy={legalShieldCluster.cy}
                  r={legalShieldCluster.r}
                  fill="url(#hex-shield-halo)"
                  stroke="#fbbf24"
                  strokeWidth={2}
                  strokeOpacity={0.42}
                  strokeDasharray="8 6"
                />
                <text
                  x={legalShieldCluster.cx}
                  y={legalShieldCluster.cy + legalShieldCluster.r + 22}
                  textAnchor="middle"
                  fill="#fde68a"
                  fillOpacity={0.82}
                  fontSize={13}
                  fontWeight={700}
                  letterSpacing="0.06em"
                >
                  Rechtlicher Schutzraum
                </text>
              </g>
            )}

            {/* Edges (only between visible nodes) */}
            <g pointerEvents="none">
              {edges.map((edge) => {
                const isAnyOf = edge.kind === 'anyOf';
                const stroke = isAnyOf
                  ? edge.state === 'owned'
                    ? '#fbbf24'
                    : '#f59e0b'
                  : edge.state === 'owned'
                  ? '#f59e0b'
                  : edge.state === 'available'
                  ? '#94a3b8'
                  : '#334155';
                const width = isAnyOf
                  ? edge.state === 'owned'
                    ? 2.8
                    : 2.0
                  : edge.state === 'owned'
                  ? 2.8
                  : edge.state === 'available'
                  ? 2.0
                  : 1.4;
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
                    strokeOpacity={isAnyOf ? 0.72 : edge.state === 'owned' ? 0.92 : edge.state === 'available' ? 0.78 : 0.45}
                  />
                );
              })}
            </g>

            {/* Calm Sector Labels ONLY for discovered domains */}
            <g pointerEvents="none">
              {sectorLabels.map((lbl) => {
                const meta = DOMAIN_META[lbl.domain];
                return (
                  <g key={`lbl_${lbl.domain}`} transform={`translate(${lbl.cx}, ${lbl.cy})`}>
                    <text
                      textAnchor="middle"
                      fill={meta.text}
                      fillOpacity={0.78}
                      fontSize={12.5}
                      fontWeight={800}
                      letterSpacing="0.08em"
                      stroke="#0b111c"
                      strokeWidth={4}
                      paintOrder="stroke"
                      strokeLinejoin="round"
                    >
                      {meta.short.toUpperCase()}
                    </text>
                  </g>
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
                const meta = DOMAIN_META[node.domain];
                const isSelected = node.id === selectedId;
                const interactionKind = interactionPartnerMap.get(node.id) ?? null;
                const isAffordable = Boolean(!owned && check?.canBuy);
                const dimmed = hasActiveFilter && !matchesFilter(node);
                const Icon = getNodeIcon(node);
                const kind: TileKind = node.tileKind ?? 'standard';
                const tileScale = kind === 'keystone' ? 1.1 : 1.0;

                const fill = owned
                  ? meta.color
                  : isAffordable
                  ? '#1e293b'
                  : kind === 'bridge'
                  ? '#13202e'
                  : '#141c2b';
                const fillOpacity = owned ? 0.28 : isAffordable ? 0.96 : 0.92;
                const stroke = owned
                  ? meta.border
                  : isAffordable
                  ? '#fef08a'
                  : kind === 'bridge'
                  ? '#22d3ee'
                  : kind === 'keystone'
                  ? '#facc15'
                  : kind === 'core'
                  ? meta.border
                  : '#475569';
                const strokeWidth = owned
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

                const labelLines = showLabels ? shortenLabel(node.name) : [];

                return (
                  <g
                    key={node.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    opacity={dimmed ? 0.16 : 1}
                    className="hex-fog-node cursor-pointer transition-opacity duration-200"
                    onMouseEnter={() => setHoveredId(node.id)}
                    onMouseLeave={() => setHoveredId((prev) => (prev === node.id ? null : prev))}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (gestureRef.current.moved) return;
                      soundEngine.playClick();
                      setSelectedId(node.id);
                      setSearchOpen(false);
                    }}
                  >
                    {/* Crisp selection halo */}
                    {isSelected && (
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

                    {/* Synergy / Soft-Friction Interaction Highlight Ring */}
                    {interactionKind && !isSelected && (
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
                      className={isAffordable ? 'hex-buyable-pulse' : undefined}
                      filter={owned ? 'url(#hex-node-glow)' : undefined}
                    />

                    {/* Subtle inner rim for crisp Rebel Inc. depth */}
                    <polygon
                      points={HEX_POINTS_INNER}
                      fill={owned ? meta.color : 'none'}
                      fillOpacity={owned ? 0.16 : 0}
                      stroke={
                        owned
                          ? '#ffffff'
                          : isAffordable
                          ? '#f59e0b'
                          : kind === 'keystone'
                          ? '#facc15'
                          : kind === 'core'
                          ? meta.border
                          : '#334155'
                      }
                      strokeOpacity={owned ? 0.25 : isAffordable ? 0.45 : kind === 'keystone' || kind === 'core' ? 0.55 : 0.35}
                      strokeWidth={kind === 'keystone' || kind === 'core' ? 1.4 : 0.9}
                      transform={tileScale !== 1 ? `scale(${tileScale})` : undefined}
                      pointerEvents="none"
                    />

                    {/* Centered Crisp Lucide Icon */}
                    <g transform="translate(-12, -12)" pointerEvents="none">
                      <Icon
                        className="h-6 w-6"
                        width={24}
                        height={24}
                        color={owned ? '#f8fafc' : isAffordable ? '#fde68a' : '#94a3b8'}
                        strokeWidth={owned || isAffordable ? 2.1 : 1.8}
                      />
                    </g>

                    {/* Tiny Bridge badge dot (bottom-center) */}
                    {kind === 'bridge' && (
                      <g transform="translate(0, 26)" pointerEvents="none">
                        <circle r={6.5} fill="#0e7490" stroke="#0b111c" strokeWidth={1.6} />
                        <GitMerge className="h-3 w-3" x={-4.5} y={-4.5} width={9} height={9} color="#cffafe" />
                      </g>
                    )}

                    {/* Tiny Keystone badge dot (bottom-center) */}
                    {kind === 'keystone' && (
                      <g transform="translate(0, 28)" pointerEvents="none">
                        <circle r={7} fill="#a16207" stroke="#0b111c" strokeWidth={1.6} />
                        <Star className="h-3 w-3" x={-4.5} y={-4.5} width={9} height={9} color="#fef08a" fill="#fef08a" />
                      </g>
                    )}

                    {/* Tiny top-right check dot when owned */}
                    {owned && (
                      <g transform="translate(22, -22)" pointerEvents="none">
                        <circle r={7} fill={meta.color} stroke="#0b111c" strokeWidth={2} />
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

                    {/* Subtle top-left badge for nodes unlocking Facility Modules or Specializations */}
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

                    {/* Text Label ONLY when zoomed in (scale >= 1.6) */}
                    {showLabels && (
                      <g pointerEvents="none">
                        {labelLines.map((line, idx) => (
                          <text
                            key={idx}
                            y={HEX_SIZE + 13 + idx * 11.5}
                            textAnchor="middle"
                            fill={owned ? '#f8fafc' : isAffordable ? '#fef3c7' : '#cbd5e1'}
                            fontSize={10.5}
                            fontWeight={600}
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

        {/* Anti-Spoiler Pfad-Schnellsprung-Leiste (only discovered domains!) */}
        {discoveredDomains.length > 1 && (
          <div
            className="absolute left-16 right-3 top-3 z-20 flex max-w-[calc(100vw-88px)] items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none md:max-w-[calc(100%-390px)]"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            {discoveredDomains.map((dom) => {
              const hasVisible = visibleNodes.some((n) => n.domain === dom);
              if (!hasVisible) return null;
              const meta = DOMAIN_META[dom];
              const DomIcon = DOMAIN_ICONS[dom];
              const isActive = domainFilter === dom;
              return (
                <button
                  key={`jump_${dom}`}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    jumpToCluster(dom);
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-bold shadow-md backdrop-blur-md transition hover:brightness-110"
                  style={{
                    borderColor: isActive ? meta.border : 'rgba(51,65,85,0.8)',
                    backgroundColor: isActive ? meta.bg : 'rgba(15,23,42,0.85)',
                    color: meta.text,
                  }}
                  title={`Zu ${meta.label} springen`}
                >
                  <DomIcon className="h-3 w-3" />
                  <span>{meta.short}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Minimal Floating Search Button & Popover (Top-Left) */}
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
                  placeholder={`${TAB_LABELS[tab]} durchsuchen…`}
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

              {/* Domain chips ONLY for discovered domains */}
              {discoveredDomains.length > 1 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setDomainFilter('all');
                    }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      domainFilter === 'all'
                        ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                        : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:text-white'
                    }`}
                  >
                    Alle
                  </button>
                  {discoveredDomains.map((dom) => {
                    const meta = DOMAIN_META[dom];
                    const active = domainFilter === dom;
                    return (
                      <button
                        key={dom}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          setDomainFilter(dom);
                        }}
                        className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition"
                        style={{
                          borderColor: active ? meta.border : 'rgba(51,65,85,0.85)',
                          backgroundColor: active ? meta.bg : 'rgba(15,23,42,0.7)',
                          color: active ? meta.text : '#cbd5e1',
                        }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        {meta.short}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mt-2.5 flex items-center justify-between border-t border-slate-800 pt-2 text-[11px] text-slate-400">
                <span>
                  Aktiv: <strong className="text-emerald-300">{ownedInTab}</strong>
                </span>
                <span>
                  Bereit: <strong className="text-amber-300">{buyableInTab}</strong>
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Tiny Floating Zoom Controls (Bottom-Left) */}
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
              fitVisibleIslands();
            }}
            className="ml-0.5 inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-slate-200 transition hover:bg-slate-800 hover:text-amber-200"
            title="Zentrieren"
          >
            <Compass className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Zentrieren</span>
          </button>
        </div>

        {/* Compact Minimap (Bottom-Right, hidden on small portrait screens) */}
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
              const meta = DOMAIN_META[n.domain];
              const isSel = n.id === selectedId;
              return (
                <circle
                  key={n.id}
                  cx={p.x}
                  cy={p.y}
                  r={isSel ? 24 : owned ? 18 : 14}
                  fill={owned ? meta.color : canBuy ? '#fbbf24' : '#475569'}
                  opacity={owned ? 1 : canBuy ? 0.95 : 0.7}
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

        {/* Portrait Bottom-Sheet Detail Card (< 768px) */}
        {selectedNode && (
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
      {selectedNode && (
        <aside className="hidden w-[300px] shrink-0 flex-col border-l border-slate-700/80 bg-slate-950/86 shadow-2xl backdrop-blur-md md:flex">
          {renderDetailBody()}
        </aside>
      )}
    </div>
  );
};

export default HexSkillTree;
