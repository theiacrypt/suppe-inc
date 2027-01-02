import React, { useState } from 'react';
import { Dices, Flame, FlaskConical, Sparkles, X } from 'lucide-react';
import { SYSTEM_TAGS, SYSTEM_TAG_MAP } from '../data';
import { getDisplaySoupName } from '../engine/comboLabEngine';
import type { GameState, TempProfile } from '../types/game';

interface ComboLabModalProps {
  state: GameState;
  onClose: () => void;
  onRerollName: () => void;
  onRename: (name: string) => void;
}

const TEMP_LABELS: Record<TempProfile, { title: string; summary: string }> = {
  hot: {
    title: 'Heiß-Rezeptur',
    summary: 'Stabil in kalten Zonen; höherer Verderb in heißen Märkten.',
  },
  cold: {
    title: 'Kalt-Rezeptur',
    summary: 'Stabil in warmen Zonen; schwächerer Absatz bei Frost.',
  },
  dual: {
    title: 'Zwei-Zonen-Temperierung',
    summary: 'Klimastabil in allen Klimazonen.',
  },
};

export const ComboLabModal: React.FC<ComboLabModalProps> = ({
  state,
  onClose,
  onRerollName,
  onRename,
}) => {
  const lab = state.comboLab;
  const displayName = getDisplaySoupName(lab);
  const [draftName, setDraftName] = useState(lab?.customName ?? '');
  const { physics, mods } = state;
  const tempMeta = TEMP_LABELS[physics.temp];
  const activeTagEntries = SYSTEM_TAGS.filter((t) => (mods.activeTags[t.id] ?? 0) > 0).map(
    (t) => ({ def: t, count: mods.activeTags[t.id] ?? 0 })
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-amber-500/40 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="h-5 w-5 text-amber-400" />
            <div>
              <div className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
                Interaktiver Kombo-Kessel
              </div>
              <h2 className="text-lg font-black text-white">Deine Flaggschiff-Suppe</h2>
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

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Flagship Identity Card */}
          <div className="rounded-2xl border border-amber-400/35 bg-gradient-to-br from-amber-500/15 via-slate-950 to-orange-500/10 p-5 text-center">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.2em] text-amber-300">
              Aktuelle Signatur-Kreation
            </div>
            <div className="mt-1.5 text-2xl font-black text-white sm:text-3xl">{displayName}</div>
            <p className="mt-2 text-xs font-medium text-amber-100/85">
              {lab?.flavorLine ?? 'Solide Grundlage – mische verrückte Pfade für echte Legenden.'}
            </p>
            <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-orange-400/40 bg-orange-950/40 px-3 py-1 text-xs font-bold text-orange-200">
              <Flame className="h-3.5 w-3.5 text-orange-400" />
              Schärfe-Rating: {(lab?.spicyScoville ?? 450).toLocaleString('de-DE')} Scoville
            </div>
          </div>

          {/* Recipe Physics & Transport Sheet (moved from deprecated Finanzen & Betriebsbericht) */}
          <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-800 pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Rezeptur &amp; Transport-Werte
              </span>
              <span className="font-mono text-xs font-semibold text-amber-300">
                {tempMeta.title} · Haltbarkeit{' '}
                {physics.shelfLifeDays >= 999 ? '∞' : `${physics.shelfLifeDays} T.`}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">{tempMeta.summary}</p>
            <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
              {[
                { label: 'Stabilität', value: physics.stability },
                { label: 'Nährwert', value: physics.nutrition },
                { label: 'Natürlichkeit', value: physics.naturalness },
                { label: 'Bindung / Sucht', value: physics.addiction },
              ].map((m) => (
                <div key={m.label} className="space-y-1">
                  <div className="flex items-baseline justify-between">
                    <span className="text-slate-300">{m.label}</span>
                    <span className="font-mono font-bold text-white tabular-nums">
                      {m.value}/100
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-amber-400"
                      style={{ width: `${Math.max(0, Math.min(100, m.value))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            {activeTagEntries.length > 0 && (
              <div className="mt-3 border-t border-slate-800/80 pt-2 text-[11px] text-slate-300">
                <span className="font-semibold text-slate-400">Eigenschaften: </span>
                {activeTagEntries
                  .map(({ def, count }) => (count > 1 ? `${def.name} (${count}×)` : def.name))
                  .join(' · ')}
              </div>
            )}
          </div>

          {/* Warning Label */}
          <div className="rounded-xl border border-rose-400/30 bg-rose-950/20 px-4 py-3 text-xs text-rose-200">
            <span className="font-bold uppercase tracking-wide text-rose-300">
              Etiketten-Warnhinweis:{' '}
            </span>
            {lab?.warningLabel ?? 'Enthält ehrliche Liebe und viel Knoblauch.'}
          </div>

          {/* Custom Name & Reroll */}
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="Eigenen Namen vergeben…"
              maxLength={42}
              className="min-w-[200px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-amber-400"
            />
            <button
              type="button"
              onClick={() => onRename(draftName)}
              className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-400"
            >
              Taufe speichern
            </button>
            <button
              type="button"
              onClick={onRerollName}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              <Dices className="h-4 w-4 text-amber-300" />
              Würfeln
            </button>
          </div>

          {/* Active Side Effects */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Aktive Nebenwirkungen ({lab?.activeSideEffects.length ?? 0})
            </div>
            {(lab?.activeSideEffects.length ?? 0) === 0 ? (
              <p className="text-xs italic text-slate-500">
                Noch keine schrägen Nebenwirkungen. Kombiniere z. B. Handwerk + Chemie oder Pyro + Bio!
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {lab?.activeSideEffects.map((tagId) => (
                  <span
                    key={tagId}
                    className="rounded-full border border-rose-400/40 bg-rose-950/40 px-2.5 py-1 text-[11px] font-bold text-rose-200"
                  >
                    {SYSTEM_TAG_MAP[tagId]?.name ?? tagId}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Discovered Legend Combos */}
          <div className="space-y-2 border-t border-slate-800 pt-4">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              Entdeckte Kombo-Legenden ({lab?.discoveredCombos.length ?? 0})
            </div>
            {(lab?.discoveredCombos.length ?? 0) === 0 ? (
              <p className="text-xs italic text-slate-500">
                Sobald du zwei passende Pfade verbindest, erscheint hier deine erste Legende.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {lab?.discoveredCombos.map((name) => (
                  <span
                    key={name}
                    className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-200"
                  >
                    {name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
