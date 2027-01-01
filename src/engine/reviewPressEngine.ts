import type {
  AlmanacState,
  ComedyDirectorState,
  CustomerReview,
  GameState,
  NewsItem,
  TrophyDef,
} from '../types/game';
import { getDisplaySoupName } from './comboLabEngine';
import { evaluateFrictionReactions } from './synergyEngine';

const REVIEW_AUTHORS = [
  'Sabine K.', 'Torsten W.', 'Lukas H.', 'Anja M.', 'Dieter B.', 'Fatima S.',
  'Kevin R.', 'Petra L.', 'Jonas D.', 'Meike F.', 'Ralf T.', 'Svenja G.',
  'Opa Heinrich', 'Nadine P.', 'Marco V.', 'Birgit Z.', 'Tarik A.', 'Elena N.',
  'Uwe O.', 'Lea C.', 'Tobias J.', 'Klara E.',
];

const REVIEW_CITIES = [
  'München', 'Reykjavík', 'Zürich', 'Hamburg', 'Wien', 'Berlin', 'Neapel',
  'Köln', 'Tokio', 'Paris', 'Lissabon', 'Kapstadt', 'Oslo', 'Leipzig',
  'Stuttgart', 'Bremen', 'Dresden', 'Basel', 'New York', 'Sydney',
];

interface ReviewTemplate {
  hook: string;
  stars: 1 | 2 | 3 | 4 | 5;
  text: string;
}

const REVIEW_TEMPLATES: ReviewTemplate[] = [
  // Default / Gastro
  { hook: 'gastro', stars: 5, text: 'Schmeckt wie bei Oma – nur mit deutlich besserer Parkplatzsituation.' },
  { hook: 'gastro', stars: 5, text: 'Endlich eine ehrliche Schüssel {soup}, die nicht versucht, mir ein Abo anzudrehen.' },
  { hook: 'gastro', stars: 4, text: 'Sehr heiß, sehr lecker, leider habe ich meine eigene Serviette vor Begeisterung verbrannt.' },
  { hook: 'gastro', stars: 4, text: 'Meine Großmutter hat die Rezeptur streng geprüft und nur zweimal zustimmend gebrummt.' },
  { hook: 'gastro', stars: 5, text: 'Perfekte Viskosität. Mein Löffel stand kurz stramm.' },
  { hook: 'gastro', stars: 3, text: 'Grundsolide {soup}. Etwas zu viel Ehrlichkeit für einen Montagmittag.' },
  { hook: 'gastro', stars: 5, text: 'Habe {soup} bestellt und bin jetzt offiziell ein besserer Mensch.' },
  // Soft frictions / Nebenwirkungen
  { hook: 'chemie_oma', stars: 3, text: 'Schmeckt exakt wie bei Oma – bloß im Abgang leicht nach neuem Tintenstrahldrucker.' },
  { hook: 'chemie_oma', stars: 4, text: 'Verdächtig nostalgisch, verdächtig lange haltbar. Ich stelle keine Fragen.' },
  { hook: 'rakete_bio', stars: 4, text: 'Geschmacklich top, aber die {soup} hat meinen Metalllöffel geschmolzen und leicht nach Raketentreibstoff geduftet.' },
  { hook: 'rakete_bio', stars: 2, text: 'Zertifiziert nachhaltig! Ein Stern Abzug für die fehlenden Augenbrauen.' },
  { hook: 'ratten_tv', stars: 5, text: 'Habe die Kochshow live gesehen. Der kleine Küchenchef mit Mütze ist ein Naturtalent!' },
  { hook: 'ratten_tv', stars: 3, text: '10/10 Schnitttechnik, 2/10 für das leise Quietschen aus der Besteckschublade.' },
  { hook: 'krypto_oma', stars: 2, text: 'Musste 40 Minuten meine Seed-Phrase suchen. Bis dahin war die Hühnerbrühe eiskalt.' },
  { hook: 'krypto_oma', stars: 5, text: 'Mein Suppen-Becher hat seit gestern 40 % Rendite gemacht. Schmeckt auch irgendwie!' },
  { hook: 'flamm_eis', stars: 5, text: 'Drinnen brannte die Tiefkühltruhe und trotzdem war meine Schüssel pünktlich da. Spektakulär.' },
  { hook: 'piraten_steuer', stars: 5, text: 'Ein Herr mit Augenklappe und tadellosem Kassenbon hat geliefert. Höflichste Seeräuber der Stadt.' },
  { hook: 'kult_merch', stars: 5, text: 'Wollte nur ein Bistro besuchen, bin jetzt Schatzmeister der Heiligen Kelle und habe meinen Toaster verbrannt.' },
  { hook: 'explosion_park', stars: 5, text: 'Achterbahn war schon super, aber die echte Bergbau-Sprengung nebenan hat den Puls perfekt abgerundet!' },
  { hook: 'ki_truffel', stars: 4, text: 'Trüffel mit Brausepulver hätte kein Mensch erfunden. Respekt an die Halluzination.' },
  // Domain hooks
  { hook: 'ameisen', stars: 5, text: 'Habe {soup} im Drive-Thru bestellt. Ein Schwarm sehr höflicher Ameisen reichte sie durchs Fenster. 10/10 Service.' },
  { hook: 'pyro', stars: 4, text: 'Ideale Brühe zum Aufwärmen. Und zum Abtauen der gesamten Einfahrt.' },
  { hook: 'pyro', stars: 5, text: 'Der Kellner trug Asbest-Handschuhe. Da weiß man, die Schüssel meint es ernst.' },
  { hook: 'explosiv', stars: 4, text: 'Knirscht leicht mineralisch, aber meine Eisenwerte sind jetzt offiziell unzerstörbar.' },
  { hook: 'tiefsee', stars: 5, text: 'Mein Lieferbote klopfte zweimal per Periskop an die Promenade. Frischer geht es nicht.' },
  { hook: 'tiefsee', stars: 5, text: 'Der Becher leuchtet im Dunkeln – perfekt für das romantische Abendessen ohne Stromrechnung!' },
  { hook: 'tech', stars: 4, text: 'Drei QR-Codes gescannt, AGB akzeptiert, einen Manifest-Vortrag gehört. Suppe war okay.' },
  { hook: 'tech', stars: 5, text: 'Disruptiert endlich den archaischen Prozess des Kauens. Ich liebe die Zukunft.' },
  { hook: 'medien', stars: 5, text: 'Der rote Teppich glitzerte, die {soup} glitzerte, mein Bart glitzert drei Tage später noch.' },
  { hook: 'medien', stars: 4, text: 'Habe das Post-Credits-Dessert nach der Hauptschüssel sehr gefeiert.' },
  { hook: 'raumfahrt', stars: 5, text: 'Hat sogar bei Null-G nicht getropft. Astronauten-Ehrenwort.' },
  { hook: 'guru', stars: 5, text: 'Nach dem zweiten Löffel {soup} habe ich meinem Chef freundlich verziehen.' },
  { hook: 'mafia', stars: 5, text: 'Keine Ahnung woher die Kräuter stammen, aber plötzlich sind alle meine Nachbarn auffällig nett.' },
  { hook: 'militaer', stars: 4, text: 'Sättigt wie eine kleine Festung. Im Notfall als stabiler Türstopper einsetzbar.' },
];

export const SUOPDEUTSCHE_V4_HEADLINES: string[] = [
  'Krisengipfel in Neapel: Die Pizza-Innung wirft dir vor, den nationalen Kau-Reflex zu sabotieren.',
  'Oberamtsrat Dr. Bedenklich prüft eine verbindliche DIN-Norm für Ratten-Kochmützen.',
  'Feuilleton gespalten: Ist dampfende {soup} Kunst oder eine höfliche Form von Größenwahn?',
  'Wetterdienst irritiert: Über den Filialen hängt heute ein auffällig würziges Tiefdruckgebiet.',
  'Trend-Studie: 78 % der Pendler würden für einen guten Holzlöffel ihre Monatskarte tauschen.',
  'Börsenticker führt ab sofort neben Gold auch „Klare Brühe Spotpreis“.',
  'Passanten beobachten 40.000 Ameisen im exakten Gänsemarsch Richtung Bahnhofsviertel.',
  'Reisebüros melden Boom bei Kurzurlauben in dampfenden Arktis-Oasen.',
  'Achtung, Verwechslungsgefahr: Diese Suppe ist NICHT zum Fensterputzen zugelassen.',
  'Nachfrage nach Schürzen und Kellen auf historischem Höchststand.',
  'Zollbeamter geht in Frührente: „Ich diskutiere nicht mehr mit einem Wachssiegel.“',
  'Start-up-Szene kopiert dein Rezept und nennt es „Löffel-as-a-Service“.',
  'Kino-Betreiber fordern nach 4D-Suppen-Vorstellung abwaschbare Samtsessel.',
  'Bürokratie-Wunder: Zwei Ämter erklären einander feierlich für unzuständig.',
  'Neue Psychologie-Studie beweist: Heiße Brühe halbiert die Länge von Familien-Diskussionen.',
  'Der Suppenbaron im Porträt: Zwischen Omas Herdplatte und orbitaler Eskalation.',
];

export const TROPHY_DEFS: TrophyDef[] = [
  { id: 'trophy_first_combo', title: 'Alchemie des Zufalls', desc: 'Erste aktive Synergie ausgelöst.', flavor: 'Der Anfang jeder wunderbaren Katastrophe.', category: 'combo' },
  { id: 'trophy_combo_5', title: 'Kombo-Meister', desc: '5 aktive Synergien gleichzeitig.', flavor: 'Die Küche summt in einer Frequenz, die Löffel verbiegt.', category: 'combo' },
  { id: 'trophy_friction_master', title: 'Kreativer Widerspruch', desc: 'Erste weiche Reibung aktiviert.', flavor: 'Verbote sind etwas für trockene Brötchen.', category: 'combo' },
  { id: 'trophy_bridge', title: 'Brückenbauer', desc: 'Erstes Verbund-Upgrade erforscht.', flavor: 'Zwei Welten, eine heiße Kelle.', category: 'combo' },
  { id: 'trophy_fail_forward', title: 'Unkaputtbar', desc: 'Erste Chaos-Episode statt Game Over überstanden.', flavor: 'Wenn es brennt, nennen wir es Flambieren.', category: 'chaos' },
  { id: 'trophy_chaos_vet', title: 'Krisen-Künstler', desc: 'Als Fail-Forward-Veteran ausgezeichnet.', flavor: 'Dr. Bedenklich hat inzwischen einen eigenen Stressball.', category: 'chaos' },
  { id: 'trophy_sterne_ratte', title: 'Operation Sterne-Ratte', desc: 'Platin-Schöpfer mit Remington IV. gewonnen.', flavor: '12 cm pures kulinarisches Genie.', category: 'npc' },
  { id: 'trophy_arktis_strandbar', title: 'Arktis-Strandbar', desc: 'Grönland zum Palmen-Resort verwandelt.', flavor: 'Eisbären lieben Sonnenschirme.', category: 'empire' },
  { id: 'trophy_apollo_13', title: 'Ein kleiner Löffel', desc: 'Erste Orbital-Suppe erfolgreich gezündet.', flavor: 'Houston, die Nudeln sind köstlich.', category: 'secret' },
  { id: 'trophy_schisma', title: 'Crouton-Diplomat', desc: 'Das Große Löffel-Schisma gelöst.', flavor: 'Frieden verkauft sich am besten als Merch.', category: 'npc' },
  { id: 'trophy_gulasch_mech', title: 'Stahl-Gulasch-Pilot', desc: 'Den ersten Gulasch-Mech fertiggestellt.', flavor: 'Großgerät mit Herz und Majoran.', category: 'secret' },
  { id: 'trophy_oma_pur', title: 'Pazifistische Perfektion', desc: '50.000 € ehrlich mit Omas Rezept.', flavor: 'Ohne Labor, ohne Rauch, nur Liebe.', category: 'gastro' },
  { id: 'trophy_scoville_king', title: 'Feuer-Legende', desc: '100.000 Scoville im Kombo-Kessel erreicht.', flavor: 'Ein Stern Abzug für die Augenbrauen.', category: 'combo' },
  { id: 'trophy_tiefsee', title: 'Herr der sieben Brühen', desc: 'Geheimnisvolle Tiefsee erschlossen.', flavor: 'Salzwasser ist gratis!', category: 'secret' },
  { id: 'trophy_tech_bro', title: 'Disruptor im Rollkragen', desc: 'Tech-Bro & Krypto-Brühe erforscht.', flavor: 'One more thing: eine Ausgießlippe.', category: 'secret' },
  { id: 'trophy_hollywood', title: 'Goldene Kelle', desc: 'Showbiz-Imperium gestartet.', flavor: 'Glitzer bleibt für immer.', category: 'secret' },
  { id: 'trophy_millionaire', title: 'Brühen-Millionär', desc: '1.000.000 € Umsatz geknackt.', flavor: 'Erste goldene Suppenkelle bestellt.', category: 'empire' },
  { id: 'trophy_quarter_world', title: 'Viertel der Menschheit', desc: '25 % globalen Marktanteil erreicht.', flavor: 'Pizzaketten beraten über ein Friedensabkommen.', category: 'empire' },
  { id: 'trophy_global_100', title: 'Goldener Welt-Eintrag', desc: '100 % Marktanteil erreicht – und weitergespielt!', flavor: 'Die Welt isst Suppe. Was kommt als Nächstes?', category: 'empire' },
  { id: 'trophy_nodes_50', title: 'Enzyklopädie der Brühe', desc: '50 Upgrades freigeschaltet.', flavor: 'Die Entwicklungskarte leuchtet wie ein Weihnachtsbaum.', category: 'empire' },
  { id: 'trophy_day_100', title: 'Hundert Tage Dampf', desc: 'Tag 100 erreicht.', flavor: 'Jubiläum mit Extra-Croutons.', category: 'gastro' },
  { id: 'trophy_kein_chris', title: 'Kein Chris, keine Suppe', desc: 'Ein echtes Suppenstudios-Original.', flavor: 'Ehren-Eintrag im Großen Buch der Suppe.', category: 'secret' },
];

export function createInitialAlmanac(): AlmanacState {
  return {
    discoveredComboNames: [],
    discoveredTrophies: ['trophy_kein_chris'],
    records: {
      maxScoville: 450,
      maxPricePerPortion: 5,
      maxIceMeltedPct: 0,
      totalChaosArcsSurvived: 0,
      maxDirtyCashEur: 0,
      longestRunDay: 1,
      totalReviewsGenerated: 0,
      totalRocketsLaunched: 0,
    },
    unseenCount: 0,
  };
}

export function createInitialComedyDirector(): ComedyDirectorState {
  return {
    lastModalDay: 0,
    lastReviewDay: 0,
    lastChaosDay: 0,
    lastNpcDay: 0,
    cooldownDays: 4,
    activePace: 'ruhig',
  };
}

export function getEmpireTitle(state: GameState): string {
  const share = state.globalMarketShare;
  const facs = state.placedFacilities.length;
  const unlocked = state.unlockedNodes.length;
  if (state.globalVictoryReached || share >= 95) return 'Interplanetares Brühen-Syndikat';
  if (share >= 50 || unlocked >= 120) return 'Kosmischer Suppen-Kaiser';
  if (share >= 20 || facs >= 40) return 'Globaler Kellen-Magnat';
  if (share >= 5 || facs >= 15) return 'Regionaler Suppen-Baron';
  if (facs >= 5) return 'Aufstrebender Topf-Pionier';
  return 'Keller-Köchelei';
}

export function generateReviewForState(state: GameState): CustomerReview {
  const frictions = evaluateFrictionReactions(state.unlockedNodes);
  const hookPool: string[] = ['gastro'];
  for (const f of frictions) {
    if (f.reviewHook) hookPool.push(f.reviewHook);
  }
  const activeTags = new Set(Object.keys(state.mods.activeTags ?? {}));
  if (activeTags.has('schwarm_logistik')) hookPool.push('ameisen');
  if (activeTags.has('pyro_treibstoff')) hookPool.push('pyro');
  if (activeTags.has('erz_abbau')) hookPool.push('explosiv');
  if (activeTags.has('tiefsee_logistik') || activeTags.has('kaper_oekonomie')) hookPool.push('tiefsee');
  if (activeTags.has('tech_hype') || activeTags.has('krypto_finanz')) hookPool.push('tech');
  if (activeTags.has('showbiz_glamour') || activeTags.has('merch_imperium')) hookPool.push('medien');
  if (activeTags.has('orbital_logistik')) hookPool.push('raumfahrt');
  if (activeTags.has('kult_hingabe')) hookPool.push('guru');
  if (activeTags.has('tarnung')) hookPool.push('mafia');
  if (activeTags.has('militaer_freigabe')) hookPool.push('militaer');

  const chosenHook = hookPool[Math.abs(state.day * 5 + state.unlockedNodes.length) % hookPool.length];
  const matching = REVIEW_TEMPLATES.filter((t) => t.hook === chosenHook);
  const tpl = matching[Math.abs(state.day + state.placedFacilities.length * 3) % matching.length] ?? REVIEW_TEMPLATES[0];

  const soupName = getDisplaySoupName(state.comboLab);
  const author = REVIEW_AUTHORS[Math.abs(state.day * 3 + tpl.text.length) % REVIEW_AUTHORS.length];
  const city = REVIEW_CITIES[Math.abs(state.day * 7 + state.unlockedNodes.length * 2) % REVIEW_CITIES.length];

  return {
    id: `rev_${state.day}_${chosenHook}`,
    day: state.day,
    stars: tpl.stars,
    author,
    city,
    text: tpl.text.replace(/\{soup\}/g, soupName),
    hook: chosenHook,
    soupName,
  };
}

export function tickReviewAndPress(state: GameState): {
  reviews: CustomerReview[];
  almanac: AlmanacState;
  comedyDirector: ComedyDirectorState;
  bonusNews: NewsItem[];
} {
  const prevDir = state.comedyDirector ?? createInitialComedyDirector();
  const prevAlmanac = state.almanac ?? createInitialAlmanac();
  let reviews = state.reviews ?? [];
  const bonusNews: NewsItem[] = [];

  const pace: ComedyDirectorState['activePace'] =
    state.authoritiesLevel >= 70 || state.activeChaosArc
      ? 'eskalation'
      : state.day % 20 < 10
      ? 'ruhig'
      : 'aufbau';

  // Generate a customer review every ~5 days deterministically
  let lastReviewDay = prevDir.lastReviewDay;
  let totalReviewsGenerated = prevAlmanac.records.totalReviewsGenerated;
  if (state.day === 1 || state.day - prevDir.lastReviewDay >= 5) {
    const rev = generateReviewForState(state);
    reviews = [rev, ...reviews].slice(0, 40);
    lastReviewDay = state.day;
    totalReviewsGenerated += 1;
  }

  // Generate a witty Suopdeutsche headline every ~9 days
  if (state.day > 1 && state.day % 9 === 0) {
    const soupName = getDisplaySoupName(state.comboLab);
    const tpl = SUOPDEUTSCHE_V4_HEADLINES[Math.abs(state.day / 9) % SUOPDEUTSCHE_V4_HEADLINES.length];
    bonusNews.push({
      id: `news_v4_press_${state.day}`,
      day: state.day,
      headline: tpl.replace(/\{soup\}/g, soupName),
      category: 'info',
    });
  }

  const nextComboNames = Array.from(
    new Set([
      ...prevAlmanac.discoveredComboNames,
      ...(state.comboLab?.discoveredCombos ?? []),
    ])
  );

  const nextRecords = {
    ...prevAlmanac.records,
    maxScoville: Math.max(prevAlmanac.records.maxScoville, state.comboLab?.spicyScoville ?? 0),
    maxIceMeltedPct: Math.max(prevAlmanac.records.maxIceMeltedPct, Math.round(state.domainSystems?.pyro?.arcticMeltPct ?? 0)),
    maxDirtyCashEur: Math.max(prevAlmanac.records.maxDirtyCashEur, Math.round(state.domainSystems?.mafia?.dirtyEur ?? 0)),
    longestRunDay: Math.max(prevAlmanac.records.longestRunDay, state.day),
    totalReviewsGenerated,
  };

  return {
    reviews,
    almanac: {
      ...prevAlmanac,
      discoveredComboNames: nextComboNames,
      records: nextRecords,
    },
    comedyDirector: {
      ...prevDir,
      lastReviewDay,
      activePace: pace,
    },
    bonusNews,
  };
}
