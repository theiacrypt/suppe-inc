import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Info,
  Newspaper,
  Sparkles,
  Star,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { soundEngine } from '../engine/sound';
import type { CustomerReview, NewsItem } from '../types/game';

export interface NewsTickerProps {
  news: NewsItem[];
  reviews?: CustomerReview[];
  controlledOpen?: boolean;
  controlledTab?: 'press' | 'reviews';
  onCloseControlled?: () => void;
  hideFloatingToast?: boolean;
}

const CATEGORY_META: Record<
  NewsItem['category'],
  { label: string; dotClass: string; badgeClass: string; icon: React.ReactNode }
> = {
  info: {
    label: 'Wirtschaft',
    dotClass: 'bg-slate-400',
    badgeClass: 'bg-slate-700/80 text-slate-200 border-slate-600/80',
    icon: <Info className="h-3 w-3" />,
  },
  warning: {
    label: 'Warnung',
    dotClass: 'bg-amber-400',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    icon: <AlertTriangle className="h-3 w-3" />,
  },
  synergy: {
    label: 'Symbiose',
    dotClass: 'bg-emerald-400',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    icon: <Sparkles className="h-3 w-3" />,
  },
  domain: {
    label: 'Entdeckung',
    dotClass: 'bg-cyan-400',
    badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
    icon: <Zap className="h-3 w-3" />,
  },
  crisis: {
    label: 'Eilmeldung',
    dotClass: 'bg-rose-400',
    badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/50',
    icon: <AlertTriangle className="h-3 w-3" />,
  },
  milestone: {
    label: 'Meilenstein',
    dotClass: 'bg-sky-400',
    badgeClass: 'bg-sky-500/20 text-sky-200 border-sky-400/50',
    icon: <Trophy className="h-3 w-3" />,
  },
};

const AUTO_HIDE_MS = 5500;

export const NewsTicker: React.FC<NewsTickerProps> = ({
  news,
  reviews = [],
  controlledOpen,
  controlledTab,
  onCloseControlled,
  hideFloatingToast = false,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const [feedTab, setFeedTab] = useState<'press' | 'reviews'>(controlledTab ?? 'press');
  const [filter, setFilter] = useState<'all' | NewsItem['category']>('all');
  const [toastVisible, setToastVisible] = useState(false);
  const lastHeadlineIdRef = useRef<string | null>(null);
  const hideTimerRef = useRef<number | null>(null);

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

  const filteredNews = useMemo(() => {
    if (filter === 'all') return news;
    return news.filter((item) => item.category === filter);
  }, [news, filter]);

  const openArchive = () => {
    soundEngine.playClick();
    setToastVisible(false);
    setOpen(true);
  };

  const latestMeta = latest ? CATEGORY_META[latest.category] : CATEGORY_META.info;
  const maxDay = latest?.day ?? 1;

  return (
    <>
      {/* Subtle auto-fading single-line toast floating above BottomStatusBar */}
      {!hideFloatingToast && latest && (
        <div
          className={`pointer-events-none fixed inset-x-0 bottom-12 z-20 flex justify-center px-3 transition-all duration-300 ${
            toastVisible && !open
              ? 'translate-y-0 opacity-100'
              : 'translate-y-2 opacity-0'
          }`}
        >
          <button
            type="button"
            onClick={openArchive}
            className={`group flex max-w-xl items-center gap-2 rounded-full border border-slate-700/85 bg-slate-950/92 px-3 py-1.5 text-left shadow-lg shadow-black/40 backdrop-blur-md transition hover:border-amber-500/60 hover:bg-slate-900 ${
              toastVisible && !open ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
            title="Nachrichten-Archiv öffnen"
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${latestMeta.dotClass}`} />
            <span className="hidden shrink-0 text-[10px] font-bold uppercase tracking-wider text-amber-300/90 sm:inline">
              {latestMeta.label}
            </span>
            <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-400">
              T{latest.day}
            </span>
            <span className="min-w-0 truncate text-xs text-slate-200 group-hover:text-white">
              {latest.headline}
            </span>
            <Newspaper className="h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:text-amber-300" />
          </button>
        </div>
      )}

      {/* Slide-up Nachrichten-Archiv Modal */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-6"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Nachrichten-Archiv"
        >
          <div
            className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-700/90 bg-slate-900 shadow-2xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/90 px-5 py-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-500/40 bg-sky-500/15 text-sky-300">
                  {feedTab === 'press' ? <Newspaper className="h-4 w-4" /> : <Star className="h-4 w-4 text-amber-300" />}
                </div>
                <div>
                  <h2 className="font-serif text-base font-bold text-slate-100">
                    {feedTab === 'press' ? 'Suopdeutsche Zeitung' : 'Gäste-Stimmen'}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {feedTab === 'press'
                      ? `Archiv · ${news.length} Meldungen bis Tag ${maxDay}`
                      : `${reviews.length} echte Kundenrezensionen`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setFeedTab('press')}
                    className={`rounded-md px-2.5 py-1 transition ${
                      feedTab === 'press' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Presse
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedTab('reviews')}
                    className={`rounded-md px-2.5 py-1 transition ${
                      feedTab === 'reviews' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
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
                  className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 transition hover:border-amber-500/50 hover:text-amber-300"
                  aria-label="Archiv schließen"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {feedTab === 'press' ? (
              <>
                <div className="flex flex-wrap gap-1.5 border-b border-slate-800/80 bg-slate-900/95 px-5 py-2.5">
                  {(
                    ['all', 'crisis', 'warning', 'synergy', 'domain', 'milestone', 'info'] as const
                  ).map((key) => {
                    const active = filter === key;
                    const label = key === 'all' ? 'Alle' : CATEGORY_META[key].label;
                    const count =
                      key === 'all'
                        ? news.length
                        : news.filter((item) => item.category === key).length;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          setFilter(key);
                        }}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                          active
                            ? 'border-amber-500/70 bg-amber-500/20 text-amber-200'
                            : 'border-slate-700/80 bg-slate-800/60 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                        }`}
                      >
                        {label}{' '}
                        <span className="ml-0.5 font-mono tabular-nums opacity-70">{count}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto p-4 sm:p-5">
                  {filteredNews.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 px-4 py-10 text-center text-sm text-slate-400">
                      Keine Meldungen in dieser Kategorie vorhanden.
                    </div>
                  ) : (
                    filteredNews.map((item) => {
                      const meta = CATEGORY_META[item.category];
                      return (
                        <article
                          key={item.id}
                          className="flex flex-col gap-1.5 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3 transition hover:border-slate-700 sm:flex-row sm:items-center sm:gap-3"
                        >
                          <div className="flex shrink-0 items-center gap-2 sm:w-40">
                            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-amber-300">
                              Tag {item.day}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${meta.badgeClass}`}
                            >
                              {meta.icon}
                              {meta.label}
                            </span>
                          </div>
                          <p className="text-xs leading-snug text-slate-200 sm:text-sm">
                            {item.headline}
                          </p>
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
