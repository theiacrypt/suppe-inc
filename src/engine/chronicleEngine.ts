import { ALL_NODES, SYNERGY_MAP } from '../data';
import { getDisplaySoupName } from './comboLabEngine';
import { buildChronicleIntelPayoff } from './intelEngine';
import { SANDBOX_REACTIONS } from './sandboxEngine';
import type {
  GameState,
  RunArchetypeId,
  RunFunStat,
  RunHighlight,
  RunSummaryState,
  SuppenauraBreakdown,
} from '../types/game';
import type { InstitutionId } from '../types/sandbox';

export const SUPPENAURA_MAX = 10000;
export const SUPPENAURA_CURVE_K = 4.5;

const SPECIAL_DOMAIN_TOTAL = 12;
const SIGNATURE_AND_PARADOX_CAP = 8;

const AURA_TITLES: Array<{ minAura: number; title: string }> = [
  { minAura: 10000, title: 'Kosmische Brühen-Singularität' },
  { minAura: 8200, title: 'Welt-Eintopf-Architekt' },
  { minAura: 6000, title: 'Ministerieller Ausnahmezustand' },
  { minAura: 3800, title: 'Unkontrollierbares Suppen-Phänomen' },
  { minAura: 2400, title: 'Doktorand der dunklen Brühe' },
  { minAura: 1400, title: 'Systemrelevanter Brühen-Akteur' },
  { minAura: 750, title: 'Bürokratisch geduldete Größe' },
  { minAura: 400, title: 'Mittelstands-Siedler' },
  { minAura: 180, title: 'Regionaler Kessel-Meister' },
  { minAura: 50, title: 'Nachbarschafts-Abschmecker' },
  { minAura: 1, title: 'Lokaler Löffel-Lehrling' },
  { minAura: 0, title: 'Ungekochter Grundgedanke' },
];

export const ARCHETYPE_LABELS: Record<RunArchetypeId, string> = {
  early_exit: 'Ambitionierter Kurzbesuch',
  honest_craft: 'Ehrbares Suppen-Handwerk',
  academic_excess: 'Akademischer Exzess',
  concrete_industry: 'Beton- & Industrie-Koloss',
  shadow_empire: 'Schatten-Imperium',
  holy_cult: 'Heilige Suppen-Sekte',
  pyro_hazmat: 'Gefahrgut- & Pyro-Konzern',
  orbital_military: 'Orbitale Brühen-Macht',
  media_hype: 'Medien- & Hype-Phänomen',
  greenwashing: 'Greenwashing-Maschine',
  cryo_deepsea: 'Tiefsee- & Kryo-Syndikat',
  reality_fracture: 'Totaler Realitätsbruch',
};

const CORE_INSTITUTION_IDS: InstitutionId[] = [
  'bernd',
  'finanzamt',
  'wissenschaft',
  'versicherer',
  'who',
  'geheimdienst',
];

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function pickVariant<T>(items: T[], seed: number, offset = 0): T {
  if (items.length === 0) {
    throw new Error('pickVariant called with empty array');
  }
  const idx = Math.abs(seed + offset * 2654435761) % items.length;
  return items[idx];
}

/** Pure exponential mapping R ∈ [0,1] -> integer [0, 10000] with k = 4.5 */
export function mapProgressIndexToAura(progressIndex: number, k = SUPPENAURA_CURVE_K): number {
  const r = clamp01(progressIndex);
  if (r <= 0) return 0;
  if (r >= 1) return SUPPENAURA_MAX;
  const raw = SUPPENAURA_MAX * ((Math.exp(k * r) - 1) / (Math.exp(k) - 1));
  return Math.max(0, Math.min(SUPPENAURA_MAX, Math.round(raw)));
}

/** Edge-safe upgrade percentage: 0 only at 0, 100 only at total, else 1..99 */
export function computeUpgradePercent(unlockedCount: number, totalCount: number): number {
  const total = Math.max(1, Math.floor(totalCount));
  const owned = Math.max(0, Math.floor(unlockedCount));
  if (owned <= 0) return 0;
  if (owned >= total) return 100;
  const rounded = Math.round((owned / total) * 100);
  return Math.max(1, Math.min(99, rounded));
}

export function getAuraTitle(aura: number): string {
  const score = Math.max(0, Math.min(SUPPENAURA_MAX, Math.round(aura)));
  for (const tier of AURA_TITLES) {
    if (score >= tier.minAura) return tier.title;
  }
  return AURA_TITLES[AURA_TITLES.length - 1].title;
}

/** Computes the live Suppenaura breakdown from gameplay achievements only (no AFK time / cash). */
export function computeSuppenaura(state: GameState): SuppenauraBreakdown {
  const totalNodes = Math.max(1, ALL_NODES.length);
  const ownedNodes = new Set(state.unlockedNodes ?? []).size;
  const upgradeRatio = clamp01(ownedNodes / totalNodes);
  const upgradePercent = computeUpgradePercent(ownedNodes, totalNodes);

  const marketRatio = clamp01((state.globalMarketShare ?? 0) / 100);

  // Unique signature reactions + active bipolar paradox axes (soft-capped so 1.0 is reachable)
  const engines = state.sandboxEngines;
  const activeReactionSet = new Set(engines?.activeReactionIds ?? []);
  const sigCount = SANDBOX_REACTIONS.filter(
    (r) =>
      (r.kind === 'signature_synergy' || r.kind === 'paradox' || r.kind === 'counter') &&
      activeReactionSet.has(r.id)
  ).length;
  const paradoxAxesCount = engines?.physics?.activeParadoxAxes?.length ?? 0;
  const combinedHighlights = sigCount + paradoxAxesCount;
  const synergyParadoxRatio = clamp01(combinedHighlights / SIGNATURE_AND_PARADOX_CAP);

  // Institutions countered + escalation depth across core agencies + conflicts
  let institutionScore = 0;
  let institutionMax = 1;
  if (engines) {
    const berndBonus = engines.berndCountered ? 3 : 0;
    const counteredCount = Object.values(engines.institutions).filter(
      (i) => i.stage === 'countered'
    ).length;
    const coreEscalationSum = CORE_INSTITUTION_IDS.reduce((sum, id) => {
      const inst = engines.institutions[id];
      return sum + (inst ? inst.escalationLevel : 0);
    }, 0);
    const conflictBonus = Math.min(2, engines.conflicts.length);
    institutionScore = berndBonus + Math.min(2, counteredCount) + coreEscalationSum + conflictBonus;
    // Bernd (3) + countered bonus (2) + 5 other core agencies at lvl 3 (15) + conflicts (2) -> cap ~16 for reachable max
    institutionMax = 16;
  } else if ((state.authoritiesLevel ?? 0) > 0) {
    institutionScore = (state.authoritiesLevel / 100) * 8;
    institutionMax = 16;
  }
  const institutionsRatio = clamp01(institutionScore / institutionMax);

  const uniqueSecrets = new Set(state.discoveredSecrets ?? []).size;
  const specialDomainsRatio = clamp01(uniqueSecrets / SPECIAL_DOMAIN_TOTAL);

  const progressIndex = clamp01(
    0.35 * upgradeRatio +
      0.25 * marketRatio +
      0.2 * synergyParadoxRatio +
      0.15 * institutionsRatio +
      0.05 * specialDomainsRatio
  );

  const suppenaura = mapProgressIndexToAura(progressIndex);

  return {
    progressIndex,
    suppenaura,
    auraTitle: getAuraTitle(suppenaura),
    upgradePercent,
    components: {
      upgrades: upgradeRatio,
      marketShare: marketRatio,
      synergiesAndParadoxes: synergyParadoxRatio,
      institutions: institutionsRatio,
      specialDomains: specialDomainsRatio,
    },
  };
}

// =========================================================================
// German Grammar Helpers
// =========================================================================
function cleanCompanyName(state: GameState): string {
  const name = (state.companyName || 'Suppe Inc.').trim();
  return name.length > 0 ? name : 'Suppe Inc.';
}

/** Avoids clunky „Suppe Inc.s“ or „Kessel-Maxs“ genitives */
export function formatCompanyGenitive(companyName: string): string {
  const trimmed = companyName.trim();
  if (/[sßxz.]$/.test(trimmed) || /\b(Inc\.|AG|GmbH|Co\.|KG)$/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed}s`;
}

function getCompanyClauseStart(companyName: string): string {
  if (/^(die|der|das)\s+/i.test(companyName)) {
    return companyName;
  }
  return companyName;
}

function formatNumberDe(value: number): string {
  return Math.round(value).toLocaleString('de-DE');
}

function getInstitutionDative(id: InstitutionId): string {
  switch (id) {
    case 'wissenschaft':
      return 'dem Wissenschaftsministerium und dem Ethikrat';
    case 'finanzamt':
      return 'der Steuerfahndung und dem Finanzamt';
    case 'versicherer':
      return 'einem sichtlich nervösen Konsortium der Haftpflichtversicherer';
    case 'who':
      return 'der Weltgesundheitsorganisation';
    case 'geheimdienst':
      return 'zwei nicht näher bezeichneten Geheimdiensten';
    case 'kartellamt':
      return 'dem Kartellamt';
    case 'umwelt':
      return 'den Umweltbehörden';
    case 'eu':
      return 'einem Brüsseler Normierungsausschuss';
    case 'un':
      return 'den Vereinten Nationen';
    case 'bernd':
    default:
      return 'dem lokalen Ordnungsamt';
  }
}

function getInstitutionNominative(id: InstitutionId): string {
  switch (id) {
    case 'wissenschaft':
      return 'das Wissenschaftsministerium';
    case 'finanzamt':
      return 'das Finanzamt';
    case 'versicherer':
      return 'das Konsortium der Haftpflichtversicherer';
    case 'who':
      return 'die WHO';
    case 'geheimdienst':
      return 'der Geheimdienst';
    case 'kartellamt':
      return 'das Kartellamt';
    case 'umwelt':
      return 'die Umweltbehörde';
    case 'eu':
      return 'die EU-Normierungskommission';
    case 'un':
      return 'die UN-Sonderkommission';
    case 'bernd':
    default:
      return 'das Ordnungsamt';
  }
}

// =========================================================================
// Archetype Detection (12 distinct narrative archetypes)
// =========================================================================
export function detectRunArchetype(state: GameState): RunArchetypeId {
  const owned = new Set(state.unlockedNodes ?? []);
  const secrets = new Set(state.discoveredSecrets ?? []);
  const engines = state.sandboxEngines;
  const axes = engines?.physics?.axes;
  const activeReactions = new Set(engines?.activeReactionIds ?? []);
  const incoherence = engines?.physics?.incoherence ?? 0;
  const activeParadoxes = engines?.physics?.activeParadoxAxes?.length ?? 0;
  const dom = state.stats?.dominantDomain;

  // Early exit / tiny run
  if (state.day <= 20 || (owned.size <= 5 && (state.globalMarketShare ?? 0) < 1.5)) {
    return 'early_exit';
  }

  // Reality fracture takes precedence at massive multi-paradox absurdity
  if (incoherence >= 65 || activeParadoxes >= 3) {
    return 'reality_fracture';
  }

  // Strong specific signature/counter/domain archetypes first
  if (
    activeReactions.has('syn_sig_feldstudie') ||
    owned.has('spc_bio_laborratten') ||
    dom === 'biologie'
  ) {
    return 'academic_excess';
  }
  if ((axes?.ecology?.paradox ?? 0) >= 38 || activeReactions.has('par_greenwashing')) {
    return 'greenwashing';
  }
  if (
    (engines?.shadowFinance?.taxGrayZone ?? 0) >= 45 ||
    activeReactions.has('syn_sig_null_g_steuerflucht') ||
    activeReactions.has('syn_sig_blockchain_abschreibung') ||
    dom === 'mafia'
  ) {
    return 'shadow_empire';
  }
  if (
    activeReactions.has('syn_sig_taktische_achtsamkeit') ||
    activeReactions.has('cnt_bernd_kult_status') ||
    (dom === 'guru' && (engines?.physics?.addiction ?? 0) >= 35) ||
    (secrets.has('guru') && (engines?.physics?.addiction ?? 0) >= 55)
  ) {
    return 'holy_cult';
  }
  if (
    dom === 'raumfahrt' ||
    dom === 'militaer' ||
    activeReactions.has('cnt_bernd_militaer_staatsinteresse') ||
    (secrets.has('raumfahrt') && secrets.has('militaer'))
  ) {
    return 'orbital_military';
  }
  if (
    dom === 'pyro' ||
    dom === 'explosiv' ||
    (engines?.physics?.flammability ?? 0) >= 45 ||
    activeReactions.has('syn_sig_pyro_kessel_kino') ||
    activeReactions.has('syn_sig_brennbarer_speicher')
  ) {
    return 'pyro_hazmat';
  }
  if (
    dom === 'tiefsee' ||
    activeReactions.has('par_leidenfrost_menue') ||
    activeReactions.has('ext_pure_cryo')
  ) {
    return 'cryo_deepsea';
  }
  if (
    dom === 'medien' ||
    (engines?.media?.curiosityHype ?? 0) >= 65 ||
    (engines?.shadowFinance?.brandBubble ?? 0) >= 55
  ) {
    return 'media_hype';
  }
  if (
    dom === 'industrie' ||
    activeReactions.has('par_beton_fluessig') ||
    (axes?.viscosity?.high ?? 0) >= 55
  ) {
    return 'concrete_industry';
  }

  return 'honest_craft';
}

// =========================================================================
// Beat 2 Topic Candidates (with explicit motif key for deduplication!)
// =========================================================================
interface AnecdoteCandidate {
  motif: string;
  weight: number;
  text: string;
}

function collectAnecdoteCandidates(state: GameState, company: string): AnecdoteCandidate[] {
  const engines = state.sandboxEngines;
  const reactions = new Set(engines?.activeReactionIds ?? []);
  const axes = engines?.physics?.axes;
  const list: AnecdoteCandidate[] = [];

  if (reactions.has('syn_sig_feldstudie')) {
    list.push({
      motif: 'ratten',
      weight: 100,
      text: `Spätestens als ${company} sämtliche Küchennager per Hochschulvertrag als Drittmittel-Probanden immatrikulierte, verlor selbst die lokale Aufsicht jedes juristische Druckmittel.`,
    });
  } else if (reactions.has('syn_sig_top_suppenratte')) {
    list.push({
      motif: 'ratten',
      weight: 92,
      text: `Unvergessen bleibt jene Fernsehstaffel, in der ${company} die eigenen Nager in einer offenen Showküche um die Goldene Kelle antreten ließ und Hygienekritiker kurzerhand als Spielverderber abstempelte.`,
    });
  }

  if (reactions.has('syn_sig_wach_auf_trank')) {
    list.push({
      motif: 'espresso',
      weight: 90,
      text: `Rückblickend markierte jener Nachmittag die Wende, an dem sizilianischer Espresso in der Familienkelle landete und ganze Grundschulklassen anschließend freiwillig den Haushaltsplan sortierten.`,
    });
  }

  if (reactions.has('syn_sig_null_g_steuerflucht')) {
    list.push({
      motif: 'steuer_orbit',
      weight: 94,
      text: `Besondere Bewunderung unter Finanzjuristen erntete die Entscheidung, unverbuchte Tageseinnahmen fortan zur „Schwerelosigkeitsprüfung im niedrigen Erdorbit“ zwischenzuparken.`,
    });
  } else if (reactions.has('syn_sig_blockchain_abschreibung')) {
    list.push({
      motif: 'steuer_krypto',
      weight: 86,
      text: `Spätestens als virtuelle Trüffel über drei Zeitzonen hinweg doppelt abgeschrieben wurden, gaben selbst routinierte Betriebsprüfer das Nachrechnen auf und bestellten stattdessen ein Mittagsmenü.`,
    });
  }

  if (reactions.has('syn_sig_taktische_achtsamkeit')) {
    list.push({
      motif: 'kult_militaer',
      weight: 91,
      text: `Ein nachhaltiges Bild hinterließ der Augenblick, in dem Rekruten im Gleichschritt über dampfender Linsensuppe atmeten — zur gleichen Zeit halbierte sich die Fluktuation, und niemand wagte mehr nachzufragen.`,
    });
  }

  if (reactions.has('syn_sig_pyro_kessel_kino')) {
    list.push({
      motif: 'pyro',
      weight: 89,
      text: `Unvergessen bleibt die Premiere des pyrotechnischen Erlebnisessens, bei dem die erste Kinoreihe mit Schutzbrille und unterschriebener Verzichtserklärung serviert bekam.`,
    });
  } else if (reactions.has('syn_sig_brennbarer_speicher')) {
    list.push({
      motif: 'pyro',
      weight: 84,
      text: `Spätestens seit die Thermo-Silos im Kataster gleichzeitig als Kantine und als Kraftstoffdepot geführt wurden, verhandelte man mit dem Brandschutz nicht mehr über Auflagen, sondern nur noch über Sicherheitsabstände.`,
    });
  }

  if (reactions.has('par_beton_fluessig') || (axes?.viscosity?.paradox ?? 0) >= 40) {
    list.push({
      motif: 'physik_beton',
      weight: 88,
      text: `Aus technischer Sicht triumphierte eine Charge, die im Stillstand lautlos durch Stahlfugen sickerte, beim Pumpen jedoch innerhalb von Sekunden zu begehbarem Estrich erstarrte.`,
    });
  }

  if (reactions.has('par_leidenfrost_menue') || (axes?.temperature?.paradox ?? 0) >= 42) {
    list.push({
      motif: 'physik_temp',
      weight: 87,
      text: `In den Kantinen sorgte vor allem das Dual-Phase-Menü für Ehrfurcht: außen blubbernd heiß, im Kern tiefgefroren, und von der Haftpflichtversicherung kommentarlos in eine eigene Risikoklasse verschoben.`,
    });
  }

  if (reactions.has('par_labor_natur') || (axes?.naturalness?.paradox ?? 0) >= 45) {
    list.push({
      motif: 'physik_natur',
      weight: 85,
      text: `Ein unabhängiges Prüflabor bestätigte schließlich schwarz auf weiß, dass die Hausmarke gleichzeitig vollkommen naturbelassen und maximal synthetisch sei — das Marketing sprach trocken von „post-biologischer Tradition“.`,
    });
  }

  if (reactions.has('par_greenwashing') || (axes?.ecology?.paradox ?? 0) >= 38) {
    list.push({
      motif: 'oeko',
      weight: 83,
      text: `Der letzte Nachhaltigkeitsbericht erreichte literarisches Niveau: Auf Seite zwölf räumte ${company} den industriellen Raubbau offen ein, auf Seite dreizehn wurde er durch einen sehr beruhigenden Kreislauf-Pfeil wieder behoben.`,
    });
  }

  if (reactions.has('par_ph_neutralisation') || (axes?.ph?.paradox ?? 0) >= 35) {
    list.push({
      motif: 'physik_ph',
      weight: 81,
      text: `Selbst die Hauschemiker zeigten sich überrascht, als sich zwei hauseigene Saucen im Sammelbecken spontan in warmen Salzdampf auflösten und anschließend als „Saison-Special“ auf der Karte landeten.`,
    });
  }

  if (reactions.has('par_extremophile_flora') || (axes?.bioActivity?.paradox ?? 0) >= 40) {
    list.push({
      motif: 'physik_bio',
      weight: 80,
      text: `Bemerkenswert war zuletzt eine Kultur, die nachweislich die eigenen Konservierungsstoffe verstoffwechselte und damit jedes Mindesthaltbarkeitsdatum in eine reine Empfehlung verwandelte.`,
    });
  }

  if ((state.activeSynergies?.length ?? 0) > 0) {
    const firstSyn = state.activeSynergies
      .map((id) => SYNERGY_MAP[id])
      .filter(Boolean)
      .sort(
        (a, b) =>
          (b.requiredNodes.length + b.domains.length + (b.kind === 'friction' ? 2 : 0)) -
          (a.requiredNodes.length + a.domains.length + (a.kind === 'friction' ? 2 : 0))
      )[0];
    if (firstSyn) {
      list.push({
        motif: 'synergie_klassisch',
        weight: 60,
        text: `Rückblickend war es vor allem die Kombination rund um „${firstSyn.name}“, die aus einer ordentlichen Idee einen nicht mehr ganz erklärbaren Kassenschlager machte.`,
      });
    }
  }

  return list.sort((a, b) => b.weight - a.weight);
}

// =========================================================================
// Beat 3 Institutional Aftermath (explicitly skips Beat 2's motif!)
// =========================================================================
interface AftermathCandidate {
  motif: string;
  weight: number;
  text: string;
}

function buildAftermathSentence(
  state: GameState,
  usedMotifs: Set<string>,
  seed: number
): { text: string; motif: string } {
  const engines = state.sandboxEngines;
  const berndCountered = Boolean(engines?.berndCountered);
  const berndExitId = engines?.berndExitId;
  const handedOverTo: InstitutionId = engines?.institutions?.bernd?.handedOverTo ?? 'wissenschaft';
  const candidates: AftermathCandidate[] = [];

  if (berndCountered) {
    if (berndExitId === 'syn_sig_feldstudie' && !usedMotifs.has('ratten')) {
      candidates.push({
        motif: 'bernd_uni',
        weight: 95,
        text: `Dr. Bedenklich räumte daraufhin wortlos seinen Schreibtisch, ließ sich ins Bundesamt für Teelöffel-Harmonisierung versetzen und überließ die Akten ${getInstitutionDative(handedOverTo)}.`,
      });
    } else if (berndExitId === 'syn_sig_feldstudie' && usedMotifs.has('ratten')) {
      candidates.push({
        motif: 'bernd_akten',
        weight: 94,
        text: `Dr. Bedenklich räumte daraufhin wortlos seinen Schreibtisch und überließ die Akten ${getInstitutionDative(handedOverTo)}.`,
      });
    } else if (berndExitId === 'cnt_bernd_kunst_schlupfloch') {
      candidates.push({
        motif: 'bernd_kunst',
        weight: 93,
        text: `Da essbare Skulpturen nicht versiegelt werden dürfen, reichte Dr. Bernd seinen Ordner schließlich grußlos an ${getInstitutionDative(handedOverTo).replace(/^dem /, 'das ').replace(/^der /, 'die ')} weiter.`,
      });
    } else if (berndExitId === 'cnt_bernd_kult_status') {
      candidates.push({
        motif: 'bernd_kult',
        weight: 92,
        text: `Angesichts kerzentragender Stammgäste verzichtete das Ordnungsamt auf weitere Hausbesuche; die laufenden Policen liegen seither bei ${getInstitutionDative(handedOverTo)}.`,
      });
    } else if (berndExitId === 'cnt_bernd_militaer_staatsinteresse') {
      candidates.push({
        motif: 'bernd_geheim',
        weight: 92,
        text: `Weil Dr. Bernd an der Küchentür die Sicherheitsfreigabe fehlte, verneigte er sich korrekt vor dem Wachposten und trat die gesamte Vorgangsmappe an ${getInstitutionDative(handedOverTo)} ab.`,
      });
    } else {
      candidates.push({
        motif: 'bernd_exit',
        weight: 90,
        text: `Dr. Bernd zog sich ordentlich aus dem aktiven Dienst zurück; um den Aktenberg kümmert sich nun ${getInstitutionNominative(handedOverTo)}.`,
      });
    }
  }

  // Fallback or secondary agency if Bernd wasn't countered or motif clashed
  if (engines) {
    const busiest = Object.values(engines.institutions)
      .filter((i) => i.id !== 'bernd' && i.attention >= 20)
      .sort((a, b) => b.attention - a.attention)[0];
    if (busiest) {
      candidates.push({
        motif: `inst_${busiest.id}`,
        weight: berndCountered ? 40 : 80,
        text: berndCountered
          ? `Im Hintergrund sammelt bereits ${getInstitutionNominative(busiest.id)} neue Rückfragen für die nächste Legislaturperiode.`
          : `Dr. Bedenklich hat bis zuletzt nicht aufgegeben, musste sich den wachsenden Aktenberg aber längst mit ${getInstitutionDative(busiest.id)} teilen.`,
      });
    }
  }

  if (candidates.length === 0) {
    if ((state.authoritiesLevel ?? 0) >= 60) {
      candidates.push({
        motif: 'behoerde_hart',
        weight: 50,
        text: 'Die örtliche Aufsicht schließt den Vorgang nun mit drei Stempeln, zwei Fußnoten und spürbarer Erleichterung.',
      });
    } else {
      const options = [
        'Dr. Bedenklich hat den Aktendeckel mit ruhiger Hand geschlossen und notierte lediglich: „Bemerkenswert ordentlich, trotzdem behalten wir ein Auge darauf.“',
        'Das Ordnungsamt bedankt sich für die im Wesentlichen reibungslose Kooperation und archiviert die Mappe unter „Lokalgeschichte, warm“.',
      ];
      candidates.push({
        motif: 'behoerde_ruhig',
        weight: 50,
        text: pickVariant(options, seed, 3),
      });
    }
  }

  const valid = candidates.filter((c) => !usedMotifs.has(c.motif));
  const picked = (valid.length > 0 ? valid : candidates).sort((a, b) => b.weight - a.weight)[0];
  return { text: picked.text, motif: picked.motif };
}

// =========================================================================
// Full 4-Beat Chronicle Text Generator
// =========================================================================
export function generateChronicleText(
  state: GameState,
  archetype: RunArchetypeId,
  aura: number,
  seed: number,
  endedKind: RunSummaryState['endedKind'] = 'manual'
): string {
  const company = cleanCompanyName(state);
  const companyGen = formatCompanyGenitive(company);
  const soupName = getDisplaySoupName(state.comboLab);
  const day = Math.max(1, Math.round(state.day));
  const shareText = (state.globalMarketShare ?? 0).toFixed(1).replace('.', ',');
  const facilitiesCount = state.placedFacilities?.length ?? 0;

  // Special case: crisp, dry short obituary for early exits
  if (archetype === 'early_exit') {
    const earlyOpenings = [
      `${getCompanyClauseStart(company)} schloss die Kessel bereits nach ${day} ${day === 1 ? 'Tag' : 'Tagen'} — bevor die Nachbarschaft sich den Namen vollständig merken konnte.`,
      `Nach genau ${day} ${day === 1 ? 'Tag' : 'Tagen'} zog ${company} einen ruhigen Schlussstrich unter ein sehr überschaubares Kapitel der Gastronomiegeschichte.`,
      `Es blieb bei einem kurzen Gastspiel: ${company} dampfte ${day} ${day === 1 ? 'Tag' : 'Tage'} lang ${
        facilitiesCount === 0
          ? 'noch ohne eigene Filiale'
          : facilitiesCount === 1
          ? 'mit einem einzigen Standort'
          : `mit ${facilitiesCount} Standorten`
      } und räumte dann erstaunlich aufgeräumt wieder zusammen.`,
    ];
    const earlyMiddle =
      state.unlockedNodes.length === 0
        ? 'Die Rezeptur blieb beim ehrlichen Grundzustand; weder Behörden noch Presse fühlten sich bemüßigt, einen zweiten Ordner anzulegen.'
        : 'Für größere Skandale fehlte schlicht die Laufzeit, und die Kasse roch noch angenehm nach frischer Petersilie.';
    const earlyPunch =
      aura === 0
        ? 'Immerhin: Die Töpfe sind sauber gespült.'
        : 'Immerhin: Alle Rechnungen wurden pünktlich beglichen, und der Herd ist garantiert aus.';
    return `${pickVariant(earlyOpenings, seed, 1)} ${earlyMiddle} ${earlyPunch}`;
  }

  // Beat 1: Auftakt (archetype-driven, embeds company, day & market share organically)
  const shareClause =
    state.globalMarketShare >= 50
      ? `als weltweiter Ausnahmezustand mit ${shareText} Prozent Weltmarktanteil`
      : state.globalMarketShare >= 15
      ? `als ernstzunehmender Konzern mit ${shareText} Prozent Weltmarktanteil`
      : state.globalMarketShare >= 2
      ? `mit immerhin ${shareText} Prozent Anteil an den globalen Suppentellern`
      : `als eigenwilliges Nischenphänomen, das in mehreren Stadtvierteln Spuren hinterließ`;

  const beat1ByArchetype: Record<RunArchetypeId, string[]> = {
    early_exit: [],
    honest_craft: [
      `Was in aller Unschuld mit einer ehrlichen ${soupName} begann, wuchs über ${day} Tage hinweg ${shareClause} — weitgehend ohne das Eingreifen höherer Physik.`,
      `Über ${day} Tage bewies ${company}, dass man mit ordentlicher ${soupName} und ruhiger Hand ${shareClause} enden kann.`,
    ],
    academic_excess: [
      `Was in aller Unschuld als handfeste Küche begann, verwandelte sich bei ${company} innerhalb von ${day} Tagen in ein akademisches Großprojekt ${shareClause}.`,
      `Nach ${day} Tagen war kaum noch zu klären, ob ${company} ein Restaurant oder einen schlecht beaufsichtigten Lehrstuhl betrieb — fest stand nur das Ergebnis ${shareClause}.`,
    ],
    concrete_industry: [
      `Was als bescheidener Kessel begann, goss ${company} binnen ${day} Tagen in industriellen Stahl ${shareClause}.`,
      `Nach ${day} Tagen Produktionslaufzeit hatte ${company} das Suppenkochen erfolgreich in die Schwerindustrie überführt — und schloss die Bücher ${shareClause}.`,
    ],
    shadow_empire: [
      `Offiziell führte ${company} über ${day} Tage hinweg eine bodenständige Gastronomiekette; inoffiziell bilanzierte man ${shareClause} in einem auffällig gut geschützten Hinterzimmer.`,
      `Nach ${day} Tagen endete die Karriere von ${companyGen} doppelter Buchführung ${shareClause}.`,
    ],
    holy_cult: [
      `Aus einem gewöhnlichen Mittagsangebot formte ${company} in ${day} Tagen eine ausgesprochen anhängliche Bewegung ${shareClause}.`,
      `Was mit einem warmen Becher begann, wurde nach ${day} Tagen als Frage des Glaubens verhandelt — ${company} verabschiedete sich ${shareClause}.`,
    ],
    pyro_hazmat: [
      `Über ${day} Tage kochte ${company} konsequent jenseits jeder DIN-Norm und schloss schließlich ${shareClause} ab.`,
      `Nach ${day} Tagen mit überdurchschnittlich hohem Feuerlöscher-Verbrauch ging die Geschichte von ${company} ${shareClause} zu Ende.`,
    ],
    orbital_military: [
      `Was auf Straßenniveau begann, beförderte ${company} in ${day} Tagen bis in staatlich abgeschirmte Sperrzonen ${shareClause}.`,
      `Nach ${day} Tagen ließ sich die Suppenversorgung kaum noch von strategischer Infrastruktur unterscheiden — ${company} bilanzierte ${shareClause}.`,
    ],
    media_hype: [
      `${company} verstand es über ${day} Tage meisterhaft, jeden kleineren Kochfehler in eine Schlagzeile zu verwandeln, und beendete den Lauf ${shareClause}.`,
      `Nach ${day} Tagen Dauerpräsenz zwischen Feuilleton und Boulevard schloss ${company} die Redaktion ${shareClause}.`,
    ],
    greenwashing: [
      `Mit beachtlichem Papierverbrauch auf Recycling-Karton brachte es ${company} in ${day} Tagen ${shareClause}.`,
      `Nach ${day} Tagen makellos illustrierter Nachhaltigkeitsberichte verabschiedete sich ${company} ${shareClause}.`,
    ],
    cryo_deepsea: [
      `Zwischen Tiefsee-Kühlung und arktischen Lieferwegen etablierte ${company} binnen ${day} Tagen eine beeindruckend unterkühlte Weltmacht ${shareClause}.`,
      `Nach ${day} Tagen im Grenzbereich zwischen Eiszeit und Kochplatte schloss ${company} seine Luken ${shareClause}.`,
    ],
    reality_fracture: [
      `Was in aller Unschuld mit einer gewöhnlichen Brühe begann, endete nach ${day} Tagen als naturwissenschaftlicher Ausnahmezustand ${shareClause}.`,
      `Nach ${day} Tagen sah sich selbst die angewandte Physik genötigt, die Bücher von ${company} zuzuklappen — der Endstand lag ${shareClause}.`,
    ],
  };

  const beat1 = pickVariant(beat1ByArchetype[archetype], seed, 1);

  // Beat 2: Zuspitzung (single strongest anecdote + motif tracking)
  const usedMotifs = new Set<string>();
  const anecdotes = collectAnecdoteCandidates(state, company);
  let beat2 = '';
  if (anecdotes.length > 0) {
    const picked = anecdotes[0];
    usedMotifs.add(picked.motif);
    beat2 = picked.text;
  } else if (state.stats.totalFacilitiesBuilt >= 25) {
    usedMotifs.add('expansion');
    beat2 = `Ohne einen einzigen spektakulären Skandal wuchs das Netz auf ${formatNumberDe(state.stats.totalFacilitiesBuilt)} gebaute Standorte — so unauffällig, dass die Konkurrenz den Aufstieg erst im Rückspiegel bemerkte.`;
  } else {
    usedMotifs.add('handwerk');
    beat2 = `Statt großer Effekte setzte ${company} auf verlässliche Abläufe, warme Schüsseln und eine Rezeptur, die den eigenen Stammgästen erstaunlich treu blieb.`;
  }

  // Beat 3: Institutionelles Nachspiel (deduplicated against Beat 2)
  const aftermath = buildAftermathSentence(state, usedMotifs, seed);
  const beat3 = aftermath.text;

  // Beat 4: Lakonische Schlusspointe based on aura tier / unresolved aftermath
  let beat4: string;
  if (aura >= 8000) {
    beat4 = pickVariant(
      [
        'Die Kessel stehen nun still — die Ethikkommission tagt voraussichtlich noch bis 2034.',
        'Der Herd ist aus. Der Orbit riecht allerdings weiter leicht nach Liebstöckel.',
        'Alle Verträge sind beendet; die Nachwelt wird noch Jahrzehnte brauchen, um den Restbestand zu lüften.',
      ],
      seed,
      7
    );
  } else if (aura >= 3000) {
    beat4 = pickVariant(
      [
        'Die Kessel stehen nun still — die Aktenordner allerdings brauchen ein eigenes Lagerhaus.',
        'Feierabend im Konzern. Die letzte Rückfrage der Aufsicht liegt noch im Hauspost-Körbchen.',
        'Man schließt im Guten, auch wenn der Hausmeister noch drei Wochen lang Dampf ablassen muss.',
      ],
      seed,
      7
    );
  } else if (endedKind === 'defeat') {
    beat4 = pickVariant(
      [
        'Die Siegel kleben sauber, die Kasse ist leer — der Geschmack bleibt dennoch in Erinnerung.',
        'Ein geordneter Abgang sieht anders aus, aber zumindest muss niemand mehr Inventur machen.',
      ],
      seed,
      7
    );
  } else {
    beat4 = pickVariant(
      [
        'Die Kessel kühlen ab. Ein solides Kapitel — und die Kelle hängt griffbereit an der Wand.',
        'Das Buch ist zu, der Tisch gewischt, und die Nachbarschaft kocht vorerst wieder selbst.',
        'Nicht jedes Imperium endet mit einem Knall; manche enden angenehm leise mit einem Deckel auf dem Topf.',
      ],
      seed,
      7
    );
  }

  return `${beat1} ${beat2} ${beat3} ${beat4}`;
}

function generateChronicleWithEndKind(
  state: GameState,
  archetype: RunArchetypeId,
  aura: number,
  seed: number,
  endedKind: RunSummaryState['endedKind']
): string {
  return generateChronicleText(state, archetype, aura, seed, endedKind);
}

// =========================================================================
// Highlight Curator (2–4 rarest/most defining combos & paradoxes)
// =========================================================================
export function curateRunHighlights(state: GameState): RunHighlight[] {
  const engines = state.sandboxEngines;
  const activeReactions = new Set(engines?.activeReactionIds ?? []);
  const highlights: RunHighlight[] = [];
  const usedIds = new Set<string>();

  // 1. Bernd counter (highest narrative prestige)
  for (const r of SANDBOX_REACTIONS) {
    if (r.kind === 'counter' && activeReactions.has(r.id) && highlights.length < 4) {
      highlights.push({
        id: r.id,
        label: r.name,
        detail: r.berndExitTitle ?? 'Zuständigkeit dauerhaft verschoben',
        kind: 'counter',
      });
      usedIds.add(r.id);
    }
  }

  // 2. Signature synergies
  for (const r of SANDBOX_REACTIONS) {
    if (r.kind === 'signature_synergy' && activeReactions.has(r.id) && highlights.length < 4) {
      highlights.push({
        id: r.id,
        label: r.name,
        detail: 'Signatur-Kombination',
        kind: 'synergy',
      });
      usedIds.add(r.id);
    }
  }

  // 3. Active bipolar paradoxes
  if (engines?.physics?.axes) {
    const paradoxAxes = Object.values(engines.physics.axes)
      .filter((a) => a.paradox >= 28)
      .sort((a, b) => b.paradox - a.paradox);
    for (const axis of paradoxAxes) {
      if (highlights.length >= 4) break;
      const reaction = SANDBOX_REACTIONS.find(
        (r) =>
          r.kind === 'paradox' &&
          r.predicates?.some((p) => p.kind === 'paradox' && p.axis === axis.id)
      );
      const id = reaction?.id ?? `axis_paradox_${axis.id}`;
      if (usedIds.has(id)) continue;
      highlights.push({
        id,
        label: reaction?.name ?? `${axis.lowLabel} & ${axis.highLabel}`,
        detail: `Paradoxon: ${axis.lowLabel} trifft ${axis.highLabel}`,
        kind: 'paradox',
      });
      usedIds.add(id);
    }
  }

  // 4. Most complex discovered regular synergies
  if (highlights.length < 4 && (state.activeSynergies?.length ?? 0) > 0) {
    const synScore = (s: { requiredNodes: string[]; domains: string[]; kind?: string }) =>
      s.requiredNodes.length * 2 + s.domains.length + (s.kind === 'friction' ? 3 : 0);
    const ranked = state.activeSynergies
      .map((id) => SYNERGY_MAP[id])
      .filter(Boolean)
      .sort((a, b) => synScore(b) - synScore(a));
    for (const syn of ranked) {
      if (highlights.length >= 4) break;
      if (usedIds.has(syn.id)) continue;
      highlights.push({
        id: syn.id,
        label: syn.name,
        detail: syn.kind === 'friction' ? 'Absurde Reibung' : 'Entdeckte Symbiose',
        kind: syn.kind === 'friction' ? 'paradox' : 'synergy',
      });
      usedIds.add(syn.id);
    }
  }

  // 5. Honest fallback for very early runs
  if (highlights.length === 0) {
    highlights.push({
      id: 'hl_first_kettle',
      label: getDisplaySoupName(state.comboLab),
      detail: 'Hausrezept der ersten Stunde',
      kind: 'milestone',
    });
    if ((state.placedFacilities?.length ?? 0) >= 1) {
      highlights.push({
        id: 'hl_first_shop',
        label:
          state.placedFacilities.length === 1
            ? 'Erster eigener Stand'
            : `${state.placedFacilities.length} aktive Standorte`,
        detail: 'Bodenständiger Grundstein',
        kind: 'milestone',
      });
    }
  }

  return highlights.slice(0, 4);
}

// =========================================================================
// Witty World-Logical Fun Stats (3–5 dynamic stats from the 5 engines)
// =========================================================================
function formatPortionsComparison(totalPortions: number): { value: string; sublabel: string } {
  const liters = totalPortions * 0.35; // 350 ml per bowl
  let value: string;
  if (totalPortions >= 1_000_000_000) {
    value = `${(totalPortions / 1_000_000_000).toFixed(2).replace('.', ',')} Mrd. Portionen`;
  } else if (totalPortions >= 1_000_000) {
    value = `${(totalPortions / 1_000_000).toFixed(1).replace('.', ',')} Mio. Portionen`;
  } else {
    value = `${formatNumberDe(totalPortions)} Portionen`;
  }

  const olympicPools = liters / 2_500_000;
  const bathtubs = liters / 150;
  let sublabel: string;
  if (olympicPools >= 1) {
    const rounded = olympicPools >= 100 ? formatNumberDe(olympicPools) : olympicPools.toFixed(1).replace('.', ',');
    sublabel = `reicht für ca. ${rounded} olympische Schwimmbecken`;
  } else if (bathtubs >= 1) {
    sublabel = `entspricht etwa ${formatNumberDe(bathtubs)} randvollen Badewannen`;
  } else if (liters >= 10) {
    sublabel = `rund ${formatNumberDe(liters)} Liter ehrliche Brühe`;
  } else {
    sublabel = 'eine überschaubare, aber warme Testmenge';
  }
  return { value, sublabel };
}

export function curateRunFunStats(state: GameState): RunFunStat[] {
  const stats: RunFunStat[] = [];
  const engines = state.sandboxEngines;

  // 1. Cumulative portions served (with fallback estimate for legacy saves)
  const rawPortions = state.stats?.cumulativePortions ?? 0;
  const fallbackPortions =
    rawPortions > 0
      ? rawPortions
      : Math.max(
          state.finance?.totalPortions ?? 0,
          Math.round((state.stats?.cumulativeGrossRevenueEur ?? 0) / 6.5)
        );
  const portionsInfo = formatPortionsComparison(Math.max(0, fallbackPortions));
  stats.push({
    id: 'stat_portions',
    label: 'Ausgeschenkt',
    value: portionsInfo.value,
    sublabel: portionsInfo.sublabel,
  });

  // 2. Dr. Bernd's concrete fate
  if (engines?.berndCountered) {
    let fate = 'Hat den Ordner niedergelegt';
    let sub = 'Zuständigkeit an höhere Stellen abgegeben';
    if (engines.berndExitId === 'syn_sig_feldstudie') {
      fate = 'Versetzt ins Teelöffel-Bundesamt';
      sub = 'Nach dem Nager-Immatrikulationsschock';
    } else if (engines.berndExitId === 'cnt_bernd_kunst_schlupfloch') {
      fate = 'An der Kunstfreiheit gescheitert';
      sub = 'Essbare Skulpturen darf man nicht versiegeln';
    } else if (engines.berndExitId === 'cnt_bernd_kult_status') {
      fate = 'Vor der Fangemeinde kapituliert';
      sub = 'Ließ seinen Klemmbrett-Stift zurück';
    } else if (engines.berndExitId === 'cnt_bernd_militaer_staatsinteresse') {
      fate = 'Keine Sicherheitsfreigabe Stufe III';
      sub = 'Korrekt vor dem Wachposten verneigt';
    }
    stats.push({ id: 'stat_bernd', label: 'Dr. Bernd Bedenklich', value: fate, sublabel: sub });
  } else {
    stats.push({
      id: 'stat_bernd',
      label: 'Dr. Bernd Bedenklich',
      value: state.day <= 20 ? 'Hat noch nicht einmal geklopft' : 'Hat nie aufgegeben',
      sublabel:
        state.day <= 20
          ? 'Der Ordner lag noch unbeschriftet bereit'
          : 'Klemmbrett bis zum letzten Tag griffbereit',
    });
  }

  // 3. Biggest physical paradox / extreme in plain German
  if (engines?.physics?.axes) {
    const topParadox = Object.values(engines.physics.axes)
      .filter((a) => a.paradox >= 20)
      .sort((a, b) => b.paradox - a.paradox)[0];
    if (topParadox) {
      stats.push({
        id: 'stat_paradox',
        label: 'Größtes Paradoxon',
        value: `${topParadox.lowLabel} & ${topParadox.highLabel}`,
        sublabel: 'Gleichzeitig im selben Kessel nachweisbar',
      });
    } else if ((engines.physics.addiction ?? 0) >= 40) {
      stats.push({
        id: 'stat_addiction',
        label: 'Wiederkehr-Effekt',
        value: 'Verdächtig hohe Stammgast-Treue',
        sublabel: 'Nachschläge wurden kaum noch aktiv abbestellt',
      });
    } else if ((engines.physics.flammability ?? 0) >= 40) {
      stats.push({
        id: 'stat_flammable',
        label: 'Küchen-Temperament',
        value: 'Leicht entflammbarer Sud',
        sublabel: 'Feuerlöscher standen griffbereit neben dem Salz',
      });
    }
  }

  // 4. Busiest institution
  if (engines?.institutions) {
    const busiest = Object.values(engines.institutions)
      .filter((i) => i.attention >= 15)
      .sort((a, b) => b.attention - a.attention)[0];
    if (busiest) {
      stats.push({
        id: 'stat_institution',
        label: 'Meistbeschäftigte Stelle',
        value: busiest.shortLabel,
        sublabel:
          busiest.stage === 'countered'
            ? 'Inzwischen freundlich ausgekontert'
            : busiest.stage === 'conflict'
            ? 'Im laufenden Zuständigkeitsstreit'
            : 'Führte die dickste Akte zum Konzern',
      });
    }
  }

  // 5. Absurd side-effect / shadow finance / rodent wave / scandal fatigue
  if (stats.length < 5 && (engines?.ecology?.rodentPopulation ?? 0) >= 35) {
    stats.push({
      id: 'stat_rodents',
      label: 'Inoffizielle Belegschaft',
      value: (state.unlockedNodes ?? []).includes('spc_uni_kooperation')
        ? 'Immatrikulierte Küchennager'
        : 'Hartnäckige Kessel-Stammgäste',
      sublabel: 'Statistisch kaum noch von der Schicht trennbar',
    });
  } else if (stats.length < 5 && (engines?.shadowFinance?.taxGrayZone ?? 0) >= 35) {
    stats.push({
      id: 'stat_tax',
      label: 'Buchhalterische Fantasie',
      value: 'Dezentrale Grauzone',
      sublabel: 'Belege verteilten sich über mehrere Ordner und Länder',
    });
  } else if (stats.length < 5 && (engines?.media?.scandalFatigue ?? 0) >= 45) {
    stats.push({
      id: 'stat_scandal',
      label: 'Öffentliche Aufregung',
      value: 'Komplett abgestumpft',
      sublabel: 'Die Presse druckte Skandale nur noch auf Seite drei',
    });
  } else if (stats.length < 5 && (state.stats?.peakDailyProfit ?? 0) > 0) {
    stats.push({
      id: 'stat_peak',
      label: 'Stärkster Einzeltag',
      value: `${formatNumberDe(state.stats.peakDailyProfit)} €`,
      sublabel: 'Tagesgewinn nach Kosten und Schwund',
    });
  }

  return stats.slice(0, 5);
}

// =========================================================================
// Build Frozen RunSummaryState Snapshot
// =========================================================================
export function buildRunChronicleSummary(
  state: GameState,
  endedKind: RunSummaryState['endedKind']
): RunSummaryState {
  const companyName = cleanCompanyName(state);
  const runId = state.runId || state.telemetry?.runId || `run_d${state.day}_${hashString(companyName)}`;
  const aura = computeSuppenaura(state);
  const archetypeId = detectRunArchetype(state);
  const seed = hashString(`${runId}:${state.day}:${archetypeId}`);
  const chronicleText = generateChronicleWithEndKind(state, archetypeId, aura.suppenaura, seed, endedKind);
  const highlights = curateRunHighlights(state);
  const funStats = curateRunFunStats(state);
  const intelPayoff = buildChronicleIntelPayoff(state);
  if (intelPayoff.highlight) {
    highlights.unshift(intelPayoff.highlight);
    if (highlights.length > 4) highlights.length = 4;
  }
  if (intelPayoff.stat) {
    funStats.unshift(intelPayoff.stat);
    if (funStats.length > 5) funStats.length = 5;
  }

  return {
    runId,
    companyName,
    closedAtDay: Math.max(1, Math.round(state.day)),
    endedKind,
    suppenaura: aura.suppenaura,
    progressIndex: aura.progressIndex,
    auraTitle: aura.auraTitle,
    upgradePercent: aura.upgradePercent,
    archetypeId,
    archetypeLabel: ARCHETYPE_LABELS[archetypeId],
    chronicleText,
    highlights,
    funStats,
    xpTransfer: {
      status: aura.suppenaura <= 0 ? 'zero_aura' : 'pending',
      awardedXp: 0,
      referenceId: `suppe_inc_run_${runId}`,
    },
  };
}
