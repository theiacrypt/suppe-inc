import React, { useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  Cloud,
  FolderOpen,
  LogIn,
  LogOut,
  Play,
  RotateCcw,
  Settings,
  Soup,
  Sparkles,
  Trash2,
  Trophy,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AGB_VERSION,
  APP_VERSION,
  type GameSettings,
  type PersistentMeta,
  type SaveSlotMeta,
} from '../types/game';
import type { SSOUser } from '../services/sso';
import { soundEngine } from '../engine/sound';

// Aligned with v5 save schema (mirror of storage.ts SUPPORTED_SAVE_VERSION)
const SUPPORTED_SAVE_VERSION = 5;

interface MainMenuProps {
  saveSlots: SaveSlotMeta[];
  meta: PersistentMeta;
  acceptedAgbVersion?: string | null;
  onStartNewGame: (companyName: string) => void;
  onLoadSlot: (slot: string) => void;
  onDeleteSlot: (slot: string) => void;
  onOpenCodex: () => void;
  onUpdateSettings: (settings: GameSettings) => void;
  onResetAll: () => void;
  onOpenLegal?: (tab: 'impressum' | 'agb' | 'datenschutz') => void;
  onAcceptAgb?: () => void;
  ssoUser?: SSOUser | null;
  cloudSyncStatus?: 'idle' | 'syncing' | 'synced' | 'error';
  onSsoLogin?: () => void;
  onSsoLogout?: () => void;
}

const SLOT_LABELS: Record<string, string> = {
  autosave: 'Autosave',
  slot_1: 'Spielstand 1',
  slot_2: 'Spielstand 2',
  slot_3: 'Spielstand 3',
};

export const MainMenu: React.FC<MainMenuProps> = ({
  saveSlots,
  meta,
  acceptedAgbVersion,
  onStartNewGame,
  onLoadSlot,
  onDeleteSlot,
  onOpenCodex,
  onUpdateSettings,
  onResetAll,
  onOpenLegal,
  onAcceptAgb,
  ssoUser,
  cloudSyncStatus = 'idle',
  onSsoLogin,
  onSsoLogout,
}) => {
  const [panel, setPanel] = useState<'none' | 'load' | 'settings'>('none');
  const [companyName, setCompanyName] = useState('Suppe Inc.');
  const [confirmReset, setConfirmReset] = useState(false);

  const effectiveAcceptedAgb = acceptedAgbVersion ?? meta.acceptedAgbVersion ?? null;
  const needsAgbAcceptance = effectiveAcceptedAgb !== AGB_VERSION;

  const compatibleSaves = saveSlots.filter((s) => s.exists && s.version === SUPPORTED_SAVE_VERSION);
  const latestSave = compatibleSaves
    .slice()
    .sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''))[0];
  const hasAnySave = saveSlots.some((s) => s.exists);

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    soundEngine.playBubble();
    const cleaned = companyName.trim() || 'Suppe Inc.';
    onStartNewGame(cleaned);
  };

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-y-auto bg-slate-950 p-4 text-slate-100">
      {/* Subtle architectural background */}
      <div
        className="pointer-events-none fixed inset-0 opacity-35"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 18%, rgba(245, 158, 11, 0.24), transparent 44%), radial-gradient(circle at 82% 82%, rgba(234, 88, 12, 0.18), transparent 46%), linear-gradient(rgba(148,163,184,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.06) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 100% 100%, 48px 48px, 48px 48px',
        }}
      />

      <div className="relative z-10 grid w-full max-w-5xl gap-6 lg:grid-cols-[1.15fr_1fr]">
        {/* Left Hero Branding */}
        <section className="flex flex-col justify-between rounded-3xl border border-slate-800/90 bg-slate-900/80 p-7 shadow-2xl backdrop-blur-md sm:p-9">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
              <Soup className="h-3.5 w-3.5" />
              Suppenstudios v5.0
            </div>

            <h1 className="mt-5 text-5xl font-black tracking-tight text-white sm:text-6xl">
              SUPPE <span className="text-amber-400">INC.</span>
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-slate-300 sm:text-base">
              Offene Suppen-Wirtschafts-Sandbox ohne Game Over. Echte globale Lieferketten,{' '}
              <strong className="text-amber-200">459 Hex-Knoten</strong>,{' '}
              <strong className="text-amber-200">138 Symbiosen</strong>, versteckte Pfade,
              wiederkehrende Charaktere und spielbare Chaos-Episoden.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Entdeckte Symbiosen
              </div>
              <div className="mt-1 flex items-center gap-1.5 font-mono text-2xl font-bold text-emerald-300">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>
                  {meta.discoveredSynergies.length}
                  <span className="text-sm text-slate-500">/138</span>
                </span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Projekte & Erfolge
              </div>
              <div className="mt-1 flex items-center gap-1.5 font-mono text-2xl font-bold text-cyan-300">
                <Trophy className="h-4 w-4 shrink-0" />
                <span>
                  {meta.unlockedAchievements.length}
                  <span className="text-sm text-slate-500">/30</span>
                </span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Längster Run
              </div>
              <div className="mt-1 flex items-center gap-1.5 font-mono text-2xl font-bold text-amber-300">
                <CalendarClock className="h-4 w-4 shrink-0" />
                <span>
                  {meta.longestRunDays ?? 0}
                  <span className="ml-1 text-xs font-medium text-slate-500">Tage</span>
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Right Streamlined Actions Panel */}
        <section className="flex flex-col justify-center gap-3 rounded-3xl border border-slate-800/90 bg-slate-900/85 p-6 shadow-2xl backdrop-blur-md sm:p-7">
          {onSsoLogin && (
            <div className="mb-1 rounded-2xl border border-slate-700/80 bg-slate-950/75 px-3.5 py-2.5">
              {ssoUser ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-300">
                      <User className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-slate-100">
                        {ssoUser.username}
                      </div>
                      <div className="flex items-center gap-1 text-[10.5px] text-slate-400">
                        <Cloud className="h-3 w-3 shrink-0 text-cyan-400" />
                        <span>
                          {cloudSyncStatus === 'syncing'
                            ? 'Cloud synchronisiert…'
                            : cloudSyncStatus === 'error'
                            ? 'Cloud-Sync pausiert'
                            : 'Cloud-Saves & Spielzeit-XP aktiv'}
                        </span>
                      </div>
                    </div>
                  </div>
                  {onSsoLogout && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onSsoLogout();
                      }}
                      title="Abmelden"
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-rose-500/50 hover:text-rose-200"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Logout</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-100">Suppenstudios ID</div>
                    <div className="text-[10.5px] text-slate-400">
                      Cloud-Spielstände &amp; Spielzeit-XP
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onSsoLogin();
                    }}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-1.5 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500 hover:text-slate-950"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    <span>Anmelden</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {panel === 'none' && (
            <div className="space-y-3">
              <form onSubmit={handleStart} className="space-y-3">
                <div>
                  <label
                    htmlFor="company-name-input"
                    className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                  >
                    Firmenname
                  </label>
                  <input
                    id="company-name-input"
                    type="text"
                    maxLength={32}
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Suppe Inc."
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-semibold text-slate-100 outline-none transition focus:border-amber-500"
                  />
                </div>

                <button
                  type="submit"
                  className="group flex w-full items-center justify-between rounded-2xl border border-amber-400/70 bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-4 text-left text-slate-950 shadow-lg shadow-amber-500/20 transition hover:from-amber-400 hover:to-orange-400"
                >
                  <div>
                    <div className="text-lg font-black tracking-tight">Imperium gründen</div>
                    <div className="text-xs font-medium text-slate-900/80">
                      Direkt zur Standortwahl auf der Weltkarte
                    </div>
                  </div>
                  <Play className="h-6 w-6 shrink-0 transition group-hover:translate-x-0.5" />
                </button>

                {needsAgbAcceptance && (
                  <p className="px-1 text-center text-[10.5px] leading-snug text-amber-200/80">
                    Vor dem ersten Spielstart bitten wir um kurze Bestätigung der{' '}
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onOpenLegal?.('agb');
                      }}
                      className="underline decoration-amber-400/60 underline-offset-2 transition hover:text-amber-100"
                    >
                      AGB (v{AGB_VERSION})
                    </button>
                    {onAcceptAgb && (
                      <>
                        {' · '}
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onAcceptAgb();
                          }}
                          className="font-semibold text-amber-300 underline decoration-amber-400/60 underline-offset-2 transition hover:text-amber-100"
                        >
                          Direkt zustimmen
                        </button>
                      </>
                    )}
                    .
                  </p>
                )}
              </form>

              {latestSave && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playBubble();
                    onLoadSlot(latestSave.slot);
                  }}
                  className="flex w-full items-center justify-between rounded-2xl border border-emerald-500/45 bg-emerald-500/12 px-5 py-3 text-left transition hover:border-emerald-400 hover:bg-emerald-500/20"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-emerald-200">Fortsetzen</div>
                    <div className="truncate text-xs text-slate-300">
                      {latestSave.companyName ?? 'Suppe Inc.'} · Tag {latestSave.day ?? 1} (
                      {SLOT_LABELS[latestSave.slot] ?? latestSave.slot})
                    </div>
                  </div>
                  <Play className="h-4 w-4 shrink-0 text-emerald-300" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setPanel('load');
                }}
                className="flex w-full items-center justify-between rounded-2xl border border-slate-700 bg-slate-800/80 px-5 py-3 text-left transition hover:border-amber-500/60 hover:bg-slate-800"
              >
                <div>
                  <div className="text-sm font-bold text-slate-100">Spielstände verwalten</div>
                  <div className="text-xs text-slate-400">
                    {hasAnySave
                      ? 'Autosave & manuelle Slots verfügbar'
                      : 'Noch keine Spielstände gespeichert'}
                  </div>
                </div>
                <FolderOpen className="h-5 w-5 text-amber-400" />
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onOpenCodex();
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2.5 text-xs font-bold text-slate-100 transition hover:border-emerald-500/60 hover:bg-slate-800"
                >
                  <BookOpen className="h-4 w-4 text-emerald-400" />
                  <span>Symbiosen-Codex</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setPanel('settings');
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2.5 text-xs font-bold text-slate-100 transition hover:border-amber-500/60 hover:bg-slate-800"
                >
                  <Settings className="h-4 w-4 text-slate-300" />
                  <span>Einstellungen</span>
                </button>
              </div>
            </div>
          )}

          {panel === 'load' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-bold text-amber-300">
                  <FolderOpen className="h-5 w-5" />
                  Spielstände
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
                        {slot.exists && slot.source === 'cloud' && (
                          <span className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-200">
                            <Cloud className="h-2.5 w-2.5" />
                            Cloud
                          </span>
                        )}
                        {isIncompatible && (
                          <span className="rounded border border-red-500/50 bg-red-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-200">
                            {versionLabel} (inkompatibel)
                          </span>
                        )}
                      </div>
                      {slot.exists ? (
                        <div className="mt-1 space-y-0.5 text-xs text-slate-300">
                          <div className="truncate font-semibold text-slate-100">
                            {slot.companyName ?? 'Unbenannt'} · Tag {slot.day ?? 1}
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
                              ? `Alter Spielstand (${versionLabel}) ist mit v4.1 nicht kompatibel`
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

          {/* Compact Legal Footer */}
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-slate-800/80 pt-3 text-[11px] text-slate-400">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onOpenLegal?.('impressum');
              }}
              className="transition hover:text-amber-300"
            >
              Impressum
            </button>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onOpenLegal?.('agb');
              }}
              className="transition hover:text-amber-300"
            >
              AGB (v{AGB_VERSION})
            </button>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onOpenLegal?.('datenschutz');
              }}
              className="transition hover:text-amber-300"
            >
              Datenschutz
            </button>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-[10.5px] text-slate-500">v{APP_VERSION}</span>
          </div>
        </section>
      </div>
    </div>
  );
};
