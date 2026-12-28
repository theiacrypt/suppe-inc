import React, { useState } from 'react';
import { Check, Flame, Sparkles, X } from 'lucide-react';
import { MISSION_DEFS } from '../engine/missionEngine';
import { DOMAIN_META, type GameState, type MissionCategory } from '../types/game';

interface MissionBoardModalProps {
  state: GameState;
  onClose: () => void;
  onAcceptMission: (defId: string) => void;
}

export const MissionBoardModal: React.FC<MissionBoardModalProps> = ({
  state,
  onClose,
  onAcceptMission,
}) => {
  const [filter, setFilter] = useState<'all' | MissionCategory>('all');
  const activeIds = new Set((state.missions?.active ?? []).map((a) => a.defId));
  const completedIds = new Set(state.missions?.completedIds ?? []);
  const slotsFull = activeIds.size >= 3;

  const list = MISSION_DEFS.filter((m) => {
    if (filter !== 'all' && m.category !== filter) return false;
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-amber-500/35 bg-slate-900 shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-amber-400">
              <Flame className="h-4 w-4" />
              Freiwilliges Auftrags- & Schnapsideen-Brett
            </div>
            <h2 className="mt-0.5 text-xl font-black text-white">
              Such dir deinen nächsten Unfug aus ({activeIds.size}/3 aktiv)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Schließen"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex items-center gap-2 border-b border-slate-800/80 px-6 py-3">
          {(
            [
              ['all', `Alle (${MISSION_DEFS.length})`],
              ['story_arc', 'Mehrteilige Story-Ketten (5)'],
              ['snap_idea', `Schnapsideen (${MISSION_DEFS.length - 5})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                filter === id
                  ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid flex-1 gap-3 overflow-y-auto p-6 sm:grid-cols-2">
          {list.map((m) => {
            const meta = DOMAIN_META[m.domain];
            const isActive = activeIds.has(m.id);
            const isDone = completedIds.has(m.id);
            return (
              <div
                key={m.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border bg-slate-950/70 p-4"
                style={{ borderColor: isDone ? 'rgba(16,185,129,0.45)' : `${meta.border}55` }}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase"
                      style={{
                        color: meta.text,
                        borderColor: `${meta.border}77`,
                        backgroundColor: meta.bg,
                      }}
                    >
                      {meta.short}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400">
                      {m.category === 'story_arc' ? `${m.phases.length} Phasen` : m.durationHint ?? 'Kurzauftrag'}
                    </span>
                  </div>
                  <h3 className="text-sm font-black text-white">{m.title}</h3>
                  <p className="text-xs text-slate-300">{m.tagline}</p>
                  <p className="text-[11px] italic text-amber-200/75">„{m.storyHook}“</p>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                    <span className="text-amber-300">+{m.rewardEur.toLocaleString('de-DE')} €</span>
                    <span className="text-cyan-300">+{m.rewardRnd} F&E</span>
                    <span className="text-purple-300">+{m.rewardInf} INF</span>
                  </div>

                  {isDone ? (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-bold text-emerald-300">
                      <Check className="h-3.5 w-3.5" /> Erledigt
                    </span>
                  ) : isActive ? (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1 text-xs font-bold text-amber-300">
                      <Sparkles className="h-3.5 w-3.5" /> Läuft
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={slotsFull}
                      onClick={() => onAcceptMission(m.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                        slotsFull
                          ? 'cursor-not-allowed bg-slate-800 text-slate-500'
                          : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                      }`}
                    >
                      Annehmen
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
