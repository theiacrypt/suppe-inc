import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Lock,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { NODE_MAP, SYNERGIES, SYSTEM_TAGS } from '../data';
import { ACHIEVEMENTS } from '../engine/eventEngine';
import { getSynergyProgress } from '../engine/synergyEngine';
import { getDiscoveredDomains } from '../engine/gearEngine';
import { DOMAIN_META } from '../types/game';
import type { DomainId, GameState } from '../types/game';
import { soundEngine } from '../engine/sound';

interface CodexModalProps {
  discoveredSynergies: string[];
  unlockedAchievements: string[];
  state?: GameState | null;
  onClose: () => void;
}

type CodexTab = 'synergies' | 'achievements' | 'tags';

const MOD_LABELS: Record<string, string> = {
  demand: 'Nachfrage',
  prestige: 'Prestige',
  revenueMult: 'Umsatz',
  opCostMult: 'Betriebskosten',
  rndRate: 'F&E-Rate',
  infRate: 'Einfluss-Rate',
  expansionSpeed: 'Expansionstempo',
  spoilageReduction: 'Verderbsschutz',
  fastFoodBreak: 'Fast-Food-Bruch',
};

const ACHIEVEMENT_CATEGORIES: Record<string, string> = {
  expansion: 'Expansion',
  physics: 'Suppen-Physik',
  domain: 'Domäne',
  synergy: 'Synergie',
  crisis: 'Krise',
  economy: 'Wirtschaft',
};

export const CodexModal: React.FC<CodexModalProps> = ({
  discoveredSynergies,
  unlockedAchievements,
  state,
  onClose,
}) => {
  const [tab, setTab] = useState<CodexTab>('synergies');
  const [domainFilter, setDomainFilter] = useState<'all' | DomainId>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'discovered' | 'secret'>('all');

  const discoveredSet = useMemo(() => {
    const s = new Set(discoveredSynergies);
    state?.activeSynergies.forEach((id) => s.add(id));
    return s;
  }, [discoveredSynergies, state]);

  const achievementSet = useMemo(() => {
    const s = new Set(unlockedAchievements);
    state?.unlockedAchievements.forEach((id) => s.add(id));
    return s;
  }, [unlockedAchievements, state]);

  const filteredSynergies = useMemo(() => {
    return SYNERGIES.filter((syn) => {
      if (domainFilter !== 'all' && !syn.domains.includes(domainFilter)) return false;
      const isDiscovered = discoveredSet.has(syn.id);
      if (statusFilter === 'discovered' && !isDiscovered) return false;
      if (statusFilter === 'secret' && isDiscovered) return false;
      return true;
    });
  }, [domainFilter, statusFilter, discoveredSet]);

  const activeTags = state?.mods.activeTags ?? {};

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/90 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-300">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-100">
                Konzern-Codex & Enzyklopädie
              </h2>
              <p className="text-xs text-slate-400">
                {discoveredSet.size}/{SYNERGIES.length} Synergien entdeckt ·{' '}
                {achievementSet.size}/{ACHIEVEMENTS.length} Erfolge ·{' '}
                {SYSTEM_TAGS.length} System-Tags
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            className="rounded-lg border border-slate-700 bg-slate-800 p-2 text-slate-300 transition hover:border-amber-500/50 hover:text-amber-200"
            aria-label="Codex schließen"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Main Codex Tabs */}
        <div className="flex gap-1 border-b border-slate-800 bg-slate-900/95 px-5 py-2.5">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setTab('synergies');
            }}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-1.5 text-sm font-semibold transition ${
              tab === 'synergies'
                ? 'border-amber-500/70 bg-amber-500/20 text-amber-200'
                : 'border-transparent text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            Synergie-Codex ({SYNERGIES.length})
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setTab('achievements');
            }}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-1.5 text-sm font-semibold transition ${
              tab === 'achievements'
                ? 'border-amber-500/70 bg-amber-500/20 text-amber-200'
                : 'border-transparent text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Award className="h-4 w-4" />
            Erfolge ({ACHIEVEMENTS.length})
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setTab('tags');
            }}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-1.5 text-sm font-semibold transition ${
              tab === 'tags'
                ? 'border-amber-500/70 bg-amber-500/20 text-amber-200'
                : 'border-transparent text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Tag className="h-4 w-4" />
            System-Tags ({SYSTEM_TAGS.length})
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'synergies' && (
            <div className="space-y-4">
              {/* Filters */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setDomainFilter('all');
                    }}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                      domainFilter === 'all'
                        ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                        : 'border-slate-700 bg-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Alle Domänen
                  </button>
                  {(state ? getDiscoveredDomains(state) : (['gastro', 'industrie'] as DomainId[])).map((dom) => {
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
                        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition"
                        style={{
                          borderColor: active ? meta.border : 'rgba(51,65,85,0.9)',
                          backgroundColor: active ? meta.bg : 'rgba(30,41,59,0.6)',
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

                <div className="flex gap-1 rounded-lg border border-slate-700 bg-slate-950/70 p-0.5 text-xs">
                  {([
                    { id: 'all', label: 'Alle' },
                    { id: 'discovered', label: 'Entdeckt' },
                    { id: 'secret', label: 'Geheim' },
                  ] as const).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setStatusFilter(st.id);
                      }}
                      className={`rounded-md px-2.5 py-1 font-medium transition ${
                        statusFilter === st.id
                          ? 'bg-amber-500/25 text-amber-200'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Cards */}
              <div className="grid gap-3 md:grid-cols-2">
                {filteredSynergies.map((syn) => {
                  const isDiscovered = discoveredSet.has(syn.id);
                  const prog = state
                    ? getSynergyProgress(syn.id, state.unlockedNodes)
                    : {
                        active: false,
                        ownedCount: 0,
                        totalCount: syn.requiredNodes.length,
                        missingIds: syn.requiredNodes,
                      };

                  return (
                    <div
                      key={syn.id}
                      className={`rounded-xl border p-4 transition ${
                        isDiscovered
                          ? 'border-emerald-500/40 bg-gradient-to-br from-emerald-950/30 via-slate-950/70 to-slate-900'
                          : 'border-slate-800 bg-slate-950/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {isDiscovered ? (
                            <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
                          ) : (
                            <Lock className="h-4 w-4 shrink-0 text-slate-500" />
                          )}
                          <h3
                            className={`text-sm font-bold ${
                              isDiscovered ? 'text-emerald-200' : 'text-slate-300'
                            }`}
                          >
                            {isDiscovered ? syn.name : 'Geheime Synergie'}
                          </h3>
                        </div>

                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                            prog.active
                              ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                              : isDiscovered
                              ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                              : 'border-slate-700 bg-slate-800 text-slate-400'
                          }`}
                        >
                          {state ? `${prog.ownedCount}/${prog.totalCount} Teile` : `${syn.requiredNodes.length} Teile`}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {syn.domains.map((dom) => {
                          const dm = DOMAIN_META[dom];
                          return (
                            <span
                              key={dom}
                              className="rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                              style={{
                                borderColor: dm.border,
                                backgroundColor: dm.bg,
                                color: dm.text,
                              }}
                            >
                              {dm.short}
                            </span>
                          );
                        })}
                      </div>

                      {isDiscovered ? (
                        <div className="mt-3 space-y-2.5 text-xs">
                          <p className="text-slate-300">{syn.desc}</p>
                          <p className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-2.5 py-1.5 italic text-amber-200/90">
                            „{syn.newsHeadline}“
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {Object.entries(syn.effects).map(([k, v]) => {
                              if (!v) return null;
                              const isGood = k === 'opCostMult' ? v < 0 : v > 0;
                              return (
                                <span
                                  key={k}
                                  className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                                    isGood
                                      ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                                      : 'border-red-500/35 bg-red-500/15 text-red-300'
                                  }`}
                                >
                                  {MOD_LABELS[k] ?? k} {v > 0 ? '+' : ''}
                                  {v}%
                                </span>
                              );
                            })}
                          </div>
                          <div className="flex flex-wrap gap-1 pt-1">
                            {syn.requiredNodes.map((nid) => {
                              const nodeName = NODE_MAP[nid]?.name ?? nid;
                              const owned = state?.unlockedNodes.includes(nid);
                              return (
                                <span
                                  key={nid}
                                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] ${
                                    owned
                                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                                      : 'border-slate-700 bg-slate-800/80 text-slate-400'
                                  }`}
                                >
                                  {owned && <CheckCircle2 className="h-2.5 w-2.5" />}
                                  {nodeName}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 text-xs text-slate-400">
                          <span className="font-semibold text-amber-400/80">Hinweis:</span>{' '}
                          {syn.hint}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'achievements' && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ACHIEVEMENTS.map((ach) => {
                const unlocked = achievementSet.has(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`rounded-xl border p-4 transition ${
                      unlocked
                        ? 'border-amber-500/50 bg-gradient-to-br from-amber-950/35 via-slate-900 to-slate-950'
                        : 'border-slate-800 bg-slate-950/50 opacity-70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                          unlocked
                            ? 'border-amber-400/60 bg-amber-500/20 text-amber-300'
                            : 'border-slate-700 bg-slate-800 text-slate-500'
                        }`}
                      >
                        {unlocked ? (
                          <Award className="h-4 w-4" />
                        ) : (
                          <Lock className="h-4 w-4" />
                        )}
                      </div>
                      <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                        {ACHIEVEMENT_CATEGORIES[ach.category] ?? ach.category}
                      </span>
                    </div>
                    <h3
                      className={`mt-3 text-sm font-bold ${
                        unlocked ? 'text-amber-200' : 'text-slate-300'
                      }`}
                    >
                      {ach.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                      {ach.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'tags' && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {SYSTEM_TAGS.map((tag) => {
                const count = activeTags[tag.id] ?? 0;
                return (
                  <div
                    key={tag.id}
                    className={`rounded-xl border p-3.5 transition ${
                      count > 0
                        ? 'border-cyan-500/45 bg-cyan-950/20'
                        : 'border-slate-800 bg-slate-950/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-100 text-sm">
                        {tag.name}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {count > 0 && (
                          <span className="rounded-full border border-cyan-400/50 bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-200">
                            ×{count}
                          </span>
                        )}
                        <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-slate-400">
                          {tag.category}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {tag.desc}
                    </p>
                    <div className="mt-2 font-mono text-[10px] text-slate-500">
                      ID: {tag.id}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
