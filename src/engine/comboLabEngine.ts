import { NODE_MAP, SYSTEM_TAG_MAP } from '../data';
import { getActiveSideEffectTags, evaluatePositiveSynergies } from './synergyEngine';
import type { ComboLabState, DomainId, GameState } from '../types/game';

const ADJECTIVES_BY_DOMAIN: Partial<Record<DomainId, string[]>> = {
  gastro: ['Omas', 'Samtige', 'Goldene', 'Ehrliche'],
  industrie: ['Genormte', 'Hochdruck-', 'Ultra-Haltbare', 'Norm-'],
  militaer: ['Taktische', 'Gefechts-', 'Bunker-', 'Tarngraue'],
  mafia: ['Verdächtig gute', 'Diskrete', 'Paten-', 'Zollfreie'],
  biologie: ['Flinke', 'Myzel-', 'Schwarm-', 'Lebendige'],
  guru: ['Erleuchtete', 'Achtsame', 'Karmische', 'Heilige'],
  raumfahrt: ['Orbitale', 'Schwerelose', 'Quanten-', 'Kosmische'],
  pyro: ['Flambierte', 'Vulkan-', 'Selbstzündende', 'Glut-'],
  explosiv: ['Spreng-', 'Titan-', 'Kettenreaktions-', 'Stollen-'],
  tiefsee: ['Abyssale', 'Kaper-', 'Leuchtende', 'Seemanns-'],
  tech: ['Disruptive', 'Tokenisierte', 'Prompt-', 'Abo-'],
  medien: ['Blockbuster-', 'Glitzer-', 'Red-Carpet-', 'Looping-'],
};

const NOUNS_BY_DOMAIN: Partial<Record<DomainId, string[]>> = {
  gastro: ['Wald-Klassiker', 'Kraftbrühe', 'Kartoffel-Träumerei', 'Löffel-Elegie'],
  industrie: ['Massensud', 'Tüten-Perfektion', 'Einheitsbrühe', 'Konzentrat MK-II'],
  militaer: ['Marschbrühe', 'Feldration', 'Tornister-Eintopf', 'Sättigungs-Paket'],
  mafia: ['Schatten-Bouillon', 'Hinterzimmer-Sud', 'Alibi-Suppe', 'Espresso-Brühe'],
  biologie: ['Krabbel-Detox', 'Ratten-Consommé', 'Pilz-Wunder', 'Ameisen-Ramen'],
  guru: ['Kellen-Essenz', 'Fasten-Glück', 'Mantra-Sud', 'Crouton-Orakel'],
  raumfahrt: ['Apollo-Eintopf', 'Orbit-Bisque', 'Raketen-Ramen', 'Mond-Suppe'],
  pyro: ['Turbo-Gulasch MK-IV', 'Lava-Consommé', 'Chili-Inferno', 'Thermit-Fond'],
  explosiv: ['Granit-Bouillon', 'Druckwellen-Gulasch', 'Dynamit-Eintopf', 'Erz-Brühe'],
  tiefsee: ['Kraken-Bisque', 'Plankton-Fond', 'Rum-Bouillabaisse', 'Leviathan-Reserve'],
  tech: ['Cloud-Brühe v0.9', 'Blockchain-Ramen', 'Soylent-Shot', 'AGI-Sud'],
  medien: ['Popcorn-Consommé', 'Premieren-Creme', 'Merch-Eintopf', 'Freizeitpark-Brühe'],
};

const WARNING_POOL: Array<{ tag: string; text: string }> = [
  { tag: 'pyro_treibstoff', text: 'Nicht in geschlossenen Räumen öffnen. Kann spontanes Abtauen verursachen.' },
  { tag: 'ratten_kueche', text: 'Handgeschnitten von erstaunlich kleinem Spitzenpersonal.' },
  { tag: 'schwarm_logistik', text: 'Kann Spuren von sechsbeiniger Übermotivation enthalten.' },
  { tag: 'suchterzeugend', text: 'Erzeugt spontane Begeisterung und unerklärliches Nachbestellen.' },
  { tag: 'krypto_finanz', text: 'Geschmack schwankt leicht mit dem Tageskurs.' },
  { tag: 'tech_hype', text: 'Vor dem Umrühren bitte die neuesten Nutzungsbedingungen akzeptieren.' },
  { tag: 'showbiz_glamour', text: 'Essbarer Glitzer ist auch nach 72 Stunden noch nachweisbar.' },
  { tag: 'kaper_oekonomie', text: 'Steuerlich in einem völlig unauffälligen Strudel beheimatet.' },
  { tag: 'erz_abbau', text: 'Hervorragender Eisenwert. Bitte keine Kronen beschädigen.' },
  { tag: 'kult_hingabe', text: 'Kann zu spontanem Verschenken von Toastern führen.' },
  { tag: 'chemie_zusatz', text: 'Enthält ehrliche Liebe und eine Prise industrieller Optimierung.' },
  { tag: 'orbital_logistik', text: 'Tropffrei bis 12.000 Kilometer Höhe getestet.' },
];

export function createInitialComboLab(): ComboLabState {
  return {
    signatureName: 'Omas Wald-Klassiker',
    customName: null,
    warningLabel: 'Enthält ehrliche Liebe, heißes Wasser und verdächtig viel Knoblauch.',
    flavorLine: 'Bodenständig begonnen. Noch keine brennenden Untertassen.',
    activeSideEffects: [],
    discoveredCombos: [],
    nameSeedOffset: 0,
    spicyScoville: 450,
  };
}

export function computeComboLabState(
  state: Pick<GameState, 'unlockedNodes' | 'physics' | 'day' | 'comboLab'>
): ComboLabState {
  const prev = state.comboLab ?? createInitialComboLab();
  const domainCounts = new Map<DomainId, number>();
  for (const id of state.unlockedNodes) {
    const dom = NODE_MAP[id]?.domain;
    if (!dom) continue;
    domainCounts.set(dom, (domainCounts.get(dom) ?? 0) + 1);
  }

  const sortedDomains = Array.from(domainCounts.entries()).sort((a, b) => b[1] - a[1]);
  const primary = sortedDomains[0]?.[0] ?? 'gastro';
  const secondary = sortedDomains[1]?.[0] ?? primary;

  const adjs = ADJECTIVES_BY_DOMAIN[primary] ?? ADJECTIVES_BY_DOMAIN.gastro!;
  const nouns = NOUNS_BY_DOMAIN[secondary] ?? NOUNS_BY_DOMAIN.gastro!;
  const seed = prev.nameSeedOffset + state.unlockedNodes.length;
  const generatedName = `${adjs[seed % adjs.length]} ${nouns[(seed * 3 + 1) % nouns.length]}`;

  const activeSideEffects = getActiveSideEffectTags(state.unlockedNodes);
  const positiveCombos = evaluatePositiveSynergies(state.unlockedNodes)
    .map((s) => s.comboName)
    .filter((x): x is string => Boolean(x));

  // Find sharpest matching warning label
  const activeTagSet = new Set<string>();
  for (const id of state.unlockedNodes) {
    for (const t of NODE_MAP[id]?.tags ?? []) activeTagSet.add(t);
  }
  const warningHit = WARNING_POOL.find((w) => activeTagSet.has(w.tag));
  const warningLabel =
    warningHit?.text ?? 'Enthält ehrliche Liebe, heißes Wasser und verdächtig viel Knoblauch.';

  const scovilleBase =
    450 +
    Math.round((state.physics.flammability ?? 0) * 18500) +
    Math.round((state.physics.addiction ?? 0) * 680) +
    (activeTagSet.has('pyro_treibstoff') ? 450000 : 0) +
    (activeTagSet.has('erz_abbau') ? 85000 : 0);

  const sideLabels = activeSideEffects
    .slice(0, 2)
    .map((tagId) => SYSTEM_TAG_MAP[tagId]?.name ?? tagId)
    .join(' · ');

  const flavorLine =
    positiveCombos.length > 0
      ? `Aktive Legende: ${positiveCombos[0]}${sideLabels ? ` (${sideLabels})` : ''}.`
      : sideLabels
      ? `Nebenwirkungen: ${sideLabels}. Die Kritiker notieren fleißig.`
      : 'Solide Grundlage – mische zwei verrückte Pfade, um echte Legenden zu kochen.';

  const mergedDiscovered = Array.from(new Set([...prev.discoveredCombos, ...positiveCombos]));

  return {
    signatureName: generatedName,
    customName: prev.customName,
    warningLabel,
    flavorLine,
    activeSideEffects,
    discoveredCombos: mergedDiscovered,
    nameSeedOffset: prev.nameSeedOffset,
    spicyScoville: scovilleBase,
  };
}

export function getDisplaySoupName(comboLab?: ComboLabState): string {
  if (!comboLab) return 'Omas Wald-Klassiker';
  return comboLab.customName?.trim() || comboLab.signatureName;
}

export function rerollComboSoupName(state: GameState): GameState {
  const prev = state.comboLab ?? createInitialComboLab();
  const next = computeComboLabState({
    ...state,
    comboLab: { ...prev, customName: null, nameSeedOffset: prev.nameSeedOffset + 1 },
  });
  return { ...state, comboLab: next };
}

export function renameComboSoup(state: GameState, customName: string): GameState {
  const prev = state.comboLab ?? createInitialComboLab();
  const cleaned = customName.trim().slice(0, 42);
  return {
    ...state,
    comboLab: {
      ...prev,
      customName: cleaned.length > 0 ? cleaned : null,
    },
  };
}
