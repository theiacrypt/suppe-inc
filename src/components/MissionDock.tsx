import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Pause,
  Play,
  Plus,
  Rocket,
  Scale,
  Thermometer,
  Wrench,
  X,
} from 'lucide-react';
import { SYSTEM_TAG_MAP } from '../data';
import { MISSION_MAP } from '../engine/missionEngine';
import { DOMAIN_META, type ActiveMissionState, type GameState, type MissionDef } from '../types/game';

interface MissionDockProps {
  state: GameState;
  onOpenBoard: () => void;
  onCancelMission: (defId: string) => void;
  onTogglePause: (defId: string) => void;
  onToggleChecklist: (defId: string, idx: number) => void;
  onLaunchRocket: (defId: string) => void;
}

const ROCKET_STEPS = ['Treibstoff', 'Nutzlast', 'Wetter', 'Startrampe'];

function renderWidget(
  active: ActiveMissionState,
  def: MissionDef,
  onToggleChecklist: (defId: string, idx: number) => void,
  onLaunchRocket: (defId: string) => void
) {
  const phase = def.phases[active.phaseIndex];
  const pct = Math.min(100, Math.round((active.progress / Math.max(1, phase.targetValue)) * 100));

  switch (def.widgetKind) {
    case 'thermometer': {
      const tempC = -18 + Math.round((pct / 100) * 30);
      return (
        <div className="space-y-1.5 rounded-lg bg-slate-950/70 p-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="inline-flex items-center gap-1 font-semibold text-orange-300">
              <Thermometer className="h-3.5 w-3.5" />
              {tempC > 0 ? `+${tempC} °C` : `${tempC} °C`}
            </span>
            <span className="text-slate-400">{pct} % geschmolzen</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 via-amber-400 to-orange-500 transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      );
    }
    case 'rat_stealth': {
      const stealth = Math.min(100, active.secondaryValue ?? 18);
      return (
        <div className="space-y-1.5 rounded-lg bg-slate-950/70 p-2 text-[10.5px]">
          <div className="flex justify-between text-emerald-300">
            <span>Geschmack</span>
            <span>{pct} %</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full bg-emerald-400 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex justify-between text-rose-300">
            <span>Ratten-Tarnung (max. 40 %)</span>
            <span>{stealth} %</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full bg-rose-400 transition-all" style={{ width: `${stealth}%` }} />
          </div>
        </div>
      );
    }
    case 'rocket_checklist': {
      const checks = active.checklistDone ?? [false, false, false, false];
      const allReady = checks.every(Boolean);
      return (
        <div className="space-y-1.5 rounded-lg bg-slate-950/70 p-2">
          <div className="grid grid-cols-2 gap-1">
            {ROCKET_STEPS.map((label, idx) => (
              <button
                key={label}
                type="button"
                onClick={() => onToggleChecklist(def.id, idx)}
                className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[10px] font-semibold transition ${
                  checks[idx]
                    ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${checks[idx] ? 'bg-cyan-400' : 'bg-slate-600'}`} />
                {label}
              </button>
            ))}
          </div>
          {allReady && (
            <button
              type="button"
              onClick={() => onLaunchRocket(def.id)}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 py-1.5 text-xs font-black text-slate-950 shadow hover:brightness-110"
            >
              <Rocket className="h-3.5 w-3.5" />
              ZÜNDEN!
            </button>
          )}
        </div>
      );
    }
    case 'sect_scale': {
      const bal = Math.max(10, Math.min(90, active.secondaryValue ?? 50));
      return (
        <div className="space-y-1 rounded-lg bg-slate-950/70 p-2 text-[10px]">
          <div className="flex items-center justify-between text-purple-200">
            <span>Askese</span>
            <Scale className="h-3 w-3 text-purple-400" />
            <span>Croutons</span>
          </div>
          <div className="relative h-2 overflow-hidden rounded-full bg-gradient-to-r from-purple-700 via-amber-400 to-orange-600">
            <div
              className="absolute top-0 h-2 w-2 -translate-x-1/2 rounded-full bg-white shadow"
              style={{ left: `${bal}%` }}
            />
          </div>
          <div className="text-right text-slate-400">{pct} % moderiert</div>
        </div>
      );
    }
    case 'mech_foundry': {
      return (
        <div className="space-y-1.5 rounded-lg bg-slate-950/70 p-2">
          <div className="flex items-center justify-between text-[10.5px] text-amber-200">
            <span className="inline-flex items-center gap-1 font-semibold">
              <Wrench className="h-3 w-3" />
              {phase.title}
            </span>
            <span>{pct} %</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-gradient-to-r from-yellow-500 to-amber-300 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      );
    }
    default:
      return (
        <div className="space-y-1">
          <div className="flex justify-between text-[10.5px] text-slate-300">
            <span className="truncate">{phase.objective}</span>
            <span className="shrink-0 font-mono text-amber-300">{pct} %</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-amber-400 transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      );
  }
}

export const MissionDock: React.FC<MissionDockProps> = ({
  state,
  onOpenBoard,
  onCancelMission,
  onTogglePause,
  onToggleChecklist,
  onLaunchRocket,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const activeList = state.missions?.active ?? [];

  if (collapsed) {
    return (
      <div className="pointer-events-auto fixed left-3 top-[104px] z-20 flex flex-col gap-2">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-slate-900/90 px-2.5 py-2 text-xs font-bold text-amber-200 shadow-lg backdrop-blur-md hover:bg-slate-800"
          title="Missions-Leiste öffnen"
        >
          <Flame className="h-4 w-4 text-amber-400" />
          <span>{activeList.length}/3</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <aside className="pointer-events-auto fixed left-3 top-[104px] z-20 hidden w-[258px] flex-col gap-2 md:flex">
      <div className="flex items-center justify-between rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 py-2 shadow-lg backdrop-blur-md">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-200">
          <Flame className="h-3.5 w-3.5 text-amber-400" />
          Projekte ({activeList.length}/3)
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          title="Einklappen"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      </div>

      {activeList.map((active) => {
        const def = MISSION_MAP[active.defId];
        if (!def) return null;
        const meta = DOMAIN_META[def.domain];
        return (
          <div
            key={def.id}
            className={`space-y-2 rounded-xl border bg-slate-900/92 p-2.5 shadow-xl backdrop-blur-md ${
              active.paused ? 'opacity-65' : ''
            }`}
            style={{ borderColor: `${meta.border}66` }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div
                  className="text-[9.5px] font-bold uppercase tracking-wider"
                  style={{ color: meta.text }}
                >
                  {meta.short} · Phase {active.phaseIndex + 1}/{def.phases.length}
                </div>
                <div className="truncate text-xs font-extrabold text-slate-50">{def.title}</div>
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => onTogglePause(def.id)}
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-amber-300"
                  title={active.paused ? 'Fortsetzen' : 'Pausieren'}
                >
                  {active.paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => onCancelMission(def.id)}
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-rose-300"
                  title="Projekt abbrechen"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>

            {renderWidget(active, def, onToggleChecklist, onLaunchRocket)}
          </div>
        );
      })}

      <button
        type="button"
        onClick={onOpenBoard}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-amber-400/50 bg-slate-900/85 px-3 py-2 text-xs font-bold text-amber-200 shadow-lg backdrop-blur-md transition hover:border-amber-300 hover:bg-amber-500/15"
      >
        <Plus className="h-3.5 w-3.5" />
        Neues Projekt / Schnapsidee
      </button>

      {/* Pending consequences moved from deprecated Finanzen & Betriebsbericht */}
      {state.causalQueue.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-amber-500/35 bg-slate-900/92 p-2.5 shadow-xl backdrop-blur-md">
          <div className="flex items-center justify-between text-[10.5px] font-bold text-amber-200">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-amber-400" />
              Anstehende Folgen
            </span>
            <span className="font-mono tabular-nums text-amber-300/90">
              {state.causalQueue.length}
            </span>
          </div>
          <div className="space-y-1.5">
            {state.causalQueue.slice(0, 3).map((item) => {
              const prevented = Boolean(
                item.preventedByTag && (state.mods.activeTags[item.preventedByTag] ?? 0) > 0
              );
              const tagLabel = item.preventedByTag
                ? SYSTEM_TAG_MAP[item.preventedByTag]?.name ?? item.preventedByTag
                : null;
              return (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-800 bg-slate-950/75 px-2 py-1.5 text-[10px]"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-semibold text-slate-100">{item.title}</span>
                    <span className="shrink-0 font-mono font-bold tabular-nums text-amber-300">
                      {item.daysLeft}T
                    </span>
                  </div>
                  {tagLabel && (
                    <div
                      className={`mt-0.5 truncate text-[9.5px] ${
                        prevented ? 'text-emerald-300' : 'text-slate-400'
                      }`}
                    >
                      {prevented ? `Abgesichert: ${tagLabel}` : `Abwendbar: ${tagLabel}`}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
};
