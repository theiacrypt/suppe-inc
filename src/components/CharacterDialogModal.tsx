import React from 'react';
import { Flame, Sparkles, X } from 'lucide-react';
import { CHARACTER_DEFS, getUnlockedDomainsForState } from '../engine/characterEngine';
import type {
  CharacterDialogEpisode,
  CharacterId,
  ChaosArcState,
  GameState,
} from '../types/game';

/** Crisp stylized SVG portraits for all 6 recurring Suppe Inc. v4.0 personalities */
export const CharacterPortrait: React.FC<{ id: CharacterId; size?: number }> = ({
  id,
  size = 84,
}) => {
  const accent = CHARACTER_DEFS[id].accent;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      className="shrink-0 rounded-2xl border bg-slate-950/90 shadow-inner"
      style={{ borderColor: `${accent}88` }}
    >
      <circle cx="40" cy="40" r="36" fill={`${accent}22`} />
      {id === 'bedenklich' && (
        <>
          <circle cx="40" cy="36" r="16" fill="#fde68a" />
          <rect x="26" y="31" width="12" height="8" rx="2" fill="none" stroke="#1e293b" strokeWidth="2.5" />
          <rect x="42" y="31" width="12" height="8" rx="2" fill="none" stroke="#1e293b" strokeWidth="2.5" />
          <line x1="38" y1="35" x2="42" y2="35" stroke="#1e293b" strokeWidth="2.5" />
          <path d="M 33 45 Q 40 42 47 45" fill="none" stroke="#1e293b" strokeWidth="2.2" />
          <rect x="22" y="54" width="36" height="22" rx="6" fill="#475569" />
          <rect x="46" y="50" width="18" height="22" rx="2" fill="#cbd5e1" stroke="#334155" strokeWidth="1.5" />
        </>
      )}
      {id === 'alfredo' && (
        <>
          <circle cx="40" cy="36" r="16" fill="#f5d0b0" />
          <path d="M 22 25 Q 40 12 58 25 L 54 30 L 26 30 Z" fill="#1f2937" />
          <rect x="24" y="29" width="32" height="5" fill="#dc2626" />
          <path d="M 30 43 Q 36 47 40 42 Q 44 47 50 43" fill="none" stroke="#111827" strokeWidth="3" strokeLinecap="round" />
          <rect x="20" y="54" width="40" height="22" rx="6" fill="#111827" />
          <path d="M 38 54 L 40 65 L 42 54 Z" fill="#ef4444" />
        </>
      )}
      {id === 'remington' && (
        <>
          <circle cx="26" cy="30" r="9" fill="#94a3b8" />
          <circle cx="54" cy="30" r="9" fill="#94a3b8" />
          <circle cx="40" cy="40" r="15" fill="#64748b" />
          <path d="M 28 24 C 24 10 56 10 52 24 Z" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
          <circle cx="34" cy="38" r="2.2" fill="#0f172a" />
          <circle cx="46" cy="38" r="2.2" fill="#0f172a" />
          <circle cx="40" cy="45" r="3" fill="#fda4af" />
          <path d="M 26 56 Q 40 50 54 56 L 56 76 L 24 76 Z" fill="#ffffff" />
        </>
      )}
      {id === 'lukas' && (
        <>
          <circle cx="40" cy="36" r="16" fill="#fed7aa" />
          <path d="M 24 31 Q 40 16 56 31" fill="none" stroke="#7c3aed" strokeWidth="5" />
          <circle cx="34" cy="36" r="2" fill="#1e293b" />
          <circle cx="46" cy="36" r="2" fill="#1e293b" />
          <path d="M 32 43 Q 40 49 48 43" fill="none" stroke="#1e293b" strokeWidth="2.2" />
          <rect x="20" y="54" width="40" height="22" rx="8" fill="#7e22ce" />
          <circle cx="40" cy="63" r="5" fill="#fde047" />
        </>
      )}
      {id === 'ursula' && (
        <>
          <circle cx="40" cy="36" r="15" fill="#fde68a" />
          <path d="M 22 30 Q 40 14 58 30 Z" fill="#4d7c0f" />
          <rect x="26" y="29" width="28" height="4" fill="#a3e635" />
          <circle cx="34" cy="36" r="2" fill="#1e293b" />
          <circle cx="46" cy="36" r="2" fill="#1e293b" />
          <line x1="34" y1="45" x2="46" y2="45" stroke="#1e293b" strokeWidth="2.2" />
          <rect x="18" y="54" width="44" height="22" rx="5" fill="#3f6212" />
          <circle cx="31" cy="62" r="3" fill="#facc15" />
          <circle cx="39" cy="62" r="3" fill="#f87171" />
        </>
      )}
      {id === 'astra' && (
        <>
          <circle cx="40" cy="38" r="22" fill="none" stroke="#67e8f9" strokeWidth="3" />
          <circle cx="40" cy="38" r="15" fill="#bae6fd" />
          <ellipse cx="40" cy="37" rx="13" ry="8" fill="#0e7490" fillOpacity="0.82" />
          <path d="M 30 35 Q 40 31 50 35" fill="none" stroke="#e0f2fe" strokeWidth="2" />
          <rect x="20" y="58" width="40" height="18" rx="6" fill="#0891b2" />
        </>
      )}
    </svg>
  );
};

interface ChaosArcModalProps {
  state: GameState;
  arc: ChaosArcState;
  onChoose: (choiceId: string) => void;
}

export const ChaosArcModal: React.FC<ChaosArcModalProps> = ({ state, arc, onChoose }) => {
  const unlockedDomains = getUnlockedDomainsForState(state);
  const char = CHARACTER_DEFS[arc.characterId];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl overflow-hidden rounded-3xl border border-rose-500/50 bg-slate-900 shadow-2xl">
        <header className="flex items-center justify-between border-b border-rose-500/30 bg-rose-950/30 px-6 py-3.5">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-rose-300">
            <Flame className="h-4 w-4 text-rose-400" />
            Fail-Forward Chaos-Episode · Kein Game Over!
          </div>
          <span className="rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[11px] font-bold text-rose-200">
            {arc.daysLeft} Tage
          </span>
        </header>

        <div className="space-y-5 p-6">
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <CharacterPortrait id={arc.characterId} size={88} />
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {char.name} · {char.title}
              </div>
              <h2 className="text-2xl font-black text-white">{arc.title}</h2>
              <p className="text-sm leading-relaxed text-slate-300">{arc.summary}</p>
            </div>
          </div>

          <div className="space-y-2.5">
            {arc.choices.map((c) => {
              const locked = Boolean(c.requiresDomain && !unlockedDomains.has(c.requiresDomain));
              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={locked}
                  onClick={() => onChoose(c.id)}
                  className={`flex w-full flex-col gap-1 rounded-2xl border p-3.5 text-left transition ${
                    locked
                      ? 'cursor-not-allowed border-slate-800 bg-slate-950/50 opacity-50'
                      : c.isCombo
                      ? 'border-cyan-400/55 bg-gradient-to-r from-cyan-950/50 to-amber-950/40 hover:border-amber-300'
                      : 'border-slate-700 bg-slate-950/75 hover:border-amber-400/70'
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                    {c.isCombo && <Sparkles className="h-4 w-4 text-amber-300" />}
                    <span>{c.label}</span>
                  </div>
                  <div className="text-xs text-slate-300">{c.description}</div>
                  {locked && (
                    <div className="text-[10.5px] font-semibold text-amber-300/80">
                      Benötigt Domäne: {c.requiresDomain}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

interface CharacterDialogModalProps {
  state: GameState;
  episode: CharacterDialogEpisode;
  responseLine?: string | null;
  onChoose: (choiceId: string) => void;
  onClose: () => void;
}

export const CharacterDialogModal: React.FC<CharacterDialogModalProps> = ({
  state,
  episode,
  responseLine,
  onChoose,
  onClose,
}) => {
  const charDef = CHARACTER_DEFS[episode.characterId];
  const charState = state.characters?.[episode.characterId];
  const unlockedDomains = getUnlockedDomainsForState(state);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl overflow-hidden rounded-3xl border border-slate-700 bg-slate-900 shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-800 px-6 py-3.5">
          <div className="text-xs font-bold uppercase tracking-widest text-amber-300">
            Begegnung · {episode.title}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Schließen"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="space-y-5 p-6">
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <CharacterPortrait id={episode.characterId} size={92} />
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-black text-white">{charDef.name}</span>
                <span
                  className="rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase"
                  style={{ borderColor: `${charDef.accent}66`, color: charDef.accent }}
                >
                  {charState?.mood ?? 'neutral'} ({charState?.relation ?? 0})
                </span>
              </div>
              <div className="text-xs text-slate-400">{charDef.title}</div>
              <p className="rounded-2xl border border-slate-800 bg-slate-950/75 px-4 py-3 text-sm leading-relaxed text-slate-100">
                {responseLine ? `„${responseLine}“` : `„${episode.line}“`}
              </p>
            </div>
          </div>

          {responseLine ? (
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-black text-slate-950 hover:bg-amber-400"
            >
              Weiter kochen
            </button>
          ) : (
            <div className="space-y-2">
              {episode.choices.map((c) => {
                const locked = Boolean(c.requiresDomain && !unlockedDomains.has(c.requiresDomain));
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={locked}
                    onClick={() => onChoose(c.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left text-xs font-bold transition ${
                      locked
                        ? 'cursor-not-allowed border-slate-800 bg-slate-950/40 text-slate-500'
                        : c.isCombo
                        ? 'border-cyan-400/55 bg-gradient-to-r from-cyan-950/50 to-amber-950/40 text-amber-100 hover:border-amber-300'
                        : 'border-slate-700 bg-slate-950/70 text-slate-100 hover:border-amber-400/70'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      {c.isCombo && <Sparkles className="h-3.5 w-3.5 text-amber-300" />}
                      {c.label}
                    </span>
                    <span className="shrink-0 text-[10px] opacity-80">
                      {c.relationDelta >= 0 ? `+${c.relationDelta}` : c.relationDelta} Sympathie
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
