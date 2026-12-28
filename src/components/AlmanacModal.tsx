import React, { useState } from 'react';
import { Award, BookOpen, Flame, MessageSquare, Sparkles, Users, X } from 'lucide-react';
import { CHARACTER_DEFS } from '../engine/characterEngine';
import { TROPHY_DEFS } from '../engine/reviewPressEngine';
import { CharacterPortrait } from './CharacterDialogModal';
import type { CharacterId, GameState } from '../types/game';

interface AlmanacModalProps {
  state: GameState;
  onClose: () => void;
  onTalkToCharacter: (id: CharacterId) => void;
}

type AlmanacTab = 'combos' | 'npcs' | 'records' | 'trophies';

export const AlmanacModal: React.FC<AlmanacModalProps> = ({
  state,
  onClose,
  onTalkToCharacter,
}) => {
  const [tab, setTab] = useState<AlmanacTab>('combos');
  const almanac = state.almanac;
  const discoveredTrophies = new Set(almanac?.discoveredTrophies ?? []);
  const totalDiscovered =
    (almanac?.discoveredComboNames.length ?? 0) +
    discoveredTrophies.size +
    state.activeSynergies.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-amber-500/35 bg-slate-900 shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <BookOpen className="h-5 w-5 text-amber-400" />
            <div>
              <div className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
                Entdeckt: {totalDiscovered} Einträge
              </div>
              <h2 className="text-xl font-black text-white">Das Große Buch der Suppe</h2>
            </div>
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

        <nav className="flex flex-wrap gap-2 border-b border-slate-800 px-6 py-3">
          {(
            [
              ['combos', 'Rezept- & Kombo-Archiv', Sparkles],
              ['npcs', 'Personen-Dossier (6)', Users],
              ['records', 'Skandal- & Rekord-Chronik', Flame],
              ['trophies', `Trophäen (${discoveredTrophies.size}/${TROPHY_DEFS.length})`, Award],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                tab === id
                  ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </nav>

        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'combos' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-400">
                Alle entdeckten Flaggschiff-Kombos, Legenden und Nebenwirkungen dieses Runs:
              </p>
              {(almanac?.discoveredComboNames.length ?? 0) === 0 ? (
                <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-6 text-center text-sm italic text-slate-500">
                  Noch keine Kombo-Legenden verewigt. Kombiniere zwei Pfade im Hex-Baum!
                </div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {almanac?.discoveredComboNames.map((name) => (
                    <div
                      key={name}
                      className="flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-sm font-bold text-amber-100"
                    >
                      <Sparkles className="h-4 w-4 text-amber-400" />
                      {name}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'npcs' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {(Object.keys(CHARACTER_DEFS) as CharacterId[]).map((id) => {
                const def = CHARACTER_DEFS[id];
                const st = state.characters?.[id];
                return (
                  <div
                    key={id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-4"
                  >
                    <div className="flex items-start gap-3">
                      <CharacterPortrait id={id} size={64} />
                      <div className="min-w-0">
                        <div className="text-sm font-black text-white">{def.name}</div>
                        <div className="text-[11px] text-slate-400">{def.title}</div>
                        <div
                          className="mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase"
                          style={{ borderColor: `${def.accent}66`, color: def.accent }}
                        >
                          {st?.mood ?? 'neutral'} · {st?.relation ?? def.startRelation}
                        </div>
                      </div>
                    </div>
                    <p className="text-[11.5px] italic text-slate-300">„{def.quote}“</p>
                    <button
                      type="button"
                      onClick={() => onTalkToCharacter(id)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 py-1.5 text-xs font-bold text-amber-200 hover:border-amber-400/70 hover:bg-slate-700"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Gespräch starten
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'records' && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                ['Höchste Scoville-Zahl', `${(almanac?.records.maxScoville ?? 450).toLocaleString('de-DE')} SHU`],
                ['Längster Sandbox-Run', `Tag ${almanac?.records.longestRunDay ?? state.day}`],
                ['Überstandene Chaos-Arcs', `${almanac?.records.totalChaosArcsSurvived ?? 0}`],
                ['Geschmolzenes Arktis-Eis', `${almanac?.records.maxIceMeltedPct ?? 0} %`],
                ['Gestartete Raketen', `${almanac?.records.totalRocketsLaunched ?? 0}`],
                ['Generierte Gäste-Stimmen', `${almanac?.records.totalReviewsGenerated ?? 0}`],
              ].map(([label, val]) => (
                <div key={label} className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
                  <div className="text-[11px] uppercase tracking-wider text-slate-400">{label}</div>
                  <div className="mt-1 font-mono text-2xl font-black text-amber-300">{val}</div>
                </div>
              ))}
            </div>
          )}

          {tab === 'trophies' && (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {TROPHY_DEFS.map((t) => {
                const earned = discoveredTrophies.has(t.id);
                return (
                  <div
                    key={t.id}
                    className={`rounded-2xl border p-3.5 ${
                      earned
                        ? 'border-amber-400/45 bg-amber-500/10'
                        : 'border-slate-800 bg-slate-950/50 opacity-55'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm font-black text-white">
                      <Award className={`h-4 w-4 ${earned ? 'text-amber-400' : 'text-slate-600'}`} />
                      {t.title}
                    </div>
                    <div className="mt-1 text-xs text-slate-300">{t.desc}</div>
                    <div className="mt-1 text-[10.5px] italic text-amber-200/70">„{t.flavor}“</div>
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
