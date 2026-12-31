import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Flame,
  Lock,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { NODE_MAP, NODE_PATH_MAP, SYNERGIES, SYSTEM_TAGS } from '../data';
import { ACHIEVEMENTS } from '../engine/eventEngine';
import { getSynergyProgress } from '../engine/synergyEngine';
import type { GameState } from '../types/game';
import { soundEngine } from '../engine/sound';

interface CodexModalProps {
  discoveredSynergies: string[];
  unlockedAchievements: string[];
  state?: GameState | null;
  onClose: () => void;
}

type CodexTab = 'synergies' | 'achievements' | 'tags';
type CodexFilter = 'all' | 'discovered' | 'friction' | 'undiscovered';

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
  domain: 'Entdeckung',
  synergy: 'Symbiose',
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
  const [statusFilter, setStatusFilter] = useState<CodexFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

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
    const q = searchQuery.trim().toLowerCase();
    return SYNERGIES.filter((syn) => {
      const isDiscovered = discoveredSet.has(syn.id);
      const isFriction = syn.kind === 'friction';

      if (statusFilter === 'discovered' && !isDiscovered) return false;
      if (statusFilter === 'friction' && !isFriction) return false;
      if (statusFilter === 'undiscovered' && isDiscovered) return false;

      if (!q) return true;
      const nodeNames = syn.requiredNodes.map((id) => NODE_MAP[id]?.name ?? '').join(' ');
      if (isDiscovered) {
        return (
          syn.name.toLowerCase().includes(q) ||
          (syn.comboName ?? '').toLowerCase().includes(q) ||
          syn.desc.toLowerCase().includes(q) ||
          (syn.storyText ?? '').toLowerCase().includes(q) ||
          nodeNames.toLowerCase().includes(q)
        );
      }
      return (syn.hint ?? '').toLowerCase().includes(q);
    });
  }, [statusFilter, searchQuery, discoveredSet]);

  const frictionCount = useMemo(
    () => SYNERGIES.filter((s) => s.kind === 'friction').length,
    []
  );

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
                Konzern-Codex &amp; Enzyklopädie
              </h2>
              <p className="text-xs text-slate-400">
                {discoveredSet.size}/{SYNERGIES.length} Symbiosen entdeckt ·{' '}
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
        <div className="flex flex-wrap gap-1 border-b border-slate-800 bg-slate-900/95 px-5 py-2.5">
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
            Symbiosen-Codex ({SYNERGIES.length})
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
              {/* Nameless Status Filter Chips + Search */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap gap-1 rounded-xl border border-slate-700/80 bg-slate-950/75 p-1 text-xs">
                  {(
                    [
                      { id: 'all', label: `Alle (${SYNERGIES.length})` },
                      { id: 'discovered', label: `Entdeckt (${discoveredSet.size})` },
                      { id: 'friction', label: `Reibungen (${frictionCount})` },
                      {
                        id: 'undiscovered',
                        label: `Unentdeckt (${Math.max(0, SYNERGIES.length - discoveredSet.size)})`,
                      },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setStatusFilter(st.id);
                      }}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                        statusFilter === st.id
                          ? st.id === 'friction'
                            ? 'bg-rose-500/25 text-rose-200'
                            : 'bg-amber-500/25 text-amber-200'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Symbiose oder Upgrade suchen…"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-7 text-xs text-slate-100 outline-none placeholder:text-slate-500 focus:border-amber-400"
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
              </div>

              {/* Cards */}
              {filteredSynergies.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 px-4 py-10 text-center text-xs text-slate-400">
                  Keine passenden Symbiosen gefunden.
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {filteredSynergies.map((syn) => {
                    const isDiscovered = discoveredSet.has(syn.id);
                    const isFriction = syn.kind === 'friction';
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
                            ? isFriction
                              ? 'border-rose-500/45 bg-gradient-to-br from-rose-950/30 via-slate-950/75 to-slate-900'
                              : 'border-teal-500/40 bg-gradient-to-br from-teal-950/30 via-slate-950/75 to-slate-900'
                            : 'border-slate-800 bg-slate-950/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2">
                            {isDiscovered ? (
                              isFriction ? (
                                <Flame className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                              ) : (
                                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
                              )
                            ) : (
                              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                            )}
                            <div className="min-w-0">
                              <h3
                                className={`text-sm font-bold leading-snug ${
                                  isDiscovered
                                    ? isFriction
                                      ? 'text-rose-200'
                                      : 'text-teal-100'
                                    : 'text-slate-300'
                                }`}
                              >
                                {isDiscovered
                                  ? syn.name
                                  : isFriction
                                  ? 'Verborgene Reibung'
                                  : 'Unentdeckte Symbiose'}
                              </h3>
                              {isDiscovered && syn.comboName && (
                                <div className="mt-0.5 text-[11px] font-semibold text-amber-300/90">
                                  {syn.comboName}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-col items-end gap-1">
                            {isFriction && (
                              <span className="rounded-full border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-rose-200">
                                Absurde Reibung
                              </span>
                            )}
                            <span
                              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                                prog.active
                                  ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                                  : isDiscovered
                                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                                  : 'border-slate-700 bg-slate-800 text-slate-400'
                              }`}
                            >
                              {state
                                ? `${prog.ownedCount}/${prog.totalCount} Teile`
                                : `${syn.requiredNodes.length} Teile`}
                            </span>
                          </div>
                        </div>

                        {isDiscovered ? (
                          <div className="mt-3 space-y-2.5 text-xs">
                            <p className="font-medium leading-relaxed text-slate-200">
                              {syn.storyText ?? syn.desc}
                            </p>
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
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {syn.requiredNodes.map((nid) => {
                                const nodeName = NODE_MAP[nid]?.name ?? nid;
                                const pal = NODE_PATH_MAP[nid];
                                const owned = state?.unlockedNodes.includes(nid);
                                return (
                                  <span
                                    key={nid}
                                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
                                      owned
                                        ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-200'
                                        : 'border-slate-700 bg-slate-800/80 text-slate-300'
                                    }`}
                                  >
                                    <span
                                      className="h-2 w-2 shrink-0 rounded-full"
                                      style={{ backgroundColor: pal?.color ?? '#f59e0b' }}
                                      aria-hidden="true"
                                    />
                                    {owned && <CheckCircle2 className="h-2.5 w-2.5 shrink-0" />}
                                    <span>{nodeName}</span>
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
              )}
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
                      <span className="text-sm font-semibold text-slate-100">
                        {tag.name}
                      </span>
                      {count > 0 && (
                        <span className="rounded-full border border-cyan-400/50 bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-200">
                          ×{count}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {tag.desc}
                    </p>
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
