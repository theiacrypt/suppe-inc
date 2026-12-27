import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Cog,
  Compass,
  Euro,
  FlaskConical,
  Link2,
  Lock,
  Megaphone,
  Search,
  ShieldCheck,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  NODE_MAP,
  PRESSURE_MAP,
  SYSTEM_TAG_MAP,
  TREES_BY_TAB,
} from '../data';
import { checkNodePurchase } from '../engine/gearEngine';
import { getSynergiesForNode } from '../engine/synergyEngine';
import { soundEngine } from '../engine/sound';
import { DOMAIN_META } from '../types/game';
import type {
  DomainId,
  GameState,
  NodeMods,
  SkillNodeData,
  TabId,
} from '../types/game';

interface HexSkillTreeProps {
  state: GameState;
  tab: TabId;
  focusNodeId?: string | null;
  onFocusConsumed?: () => void;
  onBuyNode: (nodeId: string) => void;
  onJumpToNode: (tab: TabId, nodeId: string) => void;
}

const HEX_SIZE = 44;
const SQRT3 = Math.sqrt(3);

const HEX_POINTS = Array.from({ length: 6 }, (_, i) => {
  const angle = (Math.PI / 180) * (60 * i - 30);
  return `${(HEX_SIZE * Math.cos(angle)).toFixed(2)},${(HEX_SIZE * Math.sin(angle)).toFixed(2)}`;
}).join(' ');

const HEX_POINTS_INNER = Array.from({ length: 6 }, (_, i) => {
  const angle = (Math.PI / 180) * (60 * i - 30);
  const r = HEX_SIZE - 5;
  return `${(r * Math.cos(angle)).toFixed(2)},${(r * Math.sin(angle)).toFixed(2)}`;
}).join(' ');

function axialToPixel(q: number, r: number): { x: number; y: number } {
  return {
    x: HEX_SIZE * 1.12 * SQRT3 * (q + r / 2),
    y: HEX_SIZE * 1.12 * 1.5 * r,
  };
}

function shortenTitle(name: string): string[] {
  const words = name.split(/\s+/);
  if (words.length === 1) {
    return [name.length > 12 ? name.slice(0, 11) + '…' : name];
  }
  const line1 = words[0];
  const rest = words.slice(1).join(' ');
  const t1 = line1.length > 11 ? line1.slice(0, 10) + '…' : line1;
  const t2 = rest.length > 11 ? rest.slice(0, 10) + '…' : rest;
  return [t1, t2];
}

const MOD_LABELS: Record<keyof NodeMods, string> = {
  demand: 'Nachfrage',
  prestige: 'Prestige',
  revenueMult: 'Umsatz',
  opCostMult: 'Betriebskosten',
  rndRate: 'F&E-Rate',
  infRate: 'Einfluss-Rate',
  expansionSpeed: 'Expansion',
  spoilageReduction: 'Verderbsschutz',
  fastFoodBreak: 'Fast-Food-Bruch',
};

const TAB_LABELS: Record<TabId, string> = {
  rezept: 'Rezept',
  infrastruktur: 'Infrastruktur',
  specials: 'Specials',
};

const EVENT_GATE_LABELS: Record<string, string> = {
  evt_militaer_anfrage: 'Militär-Anfrage (Druck 100%)',
  evt_unterwelt_angebot: 'Unterwelt-Angebot (Druck 100%)',
  evt_guru_resonanz: 'Guru-Resonanz (Druck 100%)',
  evt_raumfahrt_interesse: 'Raumfahrt-Interesse (Druck 100%)',
};

export const HexSkillTree: React.FC<HexSkillTreeProps> = ({
  state,
  tab,
  focusNodeId,
  onFocusConsumed,
  onBuyNode,
  onJumpToNode,
}) => {
  const tree = TREES_BY_TAB[tab];
  const nodes = tree.nodes;

  const [selectedId, setSelectedId] = useState<string>(nodes[0]?.id ?? '');
  const [searchQuery, setSearchQuery] = useState('');
  const [domainFilter, setDomainFilter] = useState<'all' | DomainId>('all');

  // Pan & Zoom state
  const [zoom, setZoom] = useState(0.88);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    moved: boolean;
  }>({ active: false, startX: 0, startY: 0, origPanX: 0, origPanY: 0, moved: false });
  const svgWrapRef = useRef<HTMLDivElement | null>(null);

  const ownedSet = useMemo(() => new Set(state.unlockedNodes), [state.unlockedNodes]);

  const nodePosMap = useMemo(() => {
    const map: Record<string, { x: number; y: number }> = {};
    for (const n of nodes) {
      map[n.id] = axialToPixel(n.q, n.r);
    }
    return map;
  }, [nodes]);

  // Reset selection when switching tab (unless focusNodeId overrides)
  useEffect(() => {
    if (focusNodeId && nodes.some((n) => n.id === focusNodeId)) {
      const pos = nodePosMap[focusNodeId];
      setSelectedId(focusNodeId);
      if (pos) {
        setPan({ x: -pos.x * zoom, y: -pos.y * zoom });
      }
      onFocusConsumed?.();
      return;
    }
    if (!nodes.some((n) => n.id === selectedId)) {
      setSelectedId(nodes[0]?.id ?? '');
      setPan({ x: 0, y: 0 });
    }
  }, [tab, focusNodeId, nodes, nodePosMap, selectedId, onFocusConsumed, zoom]);

  // Compute node purchase checks & fog-of-war state
  const nodeInfoMap = useMemo(() => {
    const map: Record<
      string,
      {
        owned: boolean;
        fog: 'visible' | 'mystery' | 'hidden';
        check: ReturnType<typeof checkNodePurchase>;
        hasCrossTab: boolean;
      }
    > = {};

    for (const n of nodes) {
      const owned = ownedSet.has(n.id);
      const anyParentOwned = n.prereq.length === 0 || n.prereq.some((pid) => ownedSet.has(pid));
      const check = checkNodePurchase(state, n.id);
      let fog: 'visible' | 'mystery' | 'hidden' = 'visible';
      if (n.secret && !owned) {
        fog = anyParentOwned ? 'mystery' : 'hidden';
      }
      map[n.id] = {
        owned,
        fog,
        check,
        hasCrossTab: Boolean(n.crossTabPrereq && n.crossTabPrereq.length > 0),
      };
    }
    return map;
  }, [nodes, ownedSet, state]);

  // Prerequisite edges inside current tab
  const edges = useMemo(() => {
    const list: Array<{
      id: string;
      from: { x: number; y: number };
      to: { x: number; y: number };
      state: 'owned' | 'available' | 'locked';
      hidden: boolean;
    }> = [];

    for (const target of nodes) {
      const toPos = nodePosMap[target.id];
      const tInfo = nodeInfoMap[target.id];
      for (const pid of target.prereq) {
        const fromPos = nodePosMap[pid];
        if (!fromPos || !toPos) continue;
        const pOwned = ownedSet.has(pid);
        const edgeState =
          tInfo.owned && pOwned ? 'owned' : pOwned ? 'available' : 'locked';
        list.push({
          id: `${pid}->${target.id}`,
          from: fromPos,
          to: toPos,
          state: edgeState,
          hidden: tInfo.fog === 'hidden',
        });
      }
    }
    return list;
  }, [nodes, nodePosMap, nodeInfoMap, ownedSet]);

  const query = searchQuery.trim().toLowerCase();

  const matchesFilter = useCallback(
    (node: SkillNodeData) => {
      const info = nodeInfoMap[node.id];
      if (domainFilter !== 'all' && node.domain !== domainFilter) return false;
      if (!query) return true;
      if (info?.fog !== 'visible') return false;
      return (
        node.name.toLowerCase().includes(query) ||
        node.desc.toLowerCase().includes(query) ||
        (node.tags ?? []).some((t) =>
          (SYSTEM_TAG_MAP[t]?.name ?? t).toLowerCase().includes(query)
        )
      );
    },
    [domainFilter, query, nodeInfoMap]
  );

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedId) ?? nodes[0] ?? null,
    [nodes, selectedId]
  );

  const selectedInfo = selectedNode ? nodeInfoMap[selectedNode.id] : null;
  const selectedSynergies = useMemo(
    () => (selectedNode ? getSynergiesForNode(selectedNode.id, state.unlockedNodes) : []),
    [selectedNode, state.unlockedNodes]
  );

  // Keyboard shortcut: Enter buys currently selected node if canBuy
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      if (selectedNode && selectedInfo?.check.canBuy) {
        e.preventDefault();
        soundEngine.playBubble();
        onBuyNode(selectedNode.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedNode, selectedInfo, onBuyNode]);

  // Pointer drag handlers
  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 4) {
      dragRef.current.moved = true;
    }
    setPan({
      x: dragRef.current.origPanX + dx,
      y: dragRef.current.origPanY + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    dragRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((prev) => Math.max(0.35, Math.min(2.1, prev * factor)));
  };

  const handleResetView = () => {
    soundEngine.playClick();
    setZoom(0.88);
    setPan({ x: 0, y: 0 });
  };

  const ownedInTab = nodes.filter((n) => ownedSet.has(n.id)).length;
  const buyableInTab = nodes.filter((n) => nodeInfoMap[n.id]?.check.canBuy).length;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-slate-950 lg:flex-row">
      {/* Left Canvas */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Top Toolbar */}
        <div className="z-10 flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900/95 px-3 py-2 backdrop-blur">
          <div className="relative min-w-[180px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`${TAB_LABELS[tab]} durchsuchen…`}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-7 text-xs text-slate-100 outline-none placeholder:text-slate-500 focus:border-amber-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setDomainFilter('all');
              }}
              className={`rounded-full border px-2 py-1 text-[11px] font-semibold transition ${
                domainFilter === 'all'
                  ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-slate-800/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              Alle ({nodes.length})
            </button>
            {(Object.keys(DOMAIN_META) as DomainId[]).map((dom) => {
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
                  className="inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-semibold transition"
                  style={{
                    borderColor: active ? meta.border : 'rgba(51,65,85,0.85)',
                    backgroundColor: active ? meta.bg : 'rgba(15,23,42,0.75)',
                    color: active ? meta.text : '#94a3b8',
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

          <div className="ml-auto hidden items-center gap-3 text-[11px] text-slate-400 xl:flex">
            <span>
              Erforscht:{' '}
              <strong className="font-mono text-emerald-300">
                {ownedInTab}/{nodes.length}
              </strong>
            </span>
            <span>
              Kaufbar:{' '}
              <strong className="font-mono text-amber-300">{buyableInTab}</strong>
            </span>
          </div>
        </div>

        {/* SVG Hex Canvas */}
        <div
          ref={svgWrapRef}
          onWheel={handleWheel}
          className="relative flex-1 cursor-grab select-none overflow-hidden active:cursor-grabbing"
          style={{
            backgroundImage:
              'radial-gradient(circle at 50% 50%, rgba(245,158,11,0.06), transparent 62%), radial-gradient(rgba(148,163,184,0.12) 1px, transparent 1px)',
            backgroundSize: '100% 100%, 28px 28px',
          }}
        >
          <svg
            className="h-full w-full touch-none"
            viewBox="-640 -420 1280 840"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {/* Edges */}
              <g>
                {edges.map((edge) => {
                  if (edge.hidden) return null;
                  const stroke =
                    edge.state === 'owned'
                      ? '#f59e0b'
                      : edge.state === 'available'
                      ? '#64748b'
                      : '#1e293b';
                  const width =
                    edge.state === 'owned' ? 2.6 : edge.state === 'available' ? 1.8 : 1.1;
                  return (
                    <line
                      key={edge.id}
                      x1={edge.from.x}
                      y1={edge.from.y}
                      x2={edge.to.x}
                      y2={edge.to.y}
                      stroke={stroke}
                      strokeWidth={width}
                      strokeDasharray={edge.state === 'available' ? '5 4' : undefined}
                      strokeOpacity={edge.state === 'locked' ? 0.55 : 0.9}
                    />
                  );
                })}
              </g>

              {/* Hex Nodes */}
              <g>
                {nodes.map((node) => {
                  const pos = nodePosMap[node.id];
                  const info = nodeInfoMap[node.id];
                  const meta = DOMAIN_META[node.domain];
                  const isSelected = node.id === selectedId;
                  const isMatch = matchesFilter(node);
                  const dimmed = !isMatch && (domainFilter !== 'all' || query.length > 0);

                  const isAffordable = info.check.canBuy;
                  const prereqsMet =
                    !info.owned && info.check.missingPrereqs.length === 0;
                  const isBlockedBuyable = prereqsMet && !isAffordable;

                  let fill = '#0f172a';
                  let stroke = '#334155';
                  let strokeWidth = 1.6;
                  let glowClass = '';
                  let nodeOpacity = dimmed ? 0.18 : 1;

                  if (info.fog === 'hidden') {
                    fill = 'rgba(15,23,42,0.35)';
                    stroke = '#1e293b';
                    strokeWidth = 1;
                    nodeOpacity = dimmed ? 0.08 : 0.35;
                  } else if (info.fog === 'mystery') {
                    fill = '#0b1120';
                    stroke = '#64748b';
                    strokeWidth = 1.6;
                  } else if (info.owned) {
                    fill = meta.bg.replace('0.16', '0.32').replace('0.18', '0.34').replace('0.22', '0.38');
                    stroke = meta.border;
                    strokeWidth = 2.6;
                  } else if (isAffordable) {
                    fill = '#1c1917';
                    stroke = '#f59e0b';
                    strokeWidth = 2.8;
                    glowClass = 'hex-buyable-pulse';
                  } else if (isBlockedBuyable) {
                    fill = '#172033';
                    stroke = '#64748b';
                    strokeWidth = 2;
                  }

                  const lines =
                    info.fog === 'mystery'
                      ? ['???']
                      : info.fog === 'hidden'
                      ? ['']
                      : shortenTitle(node.name);

                  return (
                    <g
                      key={node.id}
                      transform={`translate(${pos.x}, ${pos.y})`}
                      opacity={nodeOpacity}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (dragRef.current.moved) return;
                        soundEngine.playClick();
                        setSelectedId(node.id);
                      }}
                    >
                      {/* Selection halo */}
                      {isSelected && (
                        <polygon
                          points={HEX_POINTS}
                          fill="none"
                          stroke="#fbbf24"
                          strokeWidth={4.5}
                          strokeOpacity={0.85}
                          transform="scale(1.1)"
                        />
                      )}

                      {/* Cross-tab dashed outer ring */}
                      {info.hasCrossTab && info.fog === 'visible' && (
                        <polygon
                          points={HEX_POINTS}
                          fill="none"
                          stroke="#22d3ee"
                          strokeWidth={1.6}
                          strokeDasharray="4 3"
                          transform="scale(1.06)"
                          opacity={info.owned ? 0.45 : 0.85}
                        />
                      )}

                      {/* Main hex */}
                      <polygon
                        points={HEX_POINTS}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={strokeWidth}
                        strokeDasharray={info.fog === 'mystery' ? '4 3' : undefined}
                        className={glowClass}
                      />

                      {/* Owned inner glow */}
                      {info.owned && (
                        <polygon
                          points={HEX_POINTS_INNER}
                          fill={meta.color}
                          fillOpacity={0.14}
                          stroke={meta.border}
                          strokeOpacity={0.35}
                          strokeWidth={0.8}
                        />
                      )}

                      {/* Label */}
                      {info.fog === 'mystery' ? (
                        <text
                          y={5}
                          textAnchor="middle"
                          fill="#94a3b8"
                          fontSize={16}
                          fontWeight={800}
                          letterSpacing={2}
                        >
                          ???
                        </text>
                      ) : info.fog === 'visible' ? (
                        <>
                          {lines.map((line, idx) => (
                            <text
                              key={idx}
                              y={lines.length === 1 ? 3 : idx === 0 ? -3 : 9}
                              textAnchor="middle"
                              fill={info.owned ? '#f8fafc' : isAffordable ? '#fef3c7' : '#cbd5e1'}
                              fontSize={9.5}
                              fontWeight={info.owned || isAffordable ? 700 : 500}
                            >
                              {line}
                            </text>
                          ))}
                          {/* Small corner status indicator */}
                          {info.owned && (
                            <circle
                              cx={0}
                              cy={-24}
                              r={5.5}
                              fill={meta.color}
                              stroke="#0f172a"
                              strokeWidth={1.5}
                            />
                          )}
                          {!info.owned && isAffordable && (
                            <circle
                              cx={0}
                              cy={-24}
                              r={4.5}
                              fill="#f59e0b"
                              stroke="#0f172a"
                              strokeWidth={1.2}
                            />
                          )}
                          {!info.owned && isBlockedBuyable && (
                            <text
                              y={-19}
                              textAnchor="middle"
                              fill={
                                info.check.missingEventGate
                                  ? '#f87171'
                                  : info.check.missingCrossTabPrereqs.length > 0
                                  ? '#22d3ee'
                                  : '#94a3b8'
                              }
                              fontSize={9.5}
                              fontWeight={700}
                            >
                              {info.check.missingEventGate
                                ? '!'
                                : info.check.missingCrossTabPrereqs.length > 0
                                ? '⇄'
                                : '●'}
                            </text>
                          )}
                          {/* Ring badge bottom */}
                          <text
                            y={25}
                            textAnchor="middle"
                            fill="#64748b"
                            fontSize={8}
                            fontFamily="monospace"
                          >
                            R{node.ring}
                          </text>
                        </>
                      ) : null}
                    </g>
                  );
                })}
              </g>
            </g>
          </svg>

          {/* Zoom Controls Overlay */}
          <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/90 p-1 shadow-lg backdrop-blur">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.1, z * 1.18))}
              className="rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-amber-300"
              title="Heranzoomen"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <span className="min-w-[44px] text-center font-mono text-[11px] text-slate-300">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.35, z * 0.85))}
              className="rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-amber-300"
              title="Herauszoomen"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              className="ml-0.5 inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:border-amber-500/50 hover:text-amber-200"
              title="Zentrieren"
            >
              <Compass className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>

          {/* Legend Overlay */}
          <div className="absolute bottom-3 right-3 hidden items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/85 px-3 py-1.5 text-[10px] text-slate-300 backdrop-blur sm:flex">
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full border border-amber-400 bg-amber-500/40" />
              Kaufbar
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full border border-emerald-400 bg-emerald-500/60" />
              Erforscht
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full border border-dashed border-cyan-400" />
              Cross-Tab
            </span>
            <span className="flex items-center gap-1">
              <span className="font-mono text-slate-400">???</span>
              Geheim
            </span>
          </div>
        </div>
      </div>

      {/* Right Node & Gear Inspector Sidebar */}
      <aside className="flex w-full shrink-0 flex-col border-t border-slate-800 bg-slate-900/95 lg:w-[370px] lg:border-l lg:border-t-0">
        {selectedNode && selectedInfo ? (
          <>
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {selectedInfo.fog !== 'visible' ? (
                /* Mystery Fog-of-War Inspector */
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full border border-slate-600 bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                      Geheimer Knoten
                    </span>
                    <span className="font-mono text-xs text-slate-500">
                      Ring {selectedNode.ring}
                    </span>
                  </div>
                  <h2 className="text-xl font-black text-slate-200">???</h2>
                  <p className="rounded-xl border border-dashed border-slate-700 bg-slate-950/70 p-3.5 text-sm leading-relaxed text-slate-400">
                    {selectedInfo.fog === 'mystery'
                      ? 'Dieser geheime Zweig wurde entdeckt, seine genauen Auswirkungen enthüllen sich erst nach der Erforschung.'
                      : 'Noch tief im Nebel verborgen. Erforschen Sie zunächst die vorgelagerten Knoten.'}
                  </p>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs">
                    <div className="font-semibold text-slate-300">Hinweis</div>
                    <div className="mt-1 text-slate-400">
                      Domäne:{' '}
                      <strong
                        style={{ color: DOMAIN_META[selectedNode.domain].text }}
                      >
                        {DOMAIN_META[selectedNode.domain].label}
                      </strong>
                    </div>
                  </div>

                  {/* Allow buying mystery nodes once prereqs/eventGate/resources are met! */}
                  {selectedNode.eventGate && selectedInfo.check.missingEventGate && (
                    <div className="rounded-xl border border-red-500/40 bg-red-950/25 p-3 text-xs text-red-200">
                      <div className="flex items-center gap-1.5 font-bold">
                        <Lock className="h-3.5 w-3.5" />
                        Ereignis-Tor gesperrt
                      </div>
                      <p className="mt-1 text-red-300/90">
                        {EVENT_GATE_LABELS[selectedNode.eventGate] ?? selectedNode.eventGate}
                      </p>
                    </div>
                  )}

                  {selectedInfo.fog === 'mystery' && (
                    <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs">
                      <div className="font-bold uppercase tracking-wider text-slate-400">
                        Kosten
                      </div>
                      <div className="flex flex-wrap gap-2 font-mono">
                        <span
                          className={
                            state.eur >= selectedNode.cost.eur
                              ? 'text-emerald-300'
                              : 'text-red-300'
                          }
                        >
                          {selectedNode.cost.eur.toLocaleString('de-DE')} €
                        </span>
                        <span
                          className={
                            state.rnd >= selectedNode.cost.rnd
                              ? 'text-emerald-300'
                              : 'text-red-300'
                          }
                        >
                          {selectedNode.cost.rnd} F&E
                        </span>
                        <span
                          className={
                            state.inf >= selectedNode.cost.inf
                              ? 'text-emerald-300'
                              : 'text-red-300'
                          }
                        >
                          {selectedNode.cost.inf} INF
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Full Visible Node Inspector */
                <>
                  {/* Title & Badges */}
                  <div>
                    <div className="mb-2 flex flex-wrap items-center gap-1.5">
                      <span
                        className="rounded-full border px-2.5 py-0.5 text-[11px] font-bold"
                        style={{
                          borderColor: DOMAIN_META[selectedNode.domain].border,
                          backgroundColor: DOMAIN_META[selectedNode.domain].bg,
                          color: DOMAIN_META[selectedNode.domain].text,
                        }}
                      >
                        {DOMAIN_META[selectedNode.domain].label}
                      </span>
                      <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-300">
                        Ring {selectedNode.ring}
                      </span>
                      {selectedNode.secret && (
                        <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                          Geheim
                        </span>
                      )}
                      {selectedInfo.owned && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/50 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          <Check className="h-3 w-3" />
                          Erforscht
                        </span>
                      )}
                    </div>
                    <h2 className="text-xl font-black tracking-tight text-slate-100">
                      {selectedNode.name}
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                      {selectedNode.desc}
                    </p>
                  </div>

                  {/* Cost Grid */}
                  {!selectedInfo.owned && (
                    <div className="grid grid-cols-3 gap-2">
                      <div
                        className={`rounded-xl border p-2.5 text-center font-mono ${
                          state.eur >= selectedNode.cost.eur
                            ? 'border-emerald-500/35 bg-emerald-950/20 text-emerald-300'
                            : 'border-red-500/40 bg-red-950/25 text-red-300'
                        }`}
                      >
                        <Euro className="mx-auto mb-0.5 h-3.5 w-3.5" />
                        <div className="text-xs font-bold">
                          {selectedNode.cost.eur.toLocaleString('de-DE')}
                        </div>
                      </div>
                      <div
                        className={`rounded-xl border p-2.5 text-center font-mono ${
                          state.rnd >= selectedNode.cost.rnd
                            ? 'border-emerald-500/35 bg-emerald-950/20 text-emerald-300'
                            : 'border-red-500/40 bg-red-950/25 text-red-300'
                        }`}
                      >
                        <FlaskConical className="mx-auto mb-0.5 h-3.5 w-3.5" />
                        <div className="text-xs font-bold">{selectedNode.cost.rnd} F&E</div>
                      </div>
                      <div
                        className={`rounded-xl border p-2.5 text-center font-mono ${
                          state.inf >= selectedNode.cost.inf
                            ? 'border-emerald-500/35 bg-emerald-950/20 text-emerald-300'
                            : 'border-red-500/40 bg-red-950/25 text-red-300'
                        }`}
                      >
                        <Megaphone className="mx-auto mb-0.5 h-3.5 w-3.5" />
                        <div className="text-xs font-bold">{selectedNode.cost.inf} INF</div>
                      </div>
                    </div>
                  )}

                  {/* Warnings: Event Gate & Min Physics */}
                  {selectedNode.eventGate && selectedInfo.check.missingEventGate && (
                    <div className="rounded-xl border border-red-500/45 bg-red-950/25 p-3 text-xs text-red-200">
                      <div className="flex items-center gap-1.5 font-bold">
                        <Lock className="h-3.5 w-3.5" />
                        Ereignis-Tor erforderlich
                      </div>
                      <p className="mt-1 text-red-300/90">
                        {EVENT_GATE_LABELS[selectedNode.eventGate] ?? selectedNode.eventGate}
                      </p>
                    </div>
                  )}

                  {selectedInfo.check.physicsWarnings.length > 0 && (
                    <div className="rounded-xl border border-amber-500/50 bg-amber-950/25 p-3 text-xs text-amber-200">
                      <div className="flex items-center gap-1.5 font-bold">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                        Physik-Warnung
                      </div>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-amber-200/90">
                        {selectedInfo.check.physicsWarnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Missing Prereqs */}
                  {!selectedInfo.owned && selectedInfo.check.missingPrereqs.length > 0 && (
                    <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Fehlende Voraussetzungen
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedInfo.check.missingPrereqs.map((pid) => (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => {
                              soundEngine.playClick();
                              setSelectedId(pid);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 transition hover:border-amber-500/60 hover:text-amber-200"
                          >
                            {NODE_MAP[pid]?.name ?? pid}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Cross-Tab Bridge Badges */}
                  {selectedNode.crossTabPrereq && selectedNode.crossTabPrereq.length > 0 && (
                    <div className="space-y-1.5 rounded-xl border border-cyan-500/35 bg-cyan-950/15 p-3">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                        <Link2 className="h-3.5 w-3.5" />
                        Baum-Brücke (Cross-Tab)
                      </div>
                      <div className="space-y-1.5">
                        {selectedNode.crossTabPrereq.map((cid) => {
                          const target = NODE_MAP[cid];
                          const ok = ownedSet.has(cid);
                          return (
                            <button
                              key={cid}
                              type="button"
                              onClick={() => {
                                if (!target) return;
                                soundEngine.playClick();
                                onJumpToNode(target.tab, target.id);
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                                ok
                                  ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-200'
                                  : 'border-cyan-500/40 bg-slate-900 text-cyan-100 hover:border-amber-400'
                              }`}
                            >
                              <span className="truncate font-medium">
                                {ok ? '✓ ' : '⇄ '}
                                {target?.name ?? cid}
                                {target && (
                                  <span className="ml-1.5 text-[10px] opacity-70">
                                    ({TAB_LABELS[target.tab]})
                                  </span>
                                )}
                              </span>
                              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Physics Deltas */}
                  {selectedNode.physics && (
                    <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Physik-Effekte
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                        {selectedNode.physics.shelfLifeDays ? (
                          <span className="rounded border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-amber-200">
                            Haltbarkeit {selectedNode.physics.shelfLifeDays > 0 ? '+' : ''}
                            {selectedNode.physics.shelfLifeDays} T.
                          </span>
                        ) : null}
                        {selectedNode.physics.temp ? (
                          <span className="rounded border border-cyan-500/35 bg-cyan-500/15 px-2 py-0.5 text-cyan-200">
                            Temp:{' '}
                            {selectedNode.physics.temp === 'dual'
                              ? 'Dual'
                              : selectedNode.physics.temp === 'cold'
                              ? 'Kalt'
                              : 'Heiß'}
                          </span>
                        ) : null}
                        {selectedNode.physics.stability ? (
                          <span className="rounded border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-emerald-200">
                            Stabilität {selectedNode.physics.stability > 0 ? '+' : ''}
                            {selectedNode.physics.stability}
                          </span>
                        ) : null}
                        {selectedNode.physics.nutrition ? (
                          <span className="rounded border border-lime-500/35 bg-lime-500/15 px-2 py-0.5 text-lime-200">
                            Nährwert {selectedNode.physics.nutrition > 0 ? '+' : ''}
                            {selectedNode.physics.nutrition}
                          </span>
                        ) : null}
                        {selectedNode.physics.naturalness ? (
                          <span
                            className={`rounded border px-2 py-0.5 ${
                              selectedNode.physics.naturalness > 0
                                ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
                                : 'border-red-500/35 bg-red-500/15 text-red-200'
                            }`}
                          >
                            Natürlichkeit {selectedNode.physics.naturalness > 0 ? '+' : ''}
                            {selectedNode.physics.naturalness}
                          </span>
                        ) : null}
                        {selectedNode.physics.addiction ? (
                          <span className="rounded border border-purple-500/35 bg-purple-500/15 px-2 py-0.5 text-purple-200">
                            Suchtfaktor {selectedNode.physics.addiction > 0 ? '+' : ''}
                            {selectedNode.physics.addiction}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  )}

                  {/* Mod Deltas */}
                  {selectedNode.mods && Object.keys(selectedNode.mods).length > 0 && (
                    <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Konzern-Modifikatoren
                      </div>
                      <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                        {(Object.entries(selectedNode.mods) as Array<[keyof NodeMods, number]>).map(
                          ([k, v]) => {
                            if (!v) return null;
                            const isGood = k === 'opCostMult' ? v < 0 : v > 0;
                            return (
                              <span
                                key={k}
                                className={`rounded border px-2 py-0.5 font-semibold ${
                                  isGood
                                    ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                                    : 'border-red-500/35 bg-red-500/15 text-red-300'
                                }`}
                              >
                                {MOD_LABELS[k]} {v > 0 ? '+' : ''}
                                {v}
                                {k === 'demand' || k === 'prestige' ? '' : '%'}
                              </span>
                            );
                          }
                        )}
                      </div>
                    </div>
                  )}

                  {/* Zahnrad-Vorschau */}
                  {(selectedNode.tags?.length ||
                    selectedNode.tagBonus ||
                    selectedNode.riskMitigation ||
                    selectedSynergies.length > 0) && (
                    <div className="space-y-2.5 rounded-xl border border-amber-500/30 bg-gradient-to-br from-amber-950/20 via-slate-950/80 to-slate-950 p-3">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                        <Cog className="h-3.5 w-3.5" />
                        Zahnrad-Vorschau
                      </div>

                      {selectedNode.tags && selectedNode.tags.length > 0 && (
                        <div>
                          <div className="mb-1 text-[10px] text-slate-400">
                            Verleiht System-Tags:
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {selectedNode.tags.map((tid) => (
                              <span
                                key={tid}
                                className="rounded border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[11px] font-medium text-cyan-200"
                              >
                                {SYSTEM_TAG_MAP[tid]?.name ?? tid}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {selectedNode.tagBonus && (
                        <div className="rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-2 text-xs">
                          <span className="text-slate-300">Tag-Bonus bei </span>
                          <strong className="text-cyan-300">
                            {SYSTEM_TAG_MAP[selectedNode.tagBonus.tag]?.name ??
                              selectedNode.tagBonus.tag}
                          </strong>
                          <span className="text-slate-300">
                            : {MOD_LABELS[selectedNode.tagBonus.effect]}{' '}
                            {selectedNode.tagBonus.value > 0 ? '+' : ''}
                            {selectedNode.tagBonus.value}%
                          </span>
                          <div className="mt-1 text-[10px]">
                            {(state.mods.activeTags[selectedNode.tagBonus.tag] ?? 0) > 0 ? (
                              <span className="font-semibold text-emerald-300">
                                ✓ Sofort aktiv ({state.mods.activeTags[selectedNode.tagBonus.tag]}×
                                vorhanden)
                              </span>
                            ) : (
                              <span className="text-slate-500">
                                Aktuell 0× aktiv im Konzern
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {selectedNode.riskMitigation && (
                        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/20 px-2.5 py-2 text-xs text-emerald-200">
                          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                          <span>
                            Dämpft{' '}
                            <strong>
                              {PRESSURE_MAP[selectedNode.riskMitigation.targetPressure]?.name ??
                                selectedNode.riskMitigation.targetPressure}
                            </strong>{' '}
                            um {Math.round(selectedNode.riskMitigation.factor * 100)}%
                          </span>
                        </div>
                      )}

                      {selectedSynergies.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[10px] text-slate-400">
                            Beteiligt an Synergien ({selectedSynergies.length}):
                          </div>
                          {selectedSynergies.map((entry) => (
                            <div
                              key={entry.synergy.id}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                                entry.active
                                  ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                                  : 'border-slate-800 bg-slate-900/80 text-slate-300'
                              }`}
                            >
                              <span className="flex items-center gap-1.5 truncate">
                                <Sparkles className="h-3 w-3 shrink-0 text-amber-400" />
                                {entry.active
                                  ? entry.synergy.name
                                  : `${entry.ownedCount}/${entry.totalCount} Teile aktiv`}
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-slate-400">
                                {entry.active ? 'AKTIV' : 'Geheim'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Bottom Sticky Action Button */}
            <div className="shrink-0 border-t border-slate-800 bg-slate-950/90 p-3.5">
              {selectedInfo.owned ? (
                <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-2.5 text-sm font-bold text-emerald-300">
                  <Check className="h-4 w-4" />
                  Bereits erforscht
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!selectedInfo.check.canBuy}
                  onClick={() => {
                    soundEngine.playBubble();
                    onBuyNode(selectedNode.id);
                  }}
                  className={`flex w-full items-center justify-center gap-2 rounded-xl border py-3 text-sm font-black transition ${
                    selectedInfo.check.canBuy
                      ? 'border-amber-400/70 bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-orange-400'
                      : 'cursor-not-allowed border-slate-700 bg-slate-800 text-slate-500'
                  }`}
                >
                  {selectedInfo.check.canBuy ? (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Erforschen / Kaufen (Enter)
                    </>
                  ) : (
                    <>
                      <Lock className="h-4 w-4" />
                      {selectedInfo.check.missingEventGate
                        ? 'Ereignis-Tor gesperrt'
                        : selectedInfo.check.missingCrossTabPrereqs.length > 0
                        ? 'Cross-Tab-Knoten fehlt'
                        : selectedInfo.check.missingPrereqs.length > 0
                        ? 'Voraussetzung fehlt'
                        : 'Ressourcen reichen nicht'}
                    </>
                  )}
                </button>
              )}
            </div>
          </>
        ) : null}
      </aside>
    </div>
  );
};
