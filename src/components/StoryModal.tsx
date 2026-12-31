import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  Bug,
  CheckCircle2,
  ChevronDown,
  Clapperboard,
  Cpu,
  Factory,
  Flame,
  GitBranch,
  Lock,
  Newspaper,
  Orbit,
  Shield,
  ShieldAlert,
  Skull,
  Sparkles,
  Utensils,
  Zap,
} from 'lucide-react';
import { NODE_MAP, NODE_PATH_MAP, PRESSURE_MAP, SYNERGY_MAP, SYSTEM_TAG_MAP } from '../data';
import { soundEngine } from '../engine/sound';
import { DOMAIN_META } from '../types/game';
import type {
  DomainId,
  EventOption,
  GameState,
  PressureId,
  StoryModalItem,
  ViewTab,
} from '../types/game';

export interface StoryModalProps {
  queue: StoryModalItem[];
  state: GameState;
  onResolveEvent: (optionId: string) => void;
  onDismiss: () => void;
  onJumpToTab?: (tab: ViewTab) => void;
}

const DOMAIN_IDS: DomainId[] = [
  'gastro',
  'industrie',
  'militaer',
  'mafia',
  'biologie',
  'guru',
  'raumfahrt',
  'pyro',
  'explosiv',
  'tiefsee',
  'tech',
  'medien',
];

function isDomainId(value: string): value is DomainId {
  return DOMAIN_IDS.includes(value as DomainId);
}

function getDomainIcon(domain: DomainId, className = 'h-3.5 w-3.5'): React.ReactNode {
  switch (domain) {
    case 'gastro':
      return <Utensils className={className} />;
    case 'industrie':
      return <Factory className={className} />;
    case 'militaer':
      return <Shield className={className} />;
    case 'mafia':
      return <Skull className={className} />;
    case 'biologie':
      return <Bug className={className} />;
    case 'guru':
      return <Sparkles className={className} />;
    case 'raumfahrt':
      return <Orbit className={className} />;
    case 'pyro':
      return <Flame className={className} />;
    case 'explosiv':
      return <Zap className={className} />;
    case 'tiefsee':
      return <Anchor className={className} />;
    case 'tech':
      return <Cpu className={className} />;
    case 'medien':
      return <Clapperboard className={className} />;
  }
}

function formatNumber(n: number): string {
  return Math.round(n).toLocaleString('de-DE');
}

function inferOptionDomain(opt: EventOption): DomainId | null {
  const gate = opt.effects.unlockEventGate ?? '';
  if (gate.includes('militaer')) return 'militaer';
  if (gate.includes('raumfahrt') || gate.includes('orbit')) return 'raumfahrt';
  if (gate.includes('unterwelt') || gate.includes('mafia')) return 'mafia';
  if (gate.includes('guru') || gate.includes('kult')) return 'guru';
  if (gate.includes('bio')) return 'biologie';

  if (opt.requiredTag) {
    const tagDef = SYSTEM_TAG_MAP[opt.requiredTag];
    if (tagDef && isDomainId(tagDef.category)) {
      return tagDef.category;
    }
    const lower = opt.requiredTag.toLowerCase();
    if (lower.includes('militaer')) return 'militaer';
    if (lower.includes('orbital') || lower.includes('raum')) return 'raumfahrt';
    if (lower.includes('tarn') || lower.includes('untergrund') || lower.includes('mafia')) {
      return 'mafia';
    }
    if (lower.includes('kult') || lower.includes('relig')) return 'guru';
    if (lower.includes('bio') || lower.includes('ratten') || lower.includes('schwarm')) {
      return 'biologie';
    }
    if (lower.includes('industrie') || lower.includes('chemie')) return 'industrie';
  }

  return null;
}

function getOptionAvailability(
  opt: EventOption,
  state: GameState
): { disabled: boolean; reasons: string[]; hasTag: boolean; tagName?: string } {
  const reasons: string[] = [];
  const hasTag = !opt.requiredTag || (state.mods.activeTags[opt.requiredTag] ?? 0) > 0;
  const tagName = opt.requiredTag ? SYSTEM_TAG_MAP[opt.requiredTag]?.name : undefined;

  if (opt.requiredTag && !hasTag) {
    reasons.push(tagName ? `Erfordert: ${tagName}` : 'Voraussetzung fehlt');
  }
  if (opt.costEur && state.eur < opt.costEur) {
    reasons.push(`${formatNumber(opt.costEur)} € nötig`);
  }
  if (opt.costRnd && state.rnd < opt.costRnd) {
    reasons.push(`${formatNumber(opt.costRnd)} F&E nötig`);
  }
  if (opt.costInf && state.inf < opt.costInf) {
    reasons.push(`${formatNumber(opt.costInf)} INF nötig`);
  }

  return { disabled: reasons.length > 0, reasons, hasTag, tagName };
}

function getEffectChips(opt: EventOption): Array<{ label: string; tone: 'pos' | 'neg' | 'neutral' }> {
  const chips: Array<{ label: string; tone: 'pos' | 'neg' | 'neutral' }> = [];
  const eff = opt.effects;

  if (eff.eurDelta) {
    chips.push({
      label: `${eff.eurDelta > 0 ? '+' : ''}${formatNumber(eff.eurDelta)} €`,
      tone: eff.eurDelta > 0 ? 'pos' : 'neg',
    });
  }
  if (eff.dirtyEurDelta) {
    chips.push({
      label: `Schatten-€ ${eff.dirtyEurDelta > 0 ? '+' : ''}${formatNumber(eff.dirtyEurDelta)}`,
      tone: eff.dirtyEurDelta > 0 ? 'neutral' : 'neg',
    });
  }
  if (eff.rndDelta) {
    chips.push({
      label: `${eff.rndDelta > 0 ? '+' : ''}${formatNumber(eff.rndDelta)} F&E`,
      tone: eff.rndDelta > 0 ? 'pos' : 'neg',
    });
  }
  if (eff.infDelta) {
    chips.push({
      label: `${eff.infDelta > 0 ? '+' : ''}${formatNumber(eff.infDelta)} INF`,
      tone: eff.infDelta > 0 ? 'pos' : 'neg',
    });
  }
  if (eff.authoritiesDelta) {
    chips.push({
      label: eff.authoritiesDelta < 0 ? 'Beruhigt Ämter' : 'Weckt Neugier der Ämter',
      tone: eff.authoritiesDelta < 0 ? 'pos' : 'neg',
    });
  }
  if (eff.pressureDeltas) {
    (Object.entries(eff.pressureDeltas) as Array<[PressureId, number]>).forEach(
      ([pid, val]) => {
        if (!val) return;
        const pName = PRESSURE_MAP[pid]?.name ?? pid;
        chips.push({
          label: val < 0 ? `Entspannt ${pName}` : `Schürt ${pName}`,
          tone: val < 0 ? 'pos' : 'neg',
        });
      }
    );
  }
  if (eff.unlockEventGate || eff.unlockPathId) {
    chips.push({ label: 'Öffnet neue Entwicklung', tone: 'pos' });
  }
  if (eff.clearBlockades) {
    chips.push({ label: 'Blockaden gelöst', tone: 'pos' });
  }
  if (eff.blockRegionId && eff.blockDays) {
    chips.push({ label: `Sperre (${eff.blockDays} T.)`, tone: 'neg' });
  }

  return chips;
}

export const StoryModal: React.FC<StoryModalProps> = ({
  queue,
  state,
  onResolveEvent,
  onDismiss,
  onJumpToTab,
}) => {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const item = queue[0];

  useEffect(() => {
    setDetailsOpen(false);
  }, [item?.id]);

  if (!item) return null;

  const isEventCard = Boolean(item.event && (item.kind === 'event' || item.event.options.length > 0));
  const eventCategory = item.event?.category;
  const isCrisis = item.kind === 'event' && eventCategory === 'crisis';
  const domainMeta =
    item.kind === 'domain' && item.domainId ? DOMAIN_META[item.domainId] : null;
  const synergyDef =
    item.kind === 'synergy' && item.synergyId ? SYNERGY_MAP[item.synergyId] ?? null : null;
  const isFrictionSynergy = synergyDef?.kind === 'friction';
  const synergyNodePills =
    item.kind === 'synergy'
      ? (synergyDef?.requiredNodes ?? [])
          .filter((nid) => Boolean(NODE_MAP[nid]))
          .map((nid) => ({
            id: nid,
            name: NODE_MAP[nid].name,
            color: NODE_PATH_MAP[nid]?.color ?? '#f59e0b',
            border: NODE_PATH_MAP[nid]?.border ?? '#fbbf24',
            bg: NODE_PATH_MAP[nid]?.bg ?? 'rgba(245, 158, 11, 0.16)',
            text: NODE_PATH_MAP[nid]?.text ?? '#fde68a',
          }))
      : [];

  // Card border & header classes per item.kind
  let cardBorderClass = 'border-slate-700/90';
  let headerStyle: React.CSSProperties | undefined;
  let headerBgClass = 'bg-slate-900/95 border-slate-800';
  let badgeClass = 'border-amber-500/45 bg-amber-500/15 text-amber-200';
  let badgeLabel = 'Ereignis';
  let headerIcon: React.ReactNode = <AlertTriangle className="h-5 w-5 text-amber-300" />;

  if (item.kind === 'event') {
    if (isCrisis) {
      cardBorderClass = 'border-rose-500/55 shadow-rose-950/50';
      headerBgClass =
        'border-rose-500/35 bg-gradient-to-br from-rose-950/85 via-slate-950 to-slate-900';
      badgeClass = 'border-rose-500/50 bg-rose-500/20 text-rose-200';
      badgeLabel = 'Krise';
      headerIcon = <ShieldAlert className="h-5 w-5 text-rose-300" />;
    } else if (eventCategory === 'followup') {
      cardBorderClass = 'border-amber-500/50 shadow-amber-950/40';
      headerBgClass =
        'border-amber-500/30 bg-gradient-to-br from-orange-950/75 via-slate-950 to-slate-900';
      badgeClass = 'border-orange-500/45 bg-orange-500/20 text-orange-200';
      badgeLabel = 'Folge-Meldung';
      headerIcon = <GitBranch className="h-5 w-5 text-orange-300" />;
    } else if (eventCategory === 'domain_gate') {
      cardBorderClass = 'border-amber-400/55 shadow-amber-950/40';
      headerBgClass =
        'border-amber-500/35 bg-gradient-to-br from-amber-950/75 via-slate-950 to-slate-900';
      badgeClass = 'border-amber-400/50 bg-amber-500/20 text-amber-200';
      badgeLabel = 'Gelegenheit';
      headerIcon = <Sparkles className="h-5 w-5 text-amber-300" />;
    } else {
      cardBorderClass = 'border-amber-500/50 shadow-amber-950/40';
      headerBgClass =
        'border-amber-500/30 bg-gradient-to-br from-amber-950/70 via-slate-950 to-slate-900';
      badgeClass = 'border-amber-500/45 bg-amber-500/15 text-amber-200';
      badgeLabel = 'Ereignis';
      headerIcon = <AlertTriangle className="h-5 w-5 text-amber-300" />;
    }
  } else if (item.kind === 'synergy') {
    if (isFrictionSynergy) {
      cardBorderClass = 'border-rose-400/55 shadow-rose-950/45';
      headerBgClass =
        'border-rose-500/35 bg-gradient-to-br from-rose-950/65 via-amber-950/40 to-slate-950';
      badgeClass = 'border-rose-400/55 bg-rose-500/20 text-rose-200';
      badgeLabel = 'Absurde Reibung';
      headerIcon = <Flame className="h-5 w-5 text-rose-300" />;
    } else {
      cardBorderClass = 'border-teal-400/55 shadow-teal-950/45';
      headerBgClass =
        'border-teal-500/35 bg-gradient-to-br from-amber-900/45 via-teal-950/80 to-slate-950';
      badgeClass = 'border-teal-400/55 bg-teal-500/20 text-teal-200';
      badgeLabel = 'Symbiose entdeckt';
      headerIcon = <Sparkles className="h-5 w-5 text-amber-300" />;
    }
  } else if (item.kind === 'domain') {
    const color = domainMeta?.color ?? item.accentColor ?? '#f59e0b';
    cardBorderClass = 'border-slate-600/80';
    headerBgClass = 'border-slate-700/80 bg-slate-950';
    headerStyle = {
      background: `radial-gradient(circle at 18% 20%, ${color}33, transparent 58%), linear-gradient(135deg, rgba(2,6,23,0.96), rgba(15,23,42,0.96))`,
      borderBottomColor: `${color}55`,
    };
    badgeClass = 'text-slate-100';
    badgeLabel = 'Neue Entwicklung';
    headerIcon = item.domainId ? (
      getDomainIcon(item.domainId, 'h-5 w-5')
    ) : (
      <Sparkles className="h-5 w-5" />
    );
  } else if (item.kind === 'milestone') {
    cardBorderClass = 'border-sky-500/45 shadow-sky-950/40';
    headerBgClass =
      'border-sky-500/30 bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950';
    badgeClass = 'border-sky-400/45 bg-sky-500/15 text-sky-200';
    badgeLabel = 'Suopdeutsche Zeitung';
    headerIcon = <Newspaper className="h-5 w-5 text-sky-300" />;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/78 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-modal-title"
    >
      <div
        className={`flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border bg-slate-900 shadow-2xl sm:max-w-xl ${cardBorderClass}`}
        style={
          item.kind === 'domain' && domainMeta
            ? { borderColor: `${domainMeta.color}88` }
            : undefined
        }
      >
        {/* Header */}
        <div
          className={`border-b px-5 py-4 sm:px-6 ${headerBgClass}`}
          style={headerStyle}
        >
          {item.kind === 'milestone' ? (
            <>
              <div className="mb-2 flex items-center justify-between gap-2 border-b border-sky-500/25 pb-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-sky-200">
                  <Newspaper className="h-3.5 w-3.5 text-sky-300" />
                  Suopdeutsche Zeitung
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] tabular-nums text-slate-400">
                    Tag {item.day}
                  </span>
                  {queue.length > 1 && (
                    <span className="rounded-full border border-slate-600/80 bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-slate-200">
                      1 / {queue.length}
                    </span>
                  )}
                </div>
              </div>
              <h2
                id="story-modal-title"
                className="font-serif text-xl font-bold leading-snug tracking-tight text-slate-50 sm:text-2xl"
              >
                {item.title}
              </h2>
              {item.subtitle && (
                <p className="mt-1 text-xs font-medium text-sky-200/85">{item.subtitle}</p>
              )}
            </>
          ) : (
            <>
              <div className="mb-2.5 flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${badgeClass}`}
                  style={
                    item.kind === 'domain' && domainMeta
                      ? {
                          backgroundColor: `${domainMeta.color}24`,
                          borderColor: `${domainMeta.color}70`,
                          color: domainMeta.text,
                        }
                      : undefined
                  }
                >
                  {badgeLabel}
                </span>

                <span className="font-mono text-[11px] tabular-nums text-slate-400">
                  Tag {item.day}
                </span>

                {queue.length > 1 && (
                  <span className="ml-auto rounded-full border border-slate-600/80 bg-slate-800/90 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-amber-200">
                    1 / {queue.length}
                  </span>
                )}
              </div>

              <div className="flex items-start gap-3">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border bg-slate-950/70 shadow-inner"
                  style={
                    item.kind === 'domain' && domainMeta
                      ? {
                          borderColor: `${domainMeta.color}75`,
                          color: domainMeta.text,
                          boxShadow: `0 0 18px ${domainMeta.color}30`,
                        }
                      : item.kind === 'synergy'
                      ? {
                          borderColor: 'rgba(251, 191, 36, 0.5)',
                          boxShadow: '0 0 18px rgba(45, 212, 191, 0.25)',
                        }
                      : isCrisis
                      ? { borderColor: 'rgba(244, 63, 94, 0.5)' }
                      : { borderColor: 'rgba(245, 158, 11, 0.45)' }
                  }
                >
                  {headerIcon}
                </div>
                <div className="min-w-0 flex-1">
                  <h2
                    id="story-modal-title"
                    className="text-lg font-bold leading-snug tracking-tight text-slate-50 sm:text-xl"
                  >
                    {item.title}
                  </h2>
                  {item.subtitle && (
                    <p
                      className={`mt-0.5 text-xs ${
                        isCrisis
                          ? 'text-rose-200/85'
                          : item.kind === 'synergy'
                          ? 'text-teal-200/85'
                          : 'text-amber-200/85'
                      }`}
                    >
                      {item.subtitle}
                    </p>
                  )}
                </div>
              </div>

              {/* Symbiose / Absurde Reibung Concrete Upgrade Pills (ZERO domain names!) */}
              {item.kind === 'synergy' && synergyNodePills.length > 0 && (
                <div
                  className={`mt-3.5 flex flex-wrap items-center justify-center gap-1 rounded-xl border px-3 py-2.5 ${
                    isFrictionSynergy
                      ? 'border-rose-500/30 bg-slate-950/60'
                      : 'border-teal-500/25 bg-slate-950/55'
                  }`}
                >
                  {synergyNodePills.map((pill, idx) => (
                    <React.Fragment key={pill.id}>
                      {idx > 0 && (
                        <span
                          aria-hidden="true"
                          className={`mx-0.5 h-[2px] w-5 shrink-0 rounded-full sm:w-7 ${
                            isFrictionSynergy
                              ? 'bg-gradient-to-r from-rose-400 via-amber-400 to-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.65)]'
                              : 'bg-gradient-to-r from-amber-400 via-teal-300 to-amber-400 shadow-[0_0_8px_rgba(45,212,191,0.75)]'
                          }`}
                        />
                      )}
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold shadow-sm"
                        style={{
                          borderColor: pill.border,
                          backgroundColor: pill.bg,
                          color: pill.text,
                          boxShadow: `0 0 10px ${pill.color}26`,
                        }}
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: pill.color }}
                          aria-hidden="true"
                        />
                        {pill.name}
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
          <p
            className={`text-sm leading-relaxed text-slate-200 ${
              item.kind === 'milestone' ? 'font-serif text-[15px] text-slate-100' : ''
            }`}
          >
            {item.body}
          </p>

          {/* Optional Collapsed Details Toggle */}
          {item.detailsText && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setDetailsOpen((prev) => !prev);
                }}
                aria-expanded={detailsOpen}
                className="flex w-full items-center justify-between px-3.5 py-2 text-xs font-semibold text-slate-400 transition hover:text-slate-200"
              >
                <span>{detailsOpen ? 'Details ausblenden' : 'Details anzeigen'}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    detailsOpen ? 'rotate-180 text-amber-300' : ''
                  }`}
                />
              </button>
              {detailsOpen && (
                <div className="border-t border-slate-800/80 px-3.5 py-2.5 text-xs leading-relaxed text-slate-300">
                  {item.detailsText}
                </div>
              )}
            </div>
          )}

          {/* Event Reaction Buttons (up to 5) */}
          {isEventCard && item.event && (
            <div className="space-y-2 pt-1">
              {item.event.options.slice(0, 5).map((opt) => {
                const { disabled, reasons, hasTag, tagName } = getOptionAvailability(
                  opt,
                  state
                );
                const optDomain = inferOptionDomain(opt);
                const optDomainMeta = optDomain ? DOMAIN_META[optDomain] : null;
                const isBranch = Boolean(optDomain || opt.requiredTag || opt.isGearCounter);
                const chips = getEffectChips(opt);

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    title={disabled ? reasons.join(' · ') : opt.label}
                    onClick={() => {
                      soundEngine.playClick();
                      onResolveEvent(opt.id);
                    }}
                    className={`group w-full rounded-xl border px-3.5 py-3 text-left transition ${
                      disabled
                        ? 'cursor-not-allowed border-slate-800 bg-slate-950/45 opacity-55'
                        : isBranch
                        ? 'border-slate-700 bg-slate-800/75 hover:border-amber-400/75 hover:bg-slate-800'
                        : 'border-slate-700/90 bg-slate-800/55 hover:border-amber-500/65 hover:bg-slate-800'
                    }`}
                    style={
                      !disabled && optDomainMeta
                        ? { borderColor: `${optDomainMeta.color}66` }
                        : undefined
                    }
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        {optDomainMeta ? (
                          <span
                            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border"
                            style={{
                              borderColor: `${optDomainMeta.color}99`,
                              backgroundColor: `${optDomainMeta.color}26`,
                              color: optDomainMeta.text,
                            }}
                          >
                            {getDomainIcon(optDomain!, 'h-3 w-3')}
                          </span>
                        ) : isBranch ? (
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                              hasTag ? 'bg-amber-400' : 'bg-slate-600'
                            }`}
                          />
                        ) : null}

                        <span className="text-sm font-semibold text-slate-100 transition group-hover:text-amber-200">
                          {opt.label}
                        </span>
                      </div>

                      {opt.requiredTag && (
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            hasTag
                              ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                              : 'border-slate-700 bg-slate-900 text-slate-400'
                          }`}
                        >
                          {hasTag ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Lock className="h-3 w-3" />
                          )}
                          {tagName ?? 'Spezial'}
                        </span>
                      )}
                    </div>

                    {opt.desc && (
                      <p className="mt-1 text-xs leading-snug text-slate-300">{opt.desc}</p>
                    )}

                    {/* Costs & concise effect pills */}
                    {(opt.costEur || opt.costRnd || opt.costInf || chips.length > 0) && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {opt.costEur ? (
                          <span
                            className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                              state.eur >= opt.costEur
                                ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                                : 'border-rose-500/45 bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            −{formatNumber(opt.costEur)} €
                          </span>
                        ) : null}
                        {opt.costRnd ? (
                          <span
                            className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                              state.rnd >= opt.costRnd
                                ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                                : 'border-rose-500/45 bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            −{formatNumber(opt.costRnd)} F&E
                          </span>
                        ) : null}
                        {opt.costInf ? (
                          <span
                            className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                              state.inf >= opt.costInf
                                ? 'border-purple-500/40 bg-purple-500/15 text-purple-200'
                                : 'border-rose-500/45 bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            −{formatNumber(opt.costInf)} INF
                          </span>
                        ) : null}

                        {chips.map((chip, idx) => (
                          <span
                            key={idx}
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
                              chip.tone === 'pos'
                                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                                : chip.tone === 'neg'
                                ? 'border-rose-500/35 bg-rose-500/10 text-rose-300'
                                : 'border-slate-600/60 bg-slate-800/80 text-slate-300'
                            }`}
                          >
                            {chip.label}
                          </span>
                        ))}
                      </div>
                    )}

                    {disabled && reasons.length > 0 && (
                      <div className="mt-1.5 flex items-center gap-1 text-[10px] font-medium text-rose-300">
                        <Lock className="h-3 w-3 shrink-0" />
                        <span>{reasons.join(' · ')}</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer for non-choice cards */}
        {!isEventCard && (
          <div className="flex items-center justify-end gap-2 border-t border-slate-800/90 bg-slate-950/75 px-5 py-3.5 sm:px-6">
            {item.kind === 'domain' && onJumpToTab && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onJumpToTab('specials');
                }}
                className="rounded-xl border border-slate-700 bg-slate-800/90 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:text-white"
              >
                Entwicklung öffnen
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onDismiss();
              }}
              className="rounded-xl border border-amber-400/70 bg-amber-500 px-5 py-2 text-sm font-bold text-slate-950 shadow-md shadow-amber-500/20 transition hover:bg-amber-400"
              style={
                item.kind === 'domain' && domainMeta
                  ? {
                      backgroundColor: domainMeta.color,
                      borderColor: `${domainMeta.text}aa`,
                      color: '#020617',
                    }
                  : item.kind === 'milestone'
                  ? {
                      backgroundColor: '#38bdf8',
                      borderColor: '#7dd3fc',
                      color: '#020617',
                    }
                  : undefined
              }
            >
              {item.dismissLabel ?? 'Ausgezeichnet'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
