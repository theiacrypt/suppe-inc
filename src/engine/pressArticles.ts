import { REGION_MAP } from '../data';
import type { GameState, NewsDesk, NewsItem } from '../types/game';
import { getDisplaySoupName } from './comboLabEngine';

export interface PressArticleDef {
  id: string;
  desk: NewsDesk;
  category: NewsItem['category'];
  byline: string;
  headline: string;
  lead: string;
  body: string[];
  gameNote?: string;
  priority?: number; // higher prefers firing earlier when unlocked
  predicate: (state: GameState) => boolean;
}

export interface ExpandedArticle {
  id: string;
  day: number;
  desk: NewsDesk;
  byline: string;
  headline: string;
  lead: string;
  body: string[];
  redactedBodySegments?: Array<{ text: string; redacted?: boolean }>;
  hasRedactions?: boolean;
  gameNote?: string;
  category: NewsItem['category'];
}

export const NEWS_DESK_META: Record<
  NewsDesk,
  { label: string; shortLabel: string; badgeClass: string; dotClass: string }
> = {
  lokales: {
    label: 'Lokales',
    shortLabel: 'Lokales',
    badgeClass: 'border-amber-600/45 bg-amber-950/50 text-amber-200',
    dotClass: 'bg-amber-400',
  },
  wirtschaft: {
    label: 'Wirtschaft',
    shortLabel: 'Wirtschaft',
    badgeClass: 'border-emerald-600/45 bg-emerald-950/50 text-emerald-200',
    dotClass: 'bg-emerald-400',
  },
  feuilleton: {
    label: 'Feuilleton',
    shortLabel: 'Feuilleton',
    badgeClass: 'border-violet-500/45 bg-violet-950/50 text-violet-200',
    dotClass: 'bg-violet-400',
  },
  wissenschaft: {
    label: 'Wissenschaft',
    shortLabel: 'Wissenschaft',
    badgeClass: 'border-cyan-500/45 bg-cyan-950/50 text-cyan-200',
    dotClass: 'bg-cyan-400',
  },
  amtliches: {
    label: 'Amtliches',
    shortLabel: 'Amtliches',
    badgeClass: 'border-rose-500/45 bg-rose-950/50 text-rose-200',
    dotClass: 'bg-rose-400',
  },
  lifestyle: {
    label: 'Lifestyle & Boulevard',
    shortLabel: 'Lifestyle',
    badgeClass: 'border-pink-500/45 bg-pink-950/50 text-pink-200',
    dotClass: 'bg-pink-400',
  },
  umwelt: {
    label: 'Umwelt & Wetter',
    shortLabel: 'Umwelt',
    badgeClass: 'border-teal-500/45 bg-teal-950/50 text-teal-200',
    dotClass: 'bg-teal-400',
  },
  leserbriefe: {
    label: 'Leserbriefe',
    shortLabel: 'Leserbriefe',
    badgeClass: 'border-stone-500/50 bg-stone-800/80 text-stone-200',
    dotClass: 'bg-stone-400',
  },
  kritik: {
    label: 'Gastro-Kritik',
    shortLabel: 'Kritik',
    badgeClass: 'border-orange-500/45 bg-orange-950/50 text-orange-200',
    dotClass: 'bg-orange-400',
  },
};

export const NEWS_DESK_ORDER: NewsDesk[] = [
  'lokales',
  'wirtschaft',
  'feuilleton',
  'wissenschaft',
  'amtliches',
  'lifestyle',
  'umwelt',
  'leserbriefe',
  'kritik',
];

function hasNode(state: GameState, id: string): boolean {
  return (state.unlockedNodes ?? []).includes(id);
}

function hasAnyNode(state: GameState, ids: string[]): boolean {
  const set = new Set(state.unlockedNodes ?? []);
  return ids.some((id) => set.has(id));
}

function hasDomain(state: GameState, domain: string): boolean {
  return (state.discoveredSecrets ?? []).includes(domain as any);
}

function hasTag(state: GameState, tag: string): boolean {
  return (state.mods?.activeTags?.[tag] ?? 0) > 0;
}

function hasRatsActive(state: GameState): boolean {
  return (
    hasTag(state, 'ratten_kueche') ||
    hasAnyNode(state, [
      'spc_bio_laborratten',
      'spc_bio_ratten_sterne',
      'inf_bio_ratten_kueche',
      'inf_bio_ratten_express',
      'spc_bio_rat_training',
    ])
  );
}

function hasAntsActive(state: GameState): boolean {
  return hasTag(state, 'schwarm_logistik') || hasAnyNode(state, ['spc_bio_ameisen', 'inf_bio_ameisen_route']);
}

function getHqName(state: GameState): string {
  return (state.hqRegionId && REGION_MAP[state.hqRegionId]?.name) || 'der Region';
}

function interpolate(text: string, state: GameState): string {
  const soup = getDisplaySoupName(state.comboLab);
  const company = state.effectiveCompanyName ?? state.companyName;
  const hq = getHqName(state);
  const activeRegion =
    Object.values(state.regions ?? {})
      .filter((r) => (r.facilities?.length ?? 0) > 0 && r.id !== state.hqRegionId)
      .sort((a, b) => b.marketShare - a.marketShare)[0];
  const region = (activeRegion && REGION_MAP[activeRegion.id]?.name) || hq;
  return text
    .replace(/\{soup\}/g, soup)
    .replace(/\{company\}/g, company)
    .replace(/\{hq\}/g, hq)
    .replace(/\{region\}/g, region)
    .replace(/\{share\}/g, state.globalMarketShare.toFixed(1));
}

export const PRESS_ARTICLE_POOL: PressArticleDef[] = [
  // =========================================================================
  // LOKALES & ALLTAG
  // =========================================================================
  {
    id: 'art_lok_pendler_thermos',
    desk: 'lokales',
    category: 'info',
    byline: 'Aus der Lokalredaktion',
    headline: 'Erster Pendler im Frühzug mit Dampfkessel statt Aktentasche gesichtet',
    lead: 'Im 6:42-Regionalexpress sorgt ein Fahrgast für Neid und ein sehr ordentliches Zwiebelaroma.',
    body: [
      'Was als gewöhnlicher Dienstagmorgen begann, endete an Gleis 4 mit einer kleinen Kulturrevolution. Der 41-jährige Sachbearbeiter Jürgen M. klappte nicht etwa seinen Laptop auf, sondern schraubte einen dreistöckigen Thermosbehälter auf, aus dem vernehmbar {soup} dampfte.',
      '„Brötchen krümeln in die Tastatur“, erklärte M. ruhig gegenüber unserer Redaktion, während er zwei Kollegen im Vierersitz widerspruchslos je einen Holzlöffel reichte. Ein Schaffner bestätigte auf Anfrage, dass in den Beförderungsbedingungen zwar Fahrräder, nicht aber heiße Brühe geregelt seien.',
      'Die Bahn prüft nach eigenen Angaben bis Herbst, ob das Bordbistro künftig einfach drei große Töpfe an die Steckdose hängt.',
    ],
    gameNote: 'Die Nachfrage nach unkomplizierten Warmhalte-Lösungen steigt spürbar.',
    predicate: (s) => s.day >= 8,
  },
  {
    id: 'art_lok_wochenmarkt_sellerie',
    desk: 'lokales',
    category: 'info',
    byline: 'Marktbericht · {hq}',
    headline: 'Wochenmarkt meldet überraschenden Engpass bei Knollensellerie',
    lead: 'Standbetreiber zwischen Blumenkohl und Kartoffeln sprechen vom „hektischsten Donnerstag seit 2014“.',
    body: [
      'Noch vor neun Uhr waren an sämtlichen Gemüseständen in {hq} die Kisten mit Knollensellerie und Liebstöckel restlos geleert. Mehrere ältere Damen standen fassungslos vor den leeren Waagen und begutachteten misstrauisch einen auffällig gut gelaunten Einkäufer mit Rollwagen.',
      '„Ich wollte eigentlich nur meinen normalen Eintopf kochen“, klagte Rentnerin Gisela B., „und plötzlich heißt es, der ganze Bestand geht direkt in die neue {company}-Küche.“ Händler rechnen für die kommende Woche mit stabilen Preisen, solange niemand zusätzlich den Petersilienmarkt entdeckt.',
    ],
    predicate: (s) => s.placedFacilities.length >= 2,
  },
  {
    id: 'art_lok_kantine_gabeln',
    desk: 'lokales',
    category: 'info',
    byline: 'Stadtteil-Reportage',
    headline: 'Erste Betriebskantine schafft Gabeln still und leise ab',
    lead: 'In der großen Werkhalle liegen zwischen Tablett und Kasse nur noch tiefe Schüsseln.',
    body: [
      'Laut Kantinenchef Harald P. war die Entscheidung weder ideologisch noch modern, sondern schlicht eine Frage der Spülmaschine. „Vor einem Jahr haben wir noch 400 Schnitzel am Tag gedreht. Heute fragen mich die Leute nur noch, ob die {soup} schon durchgezogen ist.“',
      'Ein Sprecher des Betriebsrats betonte, es habe genau eine Beschwerde gegeben — ein Kollege aus dem Lager habe sich geweigert, seinen Kartoffelsalat mit dem Löffel zu essen. Man einigte sich auf ein Übergangsmodell mit genau drei verbliebenen Notfall-Gabeln im Schubfach.',
    ],
    predicate: (s) => s.placedFacilities.length >= 4,
  },
  {
    id: 'art_lok_dreirad_altstadt',
    desk: 'lokales',
    category: 'info',
    byline: 'Kommunalpolitik',
    headline: 'Stadtrat debattiert über Vorfahrt für dampfende Suppen-Dreiräder',
    lead: 'In der engen Altstadt stoßen historisches Kopfsteinpflaster und heiße Brühe aufeinander.',
    body: [
      'Fast zwei Stunden diskutierte der Verkehrsausschuss über die Frage, ob ein vollgeladenes Suppen-Dreirad rechtlich als Lieferwagen, Fahrrad oder „rollender Küchenherd“ einzustufen sei. Ein CDU-Stadtrat schlug spaßeshalber eine Höchstgeschwindigkeit nach Schwappkante vor.',
      'Anwohner zeigten sich indes überraschend pragmatisch. „Lieber riecht die Gasse mittags nach Majoran als nach Diesel“, sagte ein Buchhändler neben der Teststrecke. Die Abstimmung über eine eigene Kellen-Spur wurde auf den nächsten Monat vertagt.',
    ],
    predicate: (s) => hasNode(s, 'inf_dreirad') || s.placedFacilities.length >= 3,
  },
  {
    id: 'art_lok_expansion_region',
    desk: 'lokales',
    category: 'milestone',
    byline: 'Auslandskorrespondenz · {region}',
    headline: '„Schmeckt erstaunlich vernünftig“: Erste Filiale in {region} löst ruhiges Staunen aus',
    lead: 'Ein neuer Außenposten von {company} öffnet seine Klappe — die Schlange wächst ohne große Werbung.',
    body: [
      'Als am Morgen in {region} zum ersten Mal die Klappe des neuen {company}-Standorts hochfuhr, rechneten Beobachter mit skeptischen Blicken der einheimischen Gastronomie. Stattdessen stand bereits um halb zwölf ein halbes Dutzend Handwerker ordentlich in Reihe.',
      '„Normalerweise traue ich keinem Lokal ohne zerfledderte Speisekarte“, erklärte ein Elektriker beim ersten Löffel {soup}. „Aber das hier ist heiß, ehrlich und man muss nicht raten, was drin schwimmt.“ Der örtliche Bäcker nahm am Nachmittag demonstrativ zwei extra Brötchenkörbe aus dem Fenster.',
    ],
    gameNote: 'Die Marke gewinnt außerhalb der Heimatregion an Rückhalt.',
    predicate: (s) => s.finance.activeRegions >= 2,
  },

  // =========================================================================
  // WIRTSCHAFT
  // =========================================================================
  {
    id: 'art_wir_loeffel_boom',
    desk: 'wirtschaft',
    category: 'info',
    byline: 'Finanzredaktion Frankfurt',
    headline: 'Edelstahl-Boom: Besteckfabriken melden stärkstes Quartal seit 1998',
    lead: 'Während Brötchen-Aktien schwächeln, fahren Löffelhersteller unerwartete Sonderschichten.',
    body: [
      'An den europäischen Märkten sorgt ein eher unscheinbares Produkt für hochgezogene Augenbrauen. Mehrere mittelständische Besteckhersteller meldeten binnen eines Quartals prall gefüllte Auftragsbücher — getrieben von einer einzigen Nachfragequelle: Suppenlöffel mit besonders tiefer Mulde.',
      'Ein Börsenanalyst kommentierte trocken: „Wir haben unsere Einschätzung für tiefe Kellen von ‚Halten‘ auf ‚Warmhalten‘ angehoben.“ Großbäckereien beriefen unterdessen eine nicht-öffentliche Arbeitsgruppe zum Thema „Zukunft des belegten Brötchens“ ein.',
    ],
    predicate: (s) => s.day >= 18 && s.placedFacilities.length >= 3,
  },
  {
    id: 'art_wir_zwiebel_futures',
    desk: 'wirtschaft',
    category: 'info',
    byline: 'Rohstoffmarkt',
    headline: 'Zwiebel-Futures klettern nach kaltem Morgen auf neues Monatshoch',
    lead: 'Händler im Großmarkt führen den Preissprung direkt auf volle Großkessel zurück.',
    body: [
      'Wer an diesem Morgen zwei Kilo gelbe Zwiebeln im Großhandel erwerben wollte, bekam statt eines Achselzuckens eine kleine Marktprognose zu hören. Die Terminkontrakte zogen innerhalb weniger Stunden spürbar an, obwohl die Ernte eigentlich als solide gilt.',
      '„Normalerweise interessiert sich die Finanzwelt nur für Weizen, Öl und Kaffee“, sagte ein Rohstoffhändler mit leichtem Kopfschütteln. „Jetzt schicken mir Analysten morgens um sieben Fragen zur aktuellen Röstzwiebel-Reserve.“',
    ],
    predicate: (s) => s.day >= 25 && s.finance.netProfitEur >= 400,
  },
  {
    id: 'art_wir_immobilien_abluft',
    desk: 'wirtschaft',
    category: 'info',
    byline: 'Immobilien & Handel',
    headline: 'Eckläden mit Abluftgenehmigung legen bei der Miete kräftig zu',
    lead: 'Makler entdecken eine neue Zielgruppe jenseits von Bäckereien und Handyshops.',
    body: [
      'In vielen Innenstädten stand die klassische Eckfläche jahrelang leer oder wechselte zwischen Nagelstudio und Paketshop. Das Bild dreht sich merklich: Sobald ein Ladenlokal über einen Starkstromanschluss und einen halbwegs ehrlichen Abzug verfügt, landen noch am selben Tag drei Besichtigungsanfragen im Postfach.',
      '„Kunden riechen heute zweihundert Meter voraus, ob ein Mittagessen ernst gemeint ist“, erklärte eine Gewerbemaklerin. Die Mieten für ehemalige Metzgereien mit gefliestem Hinterraum klettern entsprechend leise nach oben.',
    ],
    predicate: (s) => s.placedFacilities.length >= 8,
  },
  {
    id: 'art_wir_broetchen_krise',
    desk: 'wirtschaft',
    category: 'milestone',
    byline: 'Wirtschaft am Sonntag',
    headline: 'Festkost-Branche rätselt: {company} erreicht bereits {share} % Weltmarktanteil',
    lead: 'Pizza-Verbände und Sandwich-Ketten laden zu einem hastig einberufenen Strategiegipfel.',
    body: [
      'Was lange als ruhiges Nischenprojekt aus {hq} belächelt wurde, lässt sich auf keiner Marktübersicht mehr übersehen. Mit {share} % weltweitem Anteil hat {company} erstmals eine Größenordnung erreicht, bei der selbst internationale Schnellrestaurant-Ketten nervös auf ihre Quartalsfolien blicken.',
      'Ein Verbandssprecher der Backwarenindustrie betonte vor Kameras, das klassische Kauen habe „nach wie vor eine treue Kernkundschaft“, räumte auf Nachfrage aber ein, dass die hauseigene Kantine beim Gipfel ebenfalls klare Brühe servierte.',
    ],
    gameNote: 'Große Wettbewerber reagieren zunehmend nervös auf deine Expansion.',
    predicate: (s) => s.globalMarketShare >= 5,
  },
  {
    id: 'art_wir_waschkueche_steuer',
    desk: 'wirtschaft',
    category: 'warning',
    byline: 'Finanzteil · Recherche',
    headline: 'Steuerprüfer wundern sich über „extrem hohe Ertragskraft“ einzelner Hinterzimmer',
    lead: 'Einige unauffällige Waschsalons und Safes melden überraschend präzise Tagesumsätze.',
    body: [
      'In einem nüchternen Dreizeiler des Fachblatts für Steuerberatung wird ein merkwürdiges Phänomen beschrieben: Manche kleine Seitenräume von Gastronomiebetrieben erwirtschaften pro Quadratmeter plötzlich mehr sauberen Umsatz als eine mittelgroße Tankstelle.',
      '„Man kann vieles abschreiben“, merkte ein anonymer Prüfer an, „aber irgendwann fällt auf, dass neben jedem zweiten Trockner ein sehr gut geführtes Kassenbuch liegt.“ Noch handele es sich lediglich um statistische Neugier — versicherte die Behörde.',
    ],
    gameNote: 'Achte auf dein Schwarzgeld-Verhältnis, bevor die Fahndung hellhörig wird.',
    predicate: (s) =>
      hasDomain(s, 'mafia') ||
      s.placedFacilities.some((f) => f.specialization === 'schatten_waschkueche'),
  },

  // =========================================================================
  // FEUILLETON
  // =========================================================================
  {
    id: 'art_feu_kauen_relikt',
    desk: 'feuilleton',
    category: 'info',
    byline: 'Kulturressort · Glosse',
    headline: 'Die stille Verabschiedung des Kauens',
    lead: 'Eine kleine Kulturgeschichte darüber, warum wir plötzlich wieder mit beiden Händen essen.',
    body: [
      'Jahrzehntelang galt es als Zeichen der Zivilisation, sein Mittagessen in klitzekleine Quadrate zu zerschneiden und zwanzig Minuten lang tapfer zu zermahlen. Nun feiert ausgerechnet das älteste Gericht der Menschheit ein erstaunlich selbstbewusstes Comeback.',
      'Kulturwissenschaftler sprechen bereits von der „Demokratisierung der warmen Schüssel“: kein Handy in der rechten Hand, kein Krümel auf dem Sakko, nur ein kurzes Innehalten über dampfendem Dampf. Selbst eingefleischte Berliner Kreativagenturen tauschen inzwischen Hafer-Latte gegen stilles Büro-Consommé.',
    ],
    predicate: (s) => s.day >= 14,
  },
  {
    id: 'art_feu_petersilie',
    desk: 'feuilleton',
    category: 'info',
    byline: 'Esskultur · Kolumne',
    headline: 'Warum Petersilie die ehrlichste Dekoration des Jahrhunderts ist',
    lead: 'Sie verspricht nichts, was sie nicht hält — außer vielleicht einem leicht besseren Foto.',
    body: [
      'Es gibt Speisen, die versuchen verzweifelt, durch essbares Gold oder komplizierte Schäume Bedeutung zu erlangen. Ein einziger Spritzer frischer Petersilie auf einer ehrlichen Schüssel {soup} erledigt dieselbe Aufgabe für vier Cent und deutlich weniger Selbstüberschätzung.',
      '„Das Auge isst mit“, sagt ein Münchner Typograf, der eigentlich nur eine Rezension über Schüsselschrift verfassen wollte. „Und das Auge ist heutzutage sehr dankbar für Dinge, die nicht blinken.“',
    ],
    predicate: (s) => s.day >= 30,
  },
  {
    id: 'art_feu_kessel_kino',
    desk: 'feuilleton',
    category: 'synergy',
    byline: 'Film & Bühne',
    headline: 'Kritiker staunen über neues „Suppen-Kino“: Erste Reihe bittet um Regenmäntel',
    lead: 'Statt raschelndem Popcorn klappern im Lichtspielhaus jetzt diskret die Löffel.',
    body: [
      'Als der Projektor anlief, dauerte es keine fünf Minuten, bis der Saal nach Lorbeer und leichtem Größenwahn roch. Das neue Erlebnisformat verbindet Leinwanddramatik mit zeitgenössischer Großkessel-Logistik — ein Experiment, das sowohl Filmfreunde als auch die Textilreinigung begeistert.',
      '„Besonders die ruhigen Szenen haben eine enorme thermische Wucht“, urteilte unser Kritiker nach der Premiere. Lediglich bei plötzlichen Kameraschwenks sollte man den eigenen Becher sicher mit beiden Daumen fixieren.',
    ],
    predicate: (s) => hasDomain(s, 'medien') || hasNode(s, 'inf_med_kessel_kino'),
  },
  {
    id: 'art_feu_guru_achtsamkeit',
    desk: 'feuilleton',
    category: 'domain',
    byline: 'Gesellschaft & Geist',
    headline: 'Morgendliche Brühen-Kreise ersetzen den klassischen Achtsamkeits-Workshop',
    lead: 'Immer mehr Sinnsucher treffen sich um sieben Uhr früh zum gemeinsamen Dampf-Atmen.',
    body: [
      'Wo früher Klangschalen und komplizierte Atemtechniken die Sonntagsruhe prägten, steht heute meist ein unscheinbarer Emailletopf in der Kreismitte. Teilnehmer versichern, schon der dritte Löffel {soup} erzeuge eine innere Ruhe, die mit herkömmlichem Kräutertee kaum zu erreichen sei.',
      'Ein Sprecher der Bewegung wies jeden Sektenvorwurf höflich zurück: „Wir bitten niemanden um sein Vermögen. Nur um eine pünktliche Rückgabe der Mehrwegschüssel.“',
    ],
    predicate: (s) => hasDomain(s, 'guru') || hasTag(s, 'kult_hingabe'),
  },

  // =========================================================================
  // WISSENSCHAFT
  // =========================================================================
  {
    id: 'art_wis_kellen_puls',
    desk: 'wissenschaft',
    category: 'info',
    byline: 'Redaktion Wissen',
    headline: 'Kurzstudie: Der Klang einer klappernden Schöpfkelle senkt den Puls messbar',
    lead: 'Forscher untersuchten 120 Probanden vor dem Mittagessen — das Ergebnis überraschte selbst Skeptiker.',
    body: [
      'Ein kleines Team aus der Akustik- und Ernährungsforschung hat gemessen, wie Menschen auf typische Küchengeräusche reagieren. Während Mikrowellen-Piepen zuverlässig leichten Stress auslöste, führte das rhythmische Anschlagen einer Edelstahl-Kelle an den Topfrand zu einem sofortigen Anstieg der Geduld.',
      '„Offenbar verknüpft das menschliche Gehirn dieses Geräusch seit Generationen mit verlässlicher Wärme“, so die Studienleiterin. Die Wissenschaft empfiehlt dennoch, Kellen nicht während Videokonferenzen als Entspannungsmethode einzusetzen.',
    ],
    predicate: (s) => s.day >= 22,
  },
  {
    id: 'art_wis_labor_natur_paradox',
    desk: 'wissenschaft',
    category: 'warning',
    byline: 'Uni-Pressestelle & Labor',
    headline: 'Rätsel im Prüflabor: Rezeptur gleichzeitig „100 % Ur-Natur“ und hochsynthetisch',
    lead: 'Zwei unabhängige Messgeräte legten ihre Ergebnisse nebeneinander — beide hatten recht.',
    body: [
      'Eigentlich sollte es eine unspektakuläre Routineanalyse werden. Doch als das Labor die aktuelle {soup} von {company} sowohl auf natürliche Kräuterspuren als auch auf industrielle Konservierungsstoffe prüfte, spuckte der Drucker zwei völlig widersprüchliche Bestwerte aus.',
      '„Das ist, als würde ein Auto gleichzeitig aus reinem Birkenholz bestehen und einen Reaktor im Kofferraum haben“, sagte der sichtlich müde Laborleiter. Die Marketingabteilung nannte den Befund prompt „post-biologische Tradition“ und bestellte ein größeres Etikett.',
    ],
    gameNote: 'Die Wissenschaft schaut nun etwas genauer auf deine Zutatenliste.',
    predicate: (s) => (s.sandboxEngines?.physics.axes.naturalness.paradox ?? 0) >= 35,
  },
  {
    id: 'art_wis_extremophile_flora',
    desk: 'wissenschaft',
    category: 'warning',
    byline: 'Mikrobiologie',
    headline: 'Ungewöhnliche Beobachtung: Hauskultur verdaut eigene Konservierungsstoffe',
    lead: 'Was eigentlich haltbar machen sollte, dient im Sammelbehälter offenbar als Vorspeise.',
    body: [
      'Ein Gastdoktorand bemerkte bei der routinemäßigen Nachkontrolle, dass sich die mikroskopisch kleinen Kulturen in einer Charge von {company} keineswegs zurückzogen. Stattdessen schienen sie sich ausgesprochen wohlzufühlen und bauten die eigentlich keimfeindlichen Zusätze methodisch ab.',
      '„Evolutionsbiologisch ist das faszinierend“, lautet der nüchterne Kommentar aus dem Institut. „Lebensmittelrechtlich bräuchten wir allerdings einen eigenen Ordner mit sehr dicken Trennblättern.“',
    ],
    predicate: (s) => (s.sandboxEngines?.physics.axes.bioActivity.paradox ?? 0) >= 35,
  },
  {
    id: 'art_wis_orbit_vibration',
    desk: 'wissenschaft',
    category: 'domain',
    byline: 'Raumfahrt & Physik',
    headline: 'Testcharge besteht Vibrationsprüfung: Keine einzige Erbse verlässt den Kurs',
    lead: 'Ingenieure loben die erstaunliche Flugstabilität neuer Weltraum-Rezepturen.',
    body: [
      'Auf dem Rütteltisch des Raumfahrt-Testzentrums scheitern normalerweise selbst hochkomplexe Instrumente. Die jüngste Testschüssel aus den Hallen von {company} überstand hingegen sieben Minuten simulierten Raketenstart ohne nennenswerten Spritzer am Rand.',
      '„Die Viskosität ist bemerkenswert diszipliniert“, sagte ein Versuchsleiter. Auf die Frage, ob man die Brühe im Notfall als Kühlmittel einsetzen könne, folgte ein höfliches, aber auffällig langes Schweigen.',
    ],
    predicate: (s) => hasDomain(s, 'raumfahrt') || hasTag(s, 'orbital_logistik'),
  },
  {
    id: 'art_wis_tiefsee_leuchten',
    desk: 'wissenschaft',
    category: 'domain',
    byline: 'Meeresforschung',
    headline: 'Biologen rätseln über schwach leuchtende Suppenschüsseln an der Küstenpromenade',
    lead: 'Die Becher sind eindeutig essbar — sie sparen nur nebenbei die Tischlampe.',
    body: [
      'Seit die ersten Tiefsee-Zutaten ihren Weg in die Küstenfilialen gefunden haben, verzeichnen Abendspaziergänger ein ungewohntes Lichtspiel entlang der Hafenmauer. Gäste berichten von einem ruhigen, meergrünen Schimmer, der erst nach dem letzten Löffel erlischt.',
      '„Völlig ungefährlich“, beruhigte das zuständige Institut am Nachmittag. „Man sollte nur beim Nachtangeln nicht vergessen, dass die eigenen Fische inzwischen wissen, wo der gute Plankton-Sud steht.“',
    ],
    predicate: (s) => hasDomain(s, 'tiefsee') || hasTag(s, 'tiefsee_logistik'),
  },

  // =========================================================================
  // AMTLICHES (STRICTLY GATED!)
  // =========================================================================
  {
    id: 'art_amt_ratten_kochmuetze',
    desk: 'amtliches',
    category: 'warning',
    byline: 'Amtliche Chronik · Dr. Bedenklich',
    headline: 'Oberamtsrat Dr. Bedenklich prüft verbindliche DIN-Norm für Ratten-Kochmützen',
    lead: 'Seit Nagetiere in der Küche dokumentiert sind, fordert das Ordnungsamt klare Kopfbedeckung.',
    body: [
      'Mit zwei dicken Schnellheftern unter dem Arm erschien Dr. Bernd Bedenklich am Morgen vor dem betroffenen Standort, um einen bisher nicht geregelten Grenzbereich des Hygienerechts zu begutachten. Im Mittelpunkt der Begehung stand die Frage, ab welcher Ohrenhöhe eine Mini-Kochmütze als „formschlüssig“ gilt.',
      '„Ich verbiete nichts vorschnell“, stellte Bedenklich gegenüber Pressevertretern klar. „Aber ich erwarte einen sauberen Gummizug und eine ordnungsgemäße Einweisung am Gemüsehobel.“ Die Stellungnahme des Betriebs fiel kurz aus: Sämtliche Mützen seien frisch gestärkt.',
    ],
    gameNote: 'Das Ordnungsamt beobachtet deine Küchen-Teams künftig etwas aufmerksamer.',
    // STRICT GATE: only fires when rats are actually unlocked!
    predicate: (s) => hasRatsActive(s),
  },
  {
    id: 'art_amt_zustaendigkeit',
    desk: 'amtliches',
    category: 'info',
    byline: 'Behördenspiegel',
    headline: 'Bürokratie-Wunder: Zwei Ämter erklären einander per Fax für unzuständig',
    lead: 'Die Frage, ob Suppe ein Lebensmittel oder schon Logistik-Infrastruktur sei, bleibt offen.',
    body: [
      'Mehrere Wochen lang tauschten zwei Behörden höfliche Schreiben im Amtsdeutsch aus, bevor beide zu dem selten einmütigen Schluss gelangten, die Akte liege ganz eindeutig im Nachbarhaus. Der Vorgang wiegt inzwischen knapp vier Kilo.',
      'Ein Verwaltungsrechtler beobachtet das Geschehen mit milder Faszination: „Sobald ein Unternehmen mehrere Abteilungen gleichzeitig beschäftigt, verliert jede einzelne das Monopol auf den Stempel.“ Für die Filialen ändert sich vorerst nichts — außer einem ungewohnt ruhigen Briefkasten.',
    ],
    predicate: (s) => (s.sandboxEngines?.conflicts.length ?? 0) > 0,
  },
  {
    id: 'art_amt_ameisen_gaensemarsch',
    desk: 'amtliches',
    category: 'domain',
    byline: 'Ordnungsamt & Verkehr',
    headline: 'Behörde irritiert über 40.000 Ameisen im exakten Gänsemarsch Richtung Bahnhof',
    lead: 'Die Insekten beachten offenbar sogar die rote Fußgängerampel.',
    body: [
      'Passanten riefen am Vormittag gleich dreimal die Meldestelle an, nachdem sich eine millimeterpräzise Straße kleiner Kuriere vom Hinterhof bis zur Mittagsausgabe bewegte. Schaden entstand keiner — im Gegenteil: Kein einziger Krümel blieb zurück.',
      '„Solange sie weder den Busverkehr behindern noch parken, haben wir keine rechtliche Handhabe“, seufzte ein Mitarbeiter des Ordnungsamts. Die Gewerkschaft der Fahrradkuriere kündigte dennoch eine freundliche Nachfrage zur Tarifbindung an.',
    ],
    predicate: (s) => hasAntsActive(s),
  },
  {
    id: 'art_amt_pyro_sicherheit',
    desk: 'amtliches',
    category: 'warning',
    byline: 'Gefahrgut & Brandschutz',
    headline: 'Versicherer fragt höflich nach: „Ist das eine Kantine oder ein Kraftstoffdepot?“',
    lead: 'Die außergewöhnlich hitzefesten Rezepte von {company} sorgen für neue Risikoklassen.',
    body: [
      'In einem nüchternen Einschreiben bat das Konsortium der Haftpflichtversicherer um eine genauere Aufschlüsselung des Begriffes „feurig abgeschmeckt“. Besonders die Frage nach dem Mindestabstand zwischen Suppenkessel und Vorhang wurde gleich zweimal unterstrichen.',
      'Ein Sprecher der Feuerwehr lobte immerhin die vorbildliche Ordnung an den Ausgaben: „Wenn man rechtzeitig Bescheid weiß, ist jeder scharfe Topf nur eine Frage der richtigen Handschuhe.“',
    ],
    predicate: (s) =>
      hasDomain(s, 'pyro') ||
      hasDomain(s, 'explosiv') ||
      (s.sandboxEngines?.physics.flammability ?? 0) >= 20,
  },
  {
    id: 'art_amt_militaer_feld',
    desk: 'amtliches',
    category: 'domain',
    byline: 'Sicherheit & Beschaffung',
    headline: 'Wehrtechnik-Notiz: Feldküchen loben die neue „unverwüstliche“ Beilage',
    lead: 'Selbst nach sechs Stunden Dauerregen bleibt die Brühe offenbar zuverlässig heiß.',
    body: [
      'Aus einem knappen Testbericht geht hervor, dass die jüngsten Großlieferungen von {company} bei Manövern auf ungewohnt viel Zustimmung stießen. Vor allem die Tatsache, dass kein einziger Becher durchweichte, wurde ausdrücklich hervorgehoben.',
      'Ein Quartiermeister bemerkte trocken, die Schüssel eigne sich im Notfall auch als präzises Gegengewicht für wackelige Feldbetten. Das Verteidigungsministerium prüft nun weitere Liefermengen.',
    ],
    predicate: (s) => hasDomain(s, 'militaer') || hasTag(s, 'militaer_freigabe'),
  },

  // =========================================================================
  // LIFESTYLE & BOULEVARD
  // =========================================================================
  {
    id: 'art_lif_schuerze_fashion',
    desk: 'lifestyle',
    category: 'info',
    byline: 'Stil & Alltag',
    headline: 'Schürzen mit versteckter Thermos-Tasche überraschend im Trend',
    lead: 'Vom Wochenmarkt bis ins Großraumbüro: Praktische Küchenmode verdrängt den Beutel.',
    body: [
      'Noch vor einem Jahr hätte niemand darauf gewettet, dass gewachste Schürzen in gedecktem Schiefergrau einmal zum bevorzugten Alltagsaccessoire junger Pendler werden. Doch die Nachfrage nach stabilen Taschen für Holzlöffel und Serviette steigt deutlich.',
      '„Es geht gar nicht um Mode“, sagt ein Designer aus Hamburg. „Die Leute merken bloß, dass man eine ordentliche {soup} nicht einfach in die Jackentasche steckt.“ Sogar der klassische Krawattenclip erlebt als Spritzer-Schutz ein kleines Revival.',
    ],
    predicate: (s) => s.day >= 35,
  },
  {
    id: 'art_lif_anti_bart_deckel',
    desk: 'lifestyle',
    category: 'info',
    byline: 'Produkt & Design',
    headline: 'Designpreis geht an unscheinbaren Becher mit „Anti-Bart-Tropfkante“',
    lead: 'Die Jury lobte vor allem die stille Rücksichtnahme auf das Morgensakko.',
    body: [
      'Große Gesten sucht man beim diesjährigen Siegerentwurf vergebens: kein Neon, kein QR-Code, bloß eine klug geformte Lippe am Deckelrand. Im Praxistest überlebten sowohl weiße Hemden als auch aufwendig gepflegte Schnurrbärte selbst eine scharfe Bremsung an der Ampel.',
      '„Endlich ein Produkt, das nicht versucht, mir beim Trinken ein Manifest vorzulesen“, schwärmte ein Jurymitglied nach der Preisverleihung.',
    ],
    predicate: (s) => hasAnyNode(s, ['inf_thermos_container', 'inf_foodtruck', 'inf_log_pfand_flotte']),
  },
  {
    id: 'art_lif_tech_qr_bro',
    desk: 'lifestyle',
    category: 'domain',
    byline: 'Digital & Szene',
    headline: 'Start-up-Szene kopiert dein Rezept und nennt es „Löffel-as-a-Service“',
    lead: 'Mit zwei Bildschirmen und einer eigenen App soll das Mittagessen endlich komplizierter werden.',
    body: [
      'Kaum hat {company} den Beweis erbracht, dass verlässliche Qualität reicht, versuchen drei junge Gründer in Coworking-Spaces die nächste Stufe: Suppe im Monatsabo inklusive Push-Nachricht bei optimaler Trinktemperatur.',
      'Auf dem Launch-Event lobte ein Investor die „disruptive Reduktion des Kau-Prozesses“. Die Gäste an der Theke warteten unterdessen zwanzig Minuten auf ihr WLAN-Passwort, bis die Schüsseln kalt waren.',
    ],
    predicate: (s) => hasDomain(s, 'tech') || hasTag(s, 'tech_hype'),
  },

  // =========================================================================
  // UMWELT & WETTER
  // =========================================================================
  {
    id: 'art_umw_tiefdruck_wuerzig',
    desk: 'umwelt',
    category: 'info',
    byline: 'Wetterredaktion',
    headline: 'Wetterdienst irritiert: Auffällig würziges Tiefdruckgebiet über den Filialen',
    lead: 'Satellitenbilder sind eindeutig — die Nase der Passanten allerdings noch genauer.',
    body: [
      'Normalerweise kündigt sich ein Wetterumschwung in der Innenstadt durch graue Wolken oder kalte Böen an. Heute registrierten gleich mehrere Messstationen zusätzlich eine milde, anhaltende Note von gerösteter Zwiebel und Lorbeer.',
      '„Das Phänomen ist meteorologisch völlig harmlos“, versicherte eine Meteorologin beim Abendbericht. Lediglich empfindliche Nachbarn sollten ihre Fenster erst schließen, wenn sie das Abendessen bereits selbst geplant haben.',
    ],
    predicate: (s) => s.placedFacilities.length >= 6,
  },
  {
    id: 'art_umw_greenwashing_bericht',
    desk: 'umwelt',
    category: 'warning',
    byline: 'Klima & Bilanz',
    headline: 'Nachhaltigkeitsbericht gelobt: Bilanz gleichzeitig „tiefrot“ und „klimapositiv“',
    lead: 'Investoren applaudieren verwirrt, Umweltverbände bitten um ein Rechenbeispiel.',
    body: [
      'Der neue Jahresbericht von {company} umfasst achtzig Seiten auf wunderbar mattem Recyclingpapier. Auf Seite 12 wird der hohe industrielle Ressourcenverbrauch nüchtern eingeräumt — auf Seite 13 aber bereits durch einen sehr freundlich gestalteten Kreislauf-Pfeil wieder ausgeglichen.',
      '„Die Grafiken sind hervorragend gesetzt“, urteilte ein Beobachter nach der Pressekonferenz. „Nur die Frage, wer die zwei widersprüchlichen Zahlen zusammenzählen soll, blieb im Raum stehen.“',
    ],
    predicate: (s) => (s.sandboxEngines?.physics.axes.ecology.paradox ?? 0) >= 35,
  },
  {
    id: 'art_umw_arktis_boom',
    desk: 'umwelt',
    category: 'domain',
    byline: 'Reise & Klima',
    headline: 'Reisebüros melden überraschenden Boom bei Kurztrips in warme Arktis-Oasen',
    lead: 'Wo früher nur Eisbären spazierten, stehen plötzlich dampfende Außen-Tresen.',
    body: [
      'Eigentlich hatten Veranstalter für den hohen Norden wie jedes Jahr auf Daunenjacken und Nordlichter gesetzt. Nun landen im Postfach Anfragen nach „Wochenendpaket mit garantiert heißer Schüssel und freiem Blick auf dampfendes Wasser“.',
      'Ein erfahrener Polarführer kommentierte die Entwicklung trocken: „Die Thermosflasche war hier oben schon immer der wichtigste Ausrüstungsgegenstand. Jetzt hat sie bloß ein Schild über der Tür.“',
    ],
    predicate: (s) => (s.domainSystems?.pyro?.arcticMeltPct ?? 0) >= 5,
  },

  // =========================================================================
  // LESERBRIEFE
  // =========================================================================
  {
    id: 'art_les_thermobecher',
    desk: 'leserbriefe',
    category: 'info',
    byline: 'Leserbrief · Horst K. (64), Hannover',
    headline: '„Endlich muss ich mich nicht mehr für meinen Thermobecher schämen“',
    lead: 'Jahrelang erntete ich in der Kantine mitleidige Blicke — heute fragt man nach dem Deckel.',
    body: [
      'Sehr geehrte Redaktion, seit über zwanzig Jahren bringe ich mir mittags eine kleine Kanne mit warmer Brühe ins Büro. Früher haben mich die jüngeren Kollegen deswegen freundlich belächelt und lieber teure Salate in Plastikschalen bestellt.',
      'Seit {company} hier um die Ecke eröffnet hat, hat sich der Wind gedreht. Gestern bat mich sogar der Abteilungsleiter um einen Tipp gegen kalte Hände am Schreibtisch. Manchmal lohnt es sich eben, einfach zu warten, bis die Vernunft nachzieht.',
    ],
    predicate: (s) => s.day >= 12,
  },
  {
    id: 'art_les_nachbar_zwiebel',
    desk: 'leserbriefe',
    category: 'info',
    byline: 'Leserbrief · Sabine R. (47), Leipzig',
    headline: '„Darf ein Mensch um 22:30 Uhr wirklich noch so gut riechende Zwiebeln anbraten?“',
    lead: 'Eine ernst gemeinte Frage an die Rechtsabteilung — und an meinen hungrigen Hausflur.',
    body: [
      'Liebe Suppdeutsche, ich bin eigentlich ein ausgesprochen geduldiger Mensch. Aber wenn seit einer Woche pünktlich zur Tagesschau der Duft Ihrer neuen {soup} durch das Treppenhaus zieht, verliert selbst der disziplinierteste Vorsatz für eine leichte Abendstulle seine Wirkung.',
      'Ich bitte hiermit nicht um Unterlassung, sondern um die verbindliche Einführung einer kleinen Klingel-Runde auf Etage drei.',
    ],
    predicate: (s) => s.placedFacilities.length >= 5,
  },
  {
    id: 'art_les_eltern_espresso',
    desk: 'leserbriefe',
    category: 'warning',
    byline: 'Leserbrief · Elternbeirat Süd',
    headline: '„Warum sind unsere Kinder nach der neuen Kinder-Kelle bis 23 Uhr hellwach?“',
    lead: 'Wir haben großes Verständnis für ehrliches Handwerk — aber bitte ohne sizilianischen Espresso.',
    body: [
      'Sehr geehrte Damen und Herren, das Angebot für unsere Jüngsten in der Mittagspause klang zunächst wunderbar. Ein kurzer Blick auf die ungewohnt schwungvolle Handschrift im Hausaufgabenheft weckte allerdings erste Zweifel.',
      'Unser Sohn erklärte beim Zähneputzen sehr höflich und mit erstaunlichem Tempo, er müsse jetzt noch „drei kleine Quartalsziele abarbeiten“. Wir bitten dringend um eine koffeinfreie Rückkehr zu Karotten.',
    ],
    predicate: (s) => hasNode(s, 'inf_fac_kinder_kelle') && hasNode(s, 'rez_mafia_espresso'),
  },

  // =========================================================================
  // GASTRO-KRITIK
  // =========================================================================
  {
    id: 'art_kri_erste_schuessel',
    desk: 'kritik',
    category: 'info',
    byline: 'Gastro-Kritik · H. M. Zinn',
    headline: 'Kurztest {soup}: Keine Tricks, erstaunlich viel Haltung',
    lead: 'Wir haben die neue Adresse ohne Voranmeldung getestet — und den Löffel wider Erwarten sauber abgelegt.',
    body: [
      'Ehrliche Kritik beginnt dort, wo die Speisekarte kurz bleibt. Bei {company} verzichtet man dankenswerterweise auf poetische Bezeichnungen und konzentriert sich auf das Wesentliche: Temperatur, Tiefe und eine Einlage, die ihren Namen verdient.',
      'Im Abgang zeigt {soup} genau jene ruhige Beständigkeit, die man sonst nur in vergessenen Dorfgasthöfen mit karierten Tischdecken findet. Der Service bleibt angenehm knapp — niemand fragt im Drei-Minuten-Takt, ob „alles in Ordnung“ sei.',
      'Fazit: Vier von fünf Kellen. Ein Punkt Abzug nur dafür, dass der Tisch gefährlich nah am zugigen Eingang stand.',
    ],
    predicate: (s) => s.day >= 6 && s.placedFacilities.length >= 1,
  },
  {
    id: 'art_kri_karton_vs_emaille',
    desk: 'kritik',
    category: 'info',
    byline: 'Architektur & Gastronomie',
    headline: 'Neue Flagship-Bistros erinnern entfernt an sehr gemütliche Kraftwerke',
    lead: 'Zwischen gebürstetem Stahl und warmem Dampf entsteht eine ganz eigene Form von Gastlichkeit.',
    body: [
      'Wer einen modernen Großstandort von {company} betritt, erkennt sofort die architektonische Handschrift: klare Linien, kurze Wege, kein einziges dekoratives Holzfass ohne Funktion. Es sieht aus, als hätten sich ein skandinavischer Möbeldesigner und ein erfahrener Kesselmeister freundlich geeinigt.',
      'Das Beste daran bleibt jedoch die Ruhe in der Schlange. Niemand studiert zehn Minuten lang Tafeln mit achtundvierzig Zutaten. Man zeigt nach vorn, bekommt seine Schüssel und hat plötzlich wieder einen freien Kopf.',
    ],
    predicate: (s) => s.placedFacilities.some((f) => f.tierKey === 'flagship' || f.tierKey === 'bistro'),
  },
  {
    id: 'art_kri_leidenfrost',
    desk: 'kritik',
    category: 'warning',
    byline: 'Gastro-Kritik · Sonderausgabe',
    headline: 'Physikalisches Risiko auf dem Teller: Gefrorener Kern in kochender Haut',
    lead: 'Ein kulinarischer Drahtseilakt, für den unser Tester erstmals Schutzbrille erbat.',
    body: [
      'Nur selten erlebt ein Gastro-Kritiker eine Schüssel, die gleichzeitig zwei Jahreszeiten simuliert. Der erste Eindruck war wohlig heiß, der zweite unvermittelt arktisch — dazwischen herrschte für einen kurzen Moment tiefes Schweigen am Nebentisch.',
      'Handwerklich verdient diese Dual-Phase-Küche Respekt, praktisch erfordert sie jedoch eine bemerkenswerte Disziplin beim Pusten. Wer unvorbereitet zusticht, lernt den Unterschied zwischen Temperatur und Charakter.',
    ],
    predicate: (s) => (s.sandboxEngines?.physics.axes.temperature.paradox ?? 0) >= 35,
  },
  {
    id: 'art_kri_ratten_sterne',
    desk: 'kritik',
    category: 'synergy',
    byline: 'Feinschmecker-Notiz',
    headline: 'Sensationeller Schnitt: Unbekannte Nachtschicht würfelt Schalotten millimetergenau',
    lead: 'Die Redaktion lobt eine „geradezu verblüffende Fingerfertigkeit“ hinter der Küchentür.',
    body: [
      'Selten war eine Zwiebelwürfelung in der Stadtpresse so sehr Gesprächsthema wie in dieser Woche. Selbst gestandene Meisterköche zeigten sich nach einer unangekündigten Kostprobe ratlos, wie man auf derart engem Raum eine derartige Präzision erreicht.',
      '„Das ist echte Hingabe zum Handwerk“, urteilte unser Kritiker. „Solange das Ergebnis so punktgenau abgeschmeckt ist, stellen wir keine überflüssigen Fragen nach der genauen Körpergröße der Belegschaft.“',
    ],
    predicate: (s) => hasRatsActive(s) && s.day >= 20,
  },
];

// =========================================================================
// Helper: Infer Desk from legacy NewsItem without explicit `desk`
// =========================================================================
export function inferNewsDesk(item: NewsItem): NewsDesk {
  if (item.desk) return item.desk;
  const h = item.headline.toLowerCase();
  if (/leserbrief/.test(h)) return 'leserbriefe';
  if (/kritik|tester|sterne|gastro|bistro/.test(h)) return 'kritik';
  if (/wetter|tiefdruck|klima|arktis|umwelt|öko|greenwash/.test(h)) return 'umwelt';
  if (/studie|labor|wissenschaft|physik|biolog|orbit|forschung|extremophil|paradox/.test(h)) {
    return 'wissenschaft';
  }
  if (/amt|behörde|bedenklich|ordnungsamt|vollstreck|auflage|hygiene|versicher|zoll|fax|bundesamt|blockade|putsch/.test(h)) {
    return 'amtliches';
  }
  if (/feuilleton|kultur|kino|museum|kunst|glosse|petersilie|guru|achtsam/.test(h)) {
    return 'feuilleton';
  }
  if (/trend|fashion|schürze|design|lifestyle|start-?up|becher/.test(h)) return 'lifestyle';
  if (/filiale|dreirad|standort|außenposten|erster suppenstand|wochenmarkt|pendler|stadt/.test(h)) {
    return 'lokales';
  }
  if (item.category === 'crisis' || item.category === 'warning') return 'amtliches';
  if (item.category === 'synergy') return 'feuilleton';
  return 'wirtschaft';
}

// =========================================================================
// Helper: Ensure EVERY NewsItem can expand into a crisp full article
// =========================================================================
export function expandNewsItemForReader(
  item: NewsItem,
  formatHeadlineFn?: (h: string) => string
): ExpandedArticle {
  const headline = formatHeadlineFn ? formatHeadlineFn(item.headline) : item.headline;
  const desk = inferNewsDesk(item);

  if (item.redactedBodySegments && item.redactedBodySegments.length > 0) {
    return {
      id: item.id,
      day: item.day,
      desk,
      byline: item.byline ?? `${NEWS_DESK_META[desk].label}-Redaktion`,
      headline,
      lead: item.lead ?? 'Ein aktueller Bericht aus der Redaktion der Suppdeutschen Zeitung.',
      body: item.body ?? [],
      redactedBodySegments: item.redactedBodySegments,
      hasRedactions: Boolean(item.hasRedactions),
      gameNote: item.gameNote,
      category: item.category,
    };
  }

  if (item.body && item.body.length > 0) {
    return {
      id: item.id,
      day: item.day,
      desk,
      byline: item.byline ?? `${NEWS_DESK_META[desk].label}-Redaktion`,
      headline,
      lead: item.lead ?? 'Ein aktueller Bericht aus der Redaktion der Suppdeutschen Zeitung.',
      body: item.body,
      gameNote: item.gameNote,
      category: item.category,
    };
  }

  const regionName = item.regionId ? REGION_MAP[item.regionId]?.name : undefined;
  const place = regionName ? ` (${regionName})` : '';

  const fallbackByDesk: Record<NewsDesk, { byline: string; lead: string; body: string[]; note?: string }> = {
    lokales: {
      byline: `Aus der Lokalredaktion${place}`,
      lead: 'Auf der Straße sorgt die jüngste Entwicklung für ruhiges, aber deutliches Interesse.',
      body: [
        `${headline}. Vor Ort bestätigten mehrere Anwohner, dass der Betrieb am Morgen ohne größere Aufregung, dafür mit zuverlässigem Dampf anlief.`,
        '„Man merkt schnell, wenn etwas im Alltag einfach funktioniert“, kommentierte ein Passant neben der Ausgabe. Weitere Reaktionen der Nachbarschaft stehen laut Redaktion noch aus.',
      ],
    },
    wirtschaft: {
      byline: `Wirtschaftsredaktion${place}`,
      lead: 'Beobachter werten den Vorgang als weiteres Zeichen dafür, dass Suppe längst kein Nebengeschäft mehr ist.',
      body: [
        `${headline}. In Branchenkreisen wurde die Meldung nüchtern aufgenommen, wenngleich mehrere Konkurrenten nach eigenen Angaben ihre Jahresplanung noch einmal aufgeschlagen haben.`,
        'Analysten verweisen darauf, dass planbare Versorgung und gleichmäßige Auslastung im Tagesgeschäft derzeit schwerer wiegen als laute Werbekampagnen.',
      ],
    },
    feuilleton: {
      byline: `Kultur & Gesellschaft${place}`,
      lead: 'Zwischen ehrlichem Handwerk und absurder Eskalation entsteht eine neue Alltagskultur.',
      body: [
        `${headline}. Im Rückblick wirkt es fast erstaunlich, wie schnell sich ungewöhnliche Kombinationen in der öffentlichen Wahrnehmung festsetzen können.`,
        '„Das Publikum verzeiht fast alles, solange es warm serviert wird“, lautet das knappe Fazit eines langjährigen Beobachters der Szene.',
      ],
    },
    wissenschaft: {
      byline: `Redaktion Wissen${place}`,
      lead: 'Die Messgeräte zeigen einen eindeutigen Trend — die Erklärung bleibt vorerst zurückhaltend.',
      body: [
        `${headline}. Fachleute weisen darauf hin, dass weitere Versuchsreihen nötig seien, bevor man sich auf eine endgültige Einordnung festlegen könne.`,
        'Bis dahin empfiehlt das Institut einen aufmerksamen Blick auf die nächsten Lieferungen und ausreichend feste Unterlagen im Labor.',
      ],
    },
    amtliches: {
      byline: `Amtliche Chronik${place}`,
      lead: 'Die zuständige Stelle hat einen neuen Vorgang angelegt und um geordnete Rückmeldung gebeten.',
      body: [
        `${headline}. Aus den bisher eingegangenen Vermerken geht hervor, dass der Fall mit gewohnter Gründlichkeit geprüft wird.`,
        'Ein Sprecher betonte, man handele ausdrücklich ohne Aufregung, behalte sich aber vor, bei weiteren Auffälligkeiten noch einmal persönlich vorbeizuschauen.',
      ],
      note: 'Aufmerksame Behörden können langfristig höhere Kosten oder Auflagen auslösen.',
    },
    lifestyle: {
      byline: 'Stil & Alltag',
      lead: 'Kleine Details am Rand der Suppen-Welt entwickeln ein erstaunliches Eigenleben.',
      body: [
        `${headline}. Was gestern noch als praktisches Hilfsmittel begann, taucht heute bereits in Gesprächen zwischen U-Bahn und Kantine auf.`,
        'Trendforscher geben sich gelassen: Mode kommt und geht, eine ordentliche Schüssel bleibt.',
      ],
    },
    umwelt: {
      byline: `Wetter & Umwelt${place}`,
      lead: 'Die Jahreszeit und die Küchen-Logistik liefern derzeit ein auffälliges Zusammenspiel.',
      body: [
        `${headline}. Die Messstationen meldeten neben den üblichen Werten eine erstaunlich ruhige Entwicklung entlang der Hauptrouten.`,
        'Meteorologen raten dennoch, auf plötzliche Temperaturwechsel vorbereitet zu bleiben.',
      ],
    },
    leserbriefe: {
      byline: 'Aus der Postmappe der Redaktion',
      lead: 'Eine Stimme aus unserer Leserschaft zum aktuellen Geschehen.',
      body: [
        `${headline}. Die Zuschrift erreichte die Redaktion auf sauber gefaltetem Papier mit einem höflichen Gruß am Rand.`,
        'Die Redaktion dankt für das rege Interesse — und für die Geduld in der Mittagsschlange.',
      ],
    },
    kritik: {
      byline: 'Gastro-Kritik',
      lead: 'Ein knapper Eindruck direkt vom Tisch.',
      body: [
        `${headline}. Unaufgeregt, heiß und mit einem bemerkenswerten Gespür für den richtigen Zeitpunkt serviert.`,
        'Unsere Redaktion wird die Entwicklung an dieser Stelle weiter ruhig, aber aufmerksam begleiten.',
      ],
    },
  };

  const fb = fallbackByDesk[desk];
  return {
    id: item.id,
    day: item.day,
    desk,
    byline: item.byline ?? fb.byline,
    headline,
    lead: item.lead ?? fb.lead,
    body: fb.body,
    gameNote: item.gameNote ?? fb.note,
    category: item.category,
  };
}

// =========================================================================
// Periodic Curated Article Picker (organic cadence, strict gating, oncePerRun)
// =========================================================================
export function pickCuratedPressArticle(state: GameState): NewsItem | null {
  // Never spam: target a full editorial article roughly every 14–18 days (first around Day 6)
  const existingNews = state.news ?? [];
  const usedIds = new Set<string>();
  let lastEditorialDay = 0;
  for (const n of existingNews) {
    if (n.articleId) {
      usedIds.add(n.articleId);
      if (n.day > lastEditorialDay) lastEditorialDay = n.day;
    }
  }

  if (state.day < 6) return null;
  const minGap = state.day < 40 ? 12 : 16;
  if (lastEditorialDay > 0 && state.day - lastEditorialDay < minGap) return null;

  const eligible = PRESS_ARTICLE_POOL.filter(
    (def) => !usedIds.has(def.id) && def.predicate(state)
  );
  if (eligible.length === 0) return null;

  // Prefer desks that haven't appeared recently for maximum variety
  const recentDesks = new Set(
    existingNews
      .filter((n) => n.articleId)
      .slice(0, 3)
      .map((n) => inferNewsDesk(n))
  );
  const freshDesk = eligible.filter((def) => !recentDesks.has(def.desk));
  const pool = freshDesk.length > 0 ? freshDesk : eligible;

  // Prefer reactive/domain/paradox articles over generic ones so the paper reacts directly to play
  const reactive = pool.filter(
    (def) =>
      def.desk === 'amtliches' ||
      def.category === 'synergy' ||
      def.category === 'warning' ||
      def.category === 'domain' ||
      def.category === 'milestone'
  );
  const finalPool = reactive.length > 0 && state.day % 2 === 0 ? reactive : pool;
  const chosen = finalPool[Math.abs(state.day * 7 + state.unlockedNodes.length * 3) % finalPool.length];

  return {
    id: `news_art_${chosen.id}_${state.day}`,
    articleId: chosen.id,
    day: state.day,
    category: chosen.category,
    desk: chosen.desk,
    byline: interpolate(chosen.byline, state),
    headline: interpolate(chosen.headline, state),
    lead: interpolate(chosen.lead, state),
    body: chosen.body.map((p) => interpolate(p, state)),
    gameNote: chosen.gameNote ? interpolate(chosen.gameNote, state) : undefined,
  };
}
