import React, { useEffect } from 'react';
import { CheckCircle2, Compass, Play, RotateCcw, X } from 'lucide-react';
import { TOURS } from '../data/tourSteps';

export interface TourMenuModalProps {
  open: boolean;
  completedTours: string[];
  onClose: () => void;
  onStartTour: (tourId: string) => void;
}

export const TourMenuModal: React.FC<TourMenuModalProps> = ({
  open,
  completedTours,
  onClose,
  onStartTour,
}) => {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const completedSet = new Set(completedTours);
  const completedCount = TOURS.filter((tour) => completedSet.has(tour.id)).length;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Tutorials & Spotlight-Touren"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-amber-500/35 bg-slate-900/95 shadow-2xl shadow-black/70 backdrop-blur-md"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
                Interaktive Touren • {completedCount} / {TOURS.length} abgeschlossen
              </div>
              <h2 className="text-xl font-black text-white">Hilfe &amp; Spotlight-Touren</h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            aria-label="Schließen"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          <p className="mb-4 text-xs leading-relaxed text-slate-400">
            Wähle eine geführte Tour. Währenddessen ist die Simulation automatisch pausiert, sodass du
            alle Werkzeuge, Module und Mechaniken in Ruhe erkunden kannst.
          </p>

          <div className="grid gap-3.5 sm:grid-cols-2">
            {TOURS.map((tour) => {
              const isCompleted = completedSet.has(tour.id);
              return (
                <article
                  key={tour.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                    isCompleted
                      ? 'border-emerald-500/35 bg-emerald-950/15'
                      : 'border-slate-700/80 bg-slate-950/60 hover:border-amber-400/45'
                  }`}
                >
                  <div>
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
                        {tour.badge}
                      </span>

                      {isCompleted && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Abgeschlossen
                        </span>
                      )}
                    </div>

                    <h3 className="text-base font-extrabold text-white">{tour.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">{tour.subtitle}</p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
                    <span className="text-[11px] font-semibold text-slate-400">
                      {tour.steps.length} Schritte
                    </span>

                    <button
                      type="button"
                      onClick={() => onStartTour(tour.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                        isCompleted
                          ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                          : 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/15 hover:bg-amber-400'
                      }`}
                    >
                      {isCompleted ? (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Wiederholen</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          <span>Tour starten</span>
                        </>
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <footer className="flex items-center justify-end border-t border-slate-800 bg-slate-950/60 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-1.5 text-xs font-bold text-slate-200 transition hover:bg-slate-700"
          >
            Schließen
          </button>
        </footer>
      </div>
    </div>
  );
};
