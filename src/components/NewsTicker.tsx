import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Newspaper,
  Star,
  X,
} from 'lucide-react';
import { renderRedactedSegmentsText } from '../engine/intelEngine';
import {
  NEWS_DESK_META,
  NEWS_DESK_ORDER,
  expandNewsItemForReader,
  inferNewsDesk,
} from '../engine/pressArticles';
import { soundEngine } from '../engine/sound';
import type { CustomerReview, NewsDesk, NewsItem } from '../types/game';

export interface NewsTickerProps {
  news: NewsItem[];
  reviews?: CustomerReview[];
  controlledOpen?: boolean;
  controlledTab?: 'press' | 'reviews';
  autoExpandLatest?: boolean;
  onCloseControlled?: () => void;
  hideFloatingToast?: boolean;
  formatHeadline?: (headline: string) => string;
  intelRevealed?: boolean;
}

const AUTO_HIDE_MS = 5500;

export const NewsTicker: React.FC<NewsTickerProps> = ({
  news,
  reviews = [],
  controlledOpen,
  controlledTab,
  autoExpandLatest = false,
  onCloseControlled,
  hideFloatingToast = false,
  formatHeadline,
  intelRevealed = false,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const [feedTab, setFeedTab] = useState<'press' | 'reviews'>(controlledTab ?? 'press');
  const [deskFilter, setDeskFilter] = useState<'all' | NewsDesk>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [toastVisible, setToastVisible] = useState(false);
  const lastHeadlineIdRef = useRef<string | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const prevOpenRef = useRef(false);

  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    if (!next && onCloseControlled) {
      onCloseControlled();
    }
    setInternalOpen(next);
  };

  useEffect(() => {
    if (controlledTab) {
      setFeedTab(controlledTab);
    }
  }, [controlledTab, controlledOpen]);

  const latest = news[0] ?? null;

  // Auto-expand the newest article whenever the reader opens from the ticker
  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (justOpened && autoExpandLatest && (controlledTab ?? feedTab) === 'press' && latest) {
      setDeskFilter('all');
      setExpandedId(latest.id);
    }
  }, [open, autoExpandLatest, controlledTab, feedTab, latest]);

  useEffect(() => {
    const nextId = latest?.id ?? null;
    if (!nextId || nextId === lastHeadlineIdRef.current) {
      return;
    }
    lastHeadlineIdRef.current = nextId;
    setToastVisible(true);

    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      setToastVisible(false);
    }, AUTO_HIDE_MS);
  }, [latest?.id]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, []);

  const enrichedArticles = useMemo(
    () =>
      news.map((item) => ({
        item,
        desk: inferNewsDesk(item),
      })),
    [news]
  );

  // Only show desks that actually contain at least 1 article
  const availableDesks = useMemo(() => {
    const counts = new Map<NewsDesk, number>();
    for (const entry of enrichedArticles) {
      counts.set(entry.desk, (counts.get(entry.desk) ?? 0) + 1);
    }
    return NEWS_DESK_ORDER.filter((d) => (counts.get(d) ?? 0) > 0).map((desk) => ({
      desk,
      count: counts.get(desk) ?? 0,
    }));
  }, [enrichedArticles]);

  useEffect(() => {
    if (deskFilter !== 'all' && !availableDesks.some((d) => d.desk === deskFilter)) {
      setDeskFilter('all');
    }
  }, [deskFilter, availableDesks]);

  const filteredEntries = useMemo(() => {
    if (deskFilter === 'all') return enrichedArticles;
    return enrichedArticles.filter((entry) => entry.desk === deskFilter);
  }, [enrichedArticles, deskFilter]);

  const openArchive = () => {
    soundEngine.playClick();
    setToastVisible(false);
    if (latest) {
      setExpandedId(latest.id);
    }
    setOpen(true);
  };

  const toggleArticle = (id: string) => {
    soundEngine.playClick();
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const latestDeskMeta = latest ? NEWS_DESK_META[inferNewsDesk(latest)] : NEWS_DESK_META.lokales;
  const maxDay = latest?.day ?? 1;

  return (
    <>
      {/* Subtle auto-fading single-line toast floating above BottomStatusBar */}
      {!hideFloatingToast && latest && (
        <div
          className={`pointer-events-none fixed inset-x-0 bottom-12 z-20 flex justify-center px-3 transition-all duration-300 ${
            toastVisible && !open ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
          }`}
        >
          <button
            type="button"
            onClick={openArchive}
            className={`group flex max-w-xl items-center gap-2 rounded-full border border-slate-700/85 bg-slate-950/92 px-3 py-1.5 text-left shadow-lg shadow-black/40 backdrop-blur-md transition hover:border-amber-500/60 hover:bg-slate-900 ${
              toastVisible && !open ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
            title="Suppdeutsche Zeitung öffnen"
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${latestDeskMeta.dotClass}`} />
            <span className="hidden shrink-0 text-[10px] font-bold uppercase tracking-wider text-amber-300/90 sm:inline">
              {latestDeskMeta.shortLabel}
            </span>
            <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-400">
              T{latest.day}
            </span>
            <span className="min-w-0 truncate text-xs text-slate-200 group-hover:text-white">
              {formatHeadline ? formatHeadline(latest.headline) : latest.headline}
            </span>
            <Newspaper className="h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:text-amber-300" />
          </button>
        </div>
      )}

      {/* Slide-up Suppdeutsche Zeitung / Gäste-Stimmen Modal */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--bg-overlay)] p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Suppdeutsche Zeitung"
        >
          <div
            className="dossier-sheet dossier-modal-enter flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden border border-[var(--border-subtle)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Masthead */}
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-5 py-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent-brass)]">
                  {feedTab === 'press' ? (
                    <Newspaper className="h-4.5 w-4.5" />
                  ) : (
                    <Star className="h-4.5 w-4.5" />
                  )}
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold tracking-tight text-[var(--text-primary)]">
                    {feedTab === 'press' ? 'Suppdeutsche Zeitung' : 'Gäste-Stimmen'}
                  </h2>
                  <p className="font-mono text-[10.5px] tabular-nums text-[var(--text-secondary)]">
                    {feedTab === 'press'
                      ? `${news.length} Artikel · Ausgabe bis Tag ${maxDay}`
                      : `${reviews.length} echte Kundenrezensionen`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 font-mono text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setFeedTab('press')}
                    className={`cursor-pointer px-2.5 py-1 transition ${
                      feedTab === 'press'
                        ? 'bg-[var(--accent-brass)] text-[var(--text-on-accent)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Zeitung
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedTab('reviews')}
                    className={`cursor-pointer px-2.5 py-1 transition ${
                      feedTab === 'reviews'
                        ? 'bg-[var(--accent-brass)] text-[var(--text-on-accent)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Gäste ({reviews.length})
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setOpen(false);
                  }}
                  className="cursor-pointer border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] transition hover:border-[var(--accent-brass)] hover:text-[var(--text-primary)]"
                  aria-label="Zeitung schließen"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {feedTab === 'press' ? (
              <>
                {/* Dynamic Desk Filter Bar */}
                {availableDesks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)]/70 px-5 py-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setDeskFilter('all');
                      }}
                      className={`cursor-pointer border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold transition ${
                        deskFilter === 'all'
                          ? 'border-[var(--accent-brass)] bg-[var(--accent-brass-soft)] text-[var(--accent-brass)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Alle <span className="ml-0.5 tabular-nums opacity-75">{news.length}</span>
                    </button>
                    {availableDesks.map(({ desk, count }) => {
                      const meta = NEWS_DESK_META[desk];
                      const active = deskFilter === desk;
                      return (
                        <button
                          key={desk}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            setDeskFilter(desk);
                          }}
                          className={`inline-flex cursor-pointer items-center gap-1.5 border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold transition ${
                            active
                              ? 'border-[var(--accent-brass)] bg-[var(--accent-brass-soft)] text-[var(--accent-brass)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 ${meta.dotClass}`} />
                          <span>{meta.shortLabel}</span>
                          <span className="tabular-nums opacity-75">{count}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Expandable Article Feed */}
                <div className="flex-1 space-y-2.5 overflow-y-auto bg-[var(--bg-canvas)] p-4 sm:p-5">
                  {filteredEntries.length === 0 ? (
                    <div className="border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-10 text-center font-prose text-sm text-[var(--text-secondary)]">
                      Noch keine Artikel in dieser Rubrik erschienen.
                    </div>
                  ) : (
                    filteredEntries.map(({ item, desk }) => {
                      const meta = NEWS_DESK_META[desk];
                      const expanded = expandedId === item.id;
                      const article = expandNewsItemForReader(item, formatHeadline);

                      return (
                        <article
                          key={item.id}
                          className={`overflow-hidden border transition ${
                            expanded
                              ? 'border-[var(--accent-brass)] bg-[var(--bg-surface)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleArticle(item.id)}
                            aria-expanded={expanded}
                            className="flex w-full cursor-pointer items-start justify-between gap-3 px-4 py-3 text-left"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                                <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                                  <span className={`h-1.5 w-1.5 ${meta.dotClass}`} />
                                  {meta.label}
                                </span>
                                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                                <span className="tabular-nums text-[var(--text-secondary)]">
                                  Tag {item.day}
                                </span>
                                {article.hasRedactions && (
                                  <span
                                    className={`px-1.5 py-px font-mono text-[9.5px] font-semibold uppercase tracking-wide ${
                                      intelRevealed
                                        ? 'intel-revealed-mark border border-[var(--intel-revealed-border)]'
                                        : 'intel-redacted-block text-[#ECE4D6]'
                                    }`}
                                  >
                                    {intelRevealed ? 'Entschlüsselt' : 'Geschwärzt'}
                                  </span>
                                )}
                              </div>
                              <h3
                                className={`font-display leading-snug text-[var(--text-primary)] ${
                                  expanded ? 'text-base font-bold sm:text-lg' : 'text-sm font-semibold'
                                }`}
                              >
                                {article.headline}
                              </h3>
                              {!expanded && (
                                <p className="line-clamp-1 font-prose text-xs text-[var(--text-secondary)]">
                                  {article.redactedBodySegments
                                    ? renderRedactedSegmentsText(
                                        article.redactedBodySegments,
                                        intelRevealed
                                      )
                                    : article.lead}
                                </p>
                              )}
                            </div>
                            <span className="mt-1 shrink-0 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-1 text-[var(--text-secondary)]">
                              {expanded ? (
                                <ChevronUp className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </span>
                          </button>

                          {expanded && (
                            <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)]/50 px-4 pb-4 pt-3 sm:px-5">
                              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2 text-[11px] text-[var(--text-secondary)]">
                                <span className="font-prose font-medium text-[var(--text-primary)]">
                                  {article.byline}
                                </span>
                                <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                                  Suppdeutsche Zeitung · Tag {article.day}
                                </span>
                              </div>

                              <p className="font-prose text-[14px] font-medium italic leading-relaxed text-[var(--text-primary)]">
                                {article.lead}
                              </p>

                              <div className="mt-3 space-y-2.5 font-prose text-[14px] leading-relaxed text-[var(--text-primary)]">
                                {article.redactedBodySegments &&
                                article.redactedBodySegments.length > 0 ? (
                                  <p>
                                    {article.redactedBodySegments.map((seg, sIdx) =>
                                      seg.redacted ? (
                                        intelRevealed ? (
                                          <mark
                                            key={sIdx}
                                            className="intel-revealed-mark px-1 font-medium"
                                            title="Rückwirkend entschlüsselt"
                                          >
                                            {seg.text}
                                          </mark>
                                        ) : (
                                          <span
                                            key={sIdx}
                                            title="Stelle geschwärzt"
                                            className="intel-redacted-block mx-0.5 inline-block select-none px-1 font-mono text-[11px] tracking-widest"
                                          >
                                            ██████
                                          </span>
                                        )
                                      ) : (
                                        <span key={sIdx}>{seg.text}</span>
                                      )
                                    )}
                                  </p>
                                ) : (
                                  article.body.map((paragraph, idx) => (
                                    <p key={idx}>{paragraph}</p>
                                  ))
                                )}
                              </div>

                              {article.hasRedactions && intelRevealed && (
                                <div className="intel-revealed-mark mt-3 border border-[var(--intel-revealed-border)] px-3 py-1.5 font-mono text-[11px]">
                                  Entschlüsselt — zuvor geschwärzte Stellen wurden rückwirkend wiederhergestellt.
                                </div>
                              )}

                              {article.gameNote && (
                                <div className="mt-3.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-prose text-[12.5px] italic leading-snug text-[var(--text-secondary)]">
                                  {article.gameNote}
                                </div>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <div className="flex-1 space-y-2.5 overflow-y-auto bg-[var(--bg-canvas)] p-4 sm:p-5">
                {reviews.length === 0 ? (
                  <div className="border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-10 text-center font-prose text-sm text-[var(--text-secondary)]">
                    Noch keine Kundenrezensionen. Koch weiter – das Internet vergisst nie!
                  </div>
                ) : (
                  reviews.map((r) => (
                    <article
                      key={r.id}
                      className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="tracking-wider text-[var(--accent-brass)]">
                          {'★'.repeat(r.stars)}
                          <span className="text-[var(--border-strong)]">{'★'.repeat(5 - r.stars)}</span>
                        </span>
                        <span className="font-mono text-[10.5px] tabular-nums text-[var(--text-secondary)]">
                          {r.author} · {r.city} · Tag {r.day}
                        </span>
                      </div>
                      <p className="mt-1.5 font-prose text-sm leading-snug text-[var(--text-primary)]">
                        „{r.text}“
                      </p>
                      <div className="mt-1 font-mono text-[10px] font-semibold uppercase tracking-wide text-[var(--accent-brass)]">
                        Getestet: {r.soupName}
                      </div>
                    </article>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
