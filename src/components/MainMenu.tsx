import React, { useState } from 'react';
import {
  BookOpen,
  Cloud,
  FolderOpen,
  LogIn,
  LogOut,
  Play,
  RotateCcw,
  Settings,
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

interface DioramaHex {
  id: string;
  q: number;
  r: number;
  terrain: 'grass' | 'meadow' | 'coast' | 'hill';
  sprite?: string;
  label?: string;
  steam?: boolean;
}

// Hand-crafted miniature hex island using the game's real 64x64 pixel-art sprites (100% spoiler-free!)
const DIORAMA_HEXES: DioramaHex[] = [
  // Outer coast ring
  { id: 'c1', q: 0, r: -2, terrain: 'coast' },
  { id: 'c2', q: 1, r: -2, terrain: 'coast' },
  { id: 'c3', q: 2, r: -2, terrain: 'coast' },
  { id: 'c4', q: -1, r: -1, terrain: 'coast' },
  { id: 'c5', q: 2, r: -1, terrain: 'coast', sprite: '/buildings/dreirad.png', label: 'Suppen-Dreirad' },
  { id: 'c6', q: -2, r: 0, terrain: 'coast' },
  { id: 'c7', q: 2, r: 0, terrain: 'coast', sprite: '/buildings/foodtruck.png', label: 'Food-Truck', steam: true },
  { id: 'c8', q: -2, r: 1, terrain: 'coast' },
  { id: 'c9', q: 1, r: 1, terrain: 'coast', sprite: '/buildings/drivethru.png', label: '24/7 Drive-Thru' },
  { id: 'c10', q: -1, r: 2, terrain: 'coast' },
  { id: 'c11', q: 0, r: 2, terrain: 'coast' },

  // Inner fertile hexes with progression showcase
  { id: 'i1', q: 0, r: -1, terrain: 'meadow', sprite: '/buildings/bistro.png', label: 'Eck-Bistro', steam: true },
  { id: 'i2', q: 1, r: -1, terrain: 'hill', sprite: '/buildings/zentralkueche.png', label: 'Zentralküche', steam: true },
  { id: 'i3', q: -1, r: 0, terrain: 'grass', sprite: '/buildings/stand.png', label: 'Suppenstand', steam: true },
  { id: 'i4', q: 0, r: 0, terrain: 'meadow', sprite: '/buildings/flagship.png', label: 'Flagship-Lokal', steam: true },
  { id: 'i5', q: 1, r: 0, terrain: 'grass', sprite: '/buildings/diner.png', label: 'Suppen-Diner' },
  { id: 'i6', q: -1, r: 1, terrain: 'hill', sprite: '/buildings/megakuppel.png', label: 'Großkuppel', steam: true },
  { id: 'i7', q: 0, r: 1, terrain: 'grass' },
];

const DIORAMA_ROUTES: Array<[string, string]> = [
  ['i3', 'i1'],
  ['i1', 'i4'],
  ['i4', 'i2'],
  ['i2', 'c5'],
  ['i4', 'i5'],
  ['i5', 'c7'],
  ['i4', 'i6'],
  ['i5', 'c9'],
];

const HEX_SIZE = 44;
const SQRT3 = Math.sqrt(3);

function hexToPixel(q: number, r: number): { x: number; y: number } {
  const x = HEX_SIZE * SQRT3 * (q + r / 2);
  const y = HEX_SIZE * 1.32 * r; // Slight isometric tilt for diorama depth
  return { x, y };
}

function pointyHexPoints(cx: number, cy: number, size: number, yScale = 0.86): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = ((60 * i - 30) * Math.PI) / 180;
    const x = cx + size * Math.cos(angle);
    const y = cy + size * Math.sin(angle) * yScale;
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

const TERRAIN_PALETTE: Record<
  DioramaHex['terrain'],
  { top: string; side: string; stroke: string }
> = {
  grass: { top: '#3B6E47', side: '#23442C', stroke: '#558C60' },
  meadow: { top: '#4A8252', side: '#2B5133', stroke: '#6AA471' },
  hill: { top: '#5D7B52', side: '#384D32', stroke: '#7A9A6D' },
  coast: { top: '#2E5B46', side: '#1A382B', stroke: '#42775E' },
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
  const [hoveredTileId, setHoveredTileId] = useState<string | null>('i3');

  const effectiveAcceptedAgb = acceptedAgbVersion ?? meta.acceptedAgbVersion ?? null;
  const needsAgbAcceptance = effectiveAcceptedAgb !== AGB_VERSION;

  const compatibleSaves = saveSlots.filter(
    (s) => s.exists && s.version === SUPPORTED_SAVE_VERSION
  );
  const latestSave = compatibleSaves
    .slice()
    .sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''))[0];
  const existingSaveCount = saveSlots.filter((s) => s.exists).length;

  const hexLookup = new Map(
    DIORAMA_HEXES.map((h) => [h.id, { ...h, ...hexToPixel(h.q, h.r) }])
  );
  // Painter's sort back-to-front by y so isometric sprites overlap cleanly
  const sortedHexes = [...DIORAMA_HEXES]
    .map((h) => ({ ...h, ...hexToPixel(h.q, h.r) }))
    .sort((a, b) => a.y - b.y || a.x - b.x);

  const activeShowcase = hoveredTileId ? hexLookup.get(hoveredTileId) : null;

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    soundEngine.playBubble();
    const cleaned = companyName.trim() || 'Suppe Inc.';
    onStartNewGame(cleaned);
  };

  return (
    <div className="relative flex min-h-full w-full flex-col overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Subtle Pixel Ocean Grid Background */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage:
            'radial-gradient(circle at 68% 46%, var(--accent-brass-soft), transparent 52%), linear-gradient(var(--hex-grid-line) 1px, transparent 1px), linear-gradient(90deg, var(--hex-grid-line) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 100% 100%, 24px 24px, 24px 24px',
        }}
      />

      {/* Top Game Bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 pt-4 pb-2 sm:px-6 sm:pt-5">
        <div className="flex items-center gap-2 font-mono text-xs text-[var(--text-secondary)]">
          <img
            src="/buildings/stand.png"
            alt=""
            aria-hidden="true"
            className="pixel-art h-6 w-6 object-contain"
          />
          <span className="font-semibold tracking-wider text-[var(--accent-brass)]">SUPPENSTUDIOS</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums text-[var(--text-muted)]">v{APP_VERSION}</span>
        </div>

        {onSsoLogin && (
          <div>
            {ssoUser ? (
              <div className="flex items-center gap-2.5 border-2 border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 shadow-sm">
                <div className="flex items-center gap-2 text-xs">
                  <User className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
                  <span className="max-w-[130px] truncate font-semibold text-[var(--text-primary)]">
                    {ssoUser.username}
                  </span>
                  <span className="hidden items-center gap-1 font-mono text-[10.5px] text-[var(--text-secondary)] sm:inline-flex">
                    <Cloud className="h-3 w-3 text-[var(--status-info)]" />
                    {cloudSyncStatus === 'syncing'
                      ? 'Sync…'
                      : cloudSyncStatus === 'error'
                      ? 'Lokal'
                      : 'Cloud'}
                  </span>
                </div>
                {onSsoLogout && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onSsoLogout();
                    }}
                    title="Abmelden"
                    className="inline-flex items-center gap-1 border-l-2 border-[var(--border-subtle)] pl-2.5 font-mono text-[11px] text-[var(--text-secondary)] transition hover:text-[var(--status-danger)]"
                  >
                    <LogOut className="h-3 w-3" />
                    <span className="hidden sm:inline">Logout</span>
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onSsoLogin();
                }}
                className="inline-flex items-center gap-2 border-2 border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] shadow-sm transition hover:border-[var(--accent-brass)] hover:text-[var(--accent-brass)]"
              >
                <LogIn className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
                <span>Suppenstudios ID</span>
              </button>
            )}
          </div>
        )}
      </header>

      {/* Main Title Screen Layout: Left Play Menu + Right Live Pixel-Art Hex Island Diorama */}
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 items-center px-4 py-4 sm:px-6 lg:py-6">
        <div className="grid w-full items-center gap-8 lg:grid-cols-12 lg:gap-8">
          {/* Left Column: Game Title & Play Panel */}
          <section className="flex flex-col gap-5 lg:col-span-5">
            {/* Game Title */}
            <div>
              <div className="flex items-center gap-3">
                <h1
                  className="font-mono text-4xl font-black tracking-tight text-[#FEF3C7] sm:text-5xl"
                  style={{
                    textShadow: '0 4px 0 #92400E, 0 7px 0 rgba(7, 11, 20, 0.85)',
                  }}
                >
                  SUPPE <span className="text-[var(--accent-brass)]">INC.</span>
                </h1>
              </div>

              <p className="mt-3 max-w-md text-sm leading-relaxed text-[#CBD5E1]">
                Vom kleinen Suppenstand zum weltweiten Brühen-Imperium. Baue Pixel-Filialen
                auf einer echten Hex-Weltkarte, verknüpfe Lieferketten und kombiniere{' '}
                <strong className="font-semibold text-[var(--accent-brass)]">unzählige Upgrades</strong> zu{' '}
                <strong className="font-semibold text-[#5EEAD4]">überraschenden Symbiosen</strong>.
              </p>

              {/* Inline Progress Readout (Unboxed, Monospace — no total denominators) */}
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-xs text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Sparkles className="h-3.5 w-3.5 text-[#2DD4BF]" />
                  <strong className="text-[var(--text-primary)]">{meta.discoveredSynergies.length}</strong>
                  <span>Symbiosen</span>
                </span>
                <span aria-hidden="true" className="text-[#475569]">
                  ·
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Trophy className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
                  <strong className="text-[var(--text-primary)]">{meta.unlockedAchievements.length}</strong>
                  <span>Erfolge</span>
                </span>
                <span aria-hidden="true" className="text-[#475569]">
                  ·
                </span>
                <span className="tabular-nums">
                  Rekord:{' '}
                  <strong className="text-[var(--accent-brass)]">{meta.longestRunDays ?? 0} T.</strong>
                </span>
              </div>
            </div>

            {/* Tactile Pixel-Framed Menu Box */}
            <div className="border-2 border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 p-5 shadow-[6px_6px_0_0_#070B14] sm:p-6">
              {panel === 'none' && (
                <div className="space-y-3.5">
                  <form onSubmit={handleStart} className="space-y-3">
                    <div>
                      <label
                        htmlFor="company-name-input"
                        className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                      >
                        Name deiner Suppenküche
                      </label>
                      <input
                        id="company-name-input"
                        type="text"
                        maxLength={32}
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="Suppe Inc."
                        className="w-full border-2 border-[var(--border-subtle)] bg-[#0B1220] px-3.5 py-2.5 font-mono text-sm font-semibold text-[var(--text-primary)] outline-none transition placeholder:text-[#475569] focus:border-[#F59E0B]"
                      />
                    </div>

                    <button
                      type="submit"
                      className="group flex w-full items-center justify-between border-2 border-[#FDE68A]/50 bg-[#F59E0B] px-5 py-3.5 text-left text-[#0F172A] shadow-[0_4px_0_0_#B45309] transition hover:bg-[#FBBF24] active:translate-y-[2px] active:shadow-[0_2px_0_0_#B45309]"
                    >
                      <div>
                        <div className="font-mono text-base font-black uppercase tracking-wide">
                          Neues Spiel starten
                        </div>
                        <div className="text-xs font-semibold text-[#451A03]/85">
                          Startort auf der Hex-Weltkarte wählen
                        </div>
                      </div>
                      <Play className="h-5 w-5 shrink-0 fill-current transition-transform group-hover:translate-x-0.5" />
                    </button>

                    {needsAgbAcceptance && (
                      <p className="text-xs leading-snug text-[#CBD5E1]">
                        Vor dem ersten Start bitte kurz den{' '}
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onOpenLegal?.('agb');
                          }}
                          className="text-[var(--accent-brass)] underline underline-offset-2 hover:text-[var(--text-primary)]"
                        >
                          AGB (v{AGB_VERSION})
                        </button>{' '}
                        zustimmen
                        {onAcceptAgb && (
                          <>
                            {' · '}
                            <button
                              type="button"
                              onClick={() => {
                                soundEngine.playClick();
                                onAcceptAgb();
                              }}
                              className="font-bold text-[var(--accent-brass)] underline underline-offset-2 hover:text-[var(--text-primary)]"
                            >
                              Direkt bestätigen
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
                      className="group flex w-full items-center justify-between border-2 border-[#10B981]/60 bg-[#064E3B]/75 px-4 py-3 text-left shadow-[0_4px_0_0_#022C22] transition hover:bg-[#065F46] active:translate-y-[2px] active:shadow-[0_2px_0_0_#022C22]"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-sm font-bold uppercase tracking-wide text-[#A7F3D0]">
                          Weiterspielen
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-[#D1FAE5]/80 tabular-nums">
                          {latestSave.companyName ?? 'Suppe Inc.'} · Tag {latestSave.day ?? 1} (
                          {SLOT_LABELS[latestSave.slot] ?? latestSave.slot})
                        </div>
                      </div>
                      <Play className="h-4 w-4 shrink-0 text-[#6EE7B7] transition-transform group-hover:translate-x-0.5" />
                    </button>
                  )}

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setPanel('load');
                      }}
                      className="flex flex-col items-center justify-center gap-1 border-2 border-[var(--border-subtle)] bg-[#1E293B] px-2 py-2.5 text-center transition hover:border-[var(--accent-brass)] hover:bg-[#243247]"
                    >
                      <FolderOpen className="h-4 w-4 text-[var(--accent-brass)]" />
                      <span className="font-mono text-[11px] font-bold text-[var(--text-primary)]">
                        Spielstände
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-secondary)] tabular-nums">
                        {existingSaveCount} / {saveSlots.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onOpenCodex();
                      }}
                      className="flex flex-col items-center justify-center gap-1 border-2 border-[var(--border-subtle)] bg-[#1E293B] px-2 py-2.5 text-center transition hover:border-[#2DD4BF] hover:bg-[#243247]"
                    >
                      <BookOpen className="h-4 w-4 text-[#2DD4BF]" />
                      <span className="font-mono text-[11px] font-bold text-[var(--text-primary)]">Codex</span>
                      <span className="font-mono text-[10px] text-[var(--text-secondary)] tabular-nums">
                        {meta.discoveredSynergies.length} entdeckt
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setPanel('settings');
                      }}
                      className="flex flex-col items-center justify-center gap-1 border-2 border-[var(--border-subtle)] bg-[#1E293B] px-2 py-2.5 text-center transition hover:border-[#94A3B8] hover:bg-[#243247]"
                    >
                      <Settings className="h-4 w-4 text-[#CBD5E1]" />
                      <span className="font-mono text-[11px] font-bold text-[var(--text-primary)]">
                        Optionen
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                        {meta.settings.muted ? 'Stumm' : 'Ton an'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {panel === 'load' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b-2 border-[#253349] pb-2.5">
                    <h2 className="flex items-center gap-2 font-mono text-sm font-bold uppercase tracking-wider text-[var(--accent-brass)]">
                      <FolderOpen className="h-4 w-4" />
                      Spielstände
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setPanel('none');
                      }}
                      aria-label="Zurück"
                      className="border-2 border-[var(--border-subtle)] bg-[#1E293B] p-1 text-[#CBD5E1] hover:border-[var(--accent-brass)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="space-y-2">
                    {saveSlots.map((slot) => {
                      const isIncompatible =
                        slot.exists && slot.version !== SUPPORTED_SAVE_VERSION;
                      const versionLabel = `v${slot.version ?? 1}`;
                      return (
                        <div
                          key={slot.slot}
                          className={`flex items-center gap-2.5 border-2 p-2.5 ${
                            isIncompatible
                              ? 'border-[#991B1B] bg-[#2A1215]'
                              : 'border-[#253349] bg-[#0B1220]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
                              <span className="font-bold uppercase text-[var(--accent-brass)]">
                                {SLOT_LABELS[slot.slot] ?? slot.slot}
                              </span>
                              {slot.exists && slot.source === 'cloud' && (
                                <span className="inline-flex items-center gap-1 text-[var(--status-info)]">
                                  · <Cloud className="h-2.5 w-2.5" /> Cloud
                                </span>
                              )}
                              {isIncompatible && (
                                <span className="text-[var(--status-danger)]">
                                  · {versionLabel} (inkompatibel)
                                </span>
                              )}
                            </div>
                            {slot.exists ? (
                              <div className="mt-0.5 truncate font-mono text-xs text-[var(--text-primary)] tabular-nums">
                                {slot.companyName ?? 'Unbenannt'} · Tag {slot.day ?? 1}
                              </div>
                            ) : (
                              <div className="mt-0.5 font-mono text-xs text-[var(--text-muted)]">Leer</div>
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
                                    ? `Alter Spielstand (${versionLabel}) ist mit v${SUPPORTED_SAVE_VERSION} nicht kompatibel`
                                    : 'Spielstand laden'
                                }
                                className={`border-2 px-2.5 py-1 font-mono text-xs font-bold transition ${
                                  isIncompatible
                                    ? 'cursor-not-allowed border-[var(--border-subtle)] bg-[#1E293B] text-[var(--text-muted)]'
                                    : 'border-[#F59E0B] bg-[#F59E0B]/20 text-[var(--accent-brass)] hover:bg-[#F59E0B] hover:text-[#0F172A]'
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
                                className="border-2 border-[var(--border-subtle)] bg-[#1E293B] p-1.5 text-[var(--text-secondary)] hover:border-[#EF4444] hover:text-[var(--status-danger)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {panel === 'settings' && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between border-b-2 border-[#253349] pb-2.5">
                    <h2 className="flex items-center gap-2 font-mono text-sm font-bold uppercase tracking-wider text-[var(--accent-brass)]">
                      <Settings className="h-4 w-4" />
                      Einstellungen
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setPanel('none');
                        setConfirmReset(false);
                      }}
                      aria-label="Zurück"
                      className="border-2 border-[var(--border-subtle)] bg-[#1E293B] p-1 text-[#CBD5E1] hover:border-[var(--accent-brass)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Volume */}
                  <div className="border-2 border-[#253349] bg-[#0B1220] p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                        Lautstärke
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateSettings({ ...meta.settings, muted: !meta.settings.muted });
                        }}
                        className={`inline-flex items-center gap-1.5 border-2 px-2 py-0.5 font-mono text-[11px] font-bold ${
                          meta.settings.muted
                            ? 'border-[#DC2626] bg-[#450A0A] text-[var(--status-danger)]'
                            : 'border-[#10B981] bg-[#064E3B] text-[#A7F3D0]'
                        }`}
                      >
                        {meta.settings.muted ? (
                          <>
                            <VolumeX className="h-3 w-3" /> Stumm
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3 w-3" /> Aktiv
                          </>
                        )}
                      </button>
                    </div>
                    <div className="mt-2.5 flex items-center gap-3">
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={meta.settings.volume}
                        onChange={(e) => {
                          onUpdateSettings({
                            ...meta.settings,
                            volume: parseFloat(e.target.value),
                          });
                        }}
                        className="h-2 flex-1 cursor-pointer accent-[#F59E0B]"
                      />
                      <span className="w-10 text-right font-mono text-xs tabular-nums text-[#CBD5E1]">
                        {Math.round(meta.settings.volume * 100)}%
                      </span>
                    </div>
                  </div>

                  {/* Animation Speed */}
                  <div className="border-2 border-[#253349] bg-[#0B1220] p-3">
                    <div className="mb-2 font-mono text-xs font-semibold text-[var(--text-primary)]">
                      Simulationstempo
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'slow', label: 'Gemächlich' },
                          { id: 'normal', label: 'Normal' },
                          { id: 'fast', label: 'Schnell' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ ...meta.settings, animSpeed: opt.id });
                          }}
                          className={`border-2 px-2 py-1.5 font-mono text-[11px] font-bold transition ${
                            meta.settings.animSpeed === opt.id
                              ? 'border-[#F59E0B] bg-[#F59E0B]/20 text-[var(--accent-brass)]'
                              : 'border-[var(--border-subtle)] bg-[#1E293B] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* High Contrast */}
                  <div className="flex items-center justify-between gap-3 border-2 border-[#253349] bg-[#0B1220] p-3">
                    <div>
                      <div className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                        Hoher Kontrast
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Stärkere Kanten im Upgrade-Baum &amp; auf der Karte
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
                      aria-pressed={meta.settings.highContrast}
                      className={`h-6 w-11 shrink-0 border-2 p-0.5 transition ${
                        meta.settings.highContrast
                          ? 'border-[#FDE68A] bg-[#F59E0B]'
                          : 'border-[#475569] bg-[#1E293B]'
                      }`}
                    >
                      <span
                        className={`block h-4 w-4 bg-white transition-transform ${
                          meta.settings.highContrast ? 'translate-x-4.5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Reset Storage */}
                  <div className="border-2 border-[#7F1D1D] bg-[#2A1215]/75 p-3">
                    {!confirmReset ? (
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playWarning();
                          setConfirmReset(true);
                        }}
                        className="flex w-full items-center justify-center gap-2 border-2 border-[#B91C1C] bg-[#450A0A] px-3 py-2 font-mono text-xs font-bold text-[var(--status-danger)] transition hover:bg-[#7F1D1D]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Alle Spielstände &amp; Codex zurücksetzen
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-center font-mono text-xs text-[#FECACA]">
                          Wirklich alles unwiderruflich löschen?
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmReset(false)}
                            className="flex-1 border-2 border-[var(--border-subtle)] bg-[#1E293B] py-1.5 font-mono text-xs font-bold text-[var(--text-primary)]"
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
                            className="flex-1 border-2 border-[#EF4444] bg-[#B91C1C] py-1.5 font-mono text-xs font-bold text-white"
                          >
                            Löschen
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Right Column: Live Interactive Pixel-Art Hex Island Diorama */}
          <section
            className="flex flex-col items-center justify-center lg:col-span-7"
            aria-label="Pixel-Art Hex-Insel Vorschau"
          >
            <div className="relative w-full max-w-[600px]">
              <svg
                viewBox="-230 -185 460 365"
                className="h-auto w-full select-none overflow-visible drop-shadow-[0_18px_28px_rgba(0,0,0,0.55)]"
              >
                {/* Water shimmer rings around the island */}
                <ellipse
                  cx="0"
                  cy="16"
                  rx="212"
                  ry="146"
                  fill="none"
                  stroke="#38BDF8"
                  strokeOpacity="0.16"
                  strokeWidth="2"
                  strokeDasharray="8 10"
                />
                <ellipse
                  cx="0"
                  cy="16"
                  rx="184"
                  ry="124"
                  fill="#172A44"
                  fillOpacity="0.55"
                  stroke="#38BDF8"
                  strokeOpacity="0.22"
                  strokeWidth="1.5"
                />

                {/* 1. Isometric Hex Tiles (3D pixel bevel side + top face) */}
                {sortedHexes.map((tile) => {
                  const pal = TERRAIN_PALETTE[tile.terrain];
                  const isHovered = hoveredTileId === tile.id;
                  return (
                    <g
                      key={tile.id}
                      onMouseEnter={() => {
                        if (tile.sprite) setHoveredTileId(tile.id);
                      }}
                      onClick={() => {
                        if (tile.sprite) {
                          soundEngine.playClick();
                          setHoveredTileId(tile.id);
                        }
                      }}
                      className={tile.sprite ? 'cursor-pointer' : undefined}
                    >
                      {/* Extruded bottom rim */}
                      <polygon
                        points={pointyHexPoints(tile.x, tile.y + 9, HEX_SIZE - 1.5)}
                        fill={pal.side}
                        stroke="#09111E"
                        strokeWidth="2"
                      />
                      {/* Top tile face */}
                      <polygon
                        points={pointyHexPoints(tile.x, tile.y, HEX_SIZE - 1.5)}
                        fill={isHovered ? '#589460' : pal.top}
                        stroke={isHovered ? '#FBBF24' : pal.stroke}
                        strokeWidth={isHovered ? '2.5' : '1.5'}
                      />
                    </g>
                  );
                })}

                {/* 2. Animated Supply Routes Connecting Buildings */}
                {DIORAMA_ROUTES.map(([fromId, toId]) => {
                  const a = hexLookup.get(fromId);
                  const b = hexLookup.get(toId);
                  if (!a || !b) return null;
                  return (
                    <line
                      key={`${fromId}-${toId}`}
                      x1={a.x}
                      y1={a.y + 2}
                      x2={b.x}
                      y2={b.y + 2}
                      stroke="#FBBF24"
                      strokeWidth="2.4"
                      strokeDasharray="6 6"
                      strokeOpacity="0.82"
                      className="route-flow"
                      pointerEvents="none"
                    />
                  );
                })}

                {/* 3. Authentic 64x64 Pixel-Art Building Sprites */}
                {sortedHexes.map((tile) => {
                  if (!tile.sprite) return null;
                  const isHovered = hoveredTileId === tile.id;
                  const liftY = isHovered ? -5 : 0;
                  return (
                    <g
                      key={`sprite-${tile.id}`}
                      transform={`translate(${tile.x}, ${tile.y + liftY})`}
                      className="cursor-pointer transition-transform duration-150"
                      onMouseEnter={() => setHoveredTileId(tile.id)}
                      onClick={() => {
                        soundEngine.playClick();
                        setHoveredTileId(tile.id);
                      }}
                    >
                      {/* Pixel steam squares rising from warm kitchens */}
                      {tile.steam && (
                        <g pointerEvents="none">
                          <rect
                            x="-5"
                            y="-42"
                            width="4"
                            height="4"
                            fill="#FEF3C7"
                            className="pixel-steam-1"
                          />
                          <rect
                            x="3"
                            y="-46"
                            width="4"
                            height="4"
                            fill="#FDE68A"
                            className="pixel-steam-2"
                          />
                          <rect
                            x="-1"
                            y="-40"
                            width="3"
                            height="3"
                            fill="#FFFFFF"
                            className="pixel-steam-3"
                          />
                        </g>
                      )}

                      <image
                        href={tile.sprite}
                        x={-36}
                        y={-48}
                        width={72}
                        height={72}
                        style={{ imageRendering: 'pixelated' }}
                      />
                    </g>
                  );
                })}
              </svg>

              {/* Crisp Interactive Diorama Caption */}
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2 font-mono text-xs text-[var(--text-secondary)]">
                {activeShowcase?.label ? (
                  <>
                    <span className="text-[var(--accent-brass)] font-bold">{activeShowcase.label}</span>
                    <span aria-hidden="true">·</span>
                    <span>Klicke Gebäude auf der Hex-Insel an</span>
                  </>
                ) : (
                  <span>Echte Pixel-Art-Standorte auf der Hex-Weltkarte</span>
                )}
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Compact Legal Footer */}
      <footer className="relative z-10 mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-[#1E293B] px-4 py-3.5 text-[11px] text-[var(--text-muted)] sm:px-6">
        <span className="font-mono">Suppe Inc. · Sandbox-Strategiespiel</span>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onOpenLegal?.('impressum');
            }}
            className="transition hover:text-[var(--accent-brass)]"
          >
            Impressum
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onOpenLegal?.('agb');
            }}
            className="transition hover:text-[var(--accent-brass)]"
          >
            AGB (v{AGB_VERSION})
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onOpenLegal?.('datenschutz');
            }}
            className="transition hover:text-[var(--accent-brass)]"
          >
            Datenschutz
          </button>
        </div>
      </footer>
    </div>
  );
};
