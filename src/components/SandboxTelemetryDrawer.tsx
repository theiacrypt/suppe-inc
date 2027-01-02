import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Banknote,
  Bug,
  Building2,
  FlaskConical,
  Megaphone,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { GameState } from '../types/game';
import type { BipolarAxisId, InstitutionState } from '../types/sandbox';
import { createInitialSandboxEnginesState } from '../engine/sandboxEngine';
import { soundEngine } from '../engine/sound';

export interface SandboxTelemetryDrawerProps {
  state: GameState;
  onClose: () => void;
}

type DiagTab = 'physics' | 'media' | 'institutions' | 'ecology' | 'shadow';

const AXIS_ORDER: BipolarAxisId[] = [
  'viscosity',
  'ph',
  'temperature',
  'ecology',
  'naturalness',
  'bioActivity',
];

const AXIS_TITLES: Record<BipolarAxisId, string> = {
  viscosity: 'Viskosität',
  ph: 'pH-Wert',
  temperature: 'Temperatur',
  ecology: 'Öko- & Biomassebilanz',
  naturalness: 'Natürlichkeit',
  bioActivity: 'Biologische Aktivität',
};

const STAGE_LABELS: Record<InstitutionState['stage'], { label: string; cls: string }> = {
  dormant: { label: 'Ruhend', cls: 'text-[#57534E]' },
  watching: { label: 'Beobachtet', cls: 'text-[#854D0E]' },
  active: { label: 'Aktiv', cls: 'text-[#B45309]' },
  conflict: { label: 'Kompetenzstreit', cls: 'text-[#991B1B]' },
  countered: { label: 'Ausgekontert', cls: 'text-[#14532D]' },
};

function fmtEur(n: number): string {
  return `${Math.round(n).toLocaleString('de-DE')} €`;
}

const MeterRow: React.FC<{
  label: string;
  value: number;
  tone?: 'default' | 'warn' | 'danger' | 'good';
  suffix?: string;
}> = ({ label, value, tone = 'default', suffix = '' }) => {
  const pct = Math.max(0, Math.min(100, value));
  const barCls =
    tone === 'danger'
      ? 'bg-[#991B1B]'
      : tone === 'warn'
      ? 'bg-[#B45309]'
      : tone === 'good'
      ? 'bg-[#15803D]'
      : 'bg-[#57534E]';
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-prose text-[#1C1917]">{label}</span>
        <span className="font-mono font-semibold tabular-nums text-[#1C1917]">
          {Math.round(value)}
          {suffix}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden bg-[#DDD2BE]">
        <div className={`h-full transition-all ${barCls}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
};

export const SandboxTelemetryDrawer: React.FC<SandboxTelemetryDrawerProps> = ({
  state,
  onClose,
}) => {
  const [tab, setTab] = useState<DiagTab>('physics');
  const sb = state.sandboxEngines ?? createInitialSandboxEnginesState(state);
  const { physics, media, institutions, conflicts, ecology, shadowFinance } = sb;

  const coreList = Object.values(institutions).filter((i) => i.isCore);
  const bgList = Object.values(institutions).filter((i) => !i.isCore);

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-end bg-[#0F0E0C]/55 p-3 pt-14 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Engine-Diagnose und Telemetrie"
    >
      <div
        className="dossier-sheet dossier-modal-enter flex max-h-[calc(100vh-76px)] w-full max-w-xl flex-col overflow-hidden border border-[#C7BBA6] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#C7BBA6] bg-[#DDD2BE]/85 px-4 py-3">
          <div>
            <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[#57534E]">
              <Activity className="h-3.5 w-3.5 text-[#854D0E]" />
              <span>Engine-Diagnose · Tag {state.day}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-3 font-mono text-xs text-[#1C1917]">
              <span>
                Inkohärenz:{' '}
                <strong className={physics.incoherence >= 35 ? 'text-[#991B1B]' : 'text-[#1C1917]'}>
                  {Math.round(physics.incoherence)}
                </strong>
              </span>
              <span>
                Konflikte:{' '}
                <strong className={conflicts.length > 0 ? 'text-[#991B1B]' : 'text-[#14532D]'}>
                  {conflicts.length}
                </strong>
              </span>
              <span>
                Einmal-Reaktionen: <strong>{sb.oncePerRunFiredIds.length}</strong>
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            aria-label="Schließen"
            className="border border-[#C7BBA6] bg-[#E3DAC9] p-1 text-[#1C1917] transition hover:border-[#854D0E]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* 5 Tabs */}
        <div className="flex shrink-0 overflow-x-auto border-b border-[#C7BBA6] bg-[#EAE2D3]/70 px-2 pt-1.5 text-[11px] font-semibold">
          {(
            [
              { id: 'physics', label: 'Physik', icon: FlaskConical },
              { id: 'media', label: 'Medien', icon: Megaphone },
              { id: 'institutions', label: 'Akteure', icon: Building2 },
              { id: 'ecology', label: 'Ökologie', icon: Bug },
              { id: 'shadow', label: 'Schatten', icon: Banknote },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setTab(id);
              }}
              className={`flex shrink-0 items-center gap-1 border-b-2 px-3 py-2 transition ${
                tab === id
                  ? 'border-[#854D0E] text-[#1C1917]'
                  : 'border-transparent text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3.5 text-xs">
          {/* Active causal chain banner */}
          {sb.liveFeedbackChains.length > 0 && (
            <div className="dossier-recessed space-y-1 px-3 py-2">
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold text-[#854D0E]">
                <Sparkles className="h-3 w-3" />
                <span>Aktive Rückkopplungen</span>
              </div>
              {sb.liveFeedbackChains.map((line, i) => (
                <div key={i} className="text-[11px] leading-snug text-[#1C1917]">
                  • {line}
                </div>
              ))}
            </div>
          )}

          {tab === 'physics' && (
            <div className="space-y-4">
              <div className="space-y-3">
                <div className="font-mono text-[10.5px] font-semibold text-[#57534E]">
                  6 Bipolare Achsen [-low, +high]
                </div>
                {AXIS_ORDER.map((axisId) => {
                  const ax = physics.axes[axisId];
                  const isPar = ax.paradox >= 35;
                  return (
                    <div
                      key={axisId}
                      className={`border px-3 py-2 ${
                        isPar
                          ? 'border-[#B45309]/70 bg-[#EFE3C8]'
                          : 'border-[#C7BBA6] bg-[#EAE2D3]/45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-[#1C1917]">{AXIS_TITLES[axisId]}</span>
                        <span className="font-mono text-[10px] tabular-nums text-[#57534E]">
                          net {ax.net >= 0 ? '+' : ''}
                          {Math.round(ax.net)} · span {Math.round(ax.span)}
                          {ax.paradox >= 20 && (
                            <strong className="ml-1.5 text-[#991B1B]">
                              paradox {Math.round(ax.paradox)}
                            </strong>
                          )}
                        </span>
                      </div>
                      {/* Dual-pole bar centered at 0 */}
                      <div className="relative mt-1.5 h-2.5 w-full overflow-hidden bg-[#DDD2BE]">
                        <div
                          className="absolute bottom-0 top-0 right-1/2 bg-[#2563EB]/80 transition-all"
                          style={{ width: `${ax.low * 0.5}%` }}
                        />
                        <div
                          className="absolute bottom-0 top-0 left-1/2 bg-[#B45309]/85 transition-all"
                          style={{ width: `${ax.high * 0.5}%` }}
                        />
                        <div
                          className="absolute bottom-0 top-0 left-1/2 w-px bg-[#1C1917]/50"
                          aria-hidden="true"
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono text-[9.5px] text-[#57534E]">
                        <span>
                          {ax.lowLabel} (−{Math.round(ax.low)})
                        </span>
                        <span>
                          {ax.highLabel} (+{Math.round(ax.high)})
                        </span>
                      </div>
                      {isPar && (
                        <div className="mt-1 flex items-start gap-1 text-[10px] font-medium text-[#991B1B]">
                          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                          <span>{ax.paradoxEffectLabel}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2 border-t border-[#C7BBA6] pt-3">
                <div className="font-mono text-[10.5px] font-semibold text-[#57534E]">
                  Unipolare Intensitäten &amp; Inkohärenz
                </div>
                <MeterRow
                  label="Physikalische Inkohärenz (Meta)"
                  value={physics.incoherence}
                  tone={physics.incoherence >= 40 ? 'danger' : physics.incoherence >= 20 ? 'warn' : 'good'}
                />
                <MeterRow
                  label="Biochemische Abhängigkeit"
                  value={physics.addiction}
                  tone={physics.addiction >= 80 ? 'danger' : physics.addiction >= 50 ? 'warn' : 'default'}
                />
                <MeterRow label="Thermische Energie" value={physics.thermalEnergy} tone={physics.thermalEnergy >= 65 ? 'warn' : 'default'} />
                <MeterRow label="Brennbarkeit" value={physics.flammability} tone={physics.flammability >= 50 ? 'danger' : 'default'} />
                <MeterRow label="Exotik & Strahlung" value={physics.exoticRadiation} tone={physics.exoticRadiation >= 45 ? 'warn' : 'default'} />
                <MeterRow label="Geschmackliche Polarisierung" value={physics.flavorPolarization} />
                <MeterRow label="Gefahrgut-Wert" value={physics.hazardousness} tone={physics.hazardousness >= 50 ? 'danger' : 'default'} />
              </div>
            </div>
          )}

          {tab === 'media' && (
            <div className="space-y-4">
              <div className="space-y-2.5">
                <div className="font-mono text-[10.5px] font-semibold text-[#57534E]">
                  Öffentlichkeit &amp; Kultur
                </div>
                <MeterRow label="Kuriositäts-Hype" value={media.curiosityHype} tone="good" />
                <MeterRow label="Skandal-Abstumpfung der Presse" value={media.scandalFatigue} tone="warn" />
                <MeterRow label="Memetik & Kult-Durchdringung" value={media.memeticPenetration} />
                <MeterRow
                  label="Verschwörungstheorie-Index"
                  value={media.conspiracyIndex}
                  tone={media.conspiracyIndex >= 50 ? 'danger' : 'default'}
                />
              </div>

              <div className="space-y-2.5 border-t border-[#C7BBA6] pt-3">
                <div className="font-mono text-[10.5px] font-semibold text-[#57534E]">
                  Getrenntes Vertrauen nach Zielgruppen
                </div>
                <MeterRow label="Verbraucher" value={media.trust.consumers} suffix=" %" tone={media.trust.consumers >= 60 ? 'good' : 'warn'} />
                <MeterRow label="Eltern" value={media.trust.parents} suffix=" %" tone={media.trust.parents < 40 ? 'danger' : media.trust.parents < 65 ? 'warn' : 'good'} />
                <MeterRow label="Wissenschaft" value={media.trust.science} suffix=" %" tone={media.trust.science < 40 ? 'danger' : 'default'} />
                <MeterRow label="Politik" value={media.trust.politics} suffix=" %" />
                <MeterRow label="Finanzmärkte" value={media.trust.finance} suffix=" %" tone={media.trust.finance >= 60 ? 'good' : 'warn'} />
              </div>
            </div>
          )}

          {tab === 'institutions' && (
            <div className="space-y-4">
              {conflicts.length > 0 && (
                <div className="border border-[#991B1B]/60 bg-[#FEE2E2]/55 px-3 py-2">
                  <div className="font-mono text-[10px] font-bold text-[#991B1B]">
                    Aktive Zuständigkeitskonflikte ({conflicts.length})
                  </div>
                  {conflicts.map((c) => (
                    <div key={c.id} className="mt-1 text-[11px] text-[#1C1917]">
                      <strong>{c.topic}</strong> — {c.dampingLabel}
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                <div className="font-mono text-[10.5px] font-semibold text-[#57534E]">
                  6 Kern-Institutionen (Konter- &amp; Staffel-System)
                </div>
                {coreList.map((inst) => {
                  const st = STAGE_LABELS[inst.stage];
                  return (
                    <div
                      key={inst.id}
                      className="border border-[#C7BBA6] bg-[#EAE2D3]/45 px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#1C1917]">{inst.name}</span>
                        <span className={`font-mono text-[10px] font-bold ${st.cls}`}>
                          {st.label}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#57534E]">{inst.primaryDriver}</div>
                      {inst.stage === 'countered' ? (
                        <div className="mt-1 flex items-center gap-1 text-[10.5px] font-semibold text-[#14532D]">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>
                            Ausgekontert durch „{inst.counteredByLabel ?? 'Konter'}“ (Tag{' '}
                            {inst.counteredDay ?? state.day})
                          </span>
                        </div>
                      ) : (
                        <div className="mt-1.5">
                          <MeterRow
                            label={`Aufmerksamkeit (Stufe ${inst.escalationLevel})`}
                            value={inst.attention}
                            tone={inst.attention >= 65 ? 'danger' : inst.attention >= 40 ? 'warn' : 'default'}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2 border-t border-[#C7BBA6] pt-3">
                <div className="font-mono text-[10.5px] font-semibold text-[#57534E]">
                  4 Hintergrund-Institutionen (Live-Engine &amp; Ticker)
                </div>
                {bgList.map((inst) => {
                  const st = STAGE_LABELS[inst.stage];
                  return (
                    <div key={inst.id} className="space-y-1 border-b border-[#C7BBA6]/60 pb-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#1C1917]">{inst.name}</span>
                        <span className={`font-mono text-[10px] font-semibold ${st.cls}`}>
                          {st.label} · {Math.round(inst.attention)}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#57534E]">{inst.primaryDriver}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'ecology' && (
            <div className="space-y-3">
              <div className="font-mono text-[10.5px] font-semibold text-[#57534E]">
                Ökologie, Populationen &amp; Haftung
              </div>
              <MeterRow
                label={`Nager-Population (Tragfähigkeit ${Math.round(ecology.rodentCarryingCapacity)})`}
                value={ecology.rodentPopulation}
                tone={ecology.rodentPopulation >= 60 ? 'danger' : ecology.rodentPopulation >= 35 ? 'warn' : 'good'}
              />
              <MeterRow
                label="Effektives Sichtungsrisiko"
                value={ecology.rodentEffectiveSightingRisk}
                tone={ecology.rodentEffectiveSightingRisk >= 50 ? 'danger' : 'default'}
              />
              <MeterRow label="Insekten-Schwarmökologie" value={ecology.insectSwarmHealth} tone="good" />
              <MeterRow label="Regionale Marktsättigung (Ø)" value={ecology.regionalSaturationAvg} />
              <MeterRow
                label="Gefahrgut-Risiko"
                value={ecology.hazmatRisk}
                tone={ecology.hazmatRisk >= 50 ? 'danger' : 'default'}
              />
              <MeterRow
                label="Haftungsdruck"
                value={ecology.liabilityPressure}
                tone={ecology.liabilityPressure >= 55 ? 'danger' : 'default'}
              />
              <div className="dossier-recessed flex items-center justify-between px-3 py-2 font-mono text-[11px]">
                <span className="text-[#57534E]">Versicherungsprämie / Tag</span>
                <strong className="text-[#991B1B]">{fmtEur(ecology.insurancePremiumEurPerDay)}</strong>
              </div>
            </div>
          )}

          {tab === 'shadow' && (
            <div className="space-y-3">
              <div className="font-mono text-[10.5px] font-semibold text-[#57534E]">
                Finanz- &amp; Schattenwirtschaft
              </div>
              <MeterRow
                label="Waschküchen-Auslastung"
                value={shadowFinance.launderingUtilization * 100}
                suffix=" %"
                tone={shadowFinance.launderingUtilization >= 0.85 ? 'warn' : 'good'}
              />
              <MeterRow label="Steuerliche Grauzone" value={shadowFinance.taxGrayZone} tone={shadowFinance.taxGrayZone >= 55 ? 'danger' : 'warn'} />
              <MeterRow label="Abschreibungstricks" value={shadowFinance.depreciationTricks} />
              <MeterRow label="Markenwert-Blase" value={shadowFinance.brandBubble} tone={shadowFinance.brandBubble >= 60 ? 'warn' : 'default'} />
              <div className="dossier-recessed space-y-1 px-3 py-2 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span className="text-[#57534E]">Schwarzgeld-Zufluss</span>
                  <strong>{fmtEur(shadowFinance.dirtyCashFlow)}/T.</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#57534E]">Laufende Rechtskosten</span>
                  <strong className="text-[#991B1B]">{fmtEur(shadowFinance.legalCostsEurPerDay)}/T.</strong>
                </div>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
};
