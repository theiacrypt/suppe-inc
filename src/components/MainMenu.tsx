import React, { useState } from 'react';
import {
  BookOpen,
  Building2,
  FolderOpen,
  Play,
  RotateCcw,
  Settings,
  Soup,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DIFFICULTY_CONFIG } from '../types/game';
import type {
  DifficultyId,
  GameMode,
  GameSettings,
  PersistentMeta,
  SandboxMood,
  SaveSlotMeta,
  StartScenarioId,
} from '../types/game';
import { soundEngine } from '../engine/sound';

// Aligned with v4.0 save schema (mirror of storage.ts SUPPORTED_SAVE_VERSION)
const SUPPORTED_SAVE_VERSION = 4;

const GAME_MODE_LABELS: Record<GameMode, string> = {
  standard: 'Standard',
};

interface MainMenuProps {
  saveSlots: SaveSlotMeta[];
  meta: PersistentMeta;
  onStartNewGame: (
    companyName: string,
    difficulty: DifficultyId,
    sandboxMood?: SandboxMood,
    startScenario?: StartScenarioId
  ) => void;
  onLoadSlot: (slot: string) => void;
  onDeleteSlot: (slot: string) => void;
  onOpenCodex: () => void;
  onUpdateSettings: (settings: GameSettings) => void;
  onResetAll: () => void;
}

const SLOT_LABELS: Record<string, string> = {
  autosave: 'Autosave',
  slot_1: 'Spielstand 1',
  slot_2: 'Spielstand 2',
  slot_3: 'Spielstand 3',
};

const SCENARIO_OPTIONS: Array<{ id: StartScenarioId; label: string; desc: string }> = [
  { id: 'bodenstaendig', label: 'Bodenständiger Traum', desc: 'Klassischer Start mit einem ehrlichen Suppenstand.' },
  { id: 'groenland', label: 'Projekt Grönland', desc: 'Pyro bereits entdeckt + 6.000 € Heiz-Zuschuss.' },
  { id: 'kellerkueche', label: 'Kellerküche', desc: 'Biologie entdeckt + Remington IV. ist schon dein Fan.' },
];

export const MainMenu: React.FC<MainMenuProps> = ({
  saveSlots,
  meta,
  onStartNewGame,
  onLoadSlot,
  onDeleteSlot,
  onOpenCodex,
  onUpdateSettings,
  onResetAll,
}) => {
  const [panel, setPanel] = useState<'none' | 'new' | 'load' | 'settings'>('none');
  const [companyName, setCompanyName] = useState('Suppe Inc.');
  const [difficulty, setDifficulty] = useState<DifficultyId>('standard');
  const [sandboxMood, setSandboxMood] = useState<SandboxMood>('freies_imperium');
  const [startScenario, setStartScenario] = useState<StartScenarioId>('bodenstaendig');
  const [confirmReset, setConfirmReset] = useState(false);

  const hasAnySave = saveSlots.some((s) => s.exists);

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    soundEngine.playBubble();
    const cleaned = companyName.trim() || 'Suppe Inc.';
    onStartNewGame(cleaned, difficulty, sandboxMood, startScenario);
  };

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-y-auto bg-slate-950 p-4 text-slate-100">
      {/* Subtle architectural background */}
      <div
        className="pointer-events-none fixed inset-0 opacity-30"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 15%, rgba(245, 158, 11, 0.22), transparent 42%), radial-gradient(circle at 82% 85%, rgba(234, 88, 12, 0.16), transparent 45%), linear-gradient(rgba(148,163,184,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.06) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 100% 100%, 48px 48px, 48px 48px',
        }}
      />

      <div className="relative z-10 grid w-full max-w-5xl gap-6 lg:grid-cols-[1.15fr_1fr]">
        {/* Left Hero Branding */}
        <section className="flex flex-col justify-between rounded-3xl border border-slate-800/90 bg-slate-900/80 p-7 shadow-2xl backdrop-blur-md sm:p-9">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
              <Soup className="h-3.5 w-3.5" />
              Suppenstudios v4.0 Sandbox
            </div>

            <h1 className="mt-5 text-5xl font-black tracking-tight text-white sm:text-6xl">
              SUPPE <span className="text-amber-400">INC.</span>
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-slate-300 sm:text-base">
              Die offene Comedy-Sandbox für angehende Brühen-Barone. Kein Game Over, kein Stress –
              stattdessen <strong className="text-amber-200">459 Hex-Knoten</strong> in 12 Domänen,{' '}
              <strong className="text-amber-200">129 Synergien & Reibungen</strong>, 6 wiederkehrende
              Charaktere, 32 Projekte und spielbare Chaos-Episoden.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Siege</div>
              <div className="mt-1 flex items-center gap-1.5 font-mono text-2xl font-bold text-amber-300">
                <Trophy className="h-5 w-5" />
                {meta.wins}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Synergien
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-300">
                {meta.discoveredSynergies.length}
                <span className="text-sm text-slate-500">/129</span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Erfolge
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-cyan-300">
                {meta.unlockedAchievements.length}
                <span className="text-sm text-slate-500">/30</span>
              </div>
            </div>
          </div>
        </section>

        {/* Right Actions Panel */}
        <section className="flex flex-col justify-center gap-3 rounded-3xl border border-slate-800/90 bg-slate-900/85 p-6 shadow-2xl backdrop-blur-md sm:p-7">
          {panel === 'none' && (
            <>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setPanel('new');
                }}
                className="group flex w-full items-center justify-between rounded-2xl border border-amber-400/70 bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-4 text-left text-slate-950 shadow-lg shadow-amber-500/20 transition hover:from-amber-400 hover:to-orange-400"
              >
                <div>
                  <div className="text-lg font-black tracking-tight">
                    Neues Imperium starten
                  </div>
                  <div className="text-xs font-medium text-slate-900/80">
                    Firma gründen & Schwierigkeitsgrad wählen
                  </div>
                </div>
                <Play className="h-6 w-6 shrink-0 transition group-hover:translate-x-0.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setPanel('load');
                }}
                className="flex w-full items-center justify-between rounded-2xl border border-slate-700 bg-slate-800/80 px-5 py-3.5 text-left transition hover:border-amber-500/60 hover:bg-slate-800"
              >
                <div>
                  <div className="text-base font-bold text-slate-100">Spielstand laden</div>
                  <div className="text-xs text-slate-400">
                    {hasAnySave
                      ? 'Autosave & manuelle Slots verfügbar'
                      : 'Noch keine Spielstände gespeichert'}
                  </div>
                </div>
                <FolderOpen className="h-5 w-5 text-amber-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onOpenCodex();
                }}
                className="flex w-full items-center justify-between rounded-2xl border border-slate-700 bg-slate-800/80 px-5 py-3.5 text-left transition hover:border-amber-500/60 hover:bg-slate-800"
              >
                <div>
                  <div className="text-base font-bold text-slate-100">
                    Synergie-Codex & Erfolge
                  </div>
                  <div className="text-xs text-slate-400">
                    45 Kombinationen, 30 Erfolge & 24 System-Tags
                  </div>
                </div>
                <BookOpen className="h-5 w-5 text-emerald-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setPanel('settings');
                }}
                className="flex w-full items-center justify-between rounded-2xl border border-slate-700 bg-slate-800/80 px-5 py-3.5 text-left transition hover:border-amber-500/60 hover:bg-slate-800"
              >
                <div>
                  <div className="text-base font-bold text-slate-100">Einstellungen</div>
                  <div className="text-xs text-slate-400">
                    Audio, Animationstempo, Kontrast & Speicher
                  </div>
                </div>
                <Settings className="h-5 w-5 text-slate-300" />
              </button>
            </>
          )}

          {panel === 'new' && (
            <form onSubmit={handleStart} className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-bold text-amber-300">
                  <Building2 className="h-5 w-5" />
                  Neuer Konzern
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setPanel('none');
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Firmenname
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Suppe Inc."
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-100 outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Spielstimmung (Open-Ended)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['freies_imperium', 'Freies Imperium', 'Echte Wirtschaft, kein Game Over, voller Anti-Spoiler.'],
                      ['chaos_kessel', 'Chaos-Kessel', '+35k €, +60 F&E, alle Pfade direkt offen zum Tüfteln.'],
                    ] as const
                  ).map(([id, label, desc]) => {
                    const active = sandboxMood === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          setSandboxMood(id);
                        }}
                        className={`rounded-xl border p-2.5 text-left transition ${
                          active
                            ? 'border-cyan-400 bg-cyan-500/15'
                            : 'border-slate-700/80 bg-slate-950/60 hover:border-slate-600'
                        }`}
                      >
                        <div className={`text-xs font-bold ${active ? 'text-cyan-200' : 'text-slate-200'}`}>
                          {label}
                        </div>
                        <p className="mt-0.5 text-[10.5px] leading-snug text-slate-400">{desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Start-Szenario
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {SCENARIO_OPTIONS.map((sc) => {
                    const active = startScenario === sc.id;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          setStartScenario(sc.id);
                        }}
                        className={`rounded-xl border p-2 text-left transition ${
                          active
                            ? 'border-amber-400 bg-amber-500/15'
                            : 'border-slate-700/80 bg-slate-950/60 hover:border-slate-600'
                        }`}
                        title={sc.desc}
                      >
                        <div className={`text-[11px] font-bold leading-tight ${active ? 'text-amber-200' : 'text-slate-200'}`}>
                          {sc.label}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Wirtschafts-Profil
                </div>
                {(['relaxed', 'standard', 'crisis'] as DifficultyId[]).map((diff) => {
                  const cfg = DIFFICULTY_CONFIG[diff];
                  const active = difficulty === diff;
                  return (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setDifficulty(diff);
                      }}
                      className={`w-full rounded-xl border p-3 text-left transition ${
                        active
                          ? 'border-amber-500 bg-amber-500/15'
                          : 'border-slate-700/80 bg-slate-950/60 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-sm font-bold ${
                            active ? 'text-amber-300' : 'text-slate-200'
                          }`}
                        >
                          {cfg.label}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {cfg.startEur} € · {cfg.startRnd} F&E · {cfg.startInf} INF
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{cfg.desc}</p>
                    </button>
                  );
                })}
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/70 bg-amber-500 px-5 py-3 text-sm font-black text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400"
              >
                <Play className="h-4 w-4" />
                Hauptquartier wählen
              </button>
            </form>
          )}

          {panel === 'load' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-bold text-amber-300">
                  <FolderOpen className="h-5 w-5" />
                  Spielstand laden
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setPanel('none');
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {saveSlots.map((slot) => {
                const isIncompatible = slot.exists && slot.version !== SUPPORTED_SAVE_VERSION;
                const versionLabel = `v${slot.version ?? 1}`;
                return (
                  <div
                    key={slot.slot}
                    className={`flex items-center gap-2 rounded-xl border p-3 ${
                      isIncompatible
                        ? 'border-red-500/35 bg-red-950/15'
                        : 'border-slate-700/80 bg-slate-950/70'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                          {SLOT_LABELS[slot.slot] ?? slot.slot}
                        </span>
                        {isIncompatible && (
                          <span className="rounded border border-red-500/50 bg-red-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-200">
                            {versionLabel} (inkompatibel)
                          </span>
                        )}
                        {slot.exists && !isIncompatible && slot.difficulty && (
                          <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                            {DIFFICULTY_CONFIG[slot.difficulty]?.label ?? slot.difficulty}
                          </span>
                        )}
                        {slot.exists && !isIncompatible && slot.gameMode && (
                          <span className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-200/90">
                            {GAME_MODE_LABELS[slot.gameMode] ?? slot.gameMode}
                          </span>
                        )}
                      </div>
                      {slot.exists ? (
                        <div className="mt-1 space-y-0.5 text-xs text-slate-300">
                          <div className="truncate font-semibold text-slate-100">
                            {slot.companyName ?? 'Unbenannt'} · Tag {slot.day ?? 1}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">
                            Markt {(slot.globalMarketShare ?? 0).toFixed(1)}% · Behörden{' '}
                            {(slot.authoritiesLevel ?? 0).toFixed(1)}%
                          </div>
                        </div>
                      ) : (
                        <div className="mt-1 text-xs italic text-slate-500">Leer</div>
                      )}
                    </div>

                    {slot.exists && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isIncompatible}
                          onClick={() => {
                            if (isIncompatible) return;
                            soundEngine.playBubble();
                            onLoadSlot(slot.slot);
                          }}
                          title={
                            isIncompatible
                              ? `Alter Spielstand (${versionLabel}) ist mit v4.0 nicht kompatibel`
                              : 'Spielstand laden'
                          }
                          className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                            isIncompatible
                              ? 'cursor-not-allowed border-slate-700 bg-slate-800/60 text-slate-500'
                              : 'border-amber-500/60 bg-amber-500/20 text-amber-200 hover:bg-amber-500 hover:text-slate-950'
                          }`}
                        >
                          Laden
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playWarning();
                            onDeleteSlot(slot.slot);
                          }}
                          title="Spielstand löschen"
                          className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-400 transition hover:border-red-500/50 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {panel === 'settings' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-bold text-amber-300">
                  <Settings className="h-5 w-5" />
                  Einstellungen
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setPanel('none');
                    setConfirmReset(false);
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Volume */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-200">Lautstärke</span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextMuted = !meta.settings.muted;
                      onUpdateSettings({ ...meta.settings, muted: nextMuted });
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                      meta.settings.muted
                        ? 'border-red-500/50 bg-red-500/20 text-red-200'
                        : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                    }`}
                  >
                    {meta.settings.muted ? (
                      <>
                        <VolumeX className="h-3.5 w-3.5" /> Stumm
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5" /> Aktiv
                      </>
                    )}
                  </button>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={meta.settings.volume}
                    onChange={(e) => {
                      const vol = parseFloat(e.target.value);
                      onUpdateSettings({ ...meta.settings, volume: vol });
                    }}
                    className="h-2 flex-1 cursor-pointer accent-amber-500"
                  />
                  <span className="w-10 text-right font-mono text-xs text-slate-300">
                    {Math.round(meta.settings.volume * 100)}%
                  </span>
                </div>
              </div>

              {/* Animation Speed */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                <div className="mb-2 text-sm font-medium text-slate-200">
                  Simulation & Animationstempo
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { id: 'slow', label: 'Gemächlich' },
                    { id: 'normal', label: 'Normal' },
                    { id: 'fast', label: 'Schnell' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onUpdateSettings({ ...meta.settings, animSpeed: opt.id });
                      }}
                      className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
                        meta.settings.animSpeed === opt.id
                          ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                          : 'border-slate-700 bg-slate-800/70 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* High Contrast */}
              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                <div>
                  <div className="text-sm font-medium text-slate-200">Hoher Kontrast</div>
                  <div className="text-xs text-slate-400">
                    Erhöht Lesbarkeit von Hex-Kanten und Kartenrouten
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onUpdateSettings({
                      ...meta.settings,
                      highContrast: !meta.settings.highContrast,
                    });
                  }}
                  className={`h-6 w-11 rounded-full border p-0.5 transition ${
                    meta.settings.highContrast
                      ? 'border-amber-400 bg-amber-500'
                      : 'border-slate-600 bg-slate-800'
                  }`}
                >
                  <span
                    className={`block h-4.5 w-4.5 rounded-full bg-white shadow transition-transform ${
                      meta.settings.highContrast ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Auto-Pause in Upgrade-Tabs */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                <div>
                  <div className="text-sm font-medium text-slate-200">
                    In Upgrade-Tabs automatisch pausieren
                  </div>
                  <div className="text-xs text-slate-400">
                    Pausiert die Zeit in Rezept, Infrastruktur & Specials und setzt sie auf der Karte fort
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={meta.settings.autoPauseInUpgradeTabs !== false}
                  onClick={() => {
                    soundEngine.playClick();
                    onUpdateSettings({
                      ...meta.settings,
                      autoPauseInUpgradeTabs: meta.settings.autoPauseInUpgradeTabs === false,
                    });
                  }}
                  className={`h-6 w-11 shrink-0 rounded-full border p-0.5 transition ${
                    meta.settings.autoPauseInUpgradeTabs !== false
                      ? 'border-amber-400 bg-amber-500'
                      : 'border-slate-600 bg-slate-800'
                  }`}
                >
                  <span
                    className={`block h-4.5 w-4.5 rounded-full bg-white shadow transition-transform ${
                      meta.settings.autoPauseInUpgradeTabs !== false
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Reset Storage */}
              <div className="rounded-xl border border-red-900/50 bg-red-950/20 p-3.5">
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playWarning();
                      setConfirmReset(true);
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-bold text-red-200 transition hover:bg-red-500/25"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Alle Spielstände & Codex zurücksetzen
                  </button>
                ) : (
                  <div className="space-y-2">
                    <p className="text-center text-xs text-red-200">
                      Wirklich alle Daten unwiderruflich löschen?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="flex-1 rounded-lg border border-slate-700 bg-slate-800 py-1.5 text-xs font-semibold text-slate-200"
                      >
                        Abbrechen
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playDefeat();
                          onResetAll();
                          setConfirmReset(false);
                        }}
                        className="flex-1 rounded-lg border border-red-400 bg-red-600 py-1.5 text-xs font-bold text-white"
                      >
                        Endgültig löschen
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
