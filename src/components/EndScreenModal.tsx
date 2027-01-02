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
import type { ResolvedTheme } from '../engine/theme';
import type { GameState, RunSummaryState } from '../types/game';

interface EndScreenModalProps {
  state: GameState;
  theme?: ResolvedTheme;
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
  theme = 'dark',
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
      const blob = await renderChroniclePngBlob(summary, theme);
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
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[var(--bg-overlay)] p-3 backdrop-blur-[2px] sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Konzern-Chronik"
    >
      <div className="dossier-sheet dossier-modal-enter my-auto w-full max-w-2xl overflow-hidden border border-[var(--accent-brass)]/70">
        {/* Double editorial hairline frame */}
        <div className="m-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 pb-6 pt-5 sm:px-8 sm:pb-7 sm:pt-7">
          {/* Masthead */}
          <div className="border-b border-[var(--border-subtle)] pb-3 text-center">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.26em] text-[var(--accent-brass)] sm:text-[11px]">
              Suppdeutsche Zeitung · Sonderausgabe · Konzern-Chronik
            </div>
            <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--text-secondary)]">
              {getEndedHeading(summary.endedKind)} · {summary.archetypeLabel}
            </div>
          </div>

          {/* Wax Seal + Company Header */}
          <div className="mt-5 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border-2 border-[var(--accent-brass)] bg-[var(--status-danger)] font-display text-2xl font-bold text-[#FAF6EE]">
              §
            </div>
            <h2 className="mt-3 font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
              {summary.companyName}
            </h2>
            <p className="mt-1 font-mono text-xs tabular-nums text-[var(--text-secondary)]">
              Laufzeit: {summary.closedAtDay} {summary.closedAtDay === 1 ? 'Tag' : 'Tage'}
            </p>
          </div>

          {/* Suppenaura Hero Readout */}
          <div className="mt-5 border border-[var(--accent-brass)]/60 bg-[var(--bg-surface-recessed)] px-4 py-4 text-center sm:px-6">
            <div className="flex items-center justify-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.22em] text-[var(--accent-brass)]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Suppenaura</span>
            </div>
            <div
              className="mt-1 font-mono text-4xl font-bold tabular-nums tracking-tight text-[var(--text-primary)] sm:text-5xl"
              onClick={() => setDisplayAura(summary.suppenaura)}
            >
              {displayAura.toLocaleString('de-DE')}
            </div>
            <div className="mt-1 font-prose text-base italic text-[var(--text-secondary)] sm:text-lg">
              „{summary.auraTitle}“
            </div>

            {/* Subtle progress bar to 10.000 */}
            <div className="mx-auto mt-3 h-1.5 w-full max-w-sm overflow-hidden bg-[var(--border-subtle)]">
              <div
                className="h-full bg-[var(--accent-brass)] transition-all duration-700"
                style={{ width: `${xpProgressPct}%` }}
              />
            </div>

            {/* Sidequest XP transfer status */}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs">
              {xp.status === 'sent' && (
                <span className="inline-flex items-center gap-1.5 border border-[var(--status-success)]/50 bg-[var(--status-success-soft)] px-3 py-1 font-mono text-[11px] font-medium text-[var(--status-success)]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  +{xp.awardedXp.toLocaleString('de-DE')} XP an Sidequest übertragen
                </span>
              )}
              {xp.status === 'already_sent' && (
                <span className="inline-flex items-center gap-1.5 border border-[var(--status-success)]/40 bg-[var(--status-success-soft)] px-3 py-1 font-mono text-[11px] font-medium text-[var(--status-success)]">
                  <Check className="h-3.5 w-3.5" />
                  XP bereits an Sidequest übertragen
                </span>
              )}
              {xp.status === 'zero_aura' && (
                <span className="inline-flex items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 font-prose text-[12px] text-[var(--text-secondary)]">
                  0 Suppenaura — nichts zu übertragen, selbst Sidequest schweigt höflich
                </span>
              )}
              {xp.status === 'guest' && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="inline-flex items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-[11px] text-[var(--text-secondary)]">
                    <UserCheck className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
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
                      className="inline-flex cursor-pointer items-center gap-1 border border-[var(--accent-brass)] bg-[var(--accent-brass-soft)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--accent-brass)] transition hover:bg-[var(--accent-brass)] hover:text-[var(--text-on-accent)]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Jetzt an Sidequest übertragen
                    </button>
                  )}
                </div>
              )}
              {xp.status === 'pending' && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="inline-flex items-center gap-1.5 border border-[var(--accent-brass)]/50 bg-[var(--accent-brass-soft)] px-3 py-1 font-mono text-[11px] text-[var(--accent-brass)]">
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
                      className="inline-flex cursor-pointer items-center gap-1 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Erneut versuchen
                    </button>
                  )}
                </div>
              )}
              {xp.status === 'failed' && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="inline-flex items-center gap-1.5 border border-[var(--status-danger)]/60 bg-[var(--status-danger-soft)] px-3 py-1 font-mono text-[11px] text-[var(--status-danger)]">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    XP-Übertragung fehlgeschlagen{xp.error ? ` (${xp.error})` : ''}
                  </span>
                  {onRetryXpTransfer && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onRetryXpTransfer();
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 border border-[var(--accent-brass)] bg-[var(--accent-brass-soft)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--accent-brass)] transition hover:bg-[var(--accent-brass)] hover:text-[var(--text-on-accent)]"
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
          <blockquote className="mt-5 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)]/55 px-4 py-4 font-prose text-[15px] italic leading-relaxed text-[var(--text-primary)] sm:px-6 sm:text-[15.5px]">
            „{summary.chronicleText}“
          </blockquote>

          {/* Curated Combination & Paradox Highlights */}
          {summary.highlights.length > 0 && (
            <section className="mt-5">
              <h3 className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--accent-brass)]">
                <Award className="h-3.5 w-3.5" />
                Prägende Kombinationen
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {summary.highlights.map((hl) => (
                  <div
                    key={hl.id}
                    className={`border px-3 py-2.5 ${
                      hl.kind === 'paradox'
                        ? 'border-[var(--accent-brass)]/60 bg-[var(--accent-brass-soft)]'
                        : hl.kind === 'counter'
                        ? 'border-[var(--status-success)]/50 bg-[var(--status-success-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)]'
                    }`}
                  >
                    <div className="font-display text-sm font-bold text-[var(--text-primary)]">
                      {hl.label}
                    </div>
                    <div className="mt-0.5 font-prose text-[12px] text-[var(--text-secondary)]">
                      {hl.detail}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Upgrade Percent + Witty Dynamic Stats */}
          <section className="mt-5">
            <h3 className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--accent-brass)]">
              Bilanz-Kennwerte
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="border border-[var(--accent-brass)]/50 bg-[var(--bg-surface-recessed)] px-3.5 py-2.5">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-brass)]">
                  Upgrade-Fortschritt
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
                  {summary.upgradePercent} % freigeschaltet
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden bg-[var(--border-subtle)]">
                  <div
                    className="h-full bg-[var(--accent-brass)]"
                    style={{ width: `${summary.upgradePercent}%` }}
                  />
                </div>
              </div>

              {summary.funStats.map((st) => (
                <div
                  key={st.id}
                  className="border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3.5 py-2.5"
                >
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    {st.label}
                  </div>
                  <div className="mt-0.5 font-display text-sm font-bold text-[var(--text-primary)]">
                    {st.value}
                  </div>
                  {st.sublabel && (
                    <div className="mt-0.5 font-prose text-[11.5px] leading-snug text-[var(--text-secondary)]">
                      {st.sublabel}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Footer Actions */}
          <div className="mt-6 flex flex-col gap-2.5 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={shareState === 'working'}
                onClick={handleSaveOrSharePng}
                className="inline-flex cursor-pointer items-center gap-1.5 border border-[var(--accent-brass)] bg-[var(--accent-brass-soft)] px-3.5 py-2 font-mono text-xs font-semibold text-[var(--accent-brass)] transition hover:bg-[var(--accent-brass)] hover:text-[var(--text-on-accent)] disabled:opacity-60"
              >
                {shareState === 'working' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : shareState === 'saved' ? (
                  <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
                ) : shareState === 'copied' ? (
                  <Copy className="h-3.5 w-3.5 text-[var(--status-success)]" />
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
                className="inline-flex cursor-pointer items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3 py-2 font-mono text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[var(--accent-brass)] hover:text-[var(--text-primary)]"
                title="Nachruf als Text kopieren"
              >
                {copiedText ? (
                  <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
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
                className="inline-flex cursor-pointer items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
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
                className="inline-flex cursor-pointer items-center gap-1.5 bg-[var(--accent-brass)] px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-on-accent)] transition hover:bg-[var(--accent-brass-hover)]"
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
