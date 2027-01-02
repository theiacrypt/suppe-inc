import { NODE_MAP } from '../data';
import {
  INTEL_ANOMALIES,
  INTEL_REVEAL_NODE_IDS,
  deriveIntelLevel,
} from './intelEngine';
import type { GameState, NewsItem, StoryModalItem } from '../types/game';
import type {
  BipolarAxisId,
  BipolarAxisState,
  BipolarPredicate,
  EcologySupplyState,
  InstitutionId,
  InstitutionState,
  IntelState,
  JurisdictionConflict,
  MediaCultureState,
  SandboxEnginesState,
  SandboxPhysicsState,
  SandboxReactionDef,
  ShadowFinanceState,
} from '../types/sandbox';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Soft asymptotic saturation 0..100.
 * Never flat hard-clamps so additional extreme upgrades always nudge the pole further.
 */
export function softAsymptote(raw: number, scale = 65): number {
  if (raw <= 0) return 0;
  return round2(100 * (1 - Math.exp(-raw / scale)));
}

const AXIS_META: Record<
  BipolarAxisId,
  { lowLabel: string; highLabel: string; paradoxEffectLabel: string }
> = {
  viscosity: {
    lowLabel: 'Flüssig',
    highLabel: 'Betonfest',
    paradoxEffectLabel: 'Nicht-newtonsch: leckt im Lager, erstarrt unter Pumpendruck',
  },
  ph: {
    lowLabel: 'Sauer',
    highLabel: 'Basisch',
    paradoxEffectLabel: 'Exotherme Neutralisation: Schaum, Gasdruck & Hitze',
  },
  temperature: {
    lowLabel: 'Kryo-kalt',
    highLabel: 'Kochend / Pyro',
    paradoxEffectLabel: 'Leidenfrost / Dual-Phase: gefrorener Kern, kochende Haut',
  },
  ecology: {
    lowLabel: 'Raubbau',
    highLabel: 'Zirkulär',
    paradoxEffectLabel: 'Industrielles Greenwashing: Doppelbilanz im Öko-Bericht',
  },
  naturalness: {
    lowLabel: 'Synthetisch',
    highLabel: 'Ur-Natur',
    paradoxEffectLabel: 'Labor-Natur-Paradoxon: 100 % Natur aus der Retorte',
  },
  bioActivity: {
    lowLabel: 'Tot-konserviert',
    highLabel: 'Keimdruck / Aktiv',
    paradoxEffectLabel: 'Extremophile Flora: ernährt sich von Konservierungsstoffen',
  },
};

export function deriveBipolarAxis(
  id: BipolarAxisId,
  rawLow: number,
  rawHigh: number,
  homogenizerStrength = 0
): BipolarAxisState {
  // Explicit homogenizers/stabilizers consciously compress both poles toward equilibrium
  const damp = clamp(1 - homogenizerStrength * 0.006, 0.45, 1);
  const effRawLow = Math.max(0, rawLow * damp);
  const effRawHigh = Math.max(0, rawHigh * damp);
  const low = softAsymptote(effRawLow, 60);
  const high = softAsymptote(effRawHigh, 60);
  const paradox = round2(Math.min(low, high));
  const meta = AXIS_META[id];
  return {
    id,
    lowLabel: meta.lowLabel,
    highLabel: meta.highLabel,
    low,
    high,
    rawLow: round2(effRawLow),
    rawHigh: round2(effRawHigh),
    net: round2(high - low),
    paradox,
    span: round2(low + high),
    paradoxEffectLabel: meta.paradoxEffectLabel,
  };
}

// =========================================================================
// The 4 Exact Combinatorial Predicates on Bipolar Axes
// =========================================================================
export function pureHigh(axis: BipolarAxisState, threshold: number): boolean {
  return axis.high >= threshold && axis.low < 20;
}

export function pureLow(axis: BipolarAxisState, threshold: number): boolean {
  return axis.low >= threshold && axis.high < 20;
}

export function hasHigh(axis: BipolarAxisState, threshold: number): boolean {
  return axis.high >= threshold;
}

export function hasLow(axis: BipolarAxisState, threshold: number): boolean {
  return axis.low >= threshold;
}

export function isParadox(axis: BipolarAxisState, threshold: number): boolean {
  return axis.paradox >= threshold;
}

export function evalBipolarPredicate(
  axes: Record<BipolarAxisId, BipolarAxisState>,
  pred: BipolarPredicate
): boolean {
  const axis = axes[pred.axis];
  if (!axis) return false;
  switch (pred.kind) {
    case 'pureHigh':
      return pureHigh(axis, pred.threshold);
    case 'pureLow':
      return pureLow(axis, pred.threshold);
    case 'hasHigh':
      return hasHigh(axis, pred.threshold);
    case 'hasLow':
      return hasLow(axis, pred.threshold);
    case 'paradox':
      return isParadox(axis, pred.threshold);
  }
}

export function formatPredicateKey(pred: BipolarPredicate): string {
  return `${pred.kind}(${pred.axis},${pred.threshold})`;
}

// =========================================================================
// Semantic Tag Derivation (infers rich tags from every unlocked upgrade)
// =========================================================================
export function deriveSemanticTags(unlockedNodes: string[]): string[] {
  const tags = new Set<string>();
  for (const id of unlockedNodes) {
    const n = NODE_MAP[id];
    const idLower = id.toLowerCase();
    const text = `${idLower.replace(/_/g, ' ')} ${(n?.name ?? '').toLowerCase()}`;
    const nodeTags = new Set(n?.tags ?? []);
    if (n?.domain) tags.add(n.domain);
    if (n?.domain === 'biologie' || /\b(ratte|ratten|laborratten|tierversuch|ameise|ameisen|insekt|flora)\b/.test(text)) {
      tags.add('tierversuch');
    }
    if (/\b(uni|hochschule|akademie|studie|forschung|patent)\b/.test(text)) {
      tags.add('hochschule');
    }
    if (/\b(steuer|blockchain|krypto|unicorn|bank|abschreib|oase|offshore)\b/.test(text)) {
      tags.add('finanztrick');
    }
    if (/\b(kinder|schule|junior|mensa|kinder-?kelle)\b/.test(text)) {
      tags.add('kinder');
    }
    if (n?.domain === 'pyro' || /\b(pyro|brand|brennbar|flammen|feuer|napalm|thermit|brandbeschleuniger)\b/.test(text)) {
      tags.add('brennbar');
    }
    if (/\b(sucht|espresso|koffein|zucker|sirup|glutamat)\b/.test(text)) {
      tags.add('sucht');
    }
    if (n?.domain === 'guru' || /\b(guru|sekte|achtsamkeit|meditation|karma|aura|chakra|spirituell)\b/.test(text)) {
      tags.add('esoterik');
    }
    if (n?.domain === 'raumfahrt' || /\b(orbit|rakete|mond|satellit|raumfahrt|weltraum)\b/.test(text)) {
      tags.add('weltraum');
    }
    if (n?.domain === 'medien' || /\b(casting|kessel-?kino|kino|tv|presse|show|viral|popcorn)\b/.test(text)) {
      tags.add('medien');
    }
    if (n?.domain === 'mafia' || /\b(mafia|schatten|waschkueche|waschküche|schmuggel|hinterzimmer)\b/.test(text)) {
      tags.add('unterwelt');
    }
    if (/\b(oeko|öko|kompost|solar|klima|nachhalt|kreislauf|mehrweg|alge|algen|plankton)\b/.test(text)) {
      tags.add('klima');
    }
    if (/\b(saeure|säure|lauge|gift|giftig|strahlung|isotop|uran|chemie|synthet)\b/.test(text)) {
      tags.add('giftig');
    }
    if (/\b(kunst|museum|gourmet|trüffel|truffel)\b/.test(text)) {
      tags.add('kunst');
    }
    if (n?.domain === 'militaer' || /\b(militaer|militär|bunker|taktik|panzer|ration|waffe)\b/.test(text)) {
      tags.add('militaer');
    }
    if (n?.domain === 'explosiv' || /\b(explosiv|sprengstoff|dynamit|hochofen)\b/.test(text)) {
      tags.add('explosiv');
    }
    if (/\b(konservier|haltbar|e-nummer|dosen|tiefkuehl|tiefkühl)\b/.test(text)) {
      tags.add('konservierung');
    }
    if (
      /\b(kryo|packeis|tiefkuehl|tiefkühl|stickstoff|frost|eis|eis[- ])\b/.test(text) ||
      idLower === 'inf_kalt_theke' ||
      nodeTags.has('kalt_geeignet')
    ) {
      tags.add('kaelte');
    }
  }
  return Array.from(tags);
}

// =========================================================================
// Institution Definitions (ALL 10 built, 6 Core deep counter-chains)
// =========================================================================
const INSTITUTION_DEFS: Array<
  Pick<
    InstitutionState,
    'id' | 'name' | 'shortLabel' | 'tier' | 'isCore' | 'jurisdictionScope' | 'primaryDriver'
  >
> = [
  {
    id: 'bernd',
    name: 'Lokales Ordnungsamt (Dr. Bernd)',
    shortLabel: 'Ordnungsamt',
    tier: 1,
    isCore: true,
    jurisdictionScope: 'Hygiene, Sichtungen & kommunale Auflagen',
    primaryDriver: 'Keimdruck, Nager-Population & Waschküchen',
  },
  {
    id: 'finanzamt',
    name: 'Finanzamt & Steuerfahndung',
    shortLabel: 'Finanzamt',
    tier: 2,
    isCore: true,
    jurisdictionScope: 'Steuern, Abschreibungen & Schwarzgeld',
    primaryDriver: 'Grauzone, Markenwert-Blase & Krypto-Tricks',
  },
  {
    id: 'wissenschaft',
    name: 'Wissenschaftsministerium & Ethikrat',
    shortLabel: 'Wissenschaft',
    tier: 2,
    isCore: true,
    jurisdictionScope: 'Feldstudien, Ethik & Physik-Prüfung',
    primaryDriver: 'Laborratten, Inkohärenz & pH-/Bio-Paradoxa',
  },
  {
    id: 'versicherer',
    name: 'Konsortium der Haftpflichtversicherer',
    shortLabel: 'Versicherer',
    tier: 2,
    isCore: true,
    jurisdictionScope: 'Policen, Brandhaftung & Risikoklassen',
    primaryDriver: 'Brennbarkeit, Dual-Phase & Gefahrgut',
  },
  {
    id: 'who',
    name: 'Weltgesundheitsorganisation (WHO)',
    shortLabel: 'WHO',
    tier: 3,
    isCore: true,
    jurisdictionScope: 'Globale Sucht, Flora & Pandemie-Warnungen',
    primaryDriver: 'Abhängigkeit, Extremophile & Weltanteil',
  },
  {
    id: 'geheimdienst',
    name: 'Geheimdienste & Sonderbehörden',
    shortLabel: 'Geheimdienst',
    tier: 4,
    isCore: true,
    jurisdictionScope: 'Geheimsachen, Orbit & anomale Physik',
    primaryDriver: 'Strahlung, Raumfahrt, Militär & Inkohärenz',
  },
  {
    id: 'kartellamt',
    name: 'Kartellamt',
    shortLabel: 'Kartellamt',
    tier: 2,
    isCore: false,
    jurisdictionScope: 'Marktmacht & Monopol-Kontrolle',
    primaryDriver: 'Regionaler/globaler Marktanteil',
  },
  {
    id: 'umwelt',
    name: 'Umweltbehörden',
    shortLabel: 'Umwelt',
    tier: 2,
    isCore: false,
    jurisdictionScope: 'Emissionen, Abwasser & Öko-Bilanz',
    primaryDriver: 'Raubbau, Greenwashing & pH-Abwasser',
  },
  {
    id: 'eu',
    name: 'Europäische Union (Normierung)',
    shortLabel: 'EU',
    tier: 3,
    isCore: false,
    jurisdictionScope: 'Binnenmarkt & Verordnungen',
    primaryDriver: 'Europa-Präsenz & Norm-Paradoxa',
  },
  {
    id: 'un',
    name: 'Vereinte Nationen (UN)',
    shortLabel: 'UN',
    tier: 3,
    isCore: false,
    jurisdictionScope: 'Weltfrieden, Orbit & Ernährungssicherheit',
    primaryDriver: 'Militär, Raumfahrt & globale Krisen',
  },
];

export function createInitialInstitutions(): Record<InstitutionId, InstitutionState> {
  const out = {} as Record<InstitutionId, InstitutionState>;
  for (const def of INSTITUTION_DEFS) {
    out[def.id] = {
      ...def,
      attention: 0,
      escalationLevel: 0,
      stage: 'dormant',
    };
  }
  return out;
}

// =========================================================================
// Handcrafted Signature Synergies, Counters, Paradoxes & oncePerRun Rules
// =========================================================================
export const SANDBOX_REACTIONS: SandboxReactionDef[] = [
  // --- LEITBEISPIEL: Laborratten + Uni-Kooperation ---
  {
    id: 'syn_sig_feldstudie',
    name: 'Akkreditierte Feldstudie',
    kind: 'counter',
    channel: 'handover',
    requiredNodes: ['spc_bio_laborratten', 'spc_uni_kooperation'],
    requiresBerndActive: true,
    countersBernd: true,
    handsOverTo: 'wissenschaft',
    berndExitTitle: 'Dr. Bernd Bedenklich legt den Ordner nieder',
    berndExitBody:
      '„Moment mal… die Ratten sind seit gestern ordentlich immatrikulierte Drittmittel-Probanden?!“ Dr. Bernd schaut fassungslos auf das Universitätssiegel, murmelt etwas von fehlender Fachaufsicht und wird am Folgetag ins Bundesamt für Teelöffel-Harmonisierung versetzt. Die Zuständigkeit geht ab sofort an das Wissenschaftsministerium und den Ethikrat über.',
    headline:
      'Zuständigkeitswechsel: Nager-Filialen als „immatrikulierte Feldstudie“ akkreditiert — Ordnungsamt räumt das Feld.',
    accentColor: '#34d399',
  },
  {
    id: 'tip_feldstudie_who',
    name: 'Peer-Review-Eskalation auf WHO-Ebene',
    kind: 'tipping',
    channel: 'dossier',
    requiredNodes: ['spc_bio_laborratten', 'spc_uni_kooperation'],
    minScalars: { addiction: 80 },
    headline:
      'WHO eröffnet Sonderverfahren: Drittmittel-Suppenstudie erreicht kritischen Suchtwert im Peer-Review.',
    body: 'Das Gutachten Ihrer Partner-Universität wurde versehentlich ungekürzt veröffentlicht. Die Methodik ist makellos, der gemessene Abhängigkeitsfaktor leider auch. Die WHO bittet um eine ruhige Erklärung — und um die genaue Bezugsquelle.',
    accentColor: '#f59e0b',
  },
  // --- Alternative Bernd-Konter quer durch die Sparten ---
  {
    id: 'cnt_bernd_kunst_schlupfloch',
    name: 'Temporäre Kunstinstallation',
    kind: 'counter',
    channel: 'handover',
    requiredNodes: ['rez_tech_blockchain_truffel', 'spc_steuer_berater'],
    requiresBerndActive: true,
    countersBernd: true,
    handsOverTo: 'finanzamt',
    berndExitTitle: 'Bernd scheitert an der Kunstfreiheit',
    berndExitBody:
      'Ihr Steuerberater hat jede Filiale als „dezentrale, essbare Blockchain-Skulptur“ umgemeldet. Dr. Bernd darf Kunst weder probieren noch versiegeln — er tritt ab und reicht die Mappe wortlos ans Finanzamt weiter.',
    headline:
      'Juristisches Schlupfloch greift: Suppenstände gelten als Kunstinstallationen — Finanzamt übernimmt.',
    accentColor: '#60a5fa',
  },
  {
    id: 'cnt_bernd_kult_status',
    name: 'Anerkannte Suppen-Zeremonie',
    kind: 'counter',
    channel: 'handover',
    requiredNodes: ['spc_med_casting_show'],
    requiredTags: ['esoterik'],
    requiresBerndActive: true,
    countersBernd: true,
    handsOverTo: 'versicherer',
    berndExitTitle: 'Bernd kapituliert vor der Fangemeinde',
    berndExitBody:
      'Vor der Tür campieren 14.000 Anhänger mit Kerzen und Suppenschüsseln. Dr. Bernd winkt müde ab, lässt seinen Klemmbrett-Stift liegen und verzieht sich ins Archiv. Ab sofort interessieren sich nur noch Versicherer und die Presse für die Kessel.',
    headline:
      'Kult-Status gesichert: Ordnungsamt fürchtet Shitstorm und übergibt die Risiko-Bewertung an Versicherer.',
    accentColor: '#c084fc',
  },
  {
    id: 'cnt_bernd_militaer_staatsinteresse',
    name: 'Versorgungsrelevante Sicherheitszone',
    kind: 'counter',
    channel: 'handover',
    requiredTags: ['militaer'],
    minScalars: { globalMarketShare: 35 },
    requiresBerndActive: true,
    countersBernd: true,
    handsOverTo: 'geheimdienst',
    berndExitTitle: 'Dr. Bernd fehlt die Sicherheitsfreigabe',
    berndExitBody:
      'An der Küchentür steht ein Schild: „Zutritt nur mit Freigabe Stufe III“. Dr. Bernd verneigt sich korrekt vor dem Wachposten und verschwindet aus der Geschichte. Ihre Kessel sind jetzt Chefsache.',
    headline:
      'Staatsinteresse erklärt: Lokale Prüfer erhalten keinen Zutritt mehr — Geheimdienste übernehmen.',
    accentColor: '#84cc16',
  },
  // --- Signature 2er/3er-Synergien ---
  {
    id: 'syn_sig_wach_auf_trank',
    name: 'Wach-Auf-Trank für Alle',
    kind: 'signature_synergy',
    channel: 'ticker',
    requiredNodes: ['inf_fac_kinder_kelle', 'rez_mafia_espresso'],
    headline:
      'Elternbeiräte verwirrt: „Kinder-Kelle“ mit sizilianischem Espresso verkauft sich rekordverdächtig — Schlafenszeiten europaweit verzögert.',
  },
  {
    id: 'syn_sig_blockchain_abschreibung',
    name: 'Unfassbar dezentral abgeschrieben',
    kind: 'signature_synergy',
    channel: 'ticker',
    requiredNodes: ['rez_tech_blockchain_truffel', 'spc_steuer_berater'],
    headline:
      'Finanzpresse staunt: Virtuelle Trüffel werden über drei Zeitzonen doppelt abgeschrieben — Markenwert steigt ohne erkennbare Zutat.',
  },
  {
    id: 'syn_sig_top_suppenratte',
    name: 'Nächste Top-Suppenratte',
    kind: 'signature_synergy',
    channel: 'ticker',
    requiredNodes: ['spc_med_casting_show', 'spc_bio_laborratten'],
    headline:
      'Quote bricht Rekorde: Jury prämiert Nager-Talente in der offenen Showküche — Hygiene-Skandale werden als Dramaturgie gefeiert.',
  },
  {
    id: 'syn_sig_brennbarer_speicher',
    name: 'Brennbarer Lagerspeicher',
    kind: 'signature_synergy',
    channel: 'ticker',
    requiredNodes: ['inf_log_thermo_silo'],
    requiredTags: ['brennbar'],
    predicates: [{ kind: 'hasHigh', axis: 'temperature', threshold: 45 }],
    headline:
      'Versicherer verschickt Rückfrage: „Ihre Thermo-Silos erscheinen im Kataster gleichzeitig als Kantine und als Kraftstoffdepot.“',
  },
  {
    id: 'syn_sig_taktische_achtsamkeit',
    name: 'Taktische Achtsamkeit',
    kind: 'signature_synergy',
    channel: 'ticker',
    requiredTags: ['esoterik', 'militaer'],
    headline:
      'Verteidigungs-Podcast verwirrt: Rekruten atmen im Gleichschritt über Linsensuppe — Aussteigerquote fällt auf null.',
  },
  {
    id: 'syn_sig_null_g_steuerflucht',
    name: 'Null-G-Steuerflucht',
    kind: 'signature_synergy',
    channel: 'ticker',
    requiredTags: ['weltraum', 'unterwelt'],
    headline:
      'Geheimdienst-Vermerk: Unverbuchte Tageseinnahmen werden „zur Qualitätsprüfung im Orbit“ zwischengeparkt.',
  },
  {
    id: 'syn_sig_pyro_kessel_kino',
    name: 'Pyrotechnisches Erlebnisessen',
    kind: 'signature_synergy',
    channel: 'ticker',
    requiredNodes: ['inf_med_kessel_kino'],
    requiredTags: ['explosiv'],
    headline:
      'Kino-Kette wirbt mit „vierter Dimension“: Popcorn-Consommé erreicht hörbaren Sicherheitsabstand zur ersten Reihe.',
  },
  // --- Bipolar-Paradoxien & Reine Extreme (über die 4 Prädikate!) ---
  {
    id: 'par_labor_natur',
    name: 'Ur-Natur aus dem Reagenzglas',
    kind: 'paradox',
    channel: 'dossier',
    predicates: [{ kind: 'paradox', axis: 'naturalness', threshold: 45 }],
    minScalars: { addiction: 70 },
    headline:
      'Paradoxon gemessen: 100 % Ur-Natur bei gleichzeitig maximal synthetischer Rezeptur.',
    body: 'Ein unabhängiges Prüflabor hat beide Etiketten nebeneinandergelegt — und beides messtechnisch bestätigt. Marketing nennt es „post-biologische Tradition“, die Wissenschaft bittet um eine Kaffeepause.',
    accentColor: '#f59e0b',
  },
  {
    id: 'par_extremophile_flora',
    name: 'Extremophile Suppenflora',
    kind: 'paradox',
    channel: 'ticker',
    predicates: [{ kind: 'paradox', axis: 'bioActivity', threshold: 40 }],
    headline:
      'Labor-Notiz: Die hauseigene Kultur verstoffwechselt jetzt nachweislich die eigenen Konservierungsstoffe.',
  },
  {
    id: 'par_beton_fluessig',
    name: 'Nicht-newtonsche Zweiphasen-Brühe',
    kind: 'paradox',
    channel: 'ticker',
    predicates: [{ kind: 'paradox', axis: 'viscosity', threshold: 40 }],
    headline:
      'Logistik-Vermerk: Neue Charge sickert im Stillstand durch Stahlfugen und erstarrt beim Pumpen zu Estrich.',
  },
  {
    id: 'par_ph_neutralisation',
    name: 'Exotherme Säure-Base-Suppe',
    kind: 'paradox',
    channel: 'ticker',
    predicates: [{ kind: 'paradox', axis: 'ph', threshold: 35 }],
    headline:
      'Chemie-Kuriosum: Zwei gegensätzliche Chargen schäumen im Sammelbecken spontan zu warmem Salz-Dampf.',
  },
  {
    id: 'par_leidenfrost_menue',
    name: 'Leidenfrost-Menü',
    kind: 'paradox',
    channel: 'ticker',
    predicates: [{ kind: 'paradox', axis: 'temperature', threshold: 45 }],
    headline:
      'Haftungs-Notiz: Kryo-gefrorener Einlagenkern in kochender Haut sorgt für erste Versicherungs-Rückfrage.',
  },
  {
    id: 'par_greenwashing',
    name: 'Zertifiziertes Greenwashing',
    kind: 'paradox',
    channel: 'ticker',
    predicates: [{ kind: 'paradox', axis: 'ecology', threshold: 40 }],
    headline:
      'Nachhaltigkeitsbericht gelobt: Bilanz gleichzeitig „tiefrot“ und „klimapositiv“, Investoren applaudieren verwirrt.',
  },
  {
    id: 'ext_pure_cryo',
    name: 'Eiszeit-Delikatesse',
    kind: 'extreme',
    channel: 'ticker',
    predicates: [{ kind: 'pureLow', axis: 'temperature', threshold: 55 }],
    headline:
      'Kälte-Trend: Die Küche arbeitet rein kryo-kalt — Heizkosten fallen, Löffel kleben gelegentlich fest.',
  },
  {
    id: 'ext_pure_acid',
    name: 'Reine Batteriekost',
    kind: 'extreme',
    channel: 'ticker',
    predicates: [{ kind: 'pureLow', axis: 'ph', threshold: 50 }],
    headline:
      'Werkstoff-Hinweis: Edelstahlkellen erreichen im aktuellen Sud eine historische Halbwertszeit.',
  },
  {
    id: 'ext_pure_nature',
    name: 'Unverfälschte Ur-Brühe',
    kind: 'extreme',
    channel: 'ticker',
    predicates: [{ kind: 'pureHigh', axis: 'naturalness', threshold: 65 }],
    headline:
      'Prüf-Notiz: Ausnahmsweise keine verdächtige Zusatzstoffliste — die Presse ist kurzzeitig ratlos.',
  },
];

// =========================================================================
// Compute Bipolar Physics from GameState (Pole-Drivers vs Homogenizers)
// =========================================================================
function computePhysicsState(state: GameState, semanticTags: string[]): SandboxPhysicsState {
  const owned = state.unlockedNodes ?? [];
  const ownedSet = new Set(owned);
  const tagSet = new Set(semanticTags);

  let viscLow = 12;
  let viscHigh = 6;
  let phLow = 5;
  let phHigh = 5;
  // Do NOT inflate both temperature poles merely because the player sells both hot soup & gazpacho
  let tempLow = 4;
  let tempHigh = 6;
  let ecoLow = 4;
  let ecoHigh = 8;
  let natLow = 6;
  let natHigh = Math.max(8, Math.min(28, (state.physics?.naturalness ?? 50) * 0.28));
  let bioLow = Math.max(0, Math.min(18, (state.physics?.shelfLifeDays ?? 3) * 0.16));
  let bioHigh = Math.max(6, Math.min(22, (state.domainSystems?.biology?.maxLocalSighting ?? 0) * 0.22 + 4));

  let homogenizerStrength = 0;
  let exoticRaw = 0;
  let polarRaw = 6;

  // Tokenize cleanly so substrings like "eis" never match "heiss_geeignet", "speisekarte" or "kreislauf"
  const hasWord = (text: string, re: RegExp) => re.test(text);

  for (const id of owned) {
    const n = NODE_MAP[id];
    const idLower = id.toLowerCase();
    const nameLower = (n?.name ?? '').toLowerCase();
    const nodeTags = new Set(n?.tags ?? []);
    const domain = n?.domain;
    const text = `${idLower.replace(/_/g, ' ')} ${nameLower}`;

    // Explicit homogenizers / stabilizers pull bipolar intervals inward
    if (hasWord(text, /\b(stabilisator|homogen|emulgator|neutralis|ausgleich)\b/)) {
      homogenizerStrength += 14;
    }

    // Viscosity poles (thin liquids vs concrete/paste thickeners)
    if (hasWord(text, /\b(fluessig|flüssig|trinkbar|trinksuppe|suppenwasser|espresso|sirup|extrakt|universal\s+fluessig)\b/)) {
      viscLow += 11;
    }
    if (hasWord(text, /\b(verdick|beton|gelatine|bindemittel|paste|mehl|gulasch|eintopf|karton)\b/)) {
      viscHigh += 11;
    }

    // pH poles (explicit acids vs strong bases/lye)
    if (hasWord(text, /\b(saeure|säure|zitron|essig|batterie|limette|chili|scoville)\b/)) {
      phLow += 13;
    }
    if (hasWord(text, /\b(lauge|natron|seife|alkali|basisch)\b/)) {
      phHigh += 14;
    }

    // Temperature poles (true cryo/ice vs true pyro/explosiv/furnace — NEVER match heiss_geeignet/kuehlkette/kochkurs/thermos)
    if (
      hasWord(text, /\b(kryo|packeis|tiefkuehl|tiefkühl|stickstoff|frost|eis|eis[- ])\b/) ||
      idLower === 'inf_kalt_theke'
    ) {
      tempLow += 15;
    }
    if (
      domain === 'pyro' ||
      domain === 'explosiv' ||
      hasWord(text, /\b(pyro|flammen|hochofen|vulkan|plasma|napalm|thermit|explosiv|sprengstoff|brandbeschleuniger)\b/)
    ) {
      tempHigh += 14;
    }

    // Ecology poles (heavy industrial extraction/waste vs explicit circular/compost/eco)
    if (
      domain === 'explosiv' ||
      domain === 'raumfahrt' ||
      hasWord(text, /\b(plastik|raffinerie|erz|stahlwerk|einweg|kohle|rakete|massenproduktion)\b/)
    ) {
      ecoLow += 10;
    }
    if (
      hasWord(text, /\b(kompost|oeko|öko|solar|nachhalt|kreislauf|mehrweg|biologisch|urwald)\b/)
    ) {
      ecoHigh += 9;
    }

    // Naturalness poles (synthetic/chemical/preservatives vs explicit wild/primordial/organic)
    if (
      hasWord(text, /\b(synthet|konservier|e-nummer|künstlich|kuenstlich|blockchain|chemie|pulver|geschmacksverstärker|geschmacksverstaerker)\b/)
    ) {
      natLow += 12;
    }
    if (
      hasWord(text, /\b(ur-?natur|bio[- ]|wildkraeuter|wildkräuter|wild|trüffel|truffel|algen|plankton|honig|wald)\b/) &&
      !hasWord(text, /\bbiohacker\b/)
    ) {
      natHigh += 10;
    }

    // Bio-activity poles (sterile/preserved vs living cultures/microbes/rats)
    if (hasWord(text, /\b(konservier|steril|ultrahoch|bestrahl|vakuum|haltbar|keimfrei)\b/)) {
      bioLow += 14;
    }
    if (
      domain === 'biologie' ||
      hasWord(text, /\b(ratte|ratten|ameise|ameisen|bakter|hefe|probiot|keim|flora|schimmel|ferment)\b/)
    ) {
      bioHigh += 12;
    }

    // Unipolar intensities
    if (
      domain === 'raumfahrt' ||
      domain === 'tiefsee' ||
      nodeTags.has('tiefsee_logistik') ||
      hasWord(text, /\b(orbit|strahl|isotop|tiefsee|blockchain|quanten|alien|meteor)\b/)
    ) {
      exoticRaw += 13;
    }
    if (
      domain === 'guru' ||
      hasWord(text, /\b(chili|scoville|kult|guru|casting|esoterik|schock|espresso|kinder-?kelle)\b/)
    ) {
      polarRaw += 10;
    }
  }

  // Targeted signature-node contributions (strictly non-duplicative)
  if (ownedSet.has('spc_bio_laborratten')) {
    bioHigh += 16;
    natLow += 10;
  }
  if (ownedSet.has('rez_ind_konservierung')) {
    bioLow += 26;
    natLow += 22;
  }
  if (ownedSet.has('inf_log_thermo_silo')) {
    tempHigh += 14;
  }
  if (tagSet.has('brennbar')) {
    tempHigh += 16;
  }
  if (tagSet.has('kaelte')) {
    tempLow += 12;
  }

  // Cap soft per-pole raw totals so ordinary large trees don't pin every axis at 99%
  const capRaw = (v: number) => Math.min(180, v);

  const axes: Record<BipolarAxisId, BipolarAxisState> = {
    viscosity: deriveBipolarAxis('viscosity', capRaw(viscLow), capRaw(viscHigh), homogenizerStrength),
    ph: deriveBipolarAxis('ph', capRaw(phLow), capRaw(phHigh), homogenizerStrength),
    temperature: deriveBipolarAxis('temperature', capRaw(tempLow), capRaw(tempHigh), homogenizerStrength),
    ecology: deriveBipolarAxis('ecology', capRaw(ecoLow), capRaw(ecoHigh), homogenizerStrength),
    naturalness: deriveBipolarAxis('naturalness', capRaw(natLow), capRaw(natHigh), homogenizerStrength),
    bioActivity: deriveBipolarAxis('bioActivity', capRaw(bioLow), capRaw(bioHigh), homogenizerStrength),
  };

  const activeParadoxAxes = (Object.keys(axes) as BipolarAxisId[]).filter(
    (id) => axes[id].paradox >= 35
  );

  // Meta-metric: Physikalische Inkohärenz (sum of significant paradoxes across all 6 axes)
  const rawIncoherence = (Object.keys(axes) as BipolarAxisId[]).reduce((sum, id) => {
    const p = axes[id].paradox;
    return sum + (p >= 20 ? (p - 20) * 0.55 : 0);
  }, 0);
  const incoherence = round2(clamp(rawIncoherence, 0, 100));

  const addiction = round2(clamp(state.physics?.addiction ?? 0, 0, 100));
  const flammabilityBase = clamp(state.physics?.flammability ?? 0, 0, 100);
  // Exothermic pH neutralization feeds thermalEnergy & flammability directly!
  const exothermBoost = axes.ph.paradox >= 30 ? axes.ph.paradox * 0.35 : 0;
  const thermalEnergy = round2(clamp(axes.temperature.high * 0.72 + exothermBoost + flammabilityBase * 0.3, 0, 100));
  const flammability = round2(clamp(flammabilityBase + (tagSet.has('brennbar') ? 18 : 0) + exothermBoost * 0.4, 0, 100));
  const exoticRadiation = round2(softAsymptote(exoticRaw, 75));
  const flavorPolarization = round2(softAsymptote(polarRaw, 80));

  const hazardousness = round2(
    clamp(
      flammability * 0.32 +
        (hasLow(axes.ph, 40) ? 18 : 0) +
        axes.ph.paradox * 0.25 +
        axes.temperature.paradox * 0.25 +
        exoticRadiation * 0.35,
      0,
      100
    )
  );

  return {
    axes,
    incoherence,
    activeParadoxAxes,
    addiction,
    flammability,
    exoticRadiation,
    flavorPolarization,
    thermalEnergy,
    hazardousness,
    homogenizerStrength,
  };
}

// =========================================================================
// Public Helper: Create Initial Sandbox State
// =========================================================================
export function createInitialSandboxEnginesState(state?: GameState): SandboxEnginesState {
  const semanticTags = state ? deriveSemanticTags(state.unlockedNodes) : [];
  const physics = state
    ? computePhysicsState(state, semanticTags)
    : {
        axes: {
          viscosity: deriveBipolarAxis('viscosity', 18, 8),
          ph: deriveBipolarAxis('ph', 8, 8),
          temperature: deriveBipolarAxis('temperature', 6, 48),
          ecology: deriveBipolarAxis('ecology', 6, 14),
          naturalness: deriveBipolarAxis('naturalness', 8, 40),
          bioActivity: deriveBipolarAxis('bioActivity', 4, 12),
        },
        incoherence: 0,
        activeParadoxAxes: [],
        addiction: 0,
        flammability: 0,
        exoticRadiation: 0,
        flavorPolarization: 10,
        thermalEnergy: 28,
        hazardousness: 0,
        homogenizerStrength: 0,
      };

  return {
    physics,
    media: {
      curiosityHype: 12,
      scandalFatigue: 0,
      memeticPenetration: 5,
      conspiracyIndex: 0,
      trust: {
        consumers: 78,
        parents: 80,
        science: 65,
        politics: 60,
        finance: 72,
      },
    },
    institutions: createInitialInstitutions(),
    conflicts: [],
    ecology: {
      regionalSaturationAvg: 0,
      energyThermalBalance: 10,
      hazmatRisk: physics.hazardousness,
      rodentPopulation: 4,
      rodentCarryingCapacity: 12,
      rodentEffectiveSightingRisk: 2,
      insectSwarmHealth: 50,
      insurancePremiumEurPerDay: 0,
      liabilityPressure: 0,
    },
    shadowFinance: {
      dirtyCashFlow: 0,
      launderingUtilization: 0,
      taxGrayZone: 0,
      depreciationTricks: 0,
      brandBubble: 0,
      legalCostsEurPerDay: 0,
    },
    semanticTags,
    activeReactionIds: [],
    oncePerRunFiredIds: [],
    berndCountered: false,
    liveFeedbackChains: [],
  };
}

// =========================================================================
// Daily Coupled Multi-Engine Tick
// =========================================================================
export interface SandboxTickResult {
  sandboxEngines: SandboxEnginesState;
  newTickerNews: NewsItem[];
  newMilestoneStories: StoryModalItem[];
  extraDailyCostEur: number;
}

export function tickSandboxEngines(state: GameState): SandboxTickResult {
  const prev = state.sandboxEngines ?? createInitialSandboxEnginesState(state);
  const fired = new Set<string>(prev.oncePerRunFiredIds ?? []);
  const newTickerNews: NewsItem[] = [];
  const newMilestoneStories: StoryModalItem[] = [];
  const feedbackChains: string[] = [];

  const owned = state.unlockedNodes ?? [];
  const ownedSet = new Set(owned);
  const semanticTags = deriveSemanticTags(owned);
  const tagSet = new Set(semanticTags);
  const totalFacs = Math.max(1, state.placedFacilities?.length ?? 1);

  // 1) Engine A: Bipolar Physics & Inkohärenz
  const physics = computePhysicsState(state, semanticTags);
  if (physics.activeParadoxAxes.length > 0) {
    feedbackChains.push(
      `Paradoxon aktiv (${physics.activeParadoxAxes.join(', ')}) → Physikalische Inkohärenz ${Math.round(physics.incoherence)}`
    );
  }

  // 2) Engine E: Finanz- & Schattenwirtschaft
  const mafia = state.domainSystems?.mafia;
  const dirtyCashFlow = round2(mafia?.dailyDirtyIncomeEur ?? 0);
  const washCap = Math.max(0, mafia?.launderingCapacityPerDay ?? 0);
  const launderingUtilization =
    washCap > 0 ? round2(clamp(dirtyCashFlow / washCap, 0, 1)) : dirtyCashFlow > 0 ? 1 : 0;

  const hasTaxTrick = tagSet.has('finanztrick');
  const taxGrayZone = round2(
    clamp(
      (hasTaxTrick ? 34 : 0) +
        (ownedSet.has('spc_steuer_berater') ? 22 : 0) +
        (ownedSet.has('rez_tech_blockchain_truffel') ? 18 : 0) +
        launderingUtilization * 20,
      0,
      100
    )
  );
  const depreciationTricks = round2(
    clamp(
      (ownedSet.has('spc_steuer_berater') ? 35 : 0) +
        (ownedSet.has('rez_tech_blockchain_truffel') ? 25 : 0) +
        physics.incoherence * 0.25,
      0,
      100
    )
  );
  const hypeBase = prev.media.curiosityHype;
  const brandBubble = round2(
    clamp(
      (tagSet.has('tech') ? 28 : 0) +
        (ownedSet.has('rez_tech_blockchain_truffel') ? 30 : 0) +
        hypeBase * 0.35 -
        prev.media.scandalFatigue * 0.15,
      0,
      100
    )
  );

  // 3) Engine D: Ökosystem, Logistik & Dynamische Populationen
  const ratsEnabled = ownedSet.has('spc_bio_laborratten');
  const fieldStudyActive =
    ratsEnabled && ownedSet.has('spc_uni_kooperation');
  const hygieneMitigation =
    (ownedSet.has('inf_bio_ratten_kanal') ? 22 : 0) +
    (ownedSet.has('inf_bio_ratten_metropole') ? 16 : 0) +
    (fieldStudyActive ? 28 : 0);

  // Carrying capacity driven by heat, bio-activity & scale (instead of raw 571 facility multiplier!)
  const rodentCarryingCapacity = round2(
    clamp(
      (ratsEnabled ? 35 : 8) +
        physics.axes.bioActivity.high * 0.45 +
        physics.axes.temperature.high * 0.2 +
        Math.log10(totalFacs + 1) * 14 -
        hygieneMitigation,
      4,
      100
    )
  );
  const prevPop = prev.ecology.rodentPopulation ?? 4;
  const rodentPopulation = round2(
    clamp(prevPop + (rodentCarryingCapacity - prevPop) * 0.12, 0, 100)
  );
  const rodentEffectiveSightingRisk = round2(
    clamp(fieldStudyActive ? rodentPopulation * 0.22 : rodentPopulation * 0.78, 0, 100)
  );

  const antsEnabled = ownedSet.has('inf_bio_ameisenstrassen');
  const frozenPenalty = (state.domainSystems?.biology?.frozenAntDays ?? 0) > 0 ? 35 : 0;
  const insectSwarmHealth = round2(
    clamp((antsEnabled ? 72 : 45) + physics.axes.ecology.high * 0.2 - frozenPenalty, 0, 100)
  );

  const energyThermalBalance = round2(
    clamp(physics.axes.temperature.high - physics.axes.temperature.low * 0.8 + (ownedSet.has('inf_log_thermo_silo') ? 15 : 0), -100, 100)
  );
  const hazmatRisk = round2(clamp(physics.hazardousness + (tagSet.has('explosiv') ? 15 : 0), 0, 100));
  const regionalSaturationAvg = round2(clamp(state.globalMarketShare * 0.85, 0, 100));

  const liabilityPressure = round2(
    clamp(
      hazmatRisk * 0.45 +
        physics.incoherence * 0.35 +
        physics.addiction * 0.25 +
        (fieldStudyActive ? 5 : rodentEffectiveSightingRisk * 0.2),
      0,
      100
    )
  );
  const insurancePremiumEurPerDay = round2(
    Math.max(0, (liabilityPressure * totalFacs * 1.4))
  );

  if (fieldStudyActive) {
    feedbackChains.push(
      `Laborratten + Uni-Kooperation → Nager-Sichtungsrisiko als Feldstudie umklassifiziert (${Math.round(rodentEffectiveSightingRisk)} %)`
    );
  } else if (ratsEnabled && rodentPopulation >= 35) {
    feedbackChains.push(
      `Dynamische Nager-Population (${Math.round(rodentPopulation)}/${Math.round(rodentCarryingCapacity)}) speist Ordnungsamt-Druck`
    );
  }

  // 4) Engine B: Öffentlichkeit, Medien & Kultur
  const paradoxCount = physics.activeParadoxAxes.length;
  const curiosityHype = round2(
    clamp(
      prev.media.curiosityHype +
        ((paradoxCount * 1.8 + physics.flavorPolarization * 0.08 + (tagSet.has('medien') ? 1.5 : 0)) -
          prev.media.curiosityHype * 0.05),
      0,
      100
    )
  );
  const scandalFatigue = round2(
    clamp(
      prev.media.scandalFatigue +
        (state.domainSystems?.biology?.ratScandalsTriggered ?? 0) * 0.008 +
        (paradoxCount >= 2 ? 0.35 : -0.15),
      0,
      100
    )
  );
  const memeticPenetration = round2(
    clamp(
      prev.media.memeticPenetration +
        (tagSet.has('medien') ? 0.8 : 0) +
        (tagSet.has('esoterik') ? 0.8 : 0) +
        physics.flavorPolarization * 0.03 -
        prev.media.memeticPenetration * 0.03,
      0,
      100
    )
  );
  const conspiracyIndex = round2(
    clamp(
      prev.media.conspiracyIndex +
        physics.exoticRadiation * 0.05 +
        physics.incoherence * 0.06 +
        (tagSet.has('weltraum') ? 0.5 : 0) +
        (ownedSet.has('rez_tech_blockchain_truffel') ? 0.4 : 0) -
        0.15,
      0,
      100
    )
  );

  const kidsEspressoCombo =
    ownedSet.has('inf_fac_kinder_kelle') && ownedSet.has('rez_mafia_espresso');
  const trust: MediaCultureState['trust'] = {
    consumers: round2(
      clamp(
        78 + physics.addiction * 0.12 + curiosityHype * 0.08 - (rodentEffectiveSightingRisk * 0.18 * (1 - scandalFatigue / 140)),
        0,
        100
      )
    ),
    parents: round2(
      clamp(82 - physics.addiction * 0.38 - (kidsEspressoCombo ? 24 : 0) - (tagSet.has('kinder') ? 8 : 0), 0, 100)
    ),
    science: round2(
      clamp(65 + (ownedSet.has('spc_uni_kooperation') ? 16 : 0) - physics.incoherence * 0.45 - physics.axes.naturalness.paradox * 0.25, 0, 100)
    ),
    politics: round2(
      clamp(62 + (tagSet.has('militaer') ? 12 : 0) + (tagSet.has('medien') ? 8 : 0) - taxGrayZone * 0.22, 0, 100)
    ),
    finance: round2(
      clamp(70 + (brandBubble * 0.18) - liabilityPressure * 0.22 - (taxGrayZone > 65 ? 12 : 0), 0, 100)
    ),
  };

  if (kidsEspressoCombo) {
    feedbackChains.push(
      `Kinder-Kelle + Mafia-Espresso → Eltern-Vertrauen auf ${Math.round(trust.parents)} % gefallen`
    );
  }

  const media: MediaCultureState = {
    curiosityHype,
    scandalFatigue,
    memeticPenetration,
    conspiracyIndex,
    trust,
  };

  // 5) Evaluate Signature Synergies, Bipolar Predicates & Counters (strict oncePerRun!)
  const activeReactionIds: string[] = [];
  let berndCountered = Boolean(prev.berndCountered);
  let berndExitId = prev.berndExitId;
  let berndExitDay = prev.berndExitDay;
  let berndHandedOverTo: InstitutionId | undefined = prev.institutions.bernd?.handedOverTo;

  const evalReaction = (def: SandboxReactionDef): boolean => {
    if (def.requiredNodes && !def.requiredNodes.every((n) => ownedSet.has(n))) return false;
    if (def.requiredTags && !def.requiredTags.every((t) => tagSet.has(t))) return false;
    if (def.predicates && !def.predicates.every((p) => evalBipolarPredicate(physics.axes, p))) {
      return false;
    }
    if (def.minScalars) {
      const m = def.minScalars;
      if (m.addiction !== undefined && physics.addiction < m.addiction) return false;
      if (m.flammability !== undefined && physics.flammability < m.flammability) return false;
      if (m.exoticRadiation !== undefined && physics.exoticRadiation < m.exoticRadiation) return false;
      if (m.incoherence !== undefined && physics.incoherence < m.incoherence) return false;
      if (m.rodentPopulation !== undefined && rodentPopulation < m.rodentPopulation) return false;
      if (m.globalMarketShare !== undefined && state.globalMarketShare < m.globalMarketShare) return false;
      if (m.brandBubble !== undefined && brandBubble < m.brandBubble) return false;
      if (m.taxGrayZone !== undefined && taxGrayZone < m.taxGrayZone) return false;
      if (m.conspiracyIndex !== undefined && conspiracyIndex < m.conspiracyIndex) return false;
    }
    return true;
  };

  for (const def of SANDBOX_REACTIONS) {
    const matched = evalReaction(def);
    if (!matched) continue;
    activeReactionIds.push(def.id);

    if (def.countersBernd && !berndCountered) {
      berndCountered = true;
      berndExitId = def.id;
      berndExitDay = state.day;
      berndHandedOverTo = def.handsOverTo;
      if (!fired.has(def.id)) {
        fired.add(def.id);
        newMilestoneStories.push({
          kind: 'milestone',
          id: `exit_${def.id}`,
          day: state.day,
          title: def.berndExitTitle ?? `Dr. Bernd ist ausgekontert: ${def.name}`,
          subtitle: `Staffelübergabe → ${INSTITUTION_DEFS.find((d) => d.id === def.handsOverTo)?.name ?? 'Nächste Instanz'}`,
          body: def.berndExitBody ?? def.headline,
          accentColor: def.accentColor ?? '#34d399',
          dismissLabel: 'Akte schließen',
        });
        newTickerNews.push({
          id: `tkr_${def.id}`,
          day: state.day,
          headline: def.headline,
          category: 'synergy',
        });
      }
      continue;
    }

    if (!fired.has(def.id)) {
      fired.add(def.id);
      if (def.channel === 'dossier' && def.body) {
        newMilestoneStories.push({
          kind: 'synergy',
          id: `rxn_${def.id}`,
          day: state.day,
          title: def.name,
          subtitle: 'System-Reaktion (einmalig)',
          body: def.body,
          accentColor: def.accentColor ?? '#f59e0b',
          dismissLabel: 'Zur Kenntnis genommen',
        });
      }
      newTickerNews.push({
        id: `tkr_${def.id}`,
        day: state.day,
        headline: def.headline,
        category: def.kind === 'paradox' ? 'info' : 'synergy',
      });
    }
  }

  // 6) Engine C: All 10 Institutions + Attention + Jurisdiction Conflicts
  const institutions: Record<InstitutionId, InstitutionState> = { ...prev.institutions };
  const targetAttention: Record<InstitutionId, number> = {
    bernd: berndCountered
      ? 0
      : clamp(rodentEffectiveSightingRisk * 0.65 + physics.axes.bioActivity.high * 0.35 + launderingUtilization * 25, 0, 100),
    finanzamt: clamp(taxGrayZone * 0.68 + brandBubble * 0.32 + launderingUtilization * 24, 0, 100),
    wissenschaft: clamp(
      (fieldStudyActive ? 48 : 0) +
        physics.incoherence * 0.65 +
        physics.axes.naturalness.paradox * 0.35 +
        (ownedSet.has('spc_uni_kooperation') ? 18 : 0),
      0,
      100
    ),
    versicherer: clamp(
      hazmatRisk * 0.62 + physics.axes.temperature.paradox * 0.4 + physics.incoherence * 0.35,
      0,
      100
    ),
    who: clamp(
      (state.globalMarketShare > 12 ? 12 : 0) +
        physics.addiction * 0.55 +
        physics.axes.bioActivity.paradox * 0.45 +
        (fieldStudyActive && physics.addiction >= 75 ? 25 : 0),
      0,
      100
    ),
    geheimdienst: clamp(
      physics.exoticRadiation * 0.72 +
        conspiracyIndex * 0.4 +
        (tagSet.has('militaer') ? 26 : 0) +
        (tagSet.has('weltraum') ? 28 : 0) +
        (physics.incoherence >= 45 ? 18 : 0),
      0,
      100
    ),
    kartellamt: clamp(state.globalMarketShare * 1.15 - (trust.politics - 50) * 0.25, 0, 100),
    umwelt: clamp(
      physics.axes.ecology.low * 0.7 +
        physics.axes.ecology.paradox * 0.45 +
        (hasLow(physics.axes.ph, 45) ? 18 : 0),
      0,
      100
    ),
    eu: clamp(
      (state.globalMarketShare > 20 ? state.globalMarketShare * 0.65 : 0) +
        physics.incoherence * 0.35,
      0,
      100
    ),
    un: clamp(
      (state.globalMarketShare > 40 ? (state.globalMarketShare - 30) * 0.9 : 0) +
        (tagSet.has('militaer') ? 22 : 0) +
        (tagSet.has('weltraum') ? 24 : 0),
      0,
      100
    ),
  };

  for (const def of INSTITUTION_DEFS) {
    const p = prev.institutions[def.id] ?? {
      ...def,
      attention: 0,
      escalationLevel: 0,
      stage: 'dormant' as const,
    };
    const tgt = targetAttention[def.id];
    const nextAttn = round2(clamp(p.attention + (tgt - p.attention) * 0.2, 0, 100));
    let stage: InstitutionState['stage'] = 'dormant';
    if (def.id === 'bernd' && berndCountered) {
      stage = 'countered';
    } else if (nextAttn >= 55) {
      stage = 'active';
    } else if (nextAttn >= 25) {
      stage = 'watching';
    }
    const escalationLevel: 0 | 1 | 2 | 3 =
      stage === 'countered' ? 0 : nextAttn >= 75 ? 3 : nextAttn >= 55 ? 2 : nextAttn >= 25 ? 1 : 0;

    institutions[def.id] = {
      ...p,
      attention: nextAttn,
      escalationLevel,
      stage,
      ...(def.id === 'bernd' && berndCountered
        ? {
            counteredById: berndExitId,
            counteredByLabel: SANDBOX_REACTIONS.find((r) => r.id === berndExitId)?.name,
            counteredDay: berndExitDay,
            handedOverTo: berndHandedOverTo,
          }
        : {}),
      activeConflictWith: [],
    };

    // Once-per-run ticker note when a new non-Bernd core institution wakes up
    const wakeKey = `wake_${def.id}`;
    if (def.id !== 'bernd' && stage === 'active' && !fired.has(wakeKey)) {
      fired.add(wakeKey);
      newTickerNews.push({
        id: `tkr_${wakeKey}`,
        day: state.day,
        headline: `${def.name} eröffnet Akte: Hauptauslöser ist ${def.primaryDriver}.`,
        category: def.isCore ? 'crisis' : 'info',
      });
    }
  }

  // Detect active jurisdiction conflicts between any 2 active institutions (>= 55)
  const conflicts: JurisdictionConflict[] = [];
  const activeIds = INSTITUTION_DEFS.map((d) => d.id).filter(
    (id) => institutions[id].stage === 'active' && institutions[id].attention >= 55
  );
  for (let i = 0; i < activeIds.length; i += 1) {
    for (let j = i + 1; j < activeIds.length; j += 1) {
      const a = activeIds[i];
      const b = activeIds[j];
      if (conflicts.length >= 4) break;
      const cid = `conf_${[a, b].sort().join('_')}`;
      conflicts.push({
        id: cid,
        pair: [a, b],
        topic: `${institutions[a].shortLabel} vs. ${institutions[b].shortLabel}`,
        startedDay: state.day,
        dampingLabel: 'Akten hängen im Kompetenzstreit',
      });
      institutions[a].stage = 'conflict';
      institutions[b].stage = 'conflict';
      institutions[a].activeConflictWith = [...(institutions[a].activeConflictWith ?? []), b];
      institutions[b].activeConflictWith = [...(institutions[b].activeConflictWith ?? []), a];

      if (!fired.has(cid)) {
        fired.add(cid);
        newTickerNews.push({
          id: `tkr_${cid}`,
          day: state.day,
          headline: `Kompetenzstreit: ${institutions[a].shortLabel} und ${institutions[b].shortLabel} streiten per Fax über die Zuständigkeit.`,
          category: 'info',
        });
      }
    }
  }

  if (conflicts.length > 0) {
    feedbackChains.push(
      `Zuständigkeitskonflikt aktiv: ${conflicts.map((c) => c.topic).join(' · ')}`
    );
  }

  // Dynamic legal costs from active core institutions (proportional & fair)
  const activeCoreCount = INSTITUTION_DEFS.filter(
    (d) => d.isCore && d.id !== 'bernd' && (institutions[d.id].stage === 'active' || institutions[d.id].stage === 'conflict')
  ).length;
  const legalCostsEurPerDay = round2(
    activeCoreCount > 0 ? activeCoreCount * Math.max(120, Math.min(2400, totalFacs * 3.5)) : 0
  );

  const ecology: EcologySupplyState = {
    regionalSaturationAvg,
    energyThermalBalance,
    hazmatRisk,
    rodentPopulation,
    rodentCarryingCapacity,
    rodentEffectiveSightingRisk,
    insectSwarmHealth,
    insurancePremiumEurPerDay,
    liabilityPressure,
  };

  const shadowFinance: ShadowFinanceState = {
    dirtyCashFlow,
    launderingUtilization,
    taxGrayZone,
    depreciationTricks,
    brandBubble,
    legalCostsEurPerDay,
  };

  // Covert Geheimdienst intel state (hidden until unlocked via one of 5 asymmetric upgrades)
  const gdAttention = institutions.geheimdienst?.attention ?? 0;
  const intelLevel = deriveIntelLevel(gdAttention);
  const unlockedRevealNode = state.unlockedNodes.find((id) => INTEL_REVEAL_NODE_IDS.has(id));
  const intelRevealed = Boolean(prev?.intel?.intelRevealed || unlockedRevealNode);
  const intelRevealedByNodeId = prev?.intel?.intelRevealedByNodeId ?? unlockedRevealNode;
  const intelFirstActiveDay =
    prev?.intel?.intelFirstActiveDay ?? (intelLevel >= 1 ? state.day : undefined);
  const triggeredIntelAnomalies = [...(prev?.intel?.triggeredIntelAnomalies ?? [])];

  if (intelLevel >= 1) {
    const nextAnomaly = INTEL_ANOMALIES.find(
      (a) => a.stage <= intelLevel && !triggeredIntelAnomalies.includes(a.id)
    );
    if (nextAnomaly) {
      triggeredIntelAnomalies.push(nextAnomaly.id);
      const lastNodeId =
        state.unlockedNodes.length > 0
          ? state.unlockedNodes[state.unlockedNodes.length - 1]
          : undefined;
      const triggerLabel =
        (lastNodeId ? NODE_MAP[lastNodeId]?.name : undefined) ?? 'den Produktionsdaten';
      const segs = nextAnomaly.segments(state.companyName, state.day, triggerLabel);
      const hasRedactions = segs.some((s) => Boolean(s.redacted));
      const deskKey = nextAnomaly.desk.toLowerCase() as 'lokales' | 'amtliches' | 'wirtschaft';
      const bylineMap = {
        lokales: 'Aus der Lokalredaktion',
        wirtschaft: 'Wirtschaftsredaktion',
        amtliches: 'Amtliche Chronik',
      } as const;
      newTickerNews.push({
        id: nextAnomaly.id,
        day: state.day,
        category: deskKey === 'amtliches' ? 'warning' : 'info',
        desk: deskKey,
        byline: bylineMap[deskKey],
        headline: nextAnomaly.headline(state.companyName),
        lead:
          deskKey === 'amtliches'
            ? 'In den Unterlagen tauchten ungewöhnliche Vermerke auf.'
            : 'Am Rand des Tagesgeschäfts sorgte ein kleines Detail für Stirnrunzeln.',
        redactedBodySegments: segs,
        hasRedactions,
      });
    }
  }

  const intel: IntelState = {
    intelLevel,
    intelRevealed,
    ...(intelRevealedByNodeId ? { intelRevealedByNodeId } : {}),
    ...(intelFirstActiveDay !== undefined ? { intelFirstActiveDay } : {}),
    triggeredIntelAnomalies,
  };

  return {
    sandboxEngines: {
      physics,
      media,
      institutions,
      conflicts,
      ecology,
      shadowFinance,
      semanticTags,
      activeReactionIds,
      oncePerRunFiredIds: Array.from(fired),
      berndCountered,
      berndExitId,
      berndExitDay,
      intel,
      liveFeedbackChains: feedbackChains.slice(0, 6),
    },
    newTickerNews,
    newMilestoneStories,
    extraDailyCostEur: round2(insurancePremiumEurPerDay + legalCostsEurPerDay),
  };
}
