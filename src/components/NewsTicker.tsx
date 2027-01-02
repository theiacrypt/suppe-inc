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
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-6"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Suppdeutsche Zeitung"
        >
          <div
            className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-700/90 bg-slate-900 shadow-2xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Masthead */}
            <div className="flex items-center justify-between border-b border-slate-800 bg-[#0d1118] px-5 py-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-500/35 bg-amber-500/10 text-amber-300">
                  {feedTab === 'press' ? (
                    <Newspaper className="h-4.5 w-4.5" />
                  ) : (
                    <Star className="h-4.5 w-4.5 text-amber-300" />
                  )}
                </div>
                <div>
                  <h2 className="font-serif text-lg font-bold tracking-tight text-stone-100">
                    {feedTab === 'press' ? 'Suppdeutsche Zeitung' : 'Gäste-Stimmen'}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {feedTab === 'press'
                      ? `${news.length} ${news.length === 1 ? 'Artikel' : 'Artikel'} · Ausgabe bis Tag ${maxDay}`
                      : `${reviews.length} echte Kundenrezensionen`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setFeedTab('press')}
                    className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                      feedTab === 'press'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Zeitung
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedTab('reviews')}
                    className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                      feedTab === 'reviews'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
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
                  className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 transition hover:border-amber-500/50 hover:text-amber-300 cursor-pointer"
                  aria-label="Zeitung schließen"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {feedTab === 'press' ? (
              <>
                {/* Dynamic Desk Filter Pills (empty desks hidden) */}
                {availableDesks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 border-b border-slate-800/80 bg-slate-900/95 px-5 py-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setDeskFilter('all');
                      }}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                        deskFilter === 'all'
                          ? 'border-amber-500/70 bg-amber-500/20 text-amber-200'
                          : 'border-slate-700/80 bg-slate-800/60 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                      }`}
                    >
                      Alle{' '}
                      <span className="ml-0.5 font-mono tabular-nums opacity-70">{news.length}</span>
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
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                            active
                              ? 'border-amber-500/70 bg-amber-500/20 text-amber-200'
                              : 'border-slate-700/80 bg-slate-800/60 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                          <span>{meta.shortLabel}</span>
                          <span className="font-mono tabular-nums opacity-70">{count}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Expandable Article Feed */}
                <div className="flex-1 space-y-2.5 overflow-y-auto p-4 sm:p-5">
                  {filteredEntries.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 px-4 py-10 text-center text-sm text-slate-400">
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
                          className={`overflow-hidden rounded-xl border transition ${
                            expanded
                              ? 'border-amber-500/45 bg-[#12161f]'
                              : 'border-slate-800 bg-slate-950/65 hover:border-slate-700'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleArticle(item.id)}
                            aria-expanded={expanded}
                            className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left cursor-pointer"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide ${meta.badgeClass}`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                                  {meta.label}
                                </span>
                                <span className="font-mono text-[10px] tabular-nums text-slate-400">
                                  Tag {item.day}
                                </span>
                                {article.hasRedactions && (
                                  <span
                                    className={`rounded border px-1.5 py-px font-mono text-[9.5px] font-semibold uppercase tracking-wide ${
                                      intelRevealed
                                        ? 'border-amber-500/45 bg-amber-950/50 text-amber-200'
                                        : 'border-stone-700 bg-stone-900 text-stone-400'
                                    }`}
                                  >
                                    {intelRevealed ? 'Entschlüsselt' : 'Geschwärzt'}
                                  </span>
                                )}
                              </div>
                              <h3
                                className={`font-serif leading-snug text-stone-100 ${
                                  expanded ? 'text-base font-bold sm:text-lg' : 'text-sm font-semibold'
                                }`}
                              >
                                {article.headline}
                              </h3>
                              {!expanded && (
                                <p className="line-clamp-1 text-xs text-slate-400">
                                  {article.redactedBodySegments
                                    ? renderRedactedSegmentsText(
                                        article.redactedBodySegments,
                                        intelRevealed
                                      )
                                    : article.lead}
                                </p>
                              )}
                            </div>
                            <span className="mt-1 shrink-0 rounded-md border border-slate-800 bg-slate-900/90 p-1 text-slate-400">
                              {expanded ? (
                                <ChevronUp className="h-3.5 w-3.5 text-amber-300" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </span>
                          </button>

                          {expanded && (
                            <div className="border-t border-slate-800/90 bg-[#0f131b] px-4 pt-3 pb-4 sm:px-5">
                              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/70 pb-2 text-[11px] text-slate-400">
                                <span className="font-medium text-stone-300">{article.byline}</span>
                                <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                                  Suppdeutsche Zeitung · Tag {article.day}
                                </span>
                              </div>

                              <p className="font-serif text-[13.5px] font-medium leading-relaxed text-amber-100/90 italic">
                                {article.lead}
                              </p>

                              <div className="mt-3 space-y-2.5 text-[13px] leading-relaxed text-stone-200/95">
                                {article.redactedBodySegments &&
                                article.redactedBodySegments.length > 0 ? (
                                  <p>
                                    {article.redactedBodySegments.map((seg, sIdx) =>
                                      seg.redacted ? (
                                        intelRevealed ? (
                                          <mark
                                            key={sIdx}
                                            className="rounded-xs border-b border-amber-400/50 bg-amber-500/20 px-1 text-amber-200"
                                            title="Rückwirkend entschlüsselt"
                                          >
                                            {seg.text}
                                          </mark>
                                        ) : (
                                          <span
                                            key={sIdx}
                                            title="Stelle geschwärzt"
                                            className="mx-0.5 inline-block select-none rounded-xs border border-stone-800 bg-stone-950 px-1 font-mono text-[11px] tracking-widest text-stone-700"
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
                                <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-950/25 px-3 py-1.5 text-[11px] text-amber-200/90">
                                  Entschlüsselt — zuvor geschwärzte Stellen wurden rückwirkend wiederhergestellt.
                                </div>
                              )}

                              {article.gameNote && (
                                <div className="mt-3.5 rounded-lg border border-amber-500/25 bg-amber-950/20 px-3 py-2 text-[11.5px] leading-snug text-amber-200/90">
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
              <div className="flex-1 space-y-2.5 overflow-y-auto p-4 sm:p-5">
                {reviews.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 px-4 py-10 text-center text-sm text-slate-400">
                    Noch keine Kundenrezensionen. Koch weiter – das Internet vergisst nie!
                  </div>
                ) : (
                  reviews.map((r) => (
                    <article
                      key={r.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/65 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="tracking-wider text-amber-400">
                          {'★'.repeat(r.stars)}
                          <span className="text-slate-700">{'★'.repeat(5 - r.stars)}</span>
                        </span>
                        <span className="text-[10.5px] text-slate-400">
                          {r.author} · {r.city} · Tag {r.day}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm leading-snug text-slate-100">„{r.text}“</p>
                      <div className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-amber-300/70">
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
