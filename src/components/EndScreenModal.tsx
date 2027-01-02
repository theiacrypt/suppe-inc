import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Home,
  Loader2,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  formatChronicleShareText,
  renderChroniclePngBlob,
} from '../engine/chronicleCanvas';
import {
  SUPPENAURA_MAX,
  buildRunChronicleSummary,
} from '../engine/chronicleEngine';
import { soundEngine } from '../engine/sound';
import type { GameState, RunSummaryState } from '../types/game';

interface EndScreenModalProps {
  state: GameState;
  onNewGame: () => void;
  onMainMenu: () => void;
  onRetryXpTransfer?: () => void;
  isAuthenticated?: boolean;
}

function getEndedHeading(endedKind: RunSummaryState['endedKind']): string {
  switch (endedKind) {
    case 'world_dictatorship':
      return 'Geheimer Alternativ-Sieg';
    case 'victory':
      return 'Konzern-Triumph';
    case 'defeat':
      return 'Schlussstrich & Versiegelung';
    case 'manual':
    default:
      return 'Konzern-Bilanz';
  }
}

export const EndScreenModal: React.FC<EndScreenModalProps> = ({
  state,
  onNewGame,
  onMainMenu,
  onRetryXpTransfer,
  isAuthenticated = false,
}) => {
  const fallbackKind: RunSummaryState['endedKind'] =
    state.phase === 'victory'
      ? state.victoryKind === 'world_dictatorship'
        ? 'world_dictatorship'
        : 'victory'
      : state.phase === 'defeat'
      ? 'defeat'
      : 'manual';

  const summary = useMemo(
    () => state.runSummary ?? buildRunChronicleSummary(state, fallbackKind),
    [state, fallbackKind]
  );

  // Subtle aura count-up animation (respects prefers-reduced-motion)
  const [displayAura, setDisplayAura] = useState<number>(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return summary.suppenaura;
    }
    return 0;
  });
  const [shareState, setShareState] = useState<'idle' | 'working' | 'saved' | 'copied' | 'error'>(
    'idle'
  );
  const [copiedText, setCopiedText] = useState(false);

  useEffect(() => {
    const target = summary.suppenaura;
    if (
      target === 0 ||
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    ) {
      setDisplayAura(target);
      return;
    }

    let rafId = 0;
    const durationMs = 850;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayAura(Math.round(target * eased));
      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [summary.suppenaura]);

  const handleSaveOrSharePng = async () => {
    soundEngine.playClick();
    setShareState('working');
    try {
      const blob = await renderChroniclePngBlob(summary);
      if (!blob) {
        throw new Error('Canvas unavailable');
      }
      const slug = summary.companyName
        .toLowerCase()
        .replace(/[^a-z0-9äöüß]+/gi, '-')
        .replace(/^-+|-+$/g, '') || 'suppe-inc';
      const filename = `konzern-chronik-${slug}-tag-${summary.closedAtDay}.png`;
      const file = new File([blob], filename, { type: 'image/png' });

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] }) &&
        typeof navigator.share === 'function'
      ) {
        try {
          await navigator.share({
            files: [file],
            title: `${summary.companyName} — Konzern-Chronik`,
            text: `${summary.suppenaura.toLocaleString('de-DE')} Suppenaura („${summary.auraTitle}“)`,
          });
          setShareState('saved');
          window.setTimeout(() => setShareState('idle'), 2600);
          return;
        } catch (shareErr) {
          // User canceled share dialog — fall back quietly to download or reset
          if (shareErr instanceof Error && shareErr.name === 'AbortError') {
            setShareState('idle');
            return;
          }
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setShareState('saved');
      window.setTimeout(() => setShareState('idle'), 2600);
    } catch {
      // Fallback: copy formatted chronicle text to clipboard
      try {
        await navigator.clipboard.writeText(formatChronicleShareText(summary));
        setShareState('copied');
        window.setTimeout(() => setShareState('idle'), 2600);
      } catch {
        setShareState('error');
        window.setTimeout(() => setShareState('idle'), 2600);
      }
    }
  };

  const handleCopyText = async () => {
    soundEngine.playClick();
    try {
      await navigator.clipboard.writeText(formatChronicleShareText(summary));
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 2400);
    } catch {
      setCopiedText(false);
    }
  };

  const xp = summary.xpTransfer;
  const xpProgressPct = Math.max(0, Math.min(100, (summary.suppenaura / SUPPENAURA_MAX) * 100));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#0b0a09]/88 p-3 backdrop-blur-md sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Konzern-Chronik"
    >
      <div className="my-auto w-full max-w-2xl overflow-hidden rounded-2xl border-2 border-[#C8963E]/55 bg-[#161310] shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
        {/* Double editorial hairline frame */}
        <div className="m-1.5 rounded-xl border border-[#E3DAC9]/15 bg-gradient-to-b from-[#1D1915] via-[#171411] to-[#12100E] px-5 pt-5 pb-6 sm:px-8 sm:pt-7 sm:pb-7">
          {/* Masthead */}
          <div className="border-b border-[#C8963E]/35 pb-3 text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.26em] text-[#C8963E] sm:text-[11px]">
              Suppdeutsche Zeitung · Sonderausgabe · Konzern-Chronik
            </div>
            <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-[#9E9589]">
              {getEndedHeading(summary.endedKind)} · {summary.archetypeLabel}
            </div>
          </div>

          {/* Wax Seal + Company Header */}
          <div className="mt-5 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#E5C98B]/80 bg-[#7F1D1D] font-serif text-2xl font-bold text-[#FDE68A] shadow-lg shadow-black/50">
              §
            </div>
            <h2 className="mt-3 font-serif text-2xl font-bold tracking-tight text-[#F5EFE6] sm:text-4xl">
              {summary.companyName}
            </h2>
            <p className="mt-1 font-mono text-xs text-[#A8A095]">
              Laufzeit: {summary.closedAtDay} {summary.closedAtDay === 1 ? 'Tag' : 'Tage'}
            </p>
          </div>

          {/* Suppenaura Hero Readout */}
          <div className="mt-5 rounded-xl border border-[#C8963E]/45 bg-[#12100D]/90 px-4 py-4 text-center shadow-inner sm:px-6">
            <div className="flex items-center justify-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.22em] text-[#C8963E]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Suppenaura</span>
            </div>
            <div
              className="mt-1 font-mono text-4xl font-black tabular-nums tracking-tight text-[#FDE68A] sm:text-5xl"
              onClick={() => setDisplayAura(summary.suppenaura)}
            >
              {displayAura.toLocaleString('de-DE')}
            </div>
            <div className="mt-1 font-serif text-base italic text-[#E3DAC9] sm:text-lg">
              „{summary.auraTitle}“
            </div>

            {/* Subtle progress bar to 10.000 */}
            <div className="mx-auto mt-3 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-[#2A241E]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#B45309] via-[#D97706] to-[#FDE68A] transition-all duration-700"
                style={{ width: `${xpProgressPct}%` }}
              />
            </div>

            {/* Accurate, honest Sidequest XP transfer status */}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs">
              {xp.status === 'sent' && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-950/50 px-3 py-1 font-medium text-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  +{xp.awardedXp.toLocaleString('de-DE')} XP an Sidequest übertragen
                </span>
              )}
              {xp.status === 'already_sent' && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-950/40 px-3 py-1 font-medium text-emerald-200/90">
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  XP bereits an Sidequest übertragen
                </span>
              )}
              {xp.status === 'zero_aura' && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#3E372F] bg-[#1C1814] px-3 py-1 text-[#A8A095]">
                  0 Suppenaura — nichts zu übertragen, selbst Sidequest schweigt höflich
                </span>
              )}
              {xp.status === 'guest' && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#3E372F] bg-[#1C1814] px-3 py-1 text-[#C8C0B4]">
                    <UserCheck className="h-3.5 w-3.5 text-[#C8963E]" />
                    {isAuthenticated
                      ? 'Run im Gastmodus beendet — Aura kann jetzt übertragen werden'
                      : 'Nicht angemeldet — Aura lokal festgehalten'}
                  </span>
                  {isAuthenticated && onRetryXpTransfer && summary.suppenaura > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onRetryXpTransfer();
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-[#C8963E]/55 bg-[#2B2217] px-2.5 py-1 text-[11px] font-semibold text-[#FDE68A] transition hover:bg-[#3A2D1E] cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Jetzt an Sidequest übertragen
                    </button>
                  )}
                </div>
              )}
              {xp.status === 'pending' && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C8963E]/40 bg-[#261D12] px-3 py-1 text-[#FDE68A]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Übertragung an Sidequest läuft …
                  </span>
                  {onRetryXpTransfer && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onRetryXpTransfer();
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-[#C8963E]/45 bg-[#241D15] px-2.5 py-1 text-[11px] font-semibold text-[#E3DAC9] transition hover:bg-[#3A2D1E] cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Erneut versuchen
                    </button>
                  )}
                </div>
              )}
              {xp.status === 'failed' && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/45 bg-rose-950/45 px-3 py-1 text-rose-200">
                    <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
                    XP-Übertragung fehlgeschlagen{xp.error ? ` (${xp.error})` : ''}
                  </span>
                  {onRetryXpTransfer && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onRetryXpTransfer();
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-[#C8963E]/55 bg-[#2B2217] px-2.5 py-1 text-[11px] font-semibold text-[#FDE68A] transition hover:bg-[#3A2D1E] cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Erneut versuchen
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 4-Beat Organic Chronicle Text */}
          <blockquote className="mt-5 rounded-xl border border-[#E3DAC9]/15 bg-[#E3DAC9]/[0.045] px-4 py-4 font-serif text-[14.5px] leading-relaxed text-[#EFE9DD] italic sm:px-6 sm:text-[15.5px]">
            „{summary.chronicleText}“
          </blockquote>

          {/* Curated Combination & Paradox Highlights (2–4) */}
          {summary.highlights.length > 0 && (
            <section className="mt-5">
              <h3 className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#C8963E]">
                <Award className="h-3.5 w-3.5" />
                Prägende Kombinationen
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {summary.highlights.map((hl) => (
                  <div
                    key={hl.id}
                    className={`rounded-xl border px-3 py-2.5 ${
                      hl.kind === 'paradox'
                        ? 'border-amber-500/40 bg-amber-950/20'
                        : hl.kind === 'counter'
                        ? 'border-emerald-500/35 bg-emerald-950/20'
                        : 'border-[#3E372F] bg-[#1C1814]/90'
                    }`}
                  >
                    <div className="font-serif text-sm font-bold text-[#F5EFE6]">{hl.label}</div>
                    <div className="mt-0.5 text-[11px] text-[#A8A095]">{hl.detail}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Upgrade Percent (strictly NO absolute totals!) + Witty Dynamic Stats */}
          <section className="mt-5">
            <h3 className="mb-2 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#C8963E]">
              Bilanz-Kennwerte
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-[#C8963E]/30 bg-[#1B1712] px-3.5 py-2.5">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#C8963E]">
                  Upgrade-Fortschritt
                </div>
                <div className="mt-0.5 font-mono text-lg font-black tabular-nums text-[#FDE68A]">
                  {summary.upgradePercent} % freigeschaltet
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#2A241E]">
                  <div
                    className="h-full rounded-full bg-[#C8963E]"
                    style={{ width: `${summary.upgradePercent}%` }}
                  />
                </div>
              </div>

              {summary.funStats.map((st) => (
                <div
                  key={st.id}
                  className="rounded-xl border border-[#2E2A25] bg-[#141210]/90 px-3.5 py-2.5"
                >
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#9E9589]">
                    {st.label}
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-[#F5EFE6]">{st.value}</div>
                  {st.sublabel && (
                    <div className="mt-0.5 text-[11px] leading-snug text-[#9E9589]">
                      {st.sublabel}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Footer Actions */}
          <div className="mt-6 flex flex-col gap-2.5 border-t border-[#C8963E]/25 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={shareState === 'working'}
                onClick={handleSaveOrSharePng}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#C8963E]/50 bg-[#241D15] px-3.5 py-2 text-xs font-bold text-[#FDE68A] transition hover:bg-[#33281C] cursor-pointer disabled:opacity-60"
              >
                {shareState === 'working' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : shareState === 'saved' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : shareState === 'copied' ? (
                  <Copy className="h-3.5 w-3.5 text-emerald-400" />
                ) : typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                  <Share2 className="h-3.5 w-3.5" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {shareState === 'saved'
                  ? 'Karte gespeichert'
                  : shareState === 'copied'
                  ? 'Text kopiert'
                  : shareState === 'error'
                  ? 'Fehlgeschlagen'
                  : 'Karte speichern / teilen'}
              </button>

              <button
                type="button"
                onClick={handleCopyText}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#3E372F] bg-[#1C1814] px-3 py-2 text-xs font-semibold text-[#C8C0B4] transition hover:border-[#C8963E]/50 hover:text-white cursor-pointer"
                title="Nachruf als Text kopieren"
              >
                {copiedText ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedText ? 'Kopiert' : 'Text'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onMainMenu();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#3E372F] bg-[#1C1814] px-3.5 py-2.5 text-xs font-semibold text-[#E3DAC9] transition hover:border-[#C8963E]/50 cursor-pointer"
              >
                <Home className="h-3.5 w-3.5" />
                Hauptmenü
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onNewGame();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#FDE68A]/50 bg-[#C8963E] px-4.5 py-2.5 text-xs font-black uppercase tracking-wide text-[#141311] shadow-lg shadow-[#C8963E]/15 transition hover:bg-[#E5B65C] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Neuen Run starten
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
