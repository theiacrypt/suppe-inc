import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cog,
  GitBranch,
  Lock,
  ShieldAlert,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { PRESSURE_MAP, SYSTEM_TAG_MAP } from '../data';
import type { EventOption, GameEvent, GameState, PressureId } from '../types/game';
import { soundEngine } from '../engine/sound';

interface EventModalProps {
  event: GameEvent;
  state: GameState;
  onResolve: (optionId: string) => void;
}

const CATEGORY_STYLE: Record<
  GameEvent['category'],
  { label: string; badge: string; headerBorder: string; icon: React.ReactNode }
> = {
  crisis: {
    label: 'Krise',
    badge: 'border-red-500/50 bg-red-500/20 text-red-200',
    headerBorder: 'border-red-500/40',
    icon: <ShieldAlert className="h-5 w-5 text-red-400" />,
  },
  domain_gate: {
    label: 'Geheime Anfrage',
    badge: 'border-amber-500/50 bg-amber-500/20 text-amber-200',
    headerBorder: 'border-amber-500/40',
    icon: <Sparkles className="h-5 w-5 text-amber-400" />,
  },
  followup: {
    label: 'Folge-Ereignis',
    badge: 'border-orange-500/50 bg-orange-500/20 text-orange-200',
    headerBorder: 'border-orange-500/40',
    icon: <GitBranch className="h-5 w-5 text-orange-400" />,
  },
  milestone: {
    label: 'Meilenstein',
    badge: 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200',
    headerBorder: 'border-emerald-500/40',
    icon: <Trophy className="h-5 w-5 text-emerald-400" />,
  },
};

function formatNumber(n: number): string {
  return Math.round(n).toLocaleString('de-DE');
}

function getOptionAvailability(
  opt: EventOption,
  state: GameState
): { disabled: boolean; reasons: string[]; hasTag: boolean } {
  const reasons: string[] = [];
  const hasTag = !opt.requiredTag || (state.mods.activeTags[opt.requiredTag] ?? 0) > 0;

  if (opt.requiredTag && !hasTag) {
    const tagName = SYSTEM_TAG_MAP[opt.requiredTag]?.name ?? opt.requiredTag;
    reasons.push(`Benötigt System-Tag: ${tagName}`);
  }
  if (opt.costEur && state.eur < opt.costEur) {
    reasons.push(`Zu wenig Budget (${formatNumber(opt.costEur)} € nötig)`);
  }
  if (opt.costRnd && state.rnd < opt.costRnd) {
    reasons.push(`Zu wenig F&E (${formatNumber(opt.costRnd)} F&E nötig)`);
  }
  if (opt.costInf && state.inf < opt.costInf) {
    reasons.push(`Zu wenig Einfluss (${formatNumber(opt.costInf)} INF nötig)`);
  }

  return { disabled: reasons.length > 0, reasons, hasTag };
}

function renderEffectChips(opt: EventOption): Array<{ label: string; positive: boolean }> {
  const chips: Array<{ label: string; positive: boolean }> = [];
  const eff = opt.effects;

  if (eff.eurDelta) {
    chips.push({
      label: `${eff.eurDelta > 0 ? '+' : ''}${formatNumber(eff.eurDelta)} €`,
      positive: eff.eurDelta > 0,
    });
  }
  if (eff.rndDelta) {
    chips.push({
      label: `${eff.rndDelta > 0 ? '+' : ''}${formatNumber(eff.rndDelta)} F&E`,
      positive: eff.rndDelta > 0,
    });
  }
  if (eff.infDelta) {
    chips.push({
      label: `${eff.infDelta > 0 ? '+' : ''}${formatNumber(eff.infDelta)} INF`,
      positive: eff.infDelta > 0,
    });
  }
  if (eff.authoritiesDelta) {
    chips.push({
      label: `Behörden ${eff.authoritiesDelta > 0 ? '+' : ''}${Math.round(eff.authoritiesDelta)}%`,
      positive: eff.authoritiesDelta < 0,
    });
  }
  if (eff.pressureDeltas) {
    (Object.entries(eff.pressureDeltas) as Array<[PressureId, number]>).forEach(
      ([pid, val]) => {
        if (!val) return;
        const pName = PRESSURE_MAP[pid]?.name ?? pid;
        chips.push({
          label: `${pName} ${val > 0 ? '+' : ''}${Math.round(val)}%`,
          positive: val < 0,
        });
      }
    );
  }
  if (eff.unlockEventGate) {
    chips.push({ label: 'Schaltet geheimen Zweig frei', positive: true });
  }
  if (eff.clearBlockades) {
    chips.push({ label: 'Hebt Blockaden auf', positive: true });
  }
  if (eff.blockRegionId && eff.blockDays) {
    chips.push({ label: `Region blockiert (${eff.blockDays} Tage)`, positive: false });
  }
  if (eff.queueFollowUp) {
    chips.push({
      label: `Folge-Ereignis in ${eff.queueFollowUp.delayDays} T.`,
      positive: false,
    });
  }

  return chips;
}

export const EventModal: React.FC<EventModalProps> = ({ event, state, onResolve }) => {
  const style = CATEGORY_STYLE[event.category];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div
        className={`flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border bg-slate-900 shadow-2xl ${style.headerBorder}`}
      >
        {/* Header */}
        <div className={`border-b bg-slate-950/85 px-6 py-4 ${style.headerBorder}`}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${style.badge}`}
            >
              {style.icon}
              {style.label}
            </span>
            {event.pressureId && (
              <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
                Quelle: {PRESSURE_MAP[event.pressureId]?.name ?? event.pressureId}
              </span>
            )}
            <span className="ml-auto font-mono text-xs text-slate-400">
              Tag {state.day}
            </span>
          </div>
          <h2 className="text-xl font-bold tracking-tight text-slate-100">{event.title}</h2>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-amber-300/90">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            Auslöser: {event.triggerReason}
          </p>
        </div>

        {/* Body & Options */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm leading-relaxed text-slate-200">
            {event.body}
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Verfügbare Entscheidungen ({event.options.length})
            </h3>

            {event.options.map((opt) => {
              const { disabled, reasons, hasTag } = getOptionAvailability(opt, state);
              const isCounter = Boolean(opt.isGearCounter || opt.requiredTag);
              const effectChips = renderEffectChips(opt);
              const tagDef = opt.requiredTag ? SYSTEM_TAG_MAP[opt.requiredTag] : undefined;

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={disabled}
                  title={disabled ? reasons.join(' · ') : opt.label}
                  onClick={() => {
                    soundEngine.playClick();
                    onResolve(opt.id);
                  }}
                  className={`group w-full rounded-xl border p-4 text-left transition ${
                    isCounter
                      ? disabled
                        ? 'cursor-not-allowed border-emerald-900/50 bg-slate-900/60 opacity-65'
                        : 'border-emerald-500/60 bg-gradient-to-br from-emerald-950/50 via-slate-900 to-amber-950/25 shadow-lg shadow-emerald-950/40 hover:border-amber-400 hover:from-emerald-900/50'
                      : disabled
                      ? 'cursor-not-allowed border-slate-800 bg-slate-900/50 opacity-55'
                      : 'border-slate-700 bg-slate-800/60 hover:border-amber-500/70 hover:bg-slate-800'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {isCounter && (
                        <Cog
                          className={`h-4 w-4 shrink-0 ${
                            hasTag ? 'text-emerald-400' : 'text-slate-500'
                          }`}
                        />
                      )}
                      <span className="font-semibold text-slate-100 group-hover:text-amber-200">
                        {opt.label}
                      </span>
                    </div>

                    {isCounter && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          hasTag
                            ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                            : 'border-slate-700 bg-slate-800 text-slate-400'
                        }`}
                      >
                        {hasTag ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <Lock className="h-3 w-3" />
                        )}
                        Zahnrad-Konter{tagDef ? `: ${tagDef.name}` : ''}
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{opt.desc}</p>

                  {/* Costs & Effects */}
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {opt.costEur ? (
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${
                          state.eur >= opt.costEur
                            ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                            : 'border-red-500/50 bg-red-500/20 text-red-300'
                        }`}
                      >
                        Kosten: {formatNumber(opt.costEur)} €
                      </span>
                    ) : null}
                    {opt.costRnd ? (
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${
                          state.rnd >= opt.costRnd
                            ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                            : 'border-red-500/50 bg-red-500/20 text-red-300'
                        }`}
                      >
                        Kosten: {formatNumber(opt.costRnd)} F&E
                      </span>
                    ) : null}
                    {opt.costInf ? (
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${
                          state.inf >= opt.costInf
                            ? 'border-purple-500/40 bg-purple-500/15 text-purple-300'
                            : 'border-red-500/50 bg-red-500/20 text-red-300'
                        }`}
                      >
                        Kosten: {formatNumber(opt.costInf)} INF
                      </span>
                    ) : null}

                    {effectChips.map((chip, idx) => (
                      <span
                        key={idx}
                        className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                          chip.positive
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                            : 'border-red-500/35 bg-red-500/10 text-red-300'
                        }`}
                      >
                        {chip.label}
                      </span>
                    ))}
                  </div>

                  {disabled && reasons.length > 0 && (
                    <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-red-300">
                      <Lock className="h-3 w-3 shrink-0" />
                      {reasons.join(' · ')}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
