import type { GameState, RunHighlight, RunFunStat } from '../types/game';
import type { IntelState, RedactedSegment } from '../types/sandbox';

export interface IntelRevealUpgradeDef {
  nodeId: string;
  domain: 'tech' | 'mafia' | 'medien' | 'biologie' | 'guru';
  label: string;
  anomalyCue: string;
}

/**
 * Five asymmetric, spoiler-free upgrades across different playstyles that uncover
 * covert surveillance once purchased. None of these labels mention "Geheimdienst".
 */
export const INTEL_REVEAL_UPGRADES: IntelRevealUpgradeDef[] = [
  {
    nodeId: 'intel_tech_line_scanner',
    domain: 'tech',
    label: 'Leitungs-Analyse & Frequenz-Scanner',
    anomalyCue: 'Prüft das leise Knacken in der Bestell-Hotline und fremde Funkbänder.',
  },
  {
    nodeId: 'intel_mafia_counter_watch',
    domain: 'mafia',
    label: 'Gegenbeschattung',
    anomalyCue: 'Klärt diskret, wem der Lieferwagen von „Blumenhof Krause“ wirklich gehört.',
  },
  {
    nodeId: 'intel_media_leak_desk',
    domain: 'medien',
    label: 'Investigative Leak-Redaktion',
    anomalyCue: 'Beschafft die ungeschwärzten Druckfahnen aus dem Satzarchiv.',
  },
  {
    nodeId: 'intel_bio_vent_rats',
    domain: 'biologie',
    label: 'Abhör-Ratten im Lüftungsschacht',
    anomalyCue: 'Sammeln vergessene Gesprächsnotizen aus den Zwischendecken.',
  },
  {
    nodeId: 'intel_guru_shield_hood',
    domain: 'guru',
    label: 'Abgeschirmte Aluhut-Kesselhaube',
    anomalyCue: 'Schirmt den Hauptkessel gegen ungebetene Fremdsignale ab.',
  },
];

export const INTEL_REVEAL_NODE_IDS = new Set(INTEL_REVEAL_UPGRADES.map((u) => u.nodeId));

export interface IntelAnomalyDef {
  id: string;
  stage: 1 | 2;
  /** Always uses normal editorial desks — never a Geheimdienst label */
  desk: 'Lokales' | 'Amtliches' | 'Wirtschaft';
  headline: (companyName: string) => string;
  segments: (companyName: string, day: number, triggerLabel: string) => RedactedSegment[];
}

export const INTEL_ANOMALIES: IntelAnomalyDef[] = [
  // Stage 1: Quiet everyday oddities
  {
    id: 'intel_s1_hotline_click',
    stage: 1,
    desk: 'Lokales',
    headline: () => 'Störung im Festnetz: Bestell-Hotline knackt bei bestimmten Begriffen',
    segments: (companyName) => [
      { text: `Mitarbeitende von ${companyName} melden ein kurzes, metallisches Knacken in der Bestell-Hotline — besonders häufig bei Wörtern wie „Legierung“ oder „Export“.` },
    ],
  },
  {
    id: 'intel_s1_flower_van',
    stage: 1,
    desk: 'Lokales',
    headline: () => '„Blumenhof Krause“ parkt seit Tagen ohne Blumen vor dem Werkstor',
    segments: () => [
      { text: 'Ein weißer Kastenwagen mit der Aufschrift „Blumenhof Krause“ steht seit drei Tagen unverändert vor der Zentralküche. Auf der Ladefläche riecht es nach kaltem Filterkaffee.' },
    ],
  },
  {
    id: 'intel_s1_regular_guest',
    stage: 1,
    desk: 'Wirtschaft',
    headline: () => 'Stammgast bestellt nur klare Brühe und fragt nach Wandstärken',
    segments: () => [
      { text: 'Ein auffällig unauffälliger Stammgast notiert sich seit Wochen unauffällig alles zwischen Suppenkelle und Sicherheitsventil.' },
    ],
  },
  {
    id: 'intel_s1_trash_bins',
    stage: 1,
    desk: 'Lokales',
    headline: () => 'Nachtschicht erstaunt: Papierkörbe morgens exakt nach Datum sortiert',
    segments: () => [
      { text: 'Im Bürogebäude wurden sämtliche Papierkörbe über Nacht ordentlich geleert und nach Datum, Thema und Handschrift abgeheftet zurückgestellt.' },
    ],
  },

  // Stage 2: Redacted press & missing files
  {
    id: 'intel_s2_redacted_supply',
    stage: 2,
    desk: 'Amtliches',
    headline: () => 'Prüfvorgang teilweise unkenntlich gemacht',
    segments: (companyName, day, triggerLabel) => [
      { text: `Die zuständige Stelle prüft seit ` },
      { text: `Tag ${day}`, redacted: true },
      { text: ` die Lieferkette von ${companyName} mit Schwerpunkt auf ` },
      { text: triggerLabel, redacted: true },
      { text: '. Auf Nachfrage teilte ein Sprecher mit, dass ' },
      { text: 'die laufende Funk- und Leitungsbeobachtung', redacted: true },
      { text: ' nicht kommentiert werde.' },
    ],
  },
  {
    id: 'intel_s2_missing_file',
    stage: 2,
    desk: 'Amtliches',
    headline: () => 'Unterlagen ohne Aktenzeichen abgefordert',
    segments: (companyName, day) => [
      { text: `Mehrere Sachbearbeiter wundern sich über fehlende Prüfberichte zu ${companyName} (Stand Tag ${day}). Laut Laufzettel wurden die Ordner von ` },
      { text: 'Referat VII-B (Sonderbeobachtung)', redacted: true },
      { text: ' ohne Angabe eines Aktenzeichens übernommen und liegen seither ' },
      { text: 'im nicht-öffentlichen Sonderarchiv', redacted: true },
      { text: '.' },
    ],
  },
  {
    id: 'intel_s2_stadtwerke_bus',
    stage: 2,
    desk: 'Lokales',
    headline: () => '„Stadtwerke“-Bus mit riesiger Parabolantenne prüft denselben Gully',
    segments: (companyName) => [
      { text: `Vor dem Hauptgebäude von ${companyName} steht seit 48 Stunden ein weißer „Stadtwerke“-Bus mit einer drei Meter breiten Parabolantenne auf dem Dach. Auf Nachfrage hieß es, man prüfe ` },
      { text: 'den Kanalanschluss auf hochfrequente Rückkopplungen', redacted: true },
      { text: '.' },
    ],
  },
];

export function deriveIntelLevel(attention: number): 0 | 1 | 2 | 3 {
  if (attention >= 65) return 3;
  if (attention >= 35) return 2;
  if (attention >= 15) return 1;
  return 0;
}

export function resolveIntelState(state: GameState): IntelState {
  const existing = state.sandboxEngines?.intel;
  const gdInst = state.sandboxEngines?.institutions?.geheimdienst;
  const attention = gdInst?.attention ?? 0;
  const intelLevel = deriveIntelLevel(attention);

  const unlockedRevealNode = state.unlockedNodes.find((id) => INTEL_REVEAL_NODE_IDS.has(id));
  const intelRevealed = Boolean(existing?.intelRevealed || unlockedRevealNode);
  const intelRevealedByNodeId = existing?.intelRevealedByNodeId ?? unlockedRevealNode;
  const intelFirstActiveDay =
    existing?.intelFirstActiveDay ?? (intelLevel >= 1 ? state.day : undefined);

  return {
    intelLevel,
    intelRevealed,
    ...(intelRevealedByNodeId ? { intelRevealedByNodeId } : {}),
    ...(intelFirstActiveDay !== undefined ? { intelFirstActiveDay } : {}),
    triggeredIntelAnomalies: existing?.triggeredIntelAnomalies ?? [],
  };
}

/**
 * Formats structured redacted segments into either plaintext (when revealed)
 * or real block redactions (██████) when covert.
 */
export function renderRedactedSegmentsText(
  segments: RedactedSegment[],
  revealed: boolean
): string {
  return segments
    .map((seg) => (seg.redacted && !revealed ? '██████' : seg.text))
    .join('');
}

/**
 * Builds the Konzern-Chronik payoff highlight/stat for covert or uncovered surveillance.
 */
export function buildChronicleIntelPayoff(state: GameState): {
  highlight?: RunHighlight;
  stat?: RunFunStat;
} {
  const intel = resolveIntelState(state);
  if (intel.intelLevel === 0 && intel.intelFirstActiveDay === undefined && !intel.intelRevealed) {
    return {};
  }

  if (intel.intelRevealed) {
    const def = INTEL_REVEAL_UPGRADES.find((u) => u.nodeId === intel.intelRevealedByNodeId);
    const label = def?.label ?? 'Gegenaufklärung';
    return {
      highlight: {
        id: 'hl_intel_uncovered',
        label: 'Überwachung enttarnt',
        detail: `Entschlüsselt durch „${label}“ — alle geschwärzten Akten wurden lesbar.`,
        kind: 'counter',
      },
      stat: {
        id: 'stat_intel_status',
        label: 'Gegenaufklärung',
        value: 'Enttarnt',
        sublabel: `Aktiv seit Tag ${intel.intelFirstActiveDay ?? '?'} · aufgedeckt via ${label}`,
      },
    };
  }

  const sinceDay = intel.intelFirstActiveDay ?? Math.max(1, Math.round(state.day * 0.5));
  return {
    highlight: {
      id: 'hl_intel_missed',
      label: 'Stiller Zuhörer im Lieferwagen',
      detail: `Seit Tag ${sinceDay} wurde mitgehört — und niemand hat den Blumenwagen geprüft.`,
      kind: 'paradox',
    },
    stat: {
      id: 'stat_intel_status',
      label: 'Beobachtung',
      value: `Unbemerkt seit Tag ${sinceDay}`,
      sublabel: 'Die Akten lagen im Sonderarchiv, bevor die Bilanz fertig war.',
    },
  };
}
