import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronUp,
  Info,
  Newspaper,
  Sparkles,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import type { NewsItem } from '../types/game';
import { soundEngine } from '../engine/sound';

interface NewsTickerProps {
  news: NewsItem[];
  day: number;
}

const CATEGORY_META: Record<
  NewsItem['category'],
  { label: string; badgeClass: string; icon: React.ReactNode }
> = {
  info: {
    label: 'Wirtschaft',
    badgeClass: 'bg-slate-700/80 text-slate-200 border-slate-600/80',
    icon: <Info className="h-3 w-3" />,
  },
  warning: {
    label: 'Warnung',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    icon: <AlertTriangle className="h-3 w-3" />,
  },
  synergy: {
    label: 'Synergie',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    icon: <Sparkles className="h-3 w-3" />,
  },
  domain: {
    label: 'Branche',
    badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
    icon: <Zap className="h-3 w-3" />,
  },
  crisis: {
    label: 'Eilmeldung',
    badgeClass: 'bg-red-500/20 text-red-300 border-red-500/50',
    icon: <AlertTriangle className="h-3 w-3" />,
  },
  milestone: {
    label: 'Meilenstein',
    badgeClass: 'bg-amber-600/25 text-amber-200 border-amber-400/50',
    icon: <Trophy className="h-3 w-3" />,
  },
};

export const NewsTicker: React.FC<NewsTickerProps> = ({ news, day }) => {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | NewsItem['category']>('all');

  const latest = news[0] ?? {
    id: 'default',
    day,
    headline: 'Suopdeutsche Zeitung: Suppe Inc. bereitet internationale Expansion vor.',
    category: 'info' as const,
  };

  const latestMeta = CATEGORY_META[latest.category];

  const filteredNews = useMemo(() => {
    if (filter === 'all') return news;
    return news.filter((item) => item.category === filter);
  }, [news, filter]);

  const toggleArchive = () => {
    soundEngine.playClick();
    setOpen((prev) => !prev);
  };

  return (
    <>
      <footer className="relative z-20 shrink-0 border-t border-slate-700/80 bg-slate-950/95 backdrop-blur">
        <button
          type="button"
          onClick={toggleArchive}
          className="flex h-10 w-full items-center gap-3 px-4 text-left transition-colors hover:bg-slate-900/90"
          title="Nachrichten-Archiv öffnen"
        >
          <span className="flex shrink-0 items-center gap-1.5 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
            <Newspaper className="h-3.5 w-3.5" />
            Suopdeutsche Zeitung
          </span>

          <span
            className={`hidden shrink-0 items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium sm:inline-flex ${latestMeta.badgeClass}`}
          >
            {latestMeta.icon}
            {latestMeta.label}
          </span>

          <span className="shrink-0 font-mono text-[11px] text-slate-400">
            Tag {latest.day}
          </span>

          <span className="min-w-0 flex-1 truncate text-xs text-slate-200 sm:text-sm">
            {latest.headline}
          </span>

          <span className="flex shrink-0 items-center gap-1 text-[11px] text-slate-400">
            Archiv ({news.length})
            <ChevronUp className="h-3.5 w-3.5" />
          </span>
        </button>
      </footer>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-6"
          onClick={() => setOpen(false)}
        >
          <div
            className="flex max-h-[82vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-slate-700 bg-slate-900 shadow-2xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-700/80 bg-slate-950/80 px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-300">
                  <Newspaper className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-100">
                    Suopdeutsche Zeitung — Archiv
                  </h2>
                  <p className="text-xs text-slate-400">
                    Alle {news.length} dokumentierten Meldungen bis Tag {day}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setOpen(false);
                }}
                className="rounded-lg border border-slate-700 bg-slate-800 p-2 text-slate-300 transition hover:border-amber-500/50 hover:text-amber-300"
                aria-label="Archiv schließen"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 border-b border-slate-800 bg-slate-900/90 px-5 py-3">
              {(['all', 'crisis', 'warning', 'synergy', 'domain', 'milestone', 'info'] as const).map(
                (key) => {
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
                      className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                          : 'border-slate-700 bg-slate-800/70 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                      }`}
                    >
                      {label} <span className="ml-1 opacity-70">{count}</span>
                    </button>
                  );
                }
              )}
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-5">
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
                      className="flex flex-col gap-1.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 transition hover:border-slate-700 sm:flex-row sm:items-center sm:gap-4"
                    >
                      <div className="flex shrink-0 items-center gap-2 sm:w-44">
                        <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
                          Tag {item.day}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
                        >
                          {meta.icon}
                          {meta.label}
                        </span>
                      </div>
                      <p className="text-sm leading-snug text-slate-200">{item.headline}</p>
                    </article>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
