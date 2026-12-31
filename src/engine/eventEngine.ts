import {
  NODE_MAP,
  PRESSURES,
  PRESSURE_MAP,
  REGIONS,
  REGION_MAP,
  SYNERGY_MAP,
} from '../data/index';
import { getActiveSpecialDomains, isSecretDomainActive } from './domainSystems';
import { getHumanTagLabel } from './eventComposer';
import {
  DIFFICULTY_CONFIG,
  type AchievementDef,
  type CausalQueueItem,
  type DomainId,
  type EventOption,
  type GameEvent,
  type GameState,
  type NewsItem,
  type PressureCause,
  type PressureId,
  type PressureState,
  type StoryModalItem,
} from '../types/game';

const CRISIS_PRESSURE_IDS: PressureId[] = [
  'hygieneDruck',
  'fahndungsDruck',
  'konkurrenzDruck',
  'kostenDruck',
];

const ALL_PRESSURE_IDS: PressureId[] = [
  'hygieneDruck',
  'fahndungsDruck',
  'konkurrenzDruck',
  'kostenDruck',
  'militaerInteresse',
  'raumfahrtInteresse',
  'unterweltAngebot',
  'guruResonanz',
];

const MAFIA_PREFIXES = ['rez_mafia_', 'inf_mafia_', 'spc_mafia_'];
const MILITAER_PREFIXES = ['rez_mil_', 'inf_mil_', 'spc_mil_'];
const RAUMFAHRT_PREFIXES = ['rez_raum_', 'inf_raum_', 'spc_raum_'];
const GURU_PREFIXES = ['rez_guru_', 'inf_guru_', 'spc_guru_'];
const BIO_PREFIXES = ['rez_bio_', 'inf_bio_', 'spc_bio_'];

const GURU_WELLNESS_NODES = [
  'rez_ingwer',
  'rez_kuerbis',
];

const SPACE_TECH_NODES = [
  'inf_vakuum_pack',
  'inf_thermos_container',
  'inf_kuehl_lkw',
];

const EXPENSIVE_FACILITY_KEYS = new Set(['flagship', 'megakuppel', 'mondkantine', 'bunker']);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function hasTag(state: GameState, tag: string): boolean {
  return (state.mods.activeTags[tag] ?? 0) > 0;
}

function hasNode(state: GameState, nodeId: string): boolean {
  return state.unlockedNodes.includes(nodeId);
}

function countNodesWithPrefixes(state: GameState, prefixes: string[]): number {
  let count = 0;
  for (const id of state.unlockedNodes) {
    if (prefixes.some((p) => id.startsWith(p))) {
      count += 1;
    }
  }
  return count;
}

function countHighTierFacilities(state: GameState): number {
  let count = 0;
  for (const reg of Object.values(state.regions)) {
    for (const fac of reg.facilities) {
      if (EXPENSIVE_FACILITY_KEYS.has(fac.tierKey)) {
        count += fac.count;
      }
    }
  }
  return count;
}

function hasAnyFacility(reg: GameState['regions'][string]): boolean {
  return reg.facilities.some((f) => f.count > 0);
}

function getBlockedRegionId(state: GameState): string | undefined {
  for (const reg of Object.values(state.regions)) {
    if (reg.isBlocked) return reg.id;
  }
  return undefined;
}

function getHighestShareRegionId(state: GameState, predicate?: (regionId: string) => boolean): string | undefined {
  let bestId: string | undefined;
  let bestShare = -1;
  for (const reg of Object.values(state.regions)) {
    if (predicate && !predicate(reg.id)) continue;
    if (reg.marketShare > bestShare) {
      bestShare = reg.marketShare;
      bestId = reg.id;
    }
  }
  return bestId;
}

function makeNews(
  day: number,
  slug: string,
  headline: string,
  category: NewsItem['category'],
  regionId?: string
): NewsItem {
  return {
    id: `news_d${day}_${slug}`,
    day,
    headline,
    category,
    regionId,
  };
}

function cloneEvent(tpl: GameEvent, regionId?: string): GameEvent {
  return {
    ...tpl,
    regionId: regionId ?? tpl.regionId,
    options: tpl.options.map((o) => ({
      ...o,
      effects: {
        ...o.effects,
        pressureDeltas: o.effects.pressureDeltas ? { ...o.effects.pressureDeltas } : undefined,
        queueFollowUp: o.effects.queueFollowUp ? { ...o.effects.queueFollowUp } : undefined,
      },
    })),
  };
}

function isEventAlreadyQueuedOrSeen(state: GameState, eventId: string): boolean {
  if (state.resolvedOneTimeEvents.includes(eventId)) return true;
  if (state.activeEvent?.id === eventId) return true;
  if (state.pendingEvents.some((e) => e.id === eventId)) return true;
  if (state.eventHistory.some((h) => h.eventId === eventId)) return true;
  return false;
}

function getDomainNodeCount(state: GameState, domain: DomainId): number {
  switch (domain) {
    case 'militaer':
      return countNodesWithPrefixes(state, MILITAER_PREFIXES);
    case 'raumfahrt':
      return countNodesWithPrefixes(state, RAUMFAHRT_PREFIXES);
    case 'mafia':
      return countNodesWithPrefixes(state, MAFIA_PREFIXES);
    case 'guru':
      return countNodesWithPrefixes(state, GURU_PREFIXES);
    case 'biologie':
      return countNodesWithPrefixes(state, BIO_PREFIXES);
    default:
      return 0;
  }
}

// ============================================================================
// 1. ACHIEVEMENTS (Exact 30: 5 per category)
// ============================================================================

export const ACHIEVEMENTS: AchievementDef[] = [
  // expansion (5)
  {
    id: 'ach_exp_first_branch',
    title: 'Zweiter Topf auf dem Herd',
    desc: 'Versorge gleichzeitig mindestens 2 Regionen mit aktiven Filialen.',
    category: 'expansion',
  },
  {
    id: 'ach_exp_continent',
    title: 'Kontinental-Kelle',
    desc: 'Erschließe mindestens 8 aktive Regionen gleichzeitig.',
    category: 'expansion',
  },
  {
    id: 'ach_exp_island',
    title: 'Brückenkopf auf der Insel',
    desc: 'Erreiche mindestens 20 % Marktanteil in einer Insel-Region.',
    category: 'expansion',
  },
  {
    id: 'ach_exp_half_world',
    title: 'Halbe Welt ausgelöffelt',
    desc: 'Erreiche mindestens 50 % globalen Marktanteil.',
    category: 'expansion',
  },
  {
    id: 'ach_exp_global_total',
    title: 'Totale Flüssig-Ordnung',
    desc: 'Erreiche 95 % globalen Marktanteil oder gewinne die Kampagne.',
    category: 'expansion',
  },

  // physics (5)
  {
    id: 'ach_phy_immortal',
    title: 'Unsterbliche Brühe',
    desc: 'Steigere die Haltbarkeit deiner Suppe auf mindestens 365 Tage.',
    category: 'physics',
  },
  {
    id: 'ach_phy_dual_temp',
    title: 'Thermodynamik abbestellt',
    desc: 'Erreiche das duale Temperaturprofil (gleichzeitig heiß und kalt geeignet).',
    category: 'physics',
  },
  {
    id: 'ach_phy_gel_master',
    title: 'Schwappsichere Nation',
    desc: 'Erreiche mindestens 85 Punkte Transport-Stabilität.',
    category: 'physics',
  },
  {
    id: 'ach_phy_pure_bio',
    title: 'Naturbursche im Kessel',
    desc: 'Halte mindestens 90 % Natürlichkeit bei mindestens 15 % Weltmarktanteil.',
    category: 'physics',
  },
  {
    id: 'ach_phy_addict',
    title: 'Unstillbarer Heißhunger',
    desc: 'Erreiche einen Suchtfaktor von mindestens 70 Punkten.',
    category: 'physics',
  },

  // domain (5)
  {
    id: 'ach_dom_militaer',
    title: 'Feldverpflegung Klasse A',
    desc: 'Schalte das Militär-Gate frei und erwerbe mindestens 3 Militär-Upgrades.',
    category: 'domain',
  },
  {
    id: 'ach_dom_raumfahrt',
    title: 'Suppe in der Stratosphäre',
    desc: 'Schalte das Raumfahrt-Gate frei und erwerbe mindestens 3 Raumfahrt-Upgrades.',
    category: 'domain',
  },
  {
    id: 'ach_dom_mafia',
    title: 'La Famiglia del Brodo',
    desc: 'Schalte das Unterwelt-Gate frei und erwerbe mindestens 3 Mafia-Upgrades.',
    category: 'domain',
  },
  {
    id: 'ach_dom_guru',
    title: 'Erleuchtete Kelle',
    desc: 'Schalte das Guru-Gate frei und erwerbe mindestens 3 Kult-Upgrades.',
    category: 'domain',
  },
  {
    id: 'ach_dom_biologie',
    title: 'Evolution im Kochtopf',
    desc: 'Erforsche mindestens 6 Biologie- und Schwarm-Upgrades.',
    category: 'domain',
  },

  // synergy (5)
  {
    id: 'ach_syn_first',
    title: 'Erstes Zahnrad greift',
    desc: 'Aktiviere deine erste bereichsübergreifende Synergie.',
    category: 'synergy',
  },
  {
    id: 'ach_syn_trio',
    title: 'Getriebe läuft geschmiert',
    desc: 'Aktiviere gleichzeitig mindestens 3 Synergien.',
    category: 'synergy',
  },
  {
    id: 'ach_syn_seven',
    title: 'Sieben-Gänge-Getriebe',
    desc: 'Aktiviere gleichzeitig mindestens 7 Synergien.',
    category: 'synergy',
  },
  {
    id: 'ach_syn_fifteen',
    title: 'Uhrwerk-Konzern',
    desc: 'Aktiviere gleichzeitig mindestens 15 Synergien.',
    category: 'synergy',
  },
  {
    id: 'ach_syn_all_tags',
    title: 'Vollausstattung ab Werk',
    desc: 'Verfüge gleichzeitig über mindestens 12 aktive System-Tags.',
    category: 'synergy',
  },

  // crisis (5)
  {
    id: 'ach_cri_first_resolve',
    title: 'Akte ordnungsgemäß geschlossen',
    desc: 'Löse dein erstes Konzern- oder Krisen-Ereignis.',
    category: 'crisis',
  },
  {
    id: 'ach_cri_gear_counter',
    title: 'Systemlücke konsequent genutzt',
    desc: 'Entschärfe mindestens 3 Ereignisse per Zahnrad-Konter oder Behördenabbau.',
    category: 'crisis',
  },
  {
    id: 'ach_cri_survivor',
    title: 'Juristisch unkündbar',
    desc: 'Bearbeite mindestens 8 Ereignisse, ohne dass die Behörden 85 % erreichen.',
    category: 'crisis',
  },
  {
    id: 'ach_cri_high_wire',
    title: 'Tanz auf dem Prüfbericht',
    desc: 'Bestehe im laufenden Spiel oder Sieg mit mindestens 75 % Behörden-Aufmerksamkeit.',
    category: 'crisis',
  },
  {
    id: 'ach_cri_clean_sheet',
    title: 'Tadellose Weste',
    desc: 'Erreiche Tag 60 mit höchstens 15 % Behörden-Aufmerksamkeit.',
    category: 'crisis',
  },

  // economy (5)
  {
    id: 'ach_eco_profit_1k',
    title: 'Solide schwarze Zahlen',
    desc: 'Erziele einen Tagesgewinn von mindestens 1.000 €.',
    category: 'economy',
  },
  {
    id: 'ach_eco_profit_5k',
    title: 'Kessel voller Dividende',
    desc: 'Erziele einen Tagesgewinn von mindestens 5.000 €.',
    category: 'economy',
  },
  {
    id: 'ach_eco_cash_25k',
    title: 'Strategische Kriegskasse',
    desc: 'Halte gleichzeitig mindestens 25.000 € Barreserve auf dem Konto.',
    category: 'economy',
  },
  {
    id: 'ach_eco_builders',
    title: 'Filialisten-Syndikat',
    desc: 'Errichte insgesamt mindestens 20 Filialen weltweit.',
    category: 'economy',
  },
  {
    id: 'ach_eco_low_spoilage',
    title: 'Kein Tropfen verschwendet',
    desc: 'Halte bei mindestens 5 aktiven Regionen eine Verderb-Quote von höchstens 1,5 %.',
    category: 'economy',
  },
];

// ============================================================================
// 2. EVENT TEMPLATES (34 rich deterministic events)
// ============================================================================

export const EVENT_TEMPLATES: Record<string, GameEvent> = {
  // --------------------------------------------------------------------------
  // A) 4 Crisis Pressure Triggers
  // --------------------------------------------------------------------------
  evt_hygiene_razzia: {
    id: 'evt_hygiene_razzia',
    title: 'Unangekündigte Hygiene-Razzia',
    category: 'crisis',
    pressureId: 'hygieneDruck',
    triggerReason: 'Anhaltende Beanstandungen aus der Lebensmittelaufsicht.',
    body: 'Drei Beamte in weißen Schutzanzügen betreten zeitgleich deine geschäftigste Küche. Ein Prüfer klopft gegen ein Fass mit der Notiz „rustikal gereift“ und verlangt lückenlose Kühlprotokolle der letzten zwölf Monate.',
    options: [
      {
        id: 'opt_hyg_audit',
        label: 'Sofort-Grundreinigung & Bußgeld zahlen',
        desc: 'Begleiche die Verwarnung und ersetze beanstandete Chargen rückstandslos.',
        costEur: 650,
        effects: {
          eurDelta: -650,
          authoritiesDelta: -4,
          pressureDeltas: { hygieneDruck: -25 },
          newsText: 'Konzern zahlt Verwarnung und präsentiert glänzende Edelstahlkessel für die Lokalpresse.',
        },
      },
      {
        id: 'opt_hyg_delay',
        label: 'Aktenberg anfordern & weiterkochen',
        desc: 'Verzögere die Prüfung formal. Spart Geld, reizt aber Redaktionen und Behörden.',
        effects: {
          authoritiesDelta: 6,
          pressureDeltas: { hygieneDruck: -10, fahndungsDruck: 10 },
          queueFollowUp: {
            eventId: 'evt_investigativ_bericht',
            title: 'Investigativ-Bericht zur Küchenhygiene',
            delayDays: 10,
            sourceLabel: 'Hygiene-Razzia (verschleppt)',
            preventedByTag: 'medien_kontrolle',
          },
          newsText: 'Gesundheitsamt bemängelt fehlende Kooperation – ein Reporterteam hakt bereits nach.',
        },
      },
      {
        id: 'opt_hyg_counter_tarnung',
        label: 'Zahnrad-Konter: Musterküche vorführen',
        desc: 'Leite die Prüfer in eine tadellose Schein-Küche um und serviere lauwarmen Kamillentee.',
        requiredTag: 'tarnung',
        isGearCounter: true,
        effects: {
          authoritiesDelta: -6,
          infDelta: 4,
          pressureDeltas: { hygieneDruck: -35 },
          newsText: 'Prüfer verlassen hochzufrieden das makellose Vorzeige-Objekt im Nebengebäude.',
        },
      },
      {
        id: 'opt_hyg_counter_secret',
        label: 'Zahnrad-Konter: Sperrvermerk vorzeigen',
        desc: 'Erkläre den Kesselinhalt zur vertraulichen Einsatz-Nutrition außerhalb ziviler Aufsicht.',
        requiredTag: 'staatsgeheimnis',
        isGearCounter: true,
        effects: {
          authoritiesDelta: -9,
          rndDelta: 6,
          pressureDeltas: { hygieneDruck: -40 },
          newsText: 'Hygiene-Beamte ziehen nach kurzem Telefonat mit dem Ministerium wortlos ab.',
        },
      },
    ],
  },

  evt_interpol_ermittlung: {
    id: 'evt_interpol_ermittlung',
    title: 'Internationale Ermittlungsakte',
    category: 'crisis',
    pressureId: 'fahndungsDruck',
    triggerReason: 'Verdächtige Kassenströme wecken überregionale Neugier.',
    body: 'Ein Koordinator aus Lyon legt eine erstaunlich dicke Mappe vor: auffällige Wiederkaufsraten, nächtliche Lieferwagen und Kontobewegungen mit dem Verwendungszweck „Petersilien-Sonderfonds“.',
    options: [
      {
        id: 'opt_int_lawyers',
        label: 'Top-Kanzlei beauftragen',
        desc: 'Beantrage Verfahrensprüfung, Schwärzung der Rezeptur und vorläufige Akteneinsicht.',
        costEur: 1100,
        effects: {
          eurDelta: -1100,
          authoritiesDelta: -6,
          pressureDeltas: { fahndungsDruck: -25 },
          newsText: 'Wirtschaftskanzlei bremst internationale Ermittlung mit 420-seitiger Geschäftsordnungsrüge.',
        },
      },
      {
        id: 'opt_int_stonewall',
        label: 'Aussage verweigern & Lieferkette splitten',
        desc: 'Verschleiere Routen provisorisch – erhöht allerdings das Risiko von Zoll- und Regionalsperren.',
        effects: {
          authoritiesDelta: 7,
          pressureDeltas: { fahndungsDruck: -8, kostenDruck: 10 },
          queueFollowUp: {
            eventId: 'evt_zoll_razzia',
            title: 'Koordinierte Zoll-Razzia',
            delayDays: 9,
            sourceLabel: 'Internationale Ermittlungsakte',
            preventedByTag: 'grenz_umgehung',
          },
          newsText: 'Fahndungsbehörden kündigen verschärfte Kontrollen an Häfen und Knotenpunkten an.',
        },
      },
      {
        id: 'opt_int_counter_orbit',
        label: 'Zahnrad-Konter: Exterritoriale Zuständigkeit',
        desc: 'Verweise sämtliche Ladungen freundlich an die Postadresse außerhalb nationaler Luftgrenzen.',
        requiredTag: 'orbital_immunitaet',
        isGearCounter: true,
        effects: {
          authoritiesDelta: -11,
          infDelta: 6,
          pressureDeltas: { fahndungsDruck: -45 },
          newsText: 'Ermittlungsakte scheitert an Zuständigkeitsfrage zwischen Seerecht und Weltraumvertrag.',
        },
      },
      {
        id: 'opt_int_counter_religion',
        label: 'Zahnrad-Konter: Kultus-Immunität geltend machen',
        desc: 'Deklariere umstrittene Rezeptbestandteile als verfassungsrechtlich geschützte Sakralkräuter.',
        requiredTag: 'religionsschutz',
        isGearCounter: true,
        effects: {
          authoritiesDelta: -8,
          infDelta: 5,
          pressureDeltas: { fahndungsDruck: -36 },
          newsText: 'Gericht stoppt Durchsuchung: Eingriff in die kulinarische Glaubensfreiheit unzulässig.',
        },
      },
    ],
  },

  evt_kartell_offensive: {
    id: 'evt_kartell_offensive',
    title: 'Großoffensive der Festkost-Allianz',
    category: 'crisis',
    pressureId: 'konkurrenzDruck',
    triggerReason: 'Die Festkost-Konkurrenz schließt sich zur Gegenoffensive zusammen.',
    body: 'Burger-Ketten, Tiefkühl-Konzerne und der Bundesverband des knusprigen Brötchens schließen ein Zweckbündnis. Plakatwände in ganz Europa fragen: „Wollen Sie wirklich kauen verlernen?“',
    options: [
      {
        id: 'opt_kar_pr',
        label: 'Gegenkampagne starten',
        desc: 'Investiere in Studien zur Kiefer-Entlastung und rabattierte Probierbecher.',
        costEur: 850,
        effects: {
          eurDelta: -850,
          infDelta: 6,
          authoritiesDelta: -2,
          pressureDeltas: { konkurrenzDruck: -25 },
          newsText: 'Gegenkampagne dreht Debatte: „Löffel-Ergonomie“ schafft es in die Abendnachrichten.',
        },
      },
      {
        id: 'opt_kar_pricewar',
        label: 'Brutalen Preiskampf ausrufen',
        desc: 'Senke die Preise kurzfristig unter Schmerzgrenze. Belastet die Marge, erzwingt aber Respekt.',
        effects: {
          eurDelta: -400,
          authoritiesDelta: 4,
          pressureDeltas: { konkurrenzDruck: -18, kostenDruck: 16 },
          queueFollowUp: {
            eventId: 'evt_kartell_klage',
            title: 'Kartellklage wegen Dumping-Preisen',
            delayDays: 11,
            sourceLabel: 'Preiskampf gegen Festkost-Allianz',
            preventedByTag: 'orbital_immunitaet',
          },
          newsText: 'Preiskampf um Mittagstische eskaliert – Wettbewerbswächter beobachten jedes Angebot.',
        },
      },
      {
        id: 'opt_kar_counter_media',
        label: 'Zahnrad-Konter: Leitartikel umdrehen',
        desc: 'Lass eigene Redaktionen die Festkost-Allianz als überholtes Fett-Kartell entlarven.',
        requiredTag: 'medien_kontrolle',
        isGearCounter: true,
        effects: {
          infDelta: 8,
          authoritiesDelta: -5,
          pressureDeltas: { konkurrenzDruck: -38 },
          newsText: 'Suopdeutsche Zeitung enthüllt Lobby-Finanzen der Brötchen-Industrie – Image-Boom für Suppe.',
        },
      },
      {
        id: 'opt_kar_counter_mil',
        label: 'Zahnrad-Konter: Versorgungssicherheit anführen',
        desc: 'Stelle konkurrierende Filialketten als ungeeignet für Krisenvorsorge und Logistiknormen dar.',
        requiredTag: 'militaer_freigabe',
        isGearCounter: true,
        effects: {
          rndDelta: 5,
          authoritiesDelta: -6,
          pressureDeltas: { konkurrenzDruck: -32 },
          newsText: 'Ausschreibung bevorzugt normierte Flüssignahrung – Festkost-Allianz verliert Rückhalt.',
        },
      },
    ],
  },

  evt_liquiditaets_krise: {
    id: 'evt_liquiditaets_krise',
    title: 'Akuter Liquiditätsengpass',
    category: 'crisis',
    pressureId: 'kostenDruck',
    triggerReason: 'Steigende Fixkosten und knappe Rücklagen setzen die Kasse unter Spannung.',
    body: 'Die Controller-Abteilung legt eine rote Excel-Tabelle ohne Kommentar auf den Tisch. Vermieter, Großhändler und Kühlstrom-Anbieter wünschen sich ihre Überweisungen zunehmend in der Gegenwart.',
    options: [
      {
        id: 'opt_liq_credit',
        label: 'Überbrückungskredit ziehen',
        desc: 'Sichere sofort Cash-Flow zu leicht unangenehmen Konditionen im Kleingedruckten.',
        effects: {
          eurDelta: 1200,
          authoritiesDelta: 3,
          pressureDeltas: { kostenDruck: -20, fahndungsDruck: 8 },
          queueFollowUp: {
            eventId: 'evt_finanzamt_pruefung',
            title: 'Sonderprüfung des Finanzamts',
            delayDays: 12,
            sourceLabel: 'Kurzfristiger Überbrückungskredit',
            preventedByTag: 'religionsschutz',
          },
          newsText: 'Konzern sichert sich frische Liquidität – Finanzprüfer heben gleichzeitig die Augenbrauen.',
        },
      },
      {
        id: 'opt_liq_cut',
        label: 'Sparprogramm in Küche & Logistik',
        desc: 'Strecke Portionen und halbiere Überstunden. Senkt den Druck, schürt aber Unmut beim Personal.',
        effects: {
          eurDelta: 350,
          infDelta: -3,
          pressureDeltas: { kostenDruck: -26, hygieneDruck: 8 },
          queueFollowUp: {
            eventId: 'evt_lieferstreik',
            title: 'Warnstreik der Auslieferer',
            delayDays: 8,
            sourceLabel: 'Sparprogramm Logistik',
            preventedByTag: 'schwarm_logistik',
          },
          newsText: 'Sparpaket greift ab sofort; Fahrer und Küchenkräfte reagieren spürbar verschnupft.',
        },
      },
      {
        id: 'opt_liq_counter_cult',
        label: 'Zahnrad-Konter: Freiwilligen-Schichten ausrufen',
        desc: 'Erkläre Küchenarbeit zur sinnstiftenden Einkehr – die Lohnliste schrumpft geräuschlos.',
        requiredTag: 'kult_hingabe',
        isGearCounter: true,
        effects: {
          eurDelta: 900,
          infDelta: 5,
          pressureDeltas: { kostenDruck: -38 },
          newsText: 'Hochmotivierte Anhänger übernehmen Nachtschichten gegen eine Schale warme Brühe.',
        },
      },
      {
        id: 'opt_liq_counter_rats',
        label: 'Zahnrad-Konter: Stille Nachtschicht aktivieren',
        desc: 'Lagere zeitintensive Schnippelarbeit in hochpräzise, tarifbefreite Neben-Teams aus.',
        requiredTag: 'ratten_kueche',
        isGearCounter: true,
        effects: {
          eurDelta: 800,
          pressureDeltas: { kostenDruck: -34, hygieneDruck: 6 },
          newsText: 'Produktionskosten sinken über Nacht deutlich; niemand stellt Fragen zur Schichtbesetzung.',
        },
      },
    ],
  },

  // --------------------------------------------------------------------------
  // B) 4 Domain Gate Unlock Events (EXACT unlockEventGate IDs!)
  // --------------------------------------------------------------------------
  evt_militaer_anfrage: {
    id: 'evt_militaer_anfrage',
    title: 'Anfrage vom Beschaffungsamt',
    category: 'domain_gate',
    triggerReason: 'Deine Rezeptur übersteht selbst harte Belastungsproben.',
    body: 'Ein Oberst in tadelloser Uniform bestellt zwei Becher und misst ihre Kerntemperatur mit einem geeichten Thermometer. „Haltbar, nahrhaft, stoßfest. Wir suchen einen neuen Standard für Übungsplätze und Notreserven.“',
    options: [
      {
        id: 'opt_gate_mil_accept',
        label: 'Kooperation unterzeichnen',
        desc: 'Nimm den Staatsauftrag an und erschließe völlig neue Einsatzmöglichkeiten.',
        effects: {
          eurDelta: 750,
          rndDelta: 8,
          infDelta: 5,
          unlockEventGate: 'evt_militaer_anfrage',
          unlockPathId: 'path_military',
          setStoryFlags: ['flag_military_contract'],
          memorySummary: 'Vertrag mit dem Beschaffungsamt unterzeichnet.',
          newsText: 'Beschaffungsamt startet Pilotprojekt mit Suppe Inc.!',
        },
      },
      {
        id: 'opt_gate_mil_negotiate',
        label: 'Stillschweigend mit Bonus starten',
        desc: 'Fordere eine Entwicklungs-Anzahlung und eröffne die Sparte diskret.',
        effects: {
          eurDelta: 1100,
          rndDelta: 10,
          authoritiesDelta: 3,
          unlockEventGate: 'evt_militaer_anfrage',
          unlockPathId: 'path_military',
          setStoryFlags: ['flag_military_contract', 'flag_military_secret'],
          memorySummary: 'Vertraulichen Rahmenvertrag mit Anzahlung ausgehandelt.',
          newsText: 'Vertraulicher Rahmenvertrag unterzeichnet: Die Kelle rückt in Kasernen-Norm ein.',
        },
      },
      {
        id: 'opt_gate_mil_decline',
        label: 'Höflich auf zivilen Fokus verweisen',
        desc: 'Lehne den Vertrag ab und kassiere einen kleinen Image-Bonus bei friedlichen Stammkunden.',
        effects: {
          infDelta: 8,
          authoritiesDelta: -3,
          memorySummary: 'Armee-Angebot freundlich abgelehnt.',
          newsText: 'Konzern verzichtet vorerst auf Armee-Verträge – Pazifisten loben den klaren Fond.',
        },
      },
    ],
  },

  evt_raumfahrt_interesse: {
    id: 'evt_raumfahrt_interesse',
    title: 'Einladung ins Orbital-Zentrum',
    category: 'domain_gate',
    triggerReason: 'Deine Rezeptur übersteht selbst extreme Transporttests klaglos.',
    body: 'Eine europäische Raumfahrtagentur gratuliert per Einschreiben: Deine Rezeptur schwappt selbst bei 4 g Querbeschleunigung nicht. Man möchte über Verpflegung, Vakuum-Beutel und „überirdisches Wachstum“ sprechen.',
    options: [
      {
        id: 'opt_gate_space_accept',
        label: 'Partnerschaft annehmen',
        desc: 'Steige in die Entwicklung schwereloser Verpflegung ein.',
        effects: {
          rndDelta: 14,
          infDelta: 8,
          unlockEventGate: 'evt_raumfahrt_interesse',
          unlockPathId: 'path_space',
          setStoryFlags: ['flag_space_partner'],
          memorySummary: 'Entwicklungspartnerschaft mit der Raumfahrtagentur gestartet.',
          newsText: 'Suppe verlässt die Atmosphäre: Erste Testbeutel gehen ins Labor!',
        },
      },
      {
        id: 'opt_gate_space_pr',
        label: 'Live-Test mit Pressekonferenz',
        desc: 'Nutze den Hype direkt für zusätzliche Einnahmen und Reichweite.',
        effects: {
          eurDelta: 950,
          rndDelta: 10,
          infDelta: 10,
          unlockEventGate: 'evt_raumfahrt_interesse',
          unlockPathId: 'path_space',
          setStoryFlags: ['flag_space_partner', 'flag_space_pr'],
          memorySummary: 'Schwerelosigkeits-Schlürftest live übertragen.',
          newsText: 'Schwerelosigkeits-Schlürftest wird weltweiter Viralhit.',
        },
      },
      {
        id: 'opt_gate_space_decline',
        label: 'Vorerst auf der Erde bleiben',
        desc: 'Spare dir den Höhenflug und investiere die Aufmerksamkeit in Bodenhaftung.',
        effects: {
          eurDelta: 350,
          infDelta: 5,
          memorySummary: 'Schwerkraft vorerst zum Kernmarkt erklärt.',
          newsText: 'Suppe Inc. erklärt die Schwerkraft vorerst zum Kernmarkt.',
        },
      },
    ],
  },

  evt_unterwelt_angebot: {
    id: 'evt_unterwelt_angebot',
    title: 'Diskretes Abendessen im Hinterzimmer',
    category: 'domain_gate',
    triggerReason: 'Ungewöhnlich pünktliche Nachtlieferungen erregen leise Aufmerksamkeit.',
    body: 'Ein älterer Herr im maßgeschneiderten Mantel lobt deinen Fond und schiebt eine Serviette über den Tisch. Darauf stehen drei Hafen-Codes, ein Name für „Sondergewürze“ und der Hinweis, dass Zölle verhandelbare Richtwerte sind.',
    options: [
      {
        id: 'opt_gate_mafia_accept',
        label: 'Serviette einstecken',
        desc: 'Nimm die diskrete Unterstützung für Nachtlogistik und Schattenkassen an.',
        effects: {
          eurDelta: 1200,
          infDelta: 6,
          authoritiesDelta: 4,
          unlockEventGate: 'evt_unterwelt_angebot',
          unlockPathId: 'path_underworld',
          setStoryFlags: ['flag_underworld_deal'],
          memorySummary: 'Serviette mit Hafen-Codes im Hinterzimmer angenommen.',
          newsText: 'Ungewöhnliche Nachtlieferungen beginnen – Lieferwagen fahren ohne Logo.',
        },
      },
      {
        id: 'opt_gate_mafia_cautious',
        label: 'Nur stille Logistik-Allianz eingehen',
        desc: 'Starte behutsamer mit etwas weniger Aufsehen und geringerer Sofortzahlung.',
        effects: {
          eurDelta: 650,
          authoritiesDelta: 2,
          unlockEventGate: 'evt_unterwelt_angebot',
          unlockPathId: 'path_underworld',
          setStoryFlags: ['flag_underworld_deal'],
          memorySummary: 'Stille Nacht-Allianz ohne Visitenkarten geschlossen.',
          newsText: 'Konzern nutzt ab sofort diskrete Nachtkontakte ohne offizielle Visitenkarten.',
        },
      },
      {
        id: 'opt_gate_mafia_decline',
        label: 'Rechnung zahlen & höflich gehen',
        desc: 'Lehne ab und bleibe vorerst im langweiligen Tagesgeschäft.',
        effects: {
          authoritiesDelta: -4,
          infDelta: 4,
          memorySummary: 'Angebot im Hinterzimmer höflich abgelehnt.',
          newsText: 'Geschäftsführung besteht auf ordentlichen Lieferscheinen – vorerst.',
        },
      },
    ],
  },

  evt_guru_resonanz: {
    id: 'evt_guru_resonanz',
    title: 'Der Erwachte am Suppenstand',
    category: 'domain_gate',
    triggerReason: 'Dein natürlicher Sud hat eine treue Wellness-Anhängerschaft angezogen.',
    body: 'Ein barfüßiger Podcast-Coach mit Leinenhemd und 1,4 Millionen Followern weint gerührt über deinem Sud. „Das ist kein Mittagessen. Das ist flüssige Zentrierung. Lass uns eine Bewegung gründen.“',
    options: [
      {
        id: 'opt_gate_guru_accept',
        label: 'Bewegung offiziell ausrufen',
        desc: 'Lade Anhänger zu gemeinsamen Brühen-Ritualen ein.',
        effects: {
          infDelta: 14,
          eurDelta: 500,
          unlockEventGate: 'evt_guru_resonanz',
          unlockPathId: 'path_wellness_cult',
          setStoryFlags: ['flag_cult_born'],
          memorySummary: 'Flüssige-Zentrierungs-Bewegung ausgerufen.',
          newsText: 'Tausende folgen der Lehre der warmen Schale!',
        },
      },
      {
        id: 'opt_gate_guru_retreat',
        label: 'Retreat-Abos sofort mitverkaufen',
        desc: 'Monetarisiere das Erwachen unmittelbar über Vollmond-Boxen.',
        effects: {
          eurDelta: 1200,
          infDelta: 8,
          authoritiesDelta: 2,
          unlockEventGate: 'evt_guru_resonanz',
          unlockPathId: 'path_wellness_cult',
          setStoryFlags: ['flag_cult_born', 'flag_cult_monetized'],
          memorySummary: 'Vollmond-Abo-Boxen direkt nach dem Erwachen verkauft.',
          newsText: 'Achtsame Vollmond-Abo-Boxen binnen zwanzig Minuten restlos vergriffen.',
        },
      },
      {
        id: 'opt_gate_guru_decline',
        label: 'Nur dankend verlinken lassen',
        desc: 'Nimm die kostenlose Werbung mit und bleibe bodenständig.',
        effects: {
          infDelta: 6,
          memorySummary: 'Influencer-Lob mitgenommen, aber keinen Kult gegründet.',
          newsText: 'Influencer feiert den Sud – der Konzern bleibt nüchtern.',
        },
      },
    ],
  },

  evt_tipping_pyro: {
    id: 'evt_tipping_pyro',
    title: 'Laborbericht: Flammpunkt 38 °C',
    category: 'domain_gate',
    triggerReason: 'Ungewöhnliche Hitze-Konzentration bei deinen scharfen Rezepten.',
    body: 'Qualitätsprüfung: Ihre scharfe Gewürz-Reduktion hat einen Flammpunkt von 38 °C erreicht. Ein Laborant fragt vorsichtig, ob die Charge sofort verdünnt – oder der Brennwert gezielt untersucht werden soll.',
    options: [
      {
        id: 'opt_tipping_pyro_accept',
        label: 'Brennwert gezielt optimieren',
        desc: 'Erforsche das thermochemische Potenzial der Emulsion abseits normaler Küche.',
        effects: {
          rndDelta: 12,
          unlockEventGate: 'evt_tipping_pyro',
          unlockPathId: 'path_pyro',
          setStoryFlags: ['flag_pyro_research'],
          memorySummary: 'Flammpunkt-38-Grad-Sud weiter erforscht statt verdünnt.',
          newsText: 'Forschungsteam protokolliert neuartige brennbare Emulsion.',
        },
      },
      {
        id: 'opt_tipping_pyro_decline',
        label: 'Verdünnen & stabilisieren',
        desc: 'Korrigiere das Protokoll und bleibe bei normaler Gastronomie.',
        effects: {
          infDelta: 5,
          authoritiesDelta: -2,
          memorySummary: 'Brennende Charge sicherheitshalber verdünnt.',
          newsText: 'Qualitätssicherung normalisiert den Flammpunkt – regulärer Küchenbetrieb läuft weiter.',
        },
      },
    ],
  },

  evt_tipping_explosiv: {
    id: 'evt_tipping_explosiv',
    title: 'Vorfall in Lagerhalle 4',
    category: 'domain_gate',
    triggerReason: 'Hoher Abfülldruck trifft auf konzentrierte Brühen-Rezeptur.',
    body: 'Lagerhalle 4: 600 Überdruck-Suppendosen sind spontan detoniert und haben zwölf Meter Kalkstein im Fundament sauber freigelegt. Der Sprengmeister der Nachbarbaustelle zeigt verdächtig großes Interesse.',
    options: [
      {
        id: 'opt_tipping_exp_accept',
        label: 'Sprengwirkung standardisieren',
        desc: 'Untersuche die industrielle Nutzung für Gesteinsabbau und Schwerindustrie.',
        effects: {
          rndDelta: 14,
          authoritiesDelta: 3,
          unlockEventGate: 'evt_tipping_explosiv',
          unlockPathId: 'path_mining_boom',
          setStoryFlags: ['flag_explosiv_mining'],
          memorySummary: 'Dosendetonation in Halle 4 als Forschungsprojekt übernommen.',
          newsText: 'Testreihe im Kalksteinbruch erfolgreich – neue Möglichkeiten entdeckt.',
        },
      },
      {
        id: 'opt_tipping_exp_decline',
        label: 'Sicherheitsventile einbauen',
        desc: 'Behebe den Druckfehler dauerhaft und führe die Abfüllung regulär fort.',
        effects: {
          infDelta: 6,
          authoritiesDelta: -3,
          memorySummary: 'Sicherheitsventile nachgerüstet und Halle 4 saniert.',
          newsText: 'Überdruckventile nachgerüstet – Zwischenfall in Lagerhalle 4 abgeschlossen.',
        },
      },
    ],
  },

  evt_tipping_biologie: {
    id: 'evt_tipping_biologie',
    title: 'Ungewöhnliche Feldnotiz aus der Logistik',
    category: 'domain_gate',
    triggerReason: 'Auffällige Selbstorganisation zwischen Kompost, Keller und Auslieferung.',
    body: 'Ein Biologe der Universität beobachtet, wie sich Ameisenstraßen und Pilzkulturen verblüffend präzise an unseren Wärmetauschern und Reststoffrouten orientieren. „Man könnte das wegscheuchen – oder nutzen.“',
    options: [
      {
        id: 'opt_tipping_bio_accept',
        label: 'Feldstudie vertiefen',
        desc: 'Erforsche unkonventionelle biologische Unterstützung für Küche und Transport.',
        effects: {
          rndDelta: 10,
          unlockEventGate: 'evt_tipping_biologie',
          unlockPathId: 'path_swarm',
          setStoryFlags: ['flag_swarm_study'],
          memorySummary: 'Biologische Feldstudie zur Schwarm-Logistik gestartet.',
          newsText: 'Biologisches Pilotprojekt gestartet – neue Routen zeigen Wirkung.',
        },
      },
      {
        id: 'opt_tipping_bio_decline',
        label: 'Regulär abdichten & abweisen',
        desc: 'Bleibe bei konventioneller Technik und Hygiene.',
        effects: {
          infDelta: 4,
          authoritiesDelta: -2,
          memorySummary: 'Hinterhof abgedichtet und auf Insekten-Logistik verzichtet.',
          newsText: 'Dichtungen verstärkt – Betrieb bleibt streng konventionell.',
        },
      },
    ],
  },

  evt_kuechen_rascheln: {
    id: 'evt_kuechen_rascheln',
    title: 'Verdächtig präzise Lauch-Würfel',
    category: 'domain_gate',
    triggerReason: 'Nachtbetrieb und Hinterhof-Lager ziehen talentierte Untermieter an.',
    body: 'Als du um sechs Uhr morgens die Küche aufschließt, liegen vier Kilo Schalotten in millimetergenauen Würfeln bereit. Niemand hatte Nachtschicht – doch hinter dem Pfefferregal lugt eine verdächtig ordentliche kleine weiße Kochmütze hervor.',
    options: [
      {
        id: 'opt_rats_hire',
        label: 'Unbürokratisch einarbeiten',
        desc: 'Stelle das nächtliche Spezial-Team stillschweigend für die Vorbereitung ein.',
        effects: {
          eurDelta: 450,
          rndDelta: 8,
          unlockPathId: 'path_rats',
          setStoryFlags: ['flag_hired_rats'],
          memorySummary: 'Nächtliche Spezial-Schnippeltruppe mit Mini-Mützen eingestellt.',
          newsText: 'Stammgäste schwärmen über die „unglaublich präzise Schnittkunst“ im Haus.',
        },
      },
      {
        id: 'opt_rats_decline',
        label: 'Besen schwingen & Tür abdichten',
        desc: 'Setze auf klassische Nachtwächter und vorbildliche Hygiene-Protokolle.',
        effects: {
          infDelta: 5,
          authoritiesDelta: -3,
          memorySummary: 'Küchenregal abgedichtet und auf tierische Hilfe verzichtet.',
          newsText: 'Konzern lobt makellose Türdichtungen im morgendlichen Team-Briefing.',
        },
      },
    ],
  },

  evt_espresso_unfall: {
    id: 'evt_espresso_unfall',
    title: 'Unfall mit der Espressokanne',
    category: 'domain_gate',
    triggerReason: 'Intensive Röstexperimente in der Versuchsküche.',
    body: 'Ein übernächtigter Küchenhelfer hat zwei Liter doppelten Espresso direkt in den großen Kessel gekippt. Drei Testgäste haben daraufhin begeistert vier Nachschläge bestellt und anschließend das gesamte Lagerregal nach Farben sortiert.',
    options: [
      {
        id: 'opt_espresso_keep',
        label: 'Als Geheimrezept weiterentwickeln',
        desc: 'Untersuche gezielt, wie sich Wachmacher und Wiederkaufsrate verbinden lassen.',
        effects: {
          rndDelta: 10,
          eurDelta: 500,
          unlockPathId: 'path_stimulants',
          setStoryFlags: ['flag_espresso_fluke'],
          memorySummary: 'Espresso-Unfall im Hauptkessel zur Testreihe erhoben.',
          newsText: 'Neue „Munter-Brühe“ sorgt für verdächtig wache Mittagspausen im Viertel.',
        },
      },
      {
        id: 'opt_espresso_dump',
        label: 'Charge wegschütten & schlafen gehen',
        desc: 'Halte Kaffee und Suppe sauber getrennt.',
        effects: {
          infDelta: 4,
          authoritiesDelta: -2,
          memorySummary: 'Koffein-Suppe entsorgt und Nachtruhe verordnet.',
          newsText: 'Küche verordnet wieder getrennte Kannen für Brühe und Espresso.',
        },
      },
    ],
  },

  evt_virale_welle: {
    id: 'evt_virale_welle',
    title: 'Das Löffel-Video eskaliert',
    category: 'domain_gate',
    triggerReason: 'Plötzliche Aufmerksamkeit auf Social Media und unter Food-Bloggern.',
    body: 'Ein 14-sekündiger Clip, in dem ein Stammgast ergriffen in seine Schale starrt, geht über Nacht viral. Gleichzeitig stehen zwei völlig verschiedene Anfragen in deinem Postfach: ein barfüßiger Achtsamkeits-Coach und ein schriller TV-Produzent.',
    options: [
      {
        id: 'opt_viral_showbiz',
        label: 'Dem TV-Produzenten zusagen',
        desc: 'Verwandle deine Küche in eine Showbühne mit Glitzer, Merch und Kameras.',
        effects: {
          eurDelta: 900,
          infDelta: 10,
          unlockPathId: 'path_showbiz',
          setStoryFlags: ['flag_showbiz_deal'],
          memorySummary: 'TV-Angebot nach dem viralen Löffel-Video angenommen.',
          newsText: 'Kamerateams sichern sich Rechte an der heißesten Küche der Stadt.',
        },
      },
      {
        id: 'opt_viral_cult',
        label: 'Dem Achtsamkeits-Coach folgen',
        desc: 'Gib der Welle eine spirituelle Note rund um Stille, Dampf und Hingabe.',
        effects: {
          infDelta: 14,
          eurDelta: 400,
          unlockPathId: 'path_wellness_cult',
          setStoryFlags: ['flag_cult_born'],
          memorySummary: 'Virale Welle in eine ruhige Brühen-Bewegung gelenkt.',
          newsText: 'Kerzenabende rund um den Suppentopf sind binnen Minuten ausgebucht.',
        },
      },
      {
        id: 'opt_viral_ignore',
        label: 'Beides ignorieren & weiterkochen',
        desc: 'Genieße die kostenlose Reichweite ohne neue Verpflichtungen.',
        effects: {
          eurDelta: 300,
          infDelta: 5,
          memorySummary: 'Viralen Hype ungerührt vorüberziehen lassen.',
          newsText: 'Konzern bleibt gelassen: „Wir kochen hier immer noch nur Suppe.“',
        },
      },
    ],
  },

  evt_kuesten_sturm: {
    id: 'evt_kuesten_sturm',
    title: 'Funkspruch aus der Nebelbank',
    category: 'domain_gate',
    triggerReason: 'Küsten- & Hafenpräsenz macht deine Lieferkette seetüchtig.',
    body: 'Während eines Herbststurms legt ein rostiger Fischkutter neben deinem Pier an. Der Kapitän lobt den Duft aus deiner Küche und bietet gegen warme Mahlzeiten ein erstaunlich kreatives Wissen über Hochsee-Routen und zollfreie Buchten.',
    options: [
      {
        id: 'opt_deepsea_accept',
        label: 'Mit dem Kapitän anstoßen',
        desc: 'Öffne unkonventionelle Wege auf offener See und in dunklen Tiefen.',
        effects: {
          eurDelta: 800,
          rndDelta: 8,
          unlockPathId: 'path_deepsea',
          setStoryFlags: ['flag_deepsea_pirates'],
          memorySummary: 'Abkommen mit einem sturmerprobten Kutter-Kapitän geschlossen.',
          newsText: 'Geheimnisvolle Kutter holen neuerdings thermoverpackte Kessel am Pier ab.',
        },
      },
      {
        id: 'opt_deepsea_decline',
        label: 'Lieber auf sicherem Festland bleiben',
        desc: 'Schenke ihm einen Becher zum Aufwärmen und winke ihm freundlich hinterher.',
        effects: {
          infDelta: 4,
          authoritiesDelta: -2,
          memorySummary: 'Hochsee-Geschäfte dankend ausgeschlagen.',
          newsText: 'Konzern bleibt offiziell auf Straßen und Schienen.',
        },
      },
    ],
  },

  evt_vc_investor: {
    id: 'evt_vc_investor',
    title: 'Drei Hoodies vor dem Tresen',
    category: 'domain_gate',
    triggerReason: 'Starke App-Nutzung und wachsende Forschungsrate fallen Investoren auf.',
    body: 'Drei aufgedrehte Investoren bestellen jeweils eine „dekonstruierte Brühe im Becher“ und murmeln begeistert über Skalierung, Krypto-Treuepunkte und Algorithmen. Einer hält dir ein leeres Pitchdeck unter die Nase.',
    options: [
      {
        id: 'opt_vc_accept',
        label: 'Pitchdeck unterschreiben',
        desc: 'Lass Start-up-Wahnsinn, Pulver-Iterationen und digitale Visionen in die Küche.',
        effects: {
          eurDelta: 1500,
          rndDelta: 12,
          unlockPathId: 'path_techbro',
          setStoryFlags: ['flag_techbro_pitch'],
          memorySummary: 'Pitchdeck mit drei Hoodie-Investoren unterschrieben.',
          newsText: 'Branchen-Ticker spricht plötzlich von „Suppe as a Service“.',
        },
      },
      {
        id: 'opt_vc_decline',
        label: 'Rechnung ausstellen & winken',
        desc: 'Nimm das Trinkgeld und behalte deinen gesunden Menschenverstand.',
        effects: {
          eurDelta: 250,
          infDelta: 4,
          memorySummary: 'Venture-Capital-Besuch freundlich abgewimmelt.',
          newsText: 'Konzern verzichtet vorerst auf ein eigenes Whitepaper zur Kartoffelsuppe.',
        },
      },
    ],
  },

  // --------------------------------------------------------------------------
  // C) 12 Causal Follow-Up Events
  // --------------------------------------------------------------------------
  evt_investigativ_bericht: {
    id: 'evt_investigativ_bericht',
    title: 'Investigativ-Bericht erschienen',
    category: 'followup',
    triggerReason: 'Folgeereignis aus verschleppter Hygiene-Prüfung.',
    body: 'Um 20:15 Uhr läuft eine 45-minütige Reportage über deine Hinterhöfe. Die Kamera zoomt theatralisch auf einen ungeputzten Suppenlöffel und spielt dazu traurige Geigenmusik.',
    options: [
      {
        id: 'opt_inv_apology',
        label: 'Zerknirschte Pressekonferenz abhalten',
        desc: 'Versprich Besserung und einen neuen Transparenzbericht mit Stockfotos.',
        costEur: 700,
        effects: {
          eurDelta: -700,
          authoritiesDelta: -3,
          pressureDeltas: { hygieneDruck: -18 },
          newsText: 'Konzern entschuldigt sich für „missverständliche Bildausschnitte“ und gelobt Glanz.',
        },
      },
      {
        id: 'opt_inv_ignore',
        label: 'Aussitzen & Rabattcoupons drucken',
        desc: 'Die nächste Nachrichtenwelle kommt bestimmt – bis dahin steigt der Fahndungsdruck.',
        effects: {
          authoritiesDelta: 6,
          infDelta: -4,
          queueFollowUp: {
            eventId: 'evt_behoerden_lockdown',
            title: 'Regionaler Behörden-Lockdown',
            delayDays: 8,
            sourceLabel: 'Ungeklärter TV-Skandal',
            preventedByTag: 'staatsgeheimnis',
          },
          newsText: 'Öffentlicher Druck nach TV-Enthüllung wächst weiter – Ämter prüfen Schließungen.',
        },
      },
      {
        id: 'opt_inv_counter_media',
        label: 'Zahnrad-Konter: Gegen-Reportage schalten',
        desc: 'Präsentiere am nächsten Morgen den eigenen „Küche des Vertrauens“-Testbericht.',
        requiredTag: 'medien_kontrolle',
        isGearCounter: true,
        effects: {
          infDelta: 7,
          authoritiesDelta: -6,
          pressureDeltas: { hygieneDruck: -25, konkurrenzDruck: -10 },
          newsText: 'TV-Skandal verpufft: Gegen-Doku lobt die „ehrlichste Brühe des Landes“.',
        },
      },
    ],
  },

  evt_behoerden_lockdown: {
    id: 'evt_behoerden_lockdown',
    title: 'Regionaler Behörden-Lockdown',
    category: 'followup',
    triggerReason: 'Folgeereignis aus eskaliertem Skandal.',
    body: 'Ordnungsamt und Polizei versiegeln eine Kernregion für mehrere Tage. Absperrband flattert vor deinen Ausgabefenstern, während hungrige Stammkunden fassungslos ihre Löffel senken.',
    options: [
      {
        id: 'opt_loc_comply',
        label: 'Sperre akzeptieren & Gebühren tragen',
        desc: 'Vermeide weiteren Ärger und bereite die saubere Wiedereröffnung vor.',
        costEur: 900,
        effects: {
          eurDelta: -900,
          authoritiesDelta: -5,
          blockRegionId: 'reg_de',
          blockDays: 9,
          newsText: 'Behörden versiegeln Kernfilialen vorübergehend zur Nachprüfung.',
        },
      },
      {
        id: 'opt_loc_appeal',
        label: 'Eilantrag vor dem Verwaltungsgericht',
        desc: 'Kämpfe dich zurück auf die Straße – kostet Geld, kann die Sperre aber verkürzen.',
        costEur: 1400,
        effects: {
          eurDelta: -1400,
          authoritiesDelta: -2,
          clearBlockades: true,
          newsText: 'Eilantrag erfolgreich: Ausgabefenster öffnen unter strengen Auflagen wieder.',
        },
      },
      {
        id: 'opt_loc_counter_bypass',
        label: 'Zahnrad-Konter: Stille Umgehung starten',
        desc: 'Verlege die Ausgabe in Hinterhöfe, Keller und getarnte Nachtrouten.',
        requiredTag: 'grenz_umgehung',
        isGearCounter: true,
        effects: {
          clearBlockades: true,
          infDelta: 5,
          authoritiesDelta: -3,
          newsText: 'Trotz Absperrband ist kein einziger Stammkunde hungrig geblieben.',
        },
      },
    ],
  },

  evt_zoll_razzia: {
    id: 'evt_zoll_razzia',
    title: 'Koordinierte Zoll-Razzia',
    category: 'followup',
    triggerReason: 'Folgeereignis aus verschleppten Ermittlungen.',
    body: 'Zollbeamte öffnen am Hafen gleichzeitig sechs Container mit der Aufschrift „Dekorations-Salz“. Einige Säcke riechen verdächtig intensiv nach illegal guter Brühe.',
    options: [
      {
        id: 'opt_zoll_fine',
        label: 'Nachverzollung & Strafgebühr begleichen',
        desc: 'Halte den Verlust begrenzt und gib dich einsichtig.',
        costEur: 1200,
        effects: {
          eurDelta: -1200,
          authoritiesDelta: -3,
          pressureDeltas: { fahndungsDruck: -18 },
          newsText: 'Zoll beschlagnahmt eine Teilladung; Konzern spricht von „Tippfehler im Tarifcode“.',
        },
      },
      {
        id: 'opt_zoll_reroute',
        label: 'Route sofort aufgeben & abschreiben',
        desc: 'Rette die Hintermänner, aber lass eine wichtige Region vorübergehend im Trockenen.',
        effects: {
          eurDelta: -500,
          authoritiesDelta: 5,
          blockRegionId: 'reg_fr',
          blockDays: 7,
          newsText: 'Hafenlieferung gestoppt: Westeuropäische Übergänge werden streng kontrolliert.',
        },
      },
      {
        id: 'opt_zoll_counter_bypass',
        label: 'Zahnrad-Konter: Alternativ-Korridor aktivieren',
        desc: 'Während der Zoll noch zählt, trifft der Nachschub bereits über Nebenwege ein.',
        requiredTag: 'grenz_umgehung',
        isGearCounter: true,
        effects: {
          eurDelta: 400,
          authoritiesDelta: -5,
          pressureDeltas: { fahndungsDruck: -24 },
          newsText: 'Durchsuchte Container enthalten nur handelsüblichen Majoran – alle Regale bleiben voll.',
        },
      },
    ],
  },

  evt_ratten_skandal: {
    id: 'evt_ratten_skandal',
    title: 'Nager-Foto geht viral',
    category: 'followup',
    triggerReason: 'Folgeereignis aus ungetarnten Ratten-Küchen.',
    body: 'Ein verwackeltes Smartphone-Video zeigt eine überraschend konzentrierte Ratte beim Abschmecken eines Fonds. Die Bildunterschrift lautet: „Er arbeitet sauberer als mein Mitbewohner.“',
    options: [
      {
        id: 'opt_rat_deny',
        label: 'Als dreisten KI-Fake abstreiten',
        desc: 'Funktioniert nur bedingt, kostet aber immerhin keine Umbauten.',
        effects: {
          authoritiesDelta: 5,
          infDelta: -5,
          pressureDeltas: { hygieneDruck: 12 },
          newsText: 'Pressestelle dementiert das Nager-Video; Experten nennen das Timing „unglaubwürdig“.',
        },
      },
      {
        id: 'opt_rat_maskot',
        label: 'Flucht nach vorn: Als Maskottchen verkaufen',
        desc: 'Lass Plüschtiere produzieren und spende an einen Tierschutzverein.',
        costEur: 800,
        effects: {
          eurDelta: -800,
          infDelta: 9,
          authoritiesDelta: -2,
          pressureDeltas: { hygieneDruck: -14 },
          newsText: 'Maskottchen „Chef Fips“ erobert Kinderzimmer – Hygieneamt schaut verwirrt zu.',
        },
      },
      {
        id: 'opt_rat_counter_media',
        label: 'Zahnrad-Konter: Als Tierschutz-Vorzeigeprojekt rahmen',
        desc: 'Wandle den Skandal in eine preisverdächtige Inklusions-Reportage um.',
        requiredTag: 'medien_kontrolle',
        isGearCounter: true,
        effects: {
          infDelta: 10,
          authoritiesDelta: -7,
          pressureDeltas: { hygieneDruck: -32 },
          newsText: 'Feuilletons jubeln über das „artgerechte Sensorik-Labor“ – Reservierungslisten explodieren.',
        },
      },
    ],
  },

  evt_chemie_shitstorm: {
    id: 'evt_chemie_shitstorm',
    title: 'Shitstorm wegen Zusatzstoff-Liste',
    category: 'followup',
    triggerReason: 'Folgeereignis aus stark gesunkener Natürlichkeit.',
    body: 'Ein Verbrauchermagazin druckt die Zutatenliste deiner Suppe über zwei Doppelseiten. Eine Zahl beginnt mit „E-“ und endet auf einen beruhigend klingenden Buchstaben, der nicht auf der Tastatur liegt.',
    options: [
      {
        id: 'opt_chem_rebrand',
        label: 'Als „Molekular-Tradition“ umetikettieren',
        desc: 'Beauftrage eine Designagentur für freundlichere Bezeichnungen und Pastellfarben.',
        costEur: 600,
        effects: {
          eurDelta: -600,
          infDelta: 4,
          pressureDeltas: { hygieneDruck: -15 },
          newsText: 'Neue Becher-Optik mit Kräuter-Zeichnung beruhigt verunsicherte Mittagskunden.',
        },
      },
      {
        id: 'opt_chem_study',
        label: 'Gegengutachten in Auftrag geben',
        desc: 'Beweise wissenschaftlich, dass Geschmack eine Frage der Einstellung ist.',
        costRnd: 12,
        effects: {
          rndDelta: -12,
          authoritiesDelta: -4,
          pressureDeltas: { hygieneDruck: -20, konkurrenzDruck: -10 },
          newsText: 'Geförderte Kurzstudie bescheinigt: „Überraschend wenig Langzeit-Beanstandungen“.',
        },
      },
      {
        id: 'opt_chem_counter_secret',
        label: 'Zahnrad-Konter: Rezeptur schützen lassen',
        desc: 'Streichen der Offenlegungspflicht wegen sicherheitsrelevanter Formelbestandteile.',
        requiredTag: 'staatsgeheimnis',
        isGearCounter: true,
        effects: {
          authoritiesDelta: -5,
          pressureDeltas: { hygieneDruck: -28 },
          newsText: 'Zutatenliste besteht künftig aus dem beruhigenden Hinweis „Enthält Wärme“.',
        },
      },
    ],
  },

  evt_fastfood_boykott: {
    id: 'evt_fastfood_boykott',
    title: 'Boykott-Aufruf gegen die Kelle',
    category: 'followup',
    triggerReason: 'Folgeereignis aus aggressiver Marktverdrängung.',
    body: 'Franchisenehmer von Burger- und Pizza-Ketten blockieren medienwirksam deine Zufahrten mit Lieferrollern und rufen zur „Woche des festen Bissens“ auf.',
    options: [
      {
        id: 'opt_boy_catering',
        label: 'Demonstrierenden kostenlose Becher reichen',
        desc: 'Nimm der Aktion mit Freundlichkeit und heißem Sud die Schärfe.',
        costEur: 550,
        effects: {
          eurDelta: -550,
          infDelta: 7,
          pressureDeltas: { konkurrenzDruck: -20 },
          newsText: 'Peinlich für die Organisatoren: Protestteilnehmer loben offen die Einlage.',
        },
      },
      {
        id: 'opt_boy_hold',
        label: 'Abwarten & Stammkunden stärken',
        desc: 'Spart Geld, bremst aber vorübergehend das Bild in der Öffentlichkeit.',
        effects: {
          infDelta: -5,
          pressureDeltas: { konkurrenzDruck: -6, fahndungsDruck: 5 },
          newsText: 'Fronten im Gastgewerbe verhärten sich vorübergehend.',
        },
      },
      {
        id: 'opt_boy_counter_sabotage',
        label: 'Zahnrad-Konter: Gegen-Rabatt an Nachbarfilialen',
        desc: 'Biete allen, die einen fremden Kassenbon zeigen, den doppelten Löffel zum halben Preis.',
        requiredTag: 'festkost_sabotage',
        isGearCounter: true,
        effects: {
          eurDelta: 500,
          infDelta: 6,
          pressureDeltas: { konkurrenzDruck: -30 },
          newsText: 'Boykott kippt in Massenansturm: Festkost-Ketten verzeichnen leere Tische.',
        },
      },
    ],
  },

  evt_finanzamt_pruefung: {
    id: 'evt_finanzamt_pruefung',
    title: 'Sonderprüfung des Finanzamts',
    category: 'followup',
    triggerReason: 'Folgeereignis aus auffälliger Finanzierung.',
    body: 'Zwei Betriebsprüfer entdecken drei Ordner unter der Kategorie „Gewürz-Immobilien“ und fragen geduldig, warum ein Food-Truck Abschreibungen wie ein Flugzeugträger meldet.',
    options: [
      {
        id: 'opt_fin_pay',
        label: 'Nachzahlung ohne Murren leisten',
        desc: 'Schließe das Kapitel sauber ab, bevor es größere Kreise zieht.',
        costEur: 1350,
        effects: {
          eurDelta: -1350,
          authoritiesDelta: -6,
          pressureDeltas: { kostenDruck: -18, fahndungsDruck: -12 },
          newsText: 'Betriebsprüfung abgeschlossen: Nachzahlung bereinigt die Bilanz.',
        },
      },
      {
        id: 'opt_fin_argue',
        label: 'Jede Position einzeln anfechten',
        desc: 'Verschafft Zeit, kostet aber Nerven und weckt weiteres Interesse.',
        effects: {
          authoritiesDelta: 6,
          pressureDeltas: { fahndungsDruck: 14 },
          newsText: 'Steuerstreit um Abschreibung von Thermoskannen beschäftigt nun den Senat.',
        },
      },
      {
        id: 'opt_fin_counter_rel',
        label: 'Zahnrad-Konter: Gemeinnützigkeit geltend machen',
        desc: 'Stufe Suppen-Einnahmen als steuerbefreite Zuwendungen einer anerkannten Glaubenslehre ein.',
        requiredTag: 'religionsschutz',
        isGearCounter: true,
        effects: {
          eurDelta: 450,
          authoritiesDelta: -8,
          pressureDeltas: { kostenDruck: -28, fahndungsDruck: -18 },
          newsText: 'Finanzamt akzeptiert den Bescheid – Betriebsprüfer treten selbst der Gemeinschaft bei.',
        },
      },
      {
        id: 'opt_fin_counter_orbit',
        label: 'Zahnrad-Konter: Akte an Mond-Sitz verweisen',
        desc: 'Erkläre die Hauptbuchhaltung für nicht irdisch veranlagt.',
        requiredTag: 'orbital_immunitaet',
        isGearCounter: true,
        effects: {
          eurDelta: 600,
          authoritiesDelta: -9,
          pressureDeltas: { kostenDruck: -32, fahndungsDruck: -20 },
          newsText: 'Prüfung mangels Raketen-Reisebudget der Behörde vertagt.',
        },
      },
    ],
  },

  evt_sekten_vorwurf: {
    id: 'evt_sekten_vorwurf',
    title: 'Sekten-Beauftragte schlagen Alarm',
    category: 'followup',
    triggerReason: 'Folgeereignis aus rasantem Kult-Wachstum.',
    body: 'Ein Landesamt warnt in einer Broschüre vor „extrem anhänglichen Brühen-Gemeinschaften“, deren Mitglieder sich morgens mit „Gut geschöpft!“ begrüßen.',
    options: [
      {
        id: 'opt_sek_soft',
        label: 'Harmloses Wellness-Profil betonen',
        desc: 'Nimm das Wort „Erleuchtung“ vorübergehend von der Getränkekarte.',
        costEur: 500,
        effects: {
          eurDelta: -500,
          authoritiesDelta: -4,
          pressureDeltas: { fahndungsDruck: -14 },
          newsText: 'Konzern spricht statt von Erleuchtung nun nüchtern von „mineralischer Balance“.',
        },
      },
      {
        id: 'opt_sek_double',
        label: 'Noch mehr Anhänger mobilisieren',
        desc: 'Friedliche Mahnwachen mit Thermoskannen zeigen Präsenz – Polarisierung inklusive.',
        effects: {
          infDelta: 10,
          authoritiesDelta: 6,
          pressureDeltas: { fahndungsDruck: 12 },
          newsText: 'Tausende löffeln schweigend vor dem Rathaus – Talkshows überschlagen sich.',
        },
      },
      {
        id: 'opt_sek_counter_rel',
        label: 'Zahnrad-Konter: Verfassungsschutz der Lehre anrufen',
        desc: 'Beantrage Gleichstellung mit etablierten Gemeinschaften und verbitte Stigmatisierung.',
        requiredTag: 'religionsschutz',
        isGearCounter: true,
        effects: {
          infDelta: 8,
          authoritiesDelta: -8,
          pressureDeltas: { fahndungsDruck: -28 },
          newsText: 'Broschüre muss zurückgezogen werden: Suppen-Gemeinschaft genießt vollen Schutz.',
        },
      },
    ],
  },

  evt_raketen_fehlstart: {
    id: 'evt_raketen_fehlstart',
    title: 'Suppen-Kapsel verfehlt Landezone',
    category: 'followup',
    triggerReason: 'Folgeereignis aus überstürztem Orbital-Rollout.',
    body: 'Eine Express-Lieferkapsel schlägt statt im Geschäftsviertel auf einem kommunalen Fußballplatz ein. Der Mittelkreis ist nun dampfend heiß, angenehm gewürzt und für ein Wochenende unbespielbar.',
    options: [
      {
        id: 'opt_rak_pay',
        label: 'Neuen Rollrasen spendieren',
        desc: 'Begleiche den Schaden und verteile Schüsseln an die gesamte Jugendabteilung.',
        costEur: 1200,
        effects: {
          eurDelta: -1200,
          infDelta: 8,
          authoritiesDelta: -3,
          newsText: 'Sportverein freut sich über neuen Rasen und lebenslangen Kabinen-Ausschank.',
        },
      },
      {
        id: 'opt_rak_research',
        label: 'Einschlagdaten für F&E auswerten',
        desc: 'Verzichte auf Entschuldigungen und optimiere die Zielgenauigkeit.',
        effects: {
          rndDelta: 12,
          authoritiesDelta: 5,
          pressureDeltas: { hygieneDruck: 8 },
          newsText: 'Ingenieure feiern den ersten „unbeabsichtigten Krater-Ausschank“ der Geschichte.',
        },
      },
      {
        id: 'opt_rak_counter_gel',
        label: 'Zahnrad-Konter: Kein Tropfen ausgelaufen',
        desc: 'Führe die völlig unversehrte Gel-Kapsel vor laufenden Kameras vor.',
        requiredTag: 'gel_stabil',
        isGearCounter: true,
        effects: {
          infDelta: 10,
          rndDelta: 6,
          authoritiesDelta: -5,
          newsText: 'Nach dem Aufprall noch servierfähig: Raketen-Fehlschlag wird zur Gratis-Werbung.',
        },
      },
    ],
  },

  evt_kartell_klage: {
    id: 'evt_kartell_klage',
    title: 'Wettbewerbshüter erheben Klage',
    category: 'followup',
    triggerReason: 'Folgeereignis aus eskaliertem Preiskampf.',
    body: 'Die Kartellbehörde prüft, ob ein Mittagessen für 99 Cent noch als Handel oder bereits als feindliche Übernahme des Verdauungstrakts gilt.',
    options: [
      {
        id: 'opt_kkl_settle',
        label: 'Vergleich schließen & Preise leicht anheben',
        desc: 'Beende den Prozess schnell durch formale Zusagen.',
        costEur: 1400,
        effects: {
          eurDelta: -1400,
          authoritiesDelta: -6,
          pressureDeltas: { konkurrenzDruck: -25 },
          newsText: 'Kartellstreit gegen Vergleichssumme beigelegt; Filialnetz bleibt unangetastet.',
        },
      },
      {
        id: 'opt_kkl_fight',
        label: 'Durch alle Instanzen klagen',
        desc: 'Setze auf lange Verfahrensdauer – riskiert aber neue Behördenaufmerksamkeit.',
        effects: {
          infDelta: -2,
          authoritiesDelta: 7,
          pressureDeltas: { konkurrenzDruck: -8 },
          newsText: 'Grundsatzprozess um den gerechten Preis einer Kelle beginnt.',
        },
      },
      {
        id: 'opt_kkl_counter_orbit',
        label: 'Zahnrad-Konter: Konzernspitze außerhalb des Zugriffs',
        desc: 'Lass Klageschriften sauber an internationalen Zuständigkeitslücken abprallen.',
        requiredTag: 'orbital_immunitaet',
        isGearCounter: true,
        effects: {
          authoritiesDelta: -8,
          pressureDeltas: { konkurrenzDruck: -35 },
          newsText: 'Kartellbehörde findet keinen zuständigen Ansprechpartner innerhalb der Erdatmosphäre.',
        },
      },
    ],
  },

  evt_lieferstreik: {
    id: 'evt_lieferstreik',
    title: 'Warnstreik der Auslieferer',
    category: 'followup',
    triggerReason: 'Folgeereignis aus Kürzungen im Logistik-Budget.',
    body: 'Die Fahrer stellen ihre Thermos-Transporter quer vor die Zentralküche und schwenken Schilder: „Ohne Zuschlag kein Nachschlag!“',
    options: [
      {
        id: 'opt_str_raise',
        label: 'Prämie & warme Verpflegung zusagen',
        desc: 'Löse den Streik einvernehmlich auf und stelle die Auslieferung wieder her.',
        costEur: 750,
        effects: {
          eurDelta: -750,
          infDelta: 5,
          pressureDeltas: { kostenDruck: 8, hygieneDruck: -10 },
          newsText: 'Tarif-Einigung nach vier Stunden: Transporter rollen wieder pünktlich.',
        },
      },
      {
        id: 'opt_str_wait',
        label: 'Streik aussitzen',
        desc: 'Spart kurzfristig Lohnkosten, führt aber zu Verderb und verärgerten Kunden.',
        effects: {
          authoritiesDelta: 3,
          pressureDeltas: { hygieneDruck: 14, konkurrenzDruck: 10 },
          newsText: 'Lieferlücken durch Streik sorgen für erste leere Wärmekessel.',
        },
      },
      {
        id: 'opt_str_counter_swarm',
        label: 'Zahnrad-Konter: Schwarm-Logistik übernimmt',
        desc: 'Dezentrale Kleinsttransporte schließen jede Lücke unbeeindruckt weiter.',
        requiredTag: 'schwarm_logistik',
        isGearCounter: true,
        effects: {
          eurDelta: 250,
          infDelta: 4,
          pressureDeltas: { kostenDruck: -18 },
          newsText: 'Kunden staunen: Trotz leerer Parkplätze sind alle Schüsseln pünktlich vor der Tür.',
        },
      },
    ],
  },

  evt_sucht_entzugswelle: {
    id: 'evt_sucht_entzugswelle',
    title: 'Nationale Brühen-Unruhe',
    category: 'followup',
    triggerReason: 'Hoher Suchtfaktor erzeugt auffällige Nachfrage-Spitzen.',
    body: 'Schlangen vor den Filialen beginnen bereits um 05:30 Uhr. Ärzte berichten von Patienten, die bei ausbleibender Mittagsbrühe nervös mit Besteck auf den Tisch klopfen.',
    options: [
      {
        id: 'opt_ent_dilute',
        label: 'Vorübergehend mildere Charge ausschenken',
        desc: 'Beruhigt die Behörden spürbar, kostet aber etwas Hype.',
        costEur: 400,
        effects: {
          eurDelta: -400,
          infDelta: -3,
          authoritiesDelta: -6,
          pressureDeltas: { fahndungsDruck: -22 },
          newsText: 'Entwarnung in Kliniken: Neue Charge schmeckt verdächtig entspannend.',
        },
      },
      {
        id: 'opt_ent_premium',
        label: 'Exklusives Frühaufsteher-Abo einführen',
        desc: 'Nutze die Bindung finanziell aus – die Ermittler werden allerdings wach.',
        effects: {
          eurDelta: 1500,
          authoritiesDelta: 7,
          pressureDeltas: { fahndungsDruck: 18 },
          newsText: 'Morgen-Abo füllt die Kassen, doch Suchtbeauftragte verlangen eine Anhörung.',
        },
      },
      {
        id: 'opt_ent_counter_secret',
        label: 'Zahnrad-Konter: Als Ausdauer-Präparat einstufen',
        desc: 'Erkläre die morgendliche Gier zu hoher Einsatzbereitschaft.',
        requiredTag: 'staatsgeheimnis',
        isGearCounter: true,
        effects: {
          eurDelta: 900,
          authoritiesDelta: -5,
          pressureDeltas: { fahndungsDruck: -26 },
          newsText: 'Ministerium spricht nicht von Sucht, sondern von „vorbildlicher Arbeitsmoral“.',
        },
      },
    ],
  },

  // --------------------------------------------------------------------------
  // D) 14 Milestone / Domain / Regional Escalation Events
  // --------------------------------------------------------------------------
  evt_erste_million: {
    id: 'evt_erste_million',
    title: 'Die erste bilanzielle Million',
    category: 'milestone',
    triggerReason: 'Konzern-Liquidität bzw. Tagesumsatz hat einen Meilenstein erreicht.',
    body: 'Die Wirtschaftspresse kürt dein Unternehmen zum „flüssigsten Aufsteiger des Jahrzehnts“. Nach kreativer Hochrechnung des Konzern-Gesamtwerts feiert die Buchhaltung die erste Million.',
    options: [
      {
        id: 'opt_mil1_reinvest',
        label: 'Prämie in F&E und Expansion stecken',
        desc: 'Nutze das Momentum für den nächsten Entwicklungssprung.',
        effects: {
          rndDelta: 16,
          infDelta: 10,
          pressureDeltas: { kostenDruck: -20 },
          newsText: 'Suppe Inc. investiert Gewinne in neue Küchenlabore statt in Gold-Besteck.',
        },
      },
      {
        id: 'opt_mil1_gala',
        label: 'Große Suppen-Gala ausrichten',
        desc: 'Sorge für Gesprächsstoff in Wirtschaft, Medien und Lokalpolitik.',
        effects: {
          eurDelta: -500,
          infDelta: 16,
          authoritiesDelta: -4,
          newsText: 'Gala der Kelle: Wirtschaftsgrößen trinken bis Mitternacht edle Consommé.',
        },
      },
    ],
  },

  evt_halbzeit_welt: {
    id: 'evt_halbzeit_welt',
    title: 'Halbzeit: 50 % der Menschheit löffeln',
    category: 'milestone',
    triggerReason: 'Globaler Marktanteil hat 50 % überschritten.',
    body: 'Jeder zweite Mensch auf dem Planeten konsumiert mittlerweile regelmäßig deine Produkte. In ersten Sprachwörterbüchern wird „mittagessen“ vorsichtig durch „schöpfen“ ergänzt.',
    options: [
      {
        id: 'opt_half_push',
        label: 'Endspurt zur globalen Alleinstellung',
        desc: 'Entfessle Marketing-Reserven und brich die letzten Festkost-Bastionen.',
        effects: {
          eurDelta: 2200,
          infDelta: 15,
          authoritiesDelta: 4,
          pressureDeltas: { konkurrenzDruck: 10 },
          newsText: 'Historische Marke geknackt: Mehr als die Hälfte der Welt löffelt bereits.',
        },
      },
      {
        id: 'opt_half_diplomacy',
        label: 'Beschwichtigungsoffensive starten',
        desc: 'Besänftige Regierungen und Verbände, um den Weg ruhig zu Ende zu gehen.',
        effects: {
          eurDelta: 1200,
          rndDelta: 10,
          authoritiesDelta: -7,
          pressureDeltas: { konkurrenzDruck: -15, fahndungsDruck: -10 },
          newsText: 'Konzern betont „verantwortungsvolle Marktführerschaft“ auf Welternährungs-Gipfel.',
        },
      },
    ],
  },

  evt_pizza_revolte_it: {
    id: 'evt_pizza_revolte_it',
    title: 'Pizza-Revolte in Italien',
    category: 'milestone',
    regionId: 'reg_it',
    triggerReason: 'Wachsende Präsenz in der hochresistenten Region Italien.',
    body: 'Traditionsbäcker ziehen mit erhobenen Pizzaschiebern über die Piazza. Die öffentliche Meinung ist gespalten: Darf eine Suppe tatsächlich „al dente“ genug sein für ein Abendessen?',
    options: [
      {
        id: 'opt_it_minestrone',
        label: 'Als regionale Minestrone-Renaissance verkaufen',
        desc: 'Verneige dich tief vor italienischer Tradition und baue Brücken.',
        costEur: 650,
        effects: {
          eurDelta: -650,
          infDelta: 8,
          pressureDeltas: { konkurrenzDruck: -14 },
          newsText: 'Erste Nonnas nicken anerkennend: „Für ein ausländisches Produkt fast akzeptabel.“',
        },
      },
      {
        id: 'opt_it_hold',
        label: 'Kühl abwarten & Preisvorteil ausspielen',
        desc: 'Spart Investitionen, erregt aber noch etwas Gegenwind.',
        effects: {
          authoritiesDelta: 3,
          pressureDeltas: { konkurrenzDruck: 10 },
          newsText: 'Kulturkampf zwischen Löffel und Ofen hält italienische Feuilletons in Atem.',
        },
      },
      {
        id: 'opt_it_counter_gourmet',
        label: 'Zahnrad-Konter: Spitzen-Gastronomie vorführen',
        desc: 'Überzeuge Skeptiker durch unbestreitbare Sterneküchen-Aura.',
        requiredTag: 'gourmet_status',
        isGearCounter: true,
        effects: {
          eurDelta: 900,
          infDelta: 9,
          pressureDeltas: { konkurrenzDruck: -24 },
          newsText: 'Mailänder Kritiker vergeben Bestnoten – selbst Pizzerien nehmen Vorsuppen auf.',
        },
      },
    ],
  },

  evt_burger_lobby_us: {
    id: 'evt_burger_lobby_us',
    title: 'Burger-Lobby tagt in Washington',
    category: 'milestone',
    regionId: 'reg_us',
    triggerReason: 'Starker Vorstoß in den USA (höchste Fast-Food-Resistenz).',
    body: 'Ein Senatsausschuss debattiert ernsthaft, ob ein Suppen-Becher ohne Beilage aus Pommes gegen gewachsene Lebensgewohnheiten verstößt.',
    options: [
      {
        id: 'opt_us_supersize',
        label: 'Den 1,5-Liter-Becherhalter-Pott einführen',
        desc: 'Sprich die lokale Sprache der Portionsgröße fließend.',
        costEur: 950,
        effects: {
          eurDelta: -950,
          infDelta: 10,
          pressureDeltas: { konkurrenzDruck: -18 },
          newsText: 'US-Drive-Thrus jubeln über den neuen XL-Thermosbecher mit zwei Strohhalmen.',
        },
      },
      {
        id: 'opt_us_lobby',
        label: 'Eigene Kongress-Berater anstellen',
        desc: 'Verschaffe deiner Brühe Gehör bei Ausschüssen und Spendern.',
        costEur: 1250,
        effects: {
          eurDelta: -1250,
          authoritiesDelta: -5,
          pressureDeltas: { konkurrenzDruck: -22 },
          newsText: 'Ausschuss vertagt Burger-Schutzgesetz auf unbestimmte Zeit.',
        },
      },
      {
        id: 'opt_us_counter_mil',
        label: 'Zahnrad-Konter: Als Truppen-Standard positionieren',
        desc: 'Wenn die Kaserne es trinkt, kann es nicht unpatriotisch sein.',
        requiredTag: 'militaer_freigabe',
        isGearCounter: true,
        effects: {
          eurDelta: 1100,
          infDelta: 8,
          authoritiesDelta: -6,
          pressureDeltas: { konkurrenzDruck: -28 },
          newsText: 'Pentagon-Lob beendet die US-Debatte binnen eines einzigen Nachrichtentags.',
        },
      },
    ],
  },

  evt_eis_blockade_gl: {
    id: 'evt_eis_blockade_gl',
    title: 'Packeis blockiert Grönland-Route',
    category: 'milestone',
    regionId: 'reg_gl',
    triggerReason: 'Logistische Eskalation im arktischen Sektor.',
    body: 'Ungewöhnliches Treibeis legt die einzige Hafenlinie nach Grönland lahm. Die lokalen Suppen-Reserven schmelzen – ironischerweise schneller als das Eis.',
    options: [
      {
        id: 'opt_gl_charter',
        label: 'Teuren Eisbrecher chartern',
        desc: 'Halte die Versorgungslinie mit maximaler Konsequenz offen.',
        costEur: 850,
        effects: {
          eurDelta: -850,
          infDelta: 7,
          newsText: 'Charter-Eisbrecher bricht den Weg frei: Arktische Häfen feiern dampfende Ankunft.',
        },
      },
      {
        id: 'opt_gl_wait',
        label: 'Abtauen abwarten',
        desc: 'Akzeptiere eine kurze Sperre und spare das Charterbudget.',
        effects: {
          blockRegionId: 'reg_gl',
          blockDays: 8,
          newsText: 'Grönland-Lieferungen vorübergehend bis zur Wetterbesserung ausgesetzt.',
        },
      },
      {
        id: 'opt_gl_counter_hot',
        label: 'Zahnrad-Konter: Dampfende Heiß-Konvois',
        desc: 'Nutze thermisch optimierte Behälter für maximale Reichweite im Frost.',
        requiredTag: 'heiss_geeignet',
        isGearCounter: true,
        effects: {
          eurDelta: 400,
          infDelta: 6,
          clearBlockades: true,
          newsText: 'Selbst bei -30 °C dampft jede Portion unverändert heiß an den Fjorden.',
        },
      },
    ],
  },

  evt_tropen_hitze_in: {
    id: 'evt_tropen_hitze_in',
    title: 'Hitzewelle in Südasien',
    category: 'milestone',
    regionId: 'reg_in',
    triggerReason: 'Extreme Temperaturen belasten Lieferketten in Indien.',
    body: 'Bei 44 °C im Schatten sinkt die Begeisterung für kochend heiße Brühe abrupt. Ungekühlte Vorräte drohen vor dem Abendgeschäft zu kippen.',
    options: [
      {
        id: 'opt_in_ice',
        label: 'Mobile Eis-Depots anmieten',
        desc: 'Rette die laufenden Chargen durch sofortige Notkühlung.',
        costEur: 750,
        effects: {
          eurDelta: -750,
          pressureDeltas: { hygieneDruck: -12 },
          newsText: 'Notkühlung stabilisiert den Absatz in den heißesten Metropolen Südasiens.',
        },
      },
      {
        id: 'opt_in_loss',
        label: 'Verderb abschreiben & Tempo drosseln',
        desc: 'Reduziert die Ausgaben, belastet aber den Hygiene-Wert.',
        effects: {
          eurDelta: -300,
          pressureDeltas: { hygieneDruck: 14 },
          newsText: 'Hitzewelle führt zu Rückrufen einzelner nicht gekühlter Lieferungen.',
        },
      },
      {
        id: 'opt_in_counter_cold',
        label: 'Zahnrad-Konter: Kaltsuppen-Boom starten',
        desc: 'Drehe die Hitze zu deinem Vorteil und verkaufe eisgekühlte Erfrischungs-Brühe.',
        requiredTag: 'kalt_geeignet',
        isGearCounter: true,
        effects: {
          eurDelta: 1200,
          infDelta: 8,
          pressureDeltas: { hygieneDruck: -16 },
          newsText: 'Rekordhitze beschert Rekordumsatz: Eisgekühlte Suppen schlagen jeden Eistee.',
        },
      },
      {
        id: 'opt_in_counter_chain',
        label: 'Zahnrad-Konter: Lückenlose Kühlkette',
        desc: 'Die aktive Infrastruktur fängt jeden Temperatur-Peak verlustfrei ab.',
        requiredTag: 'kuehlkette',
        isGearCounter: true,
        effects: {
          eurDelta: 550,
          pressureDeltas: { hygieneDruck: -20 },
          newsText: 'Logistik bleibt bei 4 °C stabil – Kunden honorieren makellose Frische.',
        },
      },
    ],
  },

  evt_ramen_duell_jp: {
    id: 'evt_ramen_duell_jp',
    title: 'Großes Umami-Duell in Tokio',
    category: 'milestone',
    regionId: 'reg_jp',
    triggerReason: 'Markteintritt und starkes Wachstum in Japan.',
    body: 'Ein legendärer Ramen-Meister fordert deinen Konzern zu einer Live-Verkostung heraus. Fünf Millionen Zuschauer verfolgen jede Bewegung des Löffels.',
    options: [
      {
        id: 'opt_jp_craft',
        label: 'Limitierte Handwerks-Charge ansetzen',
        desc: 'Investiere Ressourcen in makellose Tiefe und Respekt vor der Form.',
        costEur: 800,
        costRnd: 6,
        effects: {
          eurDelta: -800,
          rndDelta: -6,
          infDelta: 12,
          pressureDeltas: { konkurrenzDruck: -18 },
          newsText: 'Knappes Unentschieden in Tokio – japanische Feinschmecker strömen in deine Filialen.',
        },
      },
      {
        id: 'opt_jp_tech',
        label: 'Präzision durch Messtechnik demonstrieren',
        desc: 'Setze auf konstante Temperaturkurven und wissenschaftliche Würzung.',
        effects: {
          rndDelta: 8,
          infDelta: 6,
          newsText: 'Publikum staunt über auf 0,1 °C exakt temperierte Brühen aus dem Labor.',
        },
      },
      {
        id: 'opt_jp_counter_bio',
        label: 'Zahnrad-Konter: Geheime Ferment-Tiefe',
        desc: 'Entfessle biologisch gereiftes Umami, gegen das selbst Meister still werden.',
        requiredTag: 'bio_alchemie',
        isGearCounter: true,
        effects: {
          eurDelta: 1100,
          infDelta: 14,
          pressureDeltas: { konkurrenzDruck: -25 },
          newsText: 'Der Meister verbeugt sich wortlos: Triumph im großen Umami-Duell!',
        },
      },
    ],
  },

  evt_steuer_oase_check: {
    id: 'evt_steuer_oase_check',
    title: 'Post aus der Holding-Verwaltung',
    category: 'milestone',
    triggerReason: 'Stetig steigende Zahl aktiver Regionen und Filialen.',
    body: 'Ein freundlicher Treuhänder empfiehlt, Markenrechte für das Wort „warm“ in eine separate Gesellschaft auszulagern. „Völlig üblich. Nur für den Fall.“',
    options: [
      {
        id: 'opt_st_skip',
        label: 'Im Land versteuern & sauber bleiben',
        desc: 'Reduziert die Aufmerksamkeit der Behörden nachhaltig.',
        effects: {
          authoritiesDelta: -5,
          infDelta: 4,
          pressureDeltas: { fahndungsDruck: -15 },
          newsText: 'Konzern bekennt sich öffentlich zu ordentlicher Besteuerung – Applaus aus dem Rathaus.',
        },
      },
      {
        id: 'opt_st_move',
        label: 'Holding-Modell vorsichtig aktivieren',
        desc: 'Spare sofort Liquidität, riskiere aber Rückfragen der Prüfer.',
        effects: {
          eurDelta: 1400,
          authoritiesDelta: 4,
          pressureDeltas: { kostenDruck: -22, fahndungsDruck: 12 },
          queueFollowUp: {
            eventId: 'evt_finanzamt_pruefung',
            title: 'Sonderprüfung des Finanzamts',
            delayDays: 14,
            sourceLabel: 'Holding-Auslagerung',
            preventedByTag: 'orbital_immunitaet',
          },
          newsText: 'Steuerlast sinkt spürbar; internationale Prüfer markieren die Akte mit gelbem Zettel.',
        },
      },
    ],
  },

  evt_staatsreserve_angebot: {
    id: 'evt_staatsreserve_angebot',
    title: 'Ausschreibung: Nationale Notreserve',
    category: 'milestone',
    triggerReason: 'Haltbare Rezeptur und aktive Militär-Kooperation.',
    body: 'Der Zivilschutz sucht zwei Millionen Langzeit-Portionen für Katastrophenlager. Bezahlung pünktlich, Haltbarkeitsprüfung gnadenlos.',
    options: [
      {
        id: 'opt_res_accept',
        label: 'Großauftrag übernehmen',
        desc: 'Sichert kräftige Einnahmen und senkt den Kostendruck.',
        effects: {
          eurDelta: 2400,
          authoritiesDelta: -6,
          pressureDeltas: { kostenDruck: -24, konkurrenzDruck: -10 },
          newsText: 'Großauftrag gewonnen: Keller des Zivilschutzes füllen sich mit Konzern-Dosen.',
        },
      },
      {
        id: 'opt_res_rnd',
        label: 'Sondercharge für Forschung nutzen',
        desc: 'Tausche einen Teil der Marge gegen erstklassige Feldtest-Daten.',
        effects: {
          eurDelta: 1200,
          rndDelta: 14,
          authoritiesDelta: -4,
          newsText: 'Staatliche Langzeittests liefern wertvolle Erkenntnisse zur Konservierung.',
        },
      },
      {
        id: 'opt_res_counter_ultra',
        label: 'Zahnrad-Konter: Garantie auf Jahrzehnte',
        desc: 'Überbiete jede Vorgabe durch ultra-haltbare Rezeptur und kassiere den Aufschlag.',
        requiredTag: 'ultra_haltbar',
        isGearCounter: true,
        effects: {
          eurDelta: 3400,
          infDelta: 8,
          authoritiesDelta: -8,
          pressureDeltas: { kostenDruck: -30 },
          newsText: 'Zivilschutz zahlt Bestpreis für „praktisch unvergängliche Einsatz-Brühe“.',
        },
      },
    ],
  },

  evt_orbit_vertrag: {
    id: 'evt_orbit_vertrag',
    title: 'Versorgungsvertrag für Höhenstationen',
    category: 'milestone',
    triggerReason: 'Aktive Raumfahrt-Freigabe und hohe Innovationsrate.',
    body: 'Private Start-ups schicken immer mehr Touristen in den nahen Orbit. Das Angebot an warmen Speisen besteht bislang aus kalter Paste und schlechter Laune.',
    options: [
      {
        id: 'opt_orb_supply',
        label: 'Exklusiv-Vertrag unterzeichnen',
        desc: 'Starke Einnahmen und weltweit beachtete Technologie-Aufwertung.',
        effects: {
          eurDelta: 2200,
          rndDelta: 12,
          infDelta: 10,
          newsText: 'Luxus-Weltraumkapseln servieren künftig offiziell Suppe Inc. über den Wolken.',
        },
      },
      {
        id: 'opt_orb_risk',
        label: 'Eil-Raketenstart vorverlegen',
        desc: 'Kassiere sofort eine Vorab-Prämie – ein riskanter Test bleibt jedoch nicht ohne Folgen.',
        effects: {
          eurDelta: 3000,
          rndDelta: 8,
          queueFollowUp: {
            eventId: 'evt_raketen_fehlstart',
            title: 'Suppen-Kapsel verfehlt Landezone',
            delayDays: 9,
            sourceLabel: 'Vorverlegter Orbital-Start',
            preventedByTag: 'orbital_logistik',
          },
          newsText: 'Eilstart ins All läuft an – Ingenieure prüfen noch eilig die Fallschirmnähte.',
        },
      },
      {
        id: 'opt_orb_counter_log',
        label: 'Zahnrad-Konter: Orbital-Logistik sauber takten',
        desc: 'Kapseln landen zentimetergenau im Zeitplan ohne jede Nachprüfung.',
        requiredTag: 'orbital_logistik',
        isGearCounter: true,
        effects: {
          eurDelta: 3200,
          rndDelta: 15,
          infDelta: 12,
          newsText: 'Satelliten-gestützte Kapsel-Logistik setzt neue Weltmaßstäbe für Pünktlichkeit.',
        },
      },
    ],
  },

  evt_ameisen_invasion: {
    id: 'evt_ameisen_invasion',
    title: 'Ameisenstraße auf der Bundesstraße',
    category: 'milestone',
    triggerReason: 'Starker Ausbau der biologischen Schwarm-Logistik.',
    body: 'Pendler staunen im Berufsverkehr: Eine zwei Meter breite, erstaunlich geordnete Kolonne winziger Träger transportiert perfekt verpackte Gewürz-Portionen in Richtung Innenstadt.',
    options: [
      {
        id: 'opt_ant_divert',
        label: 'Auf nächtliche Nebenwege umleiten',
        desc: 'Verhindert Aufregung und schützt das Geschäftsgeheimnis.',
        costEur: 450,
        effects: {
          eurDelta: -450,
          authoritiesDelta: -3,
          pressureDeltas: { hygieneDruck: -10 },
          newsText: 'Kolonne verschwindet unbemerkt ins Grüne; nur ein paar verwirrte Vögel schauen zu.',
        },
      },
      {
        id: 'opt_ant_eco',
        label: 'Als CO₂-freie Mikro-Lieferung vermarkten',
        desc: 'Nutze die bizarre Szene als überraschend erfolgreichen Nachhaltigkeits-Erfolg.',
        effects: {
          infDelta: 10,
          rndDelta: 6,
          pressureDeltas: { hygieneDruck: 8 },
          newsText: 'Umweltblog feiert: „Null Diesel, null Stau, hundert Prozent Disziplin.“',
        },
      },
      {
        id: 'opt_ant_counter_tarn',
        label: 'Zahnrad-Konter: Unsichtbare Übergabepunkte',
        desc: 'Tarnung sorgt dafür, dass kein einziger Passant die Verbindung zur Filiale erkennt.',
        requiredTag: 'tarnung',
        isGearCounter: true,
        effects: {
          eurDelta: 550,
          infDelta: 5,
          authoritiesDelta: -5,
          newsText: 'Biologen halten das Phänomen für ein seltenes Naturwunder ohne Firmenbezug.',
        },
      },
    ],
  },

  evt_wunder_heilung: {
    id: 'evt_wunder_heilung',
    title: 'Berichte über wundersame Erkältungs-Flucht',
    category: 'milestone',
    triggerReason: 'Hohe Natürlichkeit und starke Wellness-Resonanz.',
    body: 'Ein Hausarzt auf dem Land behauptet in einem Viral-Clip, ein einziger Teller deines Suds habe binnen Stunden eine ganze Großraumbüro-Grippe verscheucht. Die Telefonleitungen glühen.',
    options: [
      {
        id: 'opt_wun_disclaimer',
        label: 'Nüchternen Hinweis anfügen',
        desc: 'Betone, es handle sich um Lebensmittel – vermeidet Ärger mit Aufsichten.',
        effects: {
          eurDelta: 800,
          infDelta: 8,
          authoritiesDelta: -4,
          newsText: 'Konzern bleibt bescheiden; Kunden decken sich trotzdem palettenweise ein.',
        },
      },
      {
        id: 'opt_wun_cult',
        label: 'Den Mythos geschickt anfeuern',
        desc: 'Gewinne viel Aufmerksamkeit, ziehe aber kritische Beobachter an.',
        effects: {
          eurDelta: 1300,
          infDelta: 12,
          authoritiesDelta: 3,
          queueFollowUp: {
            eventId: 'evt_sekten_vorwurf',
            title: 'Sekten-Beauftragte schlagen Alarm',
            delayDays: 11,
            sourceLabel: 'Heilungs-Mythos',
            preventedByTag: 'religionsschutz',
          },
          newsText: 'Pilger-Schlangen vor den Ausgabefenstern sorgen für erstaunte Nachfragen.',
        },
      },
      {
        id: 'opt_wun_counter_guru',
        label: 'Zahnrad-Konter: Als Ritual der Ausgeglichenheit adeln',
        desc: 'Kult-Hingabe verwandelt die Welle in treueste Dauerabos.',
        requiredTag: 'kult_hingabe',
        isGearCounter: true,
        effects: {
          eurDelta: 1600,
          infDelta: 14,
          pressureDeltas: { kostenDruck: -20 },
          newsText: 'Tausende neue Abonnenten schwören auf ihre morgendliche Portion Ausgleich.',
        },
      },
    ],
  },

  evt_wurstketten_gipfel: {
    id: 'evt_wurstketten_gipfel',
    title: 'Krisengipfel der Wurstketten',
    category: 'milestone',
    triggerReason: 'Hoher globaler Druck auf feste Fast-Food-Ketten.',
    body: 'Die letzten großen Wurst- und Imbissketten treffen sich heimlich in einem Autobahn-Rasthof. Auf der Tagesordnung steht ein einziger Punkt: „Wie überlebt das Brötchen?“',
    options: [
      {
        id: 'opt_wur_buyout',
        label: 'Standorte freundlich aufkaufen',
        desc: 'Verwandle ehemalige Konkurrenz-Tresen über Nacht in Ausgabestationen.',
        costEur: 1400,
        effects: {
          eurDelta: -1400,
          infDelta: 12,
          pressureDeltas: { konkurrenzDruck: -30 },
          newsText: 'Frühere Imbiss-Ikonen verkaufen künftig Suppe mit optionalem Brötchen-Andenken.',
        },
      },
      {
        id: 'opt_wur_peace',
        label: 'Einlage-Partnerschaft anbieten',
        desc: 'Biete der Konkurrenz eine ehrenvolle Nebenrolle als Crouton-Zulieferer an.',
        effects: {
          eurDelta: 700,
          authoritiesDelta: -3,
          pressureDeltas: { konkurrenzDruck: -18 },
          newsText: 'Historischer Kompromiss: Aus der Konkurrenz wird die Abteilung „Feste Einlage“.',
        },
      },
      {
        id: 'opt_wur_counter_sab',
        label: 'Zahnrad-Konter: Vollständige Verdrängung durchziehen',
        desc: 'Mach den Rasthof-Gipfel zur letzten Zusammenkunft dieser Art.',
        requiredTag: 'festkost_sabotage',
        isGearCounter: true,
        effects: {
          eurDelta: 1100,
          infDelta: 10,
          pressureDeltas: { konkurrenzDruck: -35 },
          newsText: 'Nach dem Gipfel melden drei regionale Ketten umgehend Insolvenz an.',
        },
      },
    ],
  },

  evt_trinkwasser_debatte: {
    id: 'evt_trinkwasser_debatte',
    title: 'Anhörung zur Wasser-Aromatisierung',
    category: 'milestone',
    triggerReason: 'Städtische Trinkwasser-Übernahme wurde aktiviert.',
    body: 'Stadtwerke registrieren eine unerklärliche Geschmacksverbesserung in den oberen Stockwerken. Der Gemeinderat debattiert, ob leichter Liebstöckel-Geruch aus dem Duschkopf noch zumutbar ist.',
    options: [
      {
        id: 'opt_tw_filter',
        label: 'Dosierung leicht drosseln',
        desc: 'Nimmt Tempo aus der Debatte und beruhigt das Gesundheitsamt.',
        costEur: 600,
        effects: {
          eurDelta: -600,
          authoritiesDelta: -6,
          pressureDeltas: { fahndungsDruck: -20 },
          newsText: 'Duschwasser wieder neutral; nur am Küchenhahn bleibt eine feine Note.',
        },
      },
      {
        id: 'opt_tw_stay',
        label: 'Als Service-Upgrade verteidigen',
        desc: 'Maximaler Effekt für Umsatz und Bindung, maximaler Wirbel in der Aufsicht.',
        effects: {
          eurDelta: 1400,
          authoritiesDelta: 7,
          pressureDeltas: { fahndungsDruck: 18 },
          queueFollowUp: {
            eventId: 'evt_sucht_entzugswelle',
            title: 'Nationale Brühen-Unruhe',
            delayDays: 10,
            sourceLabel: 'Aromatisiertes Leitungsnetz',
            preventedByTag: 'medien_kontrolle',
          },
          newsText: 'Bürger lassen Wasserhähne länger laufen – Stadtwerke melden Rekordverbrauch.',
        },
      },
      {
        id: 'opt_tw_counter_media',
        label: 'Zahnrad-Konter: Als Mineral-Initiative loben',
        desc: 'Lass Leitartikel die neue Wasserqualität als kommunalen Fortschritt feiern.',
        requiredTag: 'medien_kontrolle',
        isGearCounter: true,
        effects: {
          eurDelta: 900,
          authoritiesDelta: -6,
          pressureDeltas: { fahndungsDruck: -28 },
          newsText: 'Gemeinderat verleiht dem Pilotprojekt den Innovationspreis für Trinkkomfort.',
        },
      },
    ],
  },

  // --------------------------------------------------------------------------
  // D) 14 Cross-Branch Ripple Follow-Up Events (v3.0)
  // --------------------------------------------------------------------------
  evt_veteranen_ausschuss: {
    id: 'evt_veteranen_ausschuss',
    title: 'Veteranen-Ausschuss fordert Einblick in geheime Feldküchen',
    category: 'followup',
    triggerReason: 'Ausgelöst durch die militärische Abschirmung eines Küchenvorfalls.',
    body: 'Ein ehemaliger Logistik-General verlangt im Verteidigungsausschuss Auskunft, warum ausgerechnet eine Suppenküche unter höchster Geheimhaltungsstufe steht. Mehrere Abgeordnete fordern eine spontane Kostprobe unter Aufsicht.',
    options: [
      {
        id: 'opt_vet_briefing',
        label: 'Vertrauliche Kostprobe ansetzen',
        desc: 'Serviere die beste Charge in feierlicher Runde und bitte höflich um Nachsicht.',
        costEur: 600,
        effects: {
          eurDelta: -600,
          authoritiesDelta: -5,
          pressureDeltas: { hygieneDruck: -18, fahndungsDruck: -12 },
          newsText: 'Der Ausschuss verlässt das Hinterzimmer satt und sichtlich weniger misstrauisch.',
        },
      },
      {
        id: 'opt_vet_redact',
        label: 'Akten mit noch mehr Balken versehen',
        desc: 'Spart Geld, weckt aber den Ehrgeiz von Haushaltsprüfern und Redaktionen.',
        effects: {
          authoritiesDelta: 6,
          pressureDeltas: { fahndungsDruck: 12 },
          newsText: 'Die geschwärzte Speisekarte sorgt im Bundestags-Bistro für anhaltendes Gelächter.',
        },
      },
    ],
  },

  evt_rekordspenden_pruefung: {
    id: 'evt_rekordspenden_pruefung',
    title: 'Finanzamt prüft auffällige Rekordspenden',
    category: 'followup',
    triggerReason: 'Folge auffälliger Zahlungsströme zwischen Tageskasse und Tempelkreis.',
    body: 'Ein freundlicher Prüfer staunt über ungewöhnlich runde Barspenden in den Büchern deiner Gemeinschaft. „Entweder glauben Ihre Anhänger sehr präzise an die Zahl Zehntausend – oder Ihre Buchhaltung hat Talent für Prosa.“',
    options: [
      {
        id: 'opt_spende_nachzahlung',
        label: 'Freiwillige Nachzahlung leisten',
        desc: 'Korrigiere die Zahlen geräuschlos und ernte behördliches Wohlwollen.',
        costEur: 750,
        effects: {
          eurDelta: -750,
          authoritiesDelta: -6,
          pressureDeltas: { fahndungsDruck: -20 },
          newsText: 'Finanzamt akzeptiert den „Rundungsfehler im Geiste der Großzügigkeit“.',
        },
      },
      {
        id: 'opt_spende_charity',
        label: 'Öffentliche Suppen-Gala ausrufen',
        desc: 'Erkläre die Summe zur feierlichen Sammlung und lenke Kameras auf glänzende Töpfe.',
        costInf: 6,
        effects: {
          infDelta: -6,
          authoritiesDelta: 2,
          pressureDeltas: { konkurrenzDruck: -12 },
          newsText: 'Ein Fototermin mit Riesenscheck beruhigt vorerst die Lokalredaktionen.',
        },
      },
    ],
  },

  evt_un_orbit_debatte: {
    id: 'evt_un_orbit_debatte',
    title: 'UN-Ausschuss debattiert Suppen-Hoheit im Orbit',
    category: 'followup',
    triggerReason: 'Ausgelöst durch Berufung auf exterritoriale Zuständigkeit.',
    body: 'In Genf berät ein Unterausschuss zwei Tage lang ernsthaft darüber, ob ein Suppentopf im niedrigen Erdorbit noch als Gastronomie oder bereits als völkerrechtlicher Sonderfall gilt. Mehrere Botschafter wirken merklich übernächtigt.',
    options: [
      {
        id: 'opt_un_charta',
        label: 'Freiwillige Löffel-Charta unterzeichnen',
        desc: 'Zeige diplomatischen guten Willen und sichere dir internationale Sichtbarkeit.',
        costEur: 900,
        effects: {
          eurDelta: -900,
          infDelta: 10,
          authoritiesDelta: -7,
          pressureDeltas: { fahndungsDruck: -22 },
          newsText: 'Genf verabschiedet die „Erklärung über friedliche Flüssignahrung“ mit knapper Mehrheit.',
        },
      },
      {
        id: 'opt_un_ignore',
        label: 'Zuständigkeit weiter anzweifeln',
        desc: 'Kostet nichts, aber die diplomatischen Noten stapeln sich langsam im Vorzimmer.',
        effects: {
          rndDelta: 8,
          authoritiesDelta: 5,
          pressureDeltas: { fahndungsDruck: 10 },
          newsText: 'Dein Botschaftsbrief wird offiziell mit „Zur Kenntnis, ohne Verständnis“ abgeheftet.',
        },
      },
    ],
  },

  evt_ernaehrungsbericht: {
    id: 'evt_ernaehrungsbericht',
    title: 'Unabhängiger Ernährungsbericht sorgt für Wirbel',
    category: 'followup',
    triggerReason: 'Gegenreaktion auf Lobby- und Pressekampagnen.',
    body: 'Ein kleines Institut ohne Konzern-Sponsoring veröffentlicht eine nüchterne Tabelle: Deine Suppen schlagen zwar jeden Geschmackstest, lassen aber Ernährungsmediziner leise nach Luft schnappen.',
    options: [
      {
        id: 'opt_ern_dialog',
        label: 'Fachdialog und Rezept-Anpassung ankündigen',
        desc: 'Zeige Einsicht vor den Kameras und beruhige kritische Haushalte.',
        costEur: 550,
        effects: {
          eurDelta: -550,
          authoritiesDelta: -4,
          pressureDeltas: { hygieneDruck: -14, konkurrenzDruck: -10 },
          newsText: 'Dein Konzern gelobt „ausgewogenere Würze ab dem nächsten Quartal“.',
        },
      },
      {
        id: 'opt_ern_counter',
        label: 'Gegenstudie in Auftrag geben',
        desc: 'Finde drei Professoren, die Suppe als den eigentlichen Motor der Zivilisation würdigen.',
        costEur: 350,
        effects: {
          eurDelta: -350,
          infDelta: 5,
          authoritiesDelta: 3,
          pressureDeltas: { konkurrenzDruck: -16 },
          newsText: 'Zwei widersprüchliche Studien liefern Talkshows genau den Streit, den sie lieben.',
        },
      },
    ],
  },

  evt_heilige_kelle_doku: {
    id: 'evt_heilige_kelle_doku',
    title: 'Dokumentarfilm über die Heilige Kelle',
    category: 'followup',
    triggerReason: 'Aussteigerberichte nach aggressiver Berufung auf Kultus-Schutz.',
    body: 'Ein Streaming-Dienst bringt einen dreiteiligen Film über deine Brühen-Gemeinschaft heraus. Zwischen dramatischen Drohnenaufnahmen erzählen ehemalige Mitarbeiter von nächtlichen Rühr-Ritualen und verdächtig fröhlichen Schichtplänen.',
    options: [
      {
        id: 'opt_doku_open',
        label: 'Türen für Zuschauer öffnen',
        desc: 'Verwandle die Neugier in PR und empfange Gäste zu friedlichen Führungen.',
        costEur: 600,
        effects: {
          eurDelta: -600,
          infDelta: 9,
          authoritiesDelta: -4,
          pressureDeltas: { konkurrenzDruck: -14 },
          newsText: 'Zehntausende Besucher stellen fest, dass die Küche vor allem erstaunlich gut riecht.',
        },
      },
      {
        id: 'opt_doku_quiet',
        label: 'Als missverstandene Kunst abtun',
        desc: 'Bewahrt die Kasse, lässt aber die Behörden genauer hinsehen.',
        effects: {
          authoritiesDelta: 5,
          pressureDeltas: { fahndungsDruck: 10 },
          newsText: 'Die Serie steigt in den Charts auf Platz eins – die Aufsichtsbehörde schaut Folge zwei.',
        },
      },
    ],
  },

  evt_pressefreiheit_brief: {
    id: 'evt_pressefreiheit_brief',
    title: 'Offener Brief der Hauptstadt-Redaktionen',
    category: 'followup',
    triggerReason: 'Reaktion auf eine verhängte Informationssperre.',
    body: 'Mehr als dreißig Chefredakteure unterschreiben einen ungewöhnlich höflichen, aber scharfen Protestbrief: Man verstehe nationale Sicherheit, aber doch nicht bei Sellerie und Nudeln.',
    options: [
      {
        id: 'opt_pf_lift',
        label: 'Sperre lockern und Hintergrundgespräch geben',
        desc: 'Entspannt das Verhältnis zur Presse spürbar.',
        effects: {
          authoritiesDelta: -5,
          infDelta: 4,
          pressureDeltas: { fahndungsDruck: -15 },
          newsText: 'Die Redaktionen zeigen sich versöhnt und widmen sich wieder Kommunalwahlen.',
        },
      },
      {
        id: 'opt_pf_hold',
        label: 'Kurs beibehalten',
        desc: 'Die Schlagzeile bleibt draußen – doch der Argwohn in den Ministerien wächst.',
        effects: {
          authoritiesDelta: 4,
          infDelta: -3,
          pressureDeltas: { konkurrenzDruck: -10 },
          newsText: 'Journalisten tauschen fortan nur noch per Briefkasten Rezepte und Gerüchte aus.',
        },
      },
    ],
  },

  evt_hafen_zeugen: {
    id: 'evt_hafen_zeugen',
    title: 'Nachtschicht-Protokolle aus dem Containerhafen',
    category: 'followup',
    triggerReason: 'Folge diskreter Absprachen bei früheren Kontrollen.',
    body: 'Ein übereifriger Hafenmeister reicht Kopien alter Schichtpläne weiter. Darauf stehen auffällig viele Kühlcontainer, die nachts schwerer ankamen als sie tagsüber abgerechnet wurden.',
    options: [
      {
        id: 'opt_hz_settle',
        label: 'Verfahren mit Vergleich beenden',
        desc: 'Zahlen, schweigen, weitermachen – der Klassiker der Hafenwirtschaft.',
        costEur: 850,
        effects: {
          eurDelta: -850,
          authoritiesDelta: -5,
          pressureDeltas: { fahndungsDruck: -22 },
          newsText: 'Der Vorgang landet im Archiv direkt neben verlorenen Fischkisten von 2004.',
        },
      },
      {
        id: 'opt_hz_reroute',
        label: 'Lieferungen über Nebenstrecken umleiten',
        desc: 'Spart Bargeld, belastet jedoch vorübergehend die Kosten.',
        effects: {
          authoritiesDelta: 4,
          pressureDeltas: { kostenDruck: 14, fahndungsDruck: -8 },
          newsText: 'Deine LKWs nehmen ab sofort den landschaftlich reizvolleren Umweg über drei Dörfer.',
        },
      },
    ],
  },

  evt_tierschutz_demo: {
    id: 'evt_tierschutz_demo',
    title: 'Sitzblockade vor der Musterküche',
    category: 'followup',
    triggerReason: 'Öffentliches Echo auf die Berufung auf Artenschutz-Auflagen.',
    body: 'Mit Papp-Schildern und Thermoskannen versammeln sich Aktivisten vor deinem Haupttor. Sie fordern Tariflöhne, Ruhezeiten und bessere Beleuchtung für deine außergewöhnlichen Küchenhelfer.',
    options: [
      {
        id: 'opt_td_charter',
        label: 'Freiwilliges Wohlfühl-Siegel einführen',
        desc: 'Investiere in Komfort und verwandle Kritiker in überraschte Fürsprecher.',
        costEur: 480,
        effects: {
          eurDelta: -480,
          infDelta: 7,
          authoritiesDelta: -4,
          pressureDeltas: { hygieneDruck: -14 },
          newsText: 'Die Blockade löst sich auf, nachdem jede Gruppe eine Schale warme Brühe erhalten hat.',
        },
      },
      {
        id: 'opt_td_ignore',
        label: 'Hintereingang nutzen und abwarten',
        desc: 'Günstig, aber der Lärm lockt neugierige Kamerateams an.',
        effects: {
          authoritiesDelta: 4,
          pressureDeltas: { hygieneDruck: 8 },
          newsText: 'Zwischen den Schildern bildet sich bereits der erste improvisierte Marktstand.',
        },
      },
    ],
  },

  evt_inhaltsstoff_protest: {
    id: 'evt_inhaltsstoff_protest',
    title: 'Verbraucherzentrale untersucht Haltbarkeitswunder',
    category: 'followup',
    triggerReason: 'Folge deiner großindustriellen Lobby-Verteidigung.',
    body: 'Ein Labor stellt fest, dass eine deiner Testdosen selbst nach dem dritten Umzug und einem Sommer im Kofferraum noch frisch aussieht. „Beeindruckend“, schreibt das Fazit – „und leicht beunruhigend.“',
    options: [
      {
        id: 'opt_ip_label',
        label: 'Neue Etiketten mit freundlichen Hinweisen drucken',
        desc: 'Erkläre alles als fortschrittliche Frische-Kunst.',
        costEur: 520,
        effects: {
          eurDelta: -520,
          authoritiesDelta: -3,
          pressureDeltas: { hygieneDruck: -16 },
          newsText: 'Das Wort „Langzeit-Aroma“ kommt in Umfragen erstaunlich gut an.',
        },
      },
      {
        id: 'opt_ip_stall',
        label: 'Auf laufende Norm-Prüfungen verweisen',
        desc: 'Schiebt die Debatte weiter, reizt jedoch das Gesundheitsamt.',
        effects: {
          authoritiesDelta: 5,
          pressureDeltas: { hygieneDruck: 10 },
          newsText: 'Die Verbraucherzentrale kündigt eine Serie über „Suppen mit Ausdauer“ an.',
        },
      },
    ],
  },

  evt_stromrechnung_anomalie: {
    id: 'evt_stromrechnung_anomalie',
    title: 'Stadtwerke wundern sich über Waschsalon-Verbrauch',
    category: 'followup',
    triggerReason: 'Auffällige Lastspitzen bei deinen Tarn-Waschsalons.',
    body: 'Ein Techniker der Stadtwerke klingelt höflich und zeigt auf ein Diagramm: „Ihre Schleudergänge laufen nachts um drei auf Industriestufe. Haben Sie ein sehr dreckiges Hotel nebenan?“',
    options: [
      {
        id: 'opt_sr_upgrade',
        label: 'Eigene Zähler und Schallschutz bezahlen',
        desc: 'Beruhige den Versorger sofort und halte die Fassade tadellos.',
        costEur: 580,
        effects: {
          eurDelta: -580,
          authoritiesDelta: -4,
          pressureDeltas: { fahndungsDruck: -14 },
          newsText: 'Die Stadtwerke loben deinen Vorbildbetrieb für zuverlässige Netzabnahme.',
        },
      },
      {
        id: 'opt_sr_bluff',
        label: 'Von einem Sportvereins-Großauftrag sprechen',
        desc: 'Spart Geld, aber die Erklärung wirkt nur mäßig wasserdicht.',
        effects: {
          authoritiesDelta: 5,
          pressureDeltas: { fahndungsDruck: 10 },
          newsText: 'Im Viertel wundert man sich, welcher Fußballclub so viele weiße Tischdecken besitzt.',
        },
      },
    ],
  },

  evt_astronauten_neid: {
    id: 'evt_astronauten_neid',
    title: 'Sterneköche klagen gegen Orbit-Vorzugsbehandlung',
    category: 'followup',
    triggerReason: 'Verweis auf Weltraumrecht in einer Wettbewerbsfrage.',
    body: 'Ein Zusammenschluss renommierter Küchenchefs beklagt vor Gericht, dass deine Beutel dank Weltraum-Klauseln an Vorschriften vorbeiziehen, die jedes irdische Bistro einhalten muss.',
    options: [
      {
        id: 'opt_an_invite',
        label: 'Prominente Köche zu Testverkostung einladen',
        desc: 'Umwirb die Zunft mit Stil und großzügigen Honoraren.',
        costEur: 700,
        effects: {
          eurDelta: -700,
          infDelta: 8,
          authoritiesDelta: -4,
          pressureDeltas: { konkurrenzDruck: -18 },
          newsText: 'Zwei der lautesten Kritiker loben am Abend öffentlich die „überraschend klare Tiefe“.',
        },
      },
      {
        id: 'opt_an_dismiss',
        label: 'Klage als Bodenhaftungs-Neid abtun',
        desc: 'Kostet nichts, heizt aber die Branchen-Debatte noch weiter an.',
        effects: {
          infDelta: 3,
          authoritiesDelta: 4,
          pressureDeltas: { konkurrenzDruck: 12 },
          newsText: 'Die Gourmet-Presse startet ein Sonderheft unter dem Titel „Zurück auf den Teller“.',
        },
      },
    ],
  },

  evt_schwarzmarkt_trueffel: {
    id: 'evt_schwarzmarkt_trueffel',
    title: 'Schmuggelbande kopiert dein Spezialgewürz',
    category: 'followup',
    triggerReason: 'Biologisches Rezeptwissen hat seinen Weg in Schattenmärkte gefunden.',
    body: 'An mehreren Bahnhöfen tauchen kleine Papiertütchen mit deinem angeblichen „Geheim-Aroma“ auf. Der Inhalt riecht erstaunlich echt – die Marge landet bloß in falschen Taschen.',
    options: [
      {
        id: 'opt_st_buyout',
        label: 'Die Nachahmer diskret aufkaufen',
        desc: 'Integriere die findigen Vertriebsleute kurzerhand in deine eigene Nachtlogistik.',
        costEur: 620,
        effects: {
          eurDelta: -620,
          infDelta: 6,
          pressureDeltas: { konkurrenzDruck: -16 },
          newsText: 'Die geheimnisvollen Tütchen verschwinden über Nacht – deine regulären Kassen klingeln lauter.',
        },
      },
      {
        id: 'opt_st_police',
        label: 'Anzeige erstatten und Behörden einschalten',
        desc: 'Stoppt die Kopien, rückt aber auch deine eigene Rezeptur in den Fokus.',
        effects: {
          authoritiesDelta: 5,
          pressureDeltas: { fahndungsDruck: 12, konkurrenzDruck: -10 },
          newsText: 'Ermittler beschlagnahmen drei Kisten Gewürzmischung – und fragen nach dem Original.',
        },
      },
    ],
  },

  evt_parlaments_anfrage: {
    id: 'evt_parlaments_anfrage',
    title: 'Kleine Anfrage im Haushaltsausschuss',
    category: 'followup',
    triggerReason: 'Wiederholter Einsatz militärischer Geheimhaltungs-Klauseln.',
    body: 'Drei neugierige Abgeordnete stellen siebzehn nummerierte Fragen zu den Kosten und Sonderrechten deiner Verpflegungs-Verträge. Die Antwortfrist endet bereits nächste Woche.',
    options: [
      {
        id: 'opt_pa_answer',
        label: 'Freundliche, umfangreiche Antwort schicken',
        desc: 'Liefere vierhundert Seiten Tabellen – höflich, präzise und wunderbar einschläfernd.',
        costEur: 450,
        effects: {
          eurDelta: -450,
          authoritiesDelta: -5,
          pressureDeltas: { fahndungsDruck: -14 },
          newsText: 'Nach Seite 112 hat kein Ausschussmitglied mehr Energie für weitere Nachfragen.',
        },
      },
      {
        id: 'opt_pa_defer',
        label: 'Fristverlängerung beantragen',
        desc: 'Schont den Etat, lässt die Fragezeichen im Plenum aber größer werden.',
        effects: {
          authoritiesDelta: 4,
          pressureDeltas: { fahndungsDruck: 10 },
          newsText: 'Der Ausschuss setzt das Thema prompt noch einmal auf die Tagesordnung.',
        },
      },
    ],
  },

  evt_etiketten_debatte: {
    id: 'evt_etiketten_debatte',
    title: 'Streit um „gesegnete“ Konservierungsstoffe',
    category: 'followup',
    triggerReason: 'Verbindung von industrieller Haltbarkeit und spirituellem Siegel.',
    body: 'Ein Lebensmittelamt möchte wissen, ob ein priesterlicher Segen auf einer Konservendose das Mindesthaltbarkeitsdatum tatsächlich rechtlich verlängert. Die Antwort des Juristen lautet: „Das wäre mal etwas Neues.“',
    options: [
      {
        id: 'opt_ed_split',
        label: 'Siegel und Nährwerttabelle sauber trennen',
        desc: 'Befriedigt das Amt und hält den Absatz ruhig.',
        costEur: 400,
        effects: {
          eurDelta: -400,
          authoritiesDelta: -4,
          pressureDeltas: { hygieneDruck: -14 },
          newsText: 'Das neue Etikett trennt ab sofort irdische Haltbarkeit und himmlischen Beistand.',
        },
      },
      {
        id: 'opt_ed_campaign',
        label: 'Als Humor-Kampagne verkaufen',
        desc: 'Nutze die Aufregung für mehr Reichweite – auch wenn Ämter die Augen verdrehen.',
        effects: {
          infDelta: 6,
          authoritiesDelta: 3,
          pressureDeltas: { konkurrenzDruck: -10 },
          newsText: 'Slogans wie „Hält ewig – oder zumindest bis Dienstag“ gehen viral.',
        },
      },
    ],
  },
};

// ============================================================================
// 3. NEWS TEMPLATES (88 distinct dry-satirical German headlines)
// ============================================================================

export const NEWS_TEMPLATES: string[] = [
  'Suopdeutsche Zeitung: Kauen laut neuer Kurzstudie „zeitintensiver Relikt-Trend“.',
  'Bundesamt für Thermodynamik lobt konstante 68 °C in der Mittagspause.',
  'Erster Pendler erwischt: Suppen-Thermoskanne statt Aktenkoffer im ICE.',
  'Konjunkturbericht: Die Löffel-Branche verzeichnet das stärkste Quartal seit 1998.',
  'Umfrage: 62 % der Befragten können sich einen Sonntag ohne Einlage kaum vorstellen.',
  'Messebericht: Neue Edelstahl-Kelle reduziert Schwappverluste um 1,4 Prozentpunkte.',
  'Großbäckereien warnen vor „stiller Verdrängung des Pausenbrots“.',
  'Kantinenchef gesteht: „Unsere Gäste fragen nicht mehr nach Gabeln.“',
  'Wetterdienst empfiehlt ab 14 °C offiziell den Wechsel auf leichte Gemüse-Konzepte.',
  'Analysten heben Suppen-Aktien von „Halten“ auf „Warmhalten“ hoch.',
  'Verkehrsfunk: Umleitung wegen umgestürztem Thermos-Tanker – angenehmer Duft auf der A7.',
  'Designpreis geht an unscheinbaren Mehrwegbecher mit „Anti-Bart-Tropfkante“.',
  'Betriebsrat fordert in Tarifrunde ein zweites Nachschlag-Fenster ab 15 Uhr.',
  'Kulinarik-Glosse: Warum Petersilie als Dekoration längst unterschätzt wird.',
  'Immobilienmarkt: Eckläden mit Abluftgenehmigung legen um 18 % zu.',
  'Trendbarometer: „Büro-Fond“ löst Hafer-Latte in Kreativagenturen ab.',
  'Zahnärztekammer reagiert gelassen auf rückläufige Kau-Frequenzen in Innenstädten.',
  'Start-up verspricht KI-gestützte Salz-Dosierung auf das einzelne Korn genau.',
  'Verbraucherschutz testet zwölf Deckel – nur zwei überleben den Bordstein.',
  'Stadtbibliothek richtet erstmals eine ruhige „Schlürf-Zone“ im Erdgeschoss ein.',
  'Wochenmarkt meldet Lieferengpass bei Sellerie nach überraschendem Großauftrag.',
  'Forschungsbericht: Der Klang einer klappernden Schöpfkelle senkt Puls messbar.',
  'Börsen-Ticker: Zwiebel-Futures erreichen nach kaltem Morgen neues Monatshoch.',
  'Regionalbahn testet warmen Brühen-Wagen auf der Strecke München–Stuttgart.',
  'Handwerkskammer prüft neuen Ausbildungsberuf: „Fachkraft für Reduktion & Logistik“.',
  'Gastronomie-Studie: 7 Minuten Mittagszeit reichen für zwei volle Schüsseln.',
  'Kunden-Beschwerde abgewiesen: „Suppe war heiß“ gilt weiterhin nicht als Sachmangel.',
  'Flughafen erweitert Handgepäck-Regel nicht – Reisende löffeln am Sicherheitsband.',
  'Innenstadt-Monitor: Passanten folgen Geruchsspuren im Durchschnitt 140 Meter weit.',
  'Steuerberaterverband streitet über die Abgrenzung zwischen „Snack“ und „Satzungsgemäßem Sud“.',
  'Wissenschaftsressort: Warum der letzte Löffel immer etwas traurig stimmt.',
  'Logistik-Fachblatt kürt „staufreie Nacht-Abfüllung“ zur Innovation des Monats.',
  'Rechtskolumne: Darf ein Nachbar um 22:30 Uhr noch Zwiebeln anbraten?',
  'Tourismusverband druckt Stadtführer mit allen dampfenden Haltepunkten.',
  'Konzern-Memo geleakt: „Wachstum ist eine Frage von Viskosität und Skalierung.“',
  'Schulhof-Trend: Tauschbörse für limitierte Suppeneinlagen in der großen Pause.',
  'Banker-Umfrage: Mittagstisch ohne Krawatten-Spritzer gilt als neue Kernkompetenz.',
  'Umweltamt misst in der Fußgängerzone leicht erhöhten Liebstöckel-Wert.',
  'Automobilindustrie stellt ersten serienmäßigen Becherhalter mit Heizfunktion vor.',
  'Feuilleton: „Die stille Demokratisierung der warmen Mahlzeit“.',
  'Psychologen beobachten wachsende Bindung zwischen Gästen und ihren Stammkellen.',
  'Großhandel meldet ausverkaufte Lorbeerblätter in drei Bundesländern.',
  'Kino-Betreiber testen leises Suppen-Angebot für Spätvorstellungen.',
  'Statistisches Bundesamt führt eigene Warenkorb-Position für „Kräftige Brühe“ ein.',
  'Fitness-Szene entdeckt „Isotonische Knochenbrühe“ nach dem Beintraining.',
  'Hotelkette ersetzt Frühstücksbuffet testweise durch sechs Kessel in Reihe.',
  'Bauamt genehmigt weltweit ersten beheizbaren Außen-Tresen mit Windfang.',
  'Ernährungsberatung: „Flüssig heißt nicht automatisch langweilig.“',
  'Kulturteil: Museum für Alltagsgeschichte nimmt erste Suppen-Drive-Thru-Tafel auf.',
  'Nachrichtenticker: Karotten-Ernte übertrifft Erwartungen um satte 9 %.',
  'Industriemesse zeigt vollautomatischen Löffel-Spender für Großraumbüros.',
  'Fußball-Bundesliga erwägt Halbzeit-Brühe bei Temperaturen unter 4 °C.',
  'Bürgermeisterin eröffnet neue Kesselhalle mit feierlichem Kellen-Durchschnitt.',
  'Wissenschaftler warnen scherzhaft vor globalem Mangel an frischem Schnittlauch.',
  'Retail-Report: Schüssel-Design in Schiefergrau steigert Zahlungsbereitschaft.',
  'Kommentar: „Wer heute noch über Brot diskutiert, hat die Logistik nicht verstanden.“',
  'Versicherer senken Prämien für Lieferwagen mit automatischem Deckel-Alarm.',
  'Buchmarkt: Ratgeber „Minimalistisch kauen“ klettert überraschend auf Platz 4.',
  'Energieversorger lobt gleichmäßige Grundlast durch durchlaufende Zentralküchen.',
  'Stadtrat beschließt Teststrecke für leisere Suppen-Dreiräder in der Altstadt.',
  'Verband der Topfhersteller spricht von einer „goldenen Ära der Emaille“.',
  'Leserbrief des Tages: „Endlich muss ich mich nicht mehr für meinen Thermobecher schämen.“',
  'Modebranche reagiert: Schürzen mit unsichtbarer Taschen-Kühlung auf der Fashion Week.',
  'Medienanalyse: Das Wort „Brühe“ taucht doppelt so oft in Podcasts auf wie im Vorjahr.',
  'Arbeitsmarkt: Küchen-Logistiker gehören erstmals zu den zehn gefragtesten Berufen.',
  'Verkehrssicherheit: Neue Studien warnen vor ungesichertem Löffeln bei Grünphase.',
  'Marktforscher: „Wiederholungskäufe folgen einem erstaunlich ruhigen Rhythmus.“',
  'Biergarten-Wirte testen ab Herbst erstmals den „Suppen-Maßkrug“.',
  'Universitäten melden wachsende Studierendenzahl im Modul Lebensmittel-Transport.',
  'Kolumne aus Brüssel: Diskussion um europäische Norm-Schüssel-Tiefe vertagt.',
  'Lokalsport: Amateurverein erhält neuen Trikotsatz mit Dampf-Logo auf der Brust.',
  'Wirtschaftswoche: „Vom Hinterhof-Kessel zur strategischen Versorgungsstruktur.“',
  'Nachtschicht-Report: Wo um drei Uhr morgens die beste Zwiebel geschnitten wird.',
  'Software-Blog: Neues ERP-System erkennt Engpässe bei Maggikraut 48 Stunden vorher.',
  'Tiefkühl-Allianz tagt hinter verschlossenen Türen – kein Kommentar zu heißen Alternativen.',
  'Ausschreibungs-Ticker: Drei Rathäuser bestellen gleichzeitig größere Warmhalteplatten.',
  'Leserumfrage: Croutons bleiben knapp vor Backerbsen das beliebteste Detail.',
  'Kundenservice meldet 400 % mehr Anfragen nach Rezepten für zu Hause – alle höflich abgelehnt.',
  'Finanzteil: „Stabile Margen durch planbare Haltbarkeit bleiben der wahre Burggraben.“',
  'Naturwissenschaft: Erster Feldtest zeigt perfekte Stabilität selbst auf Kopfsteinpflaster.',
  'Architektur-Kritik: Neue Flagship-Bistros erinnern entfernt an elegante Kraftwerke.',
  'Verpackungsindustrie arbeitet fieberhaft am flüsterleisen Abziehdeckel.',
  'Kirchen- und Vereinsleben: Gemeindefeste setzen zunehmend auf mobile Feldküchen.',
  'Handelskammer: Export von Brühen-Konzentraten überholt erstmals klassische Teigwaren.',
  'Zukunftsforum: „In zehn Jahren fragen wir uns, warum wir Essen jemals gefaltet haben.“',
  'Chronik: Vor genau einem Jahr begann alles mit einem einfachen Topf und einer großen Kladde.',
  'Kurznotiz: Der Duft von gebräunter Butter gilt offiziell als „unverhältnismäßiger Wettbewerbsvorteil“.',
  'Suopdeutsche Zeitung am Sonntag: „Flüssige Effizienz – ein Portrait der neuen Kessel-Generation.“',
];

// ============================================================================
// 4. INITIAL PRESSURES
// ============================================================================

export function createInitialPressures(): Record<PressureId, PressureState> {
  const result = {} as Record<PressureId, PressureState>;
  for (const def of PRESSURES) {
    result[def.id] = {
      id: def.id,
      value: 0,
      dailyDelta: 0,
      causes: [],
      warnedAt65: false,
      triggeredCount: 0,
      cooldownDays: 0,
    };
  }
  return result;
}

// ============================================================================
// 5. EVALUATE PRESSURES AND EVENTS
// ============================================================================

export interface EvaluatePressuresResult {
  pressures: Record<PressureId, PressureState>;
  authoritiesDelta: number;
  triggeredEvents: GameEvent[];
  newNews: NewsItem[];
  newStoryItems: StoryModalItem[];
  pressureSignalStage: Record<string, 0 | 1 | 2 | 3>;
  updatedQueue: CausalQueueItem[];
  unlockedGates: string[];
}

const DIEGETIC_PRESSURE_SIGNALS: Partial<
  Record<
    PressureId,
    {
      stage35News?: string;
      stage65Title?: string;
      stage65Subtitle?: string;
      stage65Body?: string;
      stage65Accent?: string;
      stage85News?: string;
      stage85Title?: string;
      stage85Body?: string;
      domainHintNews?: string;
    }
  >
> = {
  hygieneDruck: {
    stage35News:
      'Suopdeutsche Zeitung: Stammgäste wundern sich über leicht wechselhaften Geruch im Hinterhof einiger Filialen.',
    stage65Title: 'Vorankündigung einer routinemäßigen Geruchsprobe',
    stage65Subtitle: 'Oberamtsrat Dr. Bernd Bedenklich · Lebensmittelaufsicht',
    stage65Body:
      '„Einige Ihrer Filialen weisen eine olfaktorische Eigenständigkeit auf, die im Lebensmittelgesetzbuch so nicht vorgesehen ist. Ich habe mir den kommenden Dienstag mit Klemmbrett und weißem Kittel vorgemerkt.“',
    stage65Accent: '#f59e0b',
    stage85News:
      'Eilmeldung aus der Nachbarschaft: Zwei weiße Dienstwagen mit Gesundheitsamts-Logo kreisen bereits um die Zentralküche.',
    stage85Title: 'Drei Dienstwagen lassen den Motor laufen',
    stage85Body:
      'Die Prüfer von Dr. Bedenklich stehen bereits vor dem Lieferanteneingang und vergleichen ihre Thermometerskalen. Eine rasche Kühlketten- oder Qualitätsverbesserung wäre jetzt äußerst ratsam.',
  },
  fahndungsDruck: {
    stage35News:
      'Suopdeutsche Zeitung: Anwohner wundern sich über verdächtig viele weiße Lieferwagen ohne Kennzeichen hinter dem Eck-Bistro.',
    stage65Title: 'Ein diskreter Hinweis aus dem Hinterzimmer',
    stage65Subtitle: 'Don Alfredo · Vertrauliche Notiz',
    stage65Body:
      '„Die Buchhalter in den grauen Anzügen zählen deine Kassenbons zweimal, Freundchen. Vielleicht wird es Zeit für etwas ruhigere Zahlen – oder ein paar sehr saubere Waschmaschinen.“',
    stage65Accent: '#ef4444',
    stage85News:
      'Gerüchteküche: Im Rathaus wird plötzlich auffällig oft nach den Nacht-Lieferscheinen deines Unternehmens gefragt.',
    stage85Title: 'Die grauen Anzüge parken gegenüber',
    stage85Body:
      'Drei Herren mit Aktenkoffern notieren seit dem Morgen jeden Karton, der durch deine Seitentür getragen wird. Lange bleibt diese Neugier nicht mehr unbemerkt.',
  },
  konkurrenzDruck: {
    stage35News:
      'Gäste-Stimmen: Vor der benachbarten Burger-Bude hängen plötzlich auffällig viele Rabatt-Plakate mit Seitenhieben auf Löffelgerichte.',
    stage65Title: 'Krisensitzung der Festkost-Innung',
    stage65Subtitle: 'Branchen-Flurfunk · Marktbeobachtung',
    stage65Body:
      '„Der Bundesverband des knusprigen Brötchens hat das Hinterzimmer eines Steakhouse angemietet. Man munkelt von abgestimmten Gegenkampagnen und aggressiven Mittagstisch-Aktionen in deinen Kerngebieten.“',
    stage65Accent: '#f97316',
    stage85News:
      'Suopdeutsche Zeitung: Überdimensionale Plakatwände der Festkost-Allianz tauchen über Nacht an allen wichtigen Bahnhöfen auf.',
    stage85Title: 'Die Gegenoffensive steht bereit',
    stage85Body:
      'Burger- und Pizza-Ketten fahren ihre Marketing-Geschütze sichtbar in Stellung. Ein überzeugendes Marken- oder Produkt-Konzept könnte dir jetzt den Rücken freihalten.',
  },
  kostenDruck: {
    stage35News:
      'Suopdeutsche Zeitung: Immobilienmakler und Großhändler schicken dieser Tage auffällig höfliche, aber bestimmte Erinnerungsschreiben.',
    stage65Title: 'Ein trockener Brief deiner Hausbank',
    stage65Subtitle: 'Kreditabteilung · Sachliche Rückfrage',
    stage65Body:
      '„Bei der routinemäßigen Durchsicht Ihrer monatlichen Miet- und Lieferkonten ist uns ein spürbarer Schwund Ihrer Rücklagen aufgefallen. Wir empfehlen zeitnahe Kostendisziplin oder frische Umsatzquellen.“',
    stage65Accent: '#eab308',
    stage85News:
      'Branchen-Ticker: Lieferanten verlangen zunehmend Vorkasse für Gewürz- und Gemüse-Großlieferungen.',
    stage85Title: 'Rote Ziffern auf dem Schreibtisch',
    stage85Body:
      'Der Controller legt dir wortlos einen frisch gespitzten roten Stift auf die Quartalsabrechnung. Ohne spürbare Entlastung auf der Kostenseite droht bald ein unangenehmer Engpass.',
  },
  militaerInteresse: {
    domainHintNews:
      'Flurfunk: Ein unscheinbarer Geländewagen mit Behördenkennzeichen holt regelmäßig Probebecher an der Rampe ab.',
  },
  raumfahrtInteresse: {
    domainHintNews:
      'Branchen-Notiz: Ingenieure einer Luft- und Raumfahrtagentur bestellen auffällig viele Vakuum-Proben.',
  },
  unterweltAngebot: {
    domainHintNews:
      'Nachtgeflüster: Ein älterer Herr in Nadelstreifen soll sich diskret nach deinen Lieferzeiten erkundigt haben.',
  },
  guruResonanz: {
    domainHintNews:
      'Szene-Echo: Erste Barfuß-Influencer bezeichnen deinen Fond in Podcasts als „flüssige Erleuchtung“.',
  },
};

function getSynergyPressureMod(state: GameState, id: PressureId): { total: number; labels: string[] } {
  let total = 0;
  const labels: string[] = [];
  for (const synId of state.activeSynergies) {
    const syn = SYNERGY_MAP[synId];
    const mod = syn?.pressureMod?.[id];
    if (typeof mod === 'number' && mod !== 0) {
      total += mod;
      labels.push(syn.name);
    }
  }
  return { total, labels };
}

function applyMitigationAndSynergy(
  state: GameState,
  id: PressureId,
  rawPositiveDelta: number,
  causes: PressureCause[]
): number {
  let delta = rawPositiveDelta;

  if (delta > 0) {
    const riskMit = clamp(state.mods.riskMitigationByPressure[id] ?? 0, 0, 0.9);
    if (riskMit > 0) {
      const reduced = delta * riskMit;
      delta -= reduced;
      causes.push({
        label: `Risiko-Absicherung (-${Math.round(riskMit * 100)} %)`,
        deltaPerDay: -round2(reduced),
        kind: 'mitigation',
      });
    }

    const synMod = getSynergyPressureMod(state, id);
    if (synMod.total !== 0) {
      const mult = clamp(1 + synMod.total, 0.1, 2.5);
      const before = delta;
      delta = before * mult;
      const diff = delta - before;
      causes.push({
        label: `Synergie: ${synMod.labels.slice(0, 2).join(', ')}`,
        deltaPerDay: round2(diff),
        kind: diff < 0 ? 'mitigation' : 'increase',
      });
    }
  }

  return delta;
}

export function evaluatePressuresAndEvents(state: GameState): EvaluatePressuresResult {
  const diffMult = DIFFICULTY_CONFIG[state.difficulty].pressureMult;
  const nextPressures = {} as Record<PressureId, PressureState>;
  const triggeredEvents: GameEvent[] = [];
  const newNews: NewsItem[] = [];
  const newStoryItems: StoryModalItem[] = [];
  const nextSignalStage: Record<string, 0 | 1 | 2 | 3> = {
    ...(state.pressureSignalStage ?? {}),
  };
  const unlockedGates: string[] = [];

  let authoritiesDelta = 0;

  const mafiaNodeCount = countNodesWithPrefixes(state, MAFIA_PREFIXES);
  const militaerNodeCount = countNodesWithPrefixes(state, MILITAER_PREFIXES);
  const hasAnyBlockedRegion = Object.values(state.regions).some((r) => r.isBlocked);
  const highTierFacilities = countHighTierFacilities(state);

  const highResRegionsAbove30 = Object.values(state.regions).filter(
    (r) => r.marketShare > 30 && (REGION_MAP[r.id]?.fastFoodResistance ?? 0) >= 45
  ).length;

  const wealthyRegionsActive = Object.values(state.regions).filter(
    (r) => r.marketShare >= 15 && REGION_MAP[r.id]?.wealth === 'high'
  ).length;

  const costRatio = state.finance.totalCostsEur / Math.max(1, state.finance.netRevenueEur);
  const hasWellnessNode = GURU_WELLNESS_NODES.some((id) => hasNode(state, id));
  const hasSpaceTechNode = SPACE_TECH_NODES.some((id) => hasNode(state, id));

  const activeSpecialDomainCount = getActiveSpecialDomains(state.unlockedNodes).length;
  const mafiaActive = isSecretDomainActive(state, 'mafia');
  const bioActive = isSecretDomainActive(state, 'biologie');
  const guruActive = isSecretDomainActive(state, 'guru');
  const declinedSet = new Set(state.declinedSecrets ?? []);

  const totalFacilities = state.placedFacilities.length || state.finance.totalFacilities;
  const activeRegionsCount =
    state.finance.activeRegions || Object.values(state.regions).filter(hasAnyFacility).length;
  const prCenterCount = state.placedFacilities.filter(
    (f) => f.specialization === 'pr_zentrale'
  ).length;

  const dirtyEur = mafiaActive ? (state.domainSystems?.mafia?.dirtyEur ?? 0) : 0;
  const maxLocalSighting = bioActive ? (state.domainSystems?.biology?.maxLocalSighting ?? 0) : 0;
  const dropoutPressure = guruActive ? (state.domainSystems?.guru?.dropoutPressure ?? 0) : 0;
  const undersuppliedCount = state.finance.undersuppliedCount ?? 0;

  for (const id of ALL_PRESSURE_IDS) {
    const prev = state.pressures[id] ?? {
      id,
      value: 0,
      dailyDelta: 0,
      causes: [],
      warnedAt65: false,
      triggeredCount: 0,
      cooldownDays: 0,
    };
    const def = PRESSURE_MAP[id];
    const causes: PressureCause[] = [];
    let rawDelta = 0;

    switch (id) {
      case 'hygieneDruck': {
        if (state.finance.avgSpoilageRate > 0.01 && state.finance.activeRegions > 0) {
          const d = Math.min(2.8, state.finance.avgSpoilageRate * 9.5);
          rawDelta += d;
          causes.push({
            label: `Verderb-Quote (${Math.round(state.finance.avgSpoilageRate * 100)} %)`,
            deltaPerDay: round2(d),
            kind: 'increase',
          });
        }
        if (
          bioActive &&
          hasTag(state, 'ratten_kueche') &&
          !hasTag(state, 'tarnung') &&
          !hasNode(state, 'spc_bio_artenschutz')
        ) {
          rawDelta += 1.5;
          causes.push({
            label: 'Ratten-Küche ohne Tarnung/Artenschutz',
            deltaPerDay: 1.5,
            kind: 'increase',
          });
        }
        if (bioActive && maxLocalSighting > 25) {
          const d = Math.min(2.4, (maxLocalSighting - 25) * 0.036);
          rawDelta += d;
          causes.push({
            label: `Lokale Ratten-Sichtungen (${Math.round(maxLocalSighting)}/100)`,
            deltaPerDay: round2(d),
            kind: 'increase',
          });
        }
        if (state.physics.naturalness < 55) {
          const d = (55 - state.physics.naturalness) * 0.035;
          rawDelta += d;
          causes.push({
            label: `Niedrige Natürlichkeit (${Math.round(state.physics.naturalness)})`,
            deltaPerDay: round2(d),
            kind: 'increase',
          });
        }
        if (hasTag(state, 'chemie_zusatz') && !hasTag(state, 'staatsgeheimnis') && !hasTag(state, 'medien_kontrolle')) {
          rawDelta += 0.7;
          causes.push({
            label: 'Industrie-Chemie ohne Deklarationsschutz',
            deltaPerDay: 0.7,
            kind: 'increase',
          });
        }
        break;
      }

      case 'fahndungsDruck': {
        if (state.physics.addiction > 40) {
          const d = (state.physics.addiction - 40) * 0.062;
          rawDelta += d;
          causes.push({
            label: `Suchtfaktor (${Math.round(state.physics.addiction)})`,
            deltaPerDay: round2(d),
            kind: 'increase',
          });
        }
        if (mafiaActive && dirtyEur > 1200) {
          const d = Math.min(2.8, ((dirtyEur - 1200) / 1400) * 1.35);
          rawDelta += d;
          causes.push({
            label: `Ungewaschenes Schwarzgeld (${Math.round(dirtyEur)} €)`,
            deltaPerDay: round2(d),
            kind: 'increase',
          });
        }
        if (guruActive && dropoutPressure > 20) {
          const d = Math.min(2.0, (dropoutPressure - 20) * 0.03);
          rawDelta += d;
          causes.push({
            label: `Kult-Aussteigerdruck (${Math.round(dropoutPressure)} %)`,
            deltaPerDay: round2(d),
            kind: 'increase',
          });
        }
        if (mafiaActive && mafiaNodeCount > 0) {
          const d = Math.min(2.4, mafiaNodeCount * 0.28);
          rawDelta += d;
          causes.push({
            label: `Unterwelt-Strukturen (${mafiaNodeCount} Nodes)`,
            deltaPerDay: round2(d),
            kind: 'increase',
          });
        }
        if (hasNode(state, 'inf_ind_trinkwasser')) {
          rawDelta += 1.8;
          causes.push({
            label: 'Städtische Trinkwasser-Übernahme',
            deltaPerDay: 1.8,
            kind: 'increase',
          });
        }
        if (mafiaActive && hasNode(state, 'spc_mafia_geldwaesche')) {
          rawDelta += 0.95;
          causes.push({
            label: 'Auffällige Finanzkreisläufe',
            deltaPerDay: 0.95,
            kind: 'increase',
          });
        }
        if (prCenterCount > 0) {
          const d = Math.min(1.4, prCenterCount * 0.35);
          rawDelta -= d;
          causes.push({
            label: `PR- & Medien-Zentralen (${prCenterCount})`,
            deltaPerDay: -round2(d),
            kind: 'mitigation',
          });
        }
        break;
      }

      case 'konkurrenzDruck': {
        if (activeSpecialDomainCount === 0 && state.globalMarketShare > 25) {
          const d = Math.min(3.2, 0.9 + (state.globalMarketShare - 25) * 0.14);
          rawDelta += d;
          causes.push({
            label: `Pure-Gastro Kartell-Preiskrieg (${round2(state.globalMarketShare)} %)`,
            deltaPerDay: round2(d),
            kind: 'increase',
          });
        }
        if (highResRegionsAbove30 > 0) {
          const d = Math.min(2.3, highResRegionsAbove30 * 0.48);
          rawDelta += d;
          causes.push({
            label: `Festkost-Hochburgen > 30 % (${highResRegionsAbove30})`,
            deltaPerDay: round2(d),
            kind: 'increase',
          });
        }
        if (state.mods.fastFoodBreak > 15) {
          const d = Math.min(1.6, (state.mods.fastFoodBreak - 15) * 0.028);
          rawDelta += d;
          causes.push({
            label: `Aggressive Verdrängung (${Math.round(state.mods.fastFoodBreak)})`,
            deltaPerDay: round2(d),
            kind: 'increase',
          });
        }
        if (state.globalMarketShare > 40) {
          const d = (state.globalMarketShare - 40) * 0.036;
          rawDelta += d;
          causes.push({
            label: `Globale Marktdominanz (${round2(state.globalMarketShare)} %)`,
            deltaPerDay: round2(d),
            kind: 'increase',
          });
        }
        if (prCenterCount > 0) {
          const d = Math.min(1.4, prCenterCount * 0.35);
          rawDelta -= d;
          causes.push({
            label: `PR- & Medien-Zentralen (${prCenterCount})`,
            deltaPerDay: -round2(d),
            kind: 'mitigation',
          });
        }
        break;
      }

      case 'kostenDruck': {
        const cashRunwayDays =
          state.finance.totalCostsEur > 0
            ? state.eur / state.finance.totalCostsEur
            : 999;
        const marginPct =
          state.finance.profitMarginPct ??
          (state.finance.netRevenueEur > 0
            ? (state.finance.netProfitEur / state.finance.netRevenueEur) * 100
            : 0);
        const lossDays = state.consecutiveLossDays ?? 0;
        const eligibleForDistress = state.day >= 25 && totalFacilities >= 2;

        // Only real, sustained financial distress triggers pressure (never Day-16 single-stand spam!)
        if (eligibleForDistress && lossDays >= 5 && cashRunwayDays < 7) {
          const d = Math.min(2.4, (7 - cashRunwayDays) * 0.25 + 0.6);
          rawDelta += d;
          causes.push({
            label: `Anhaltender Verlust (${lossDays} Tage in Folge, ${Math.max(0, Math.round(cashRunwayDays))} T. Reserve)`,
            deltaPerDay: round2(d),
            kind: 'increase',
          });
        } else if (eligibleForDistress && state.finance.netProfitEur < 0 && costRatio > 1.05) {
          rawDelta += 0.9;
          causes.push({
            label: `Laufendes Betriebsdefizit (${Math.round(costRatio * 100)} % Kostenquote)`,
            deltaPerDay: 0.9,
            kind: 'increase',
          });
        }

        if (state.finance.netProfitEur >= 0 || marginPct >= 6 || !eligibleForDistress) {
          rawDelta -= 1.6;
          if (prev.value > 0) {
            causes.push({
              label: eligibleForDistress ? 'Stabile Liquidität (Abbau)' : 'Anlauf-Schonfrist',
              deltaPerDay: -1.6,
              kind: 'mitigation',
            });
          }
        }
        break;
      }

      case 'militaerInteresse':
      case 'raumfahrtInteresse':
      case 'unterweltAngebot':
      case 'guruResonanz': {
        // Legacy domain-gate pressure bars are retired; paths now unlock via real situational events and decisions.
        rawDelta = 0;
        break;
      }
    }

    let finalDelta = applyMitigationAndSynergy(state, id, rawDelta, causes);

    if (def.type === 'crisis') {
      if (finalDelta > 0) {
        finalDelta *= diffMult;
      } else if (rawDelta <= 0.05 && prev.value > 0 && finalDelta > -0.85) {
        finalDelta = -0.85;
        causes.push({
          label: 'Stabile Betriebslage (Abbau)',
          deltaPerDay: -0.85,
          kind: 'mitigation',
        });
      }
    }

    const cooldownDays = Math.max(0, prev.cooldownDays - 1);
    let nextValue = def.type === 'domain_gate' ? 0 : clamp(prev.value + finalDelta, 0, 100);
    let warnedAt65 = prev.warnedAt65;
    let triggeredCount = prev.triggeredCount;
    let nextCooldown = cooldownDays;

    if (def.type === 'crisis') {
      const prevStage = nextSignalStage[id] ?? 0;
      const sig = DIEGETIC_PRESSURE_SIGNALS[id];
      let nextStage: 0 | 1 | 2 | 3 = prevStage;

      // Hysteresis resets so warnings never spam
      if (prevStage >= 3 && nextValue < 70) nextStage = 2;
      if (nextStage >= 2 && nextValue < 45) nextStage = 1;
      if (nextStage >= 1 && nextValue < 22) nextStage = 0;

      if (nextValue < 45 && warnedAt65) {
        warnedAt65 = false;
      }

      if (nextValue >= 35 && nextStage < 1) {
        nextStage = 1;
        if (sig?.stage35News) {
          newNews.push(makeNews(state.day, `whisper_${id}_${triggeredCount}`, sig.stage35News, 'info'));
        }
      }

      if (nextValue >= 65 && nextStage < 2) {
        nextStage = 2;
        warnedAt65 = true;
        // Skip premature single-stand kostenDruck warning popup
        const suppressEarlyCost = id === 'kostenDruck' && (state.day < 25 || totalFacilities < 2);
        if (!suppressEarlyCost && sig?.stage65Title && sig.stage65Body) {
          newStoryItems.push({
            kind: 'milestone',
            id: `sig65_${id}_${triggeredCount}_${state.day}`,
            day: state.day,
            title: sig.stage65Title,
            subtitle: sig.stage65Subtitle,
            body: sig.stage65Body,
            accentColor: sig.stage65Accent ?? '#f59e0b',
            dismissLabel: 'Zur Kenntnis nehmen',
          });
        }
      }

      if (nextValue >= 85 && nextStage < 3) {
        nextStage = 3;
        const suppressEarlyCost = id === 'kostenDruck' && (state.day < 25 || totalFacilities < 2);
        if (!suppressEarlyCost && sig?.stage85News) {
          newNews.push(makeNews(state.day, `urgent_${id}_${triggeredCount}`, sig.stage85News, 'warning'));
        }
        if (!suppressEarlyCost && sig?.stage85Title && sig.stage85Body) {
          newStoryItems.push({
            kind: 'milestone',
            id: `sig85_${id}_${triggeredCount}_${state.day}`,
            day: state.day,
            title: sig.stage85Title,
            subtitle: 'Dringende Entwicklung',
            body: sig.stage85Body,
            accentColor: '#ef4444',
            dismissLabel: 'Verstanden',
          });
        }
      }

      nextSignalStage[id] = nextStage;

      if (nextValue > 58) {
        const pressureScale = nextValue > 75 ? 1.8 : 1.0;
        authoritiesDelta += (def.authoritiesImpact ?? 0.32) * pressureScale * diffMult;
      }

      if (nextValue >= def.triggerThreshold && cooldownDays === 0) {
        const suppressEarlyCost = id === 'kostenDruck' && (state.day < 25 || totalFacilities < 2);
        const tpl = !suppressEarlyCost ? EVENT_TEMPLATES[def.triggerEventId] : undefined;
        if (tpl) {
          triggeredEvents.push(cloneEvent(tpl));
          newNews.push(
            makeNews(
              state.day,
              `crisis_${id}_${triggeredCount}`,
              `EILMELDUNG: ${tpl.title}!`,
              'crisis'
            )
          );
          authoritiesDelta += Math.round((def.authoritiesImpact ?? 0.35) * 17 * diffMult);
          nextValue = 54;
          nextCooldown = Math.min(60, 18 + triggeredCount * 10);
          warnedAt65 = false;
          nextSignalStage[id] = 1;
          triggeredCount += 1;
        }
      }
    } else {
      // domain_gate pressure bars are retired — path discovery events trigger directly via tryMilestone below
      nextValue = 0;
      warnedAt65 = false;
    }

    nextPressures[id] = {
      id,
      value: round2(nextValue),
      dailyDelta: round2(finalDelta),
      causes,
      warnedAt65,
      triggeredCount,
      cooldownDays: nextCooldown,
    };
  }

  // Calm authorities decay only when all crisis pressures stay below 40
  const allCrisisLow = CRISIS_PRESSURE_IDS.every((pid) => (nextPressures[pid]?.value ?? 0) < 40);
  if (allCrisisLow && state.authoritiesLevel > 0) {
    authoritiesDelta -= 0.14;
  }

  // Process causal queue
  const updatedQueue: CausalQueueItem[] = [];
  for (const item of state.causalQueue) {
    if (item.preventedByTag && hasTag(state, item.preventedByTag)) {
      const protectionLabel = getHumanTagLabel(item.preventedByTag);
      newNews.push(
        makeNews(
          state.day,
          `prevented_${item.id}`,
          `Eskalation verhindert: „${item.title}“ durch ${protectionLabel} lautlos entschärft.`,
          'info',
          item.regionId
        )
      );
      continue;
    }

    const nextDays = item.daysLeft - 1;
    if (nextDays <= 0) {
      const tpl = EVENT_TEMPLATES[item.eventId];
      if (tpl) {
        triggeredEvents.push(cloneEvent(tpl, item.regionId));
        newNews.push(
          makeNews(
            state.day,
            `followup_${item.id}`,
            `Folgeereignis eingetreten: ${tpl.title}.`,
            'crisis',
            item.regionId ?? tpl.regionId
          )
        );
      }
    } else {
      updatedQueue.push({
        ...item,
        daysLeft: nextDays,
      });
    }
  }

  // Deterministic one-time milestone & regional escalation events
  const tryMilestone = (eventId: string, condition: boolean, newsCategory: NewsItem['category'] = 'milestone', regionId?: string) => {
    if (!condition) return;
    if (isEventAlreadyQueuedOrSeen(state, eventId)) return;
    if (triggeredEvents.some((e) => e.id === eventId)) return;
    const tpl = EVENT_TEMPLATES[eventId];
    if (!tpl) return;
    triggeredEvents.push(cloneEvent(tpl, regionId));
    newNews.push(
      makeNews(state.day, `evt_${eventId}`, `Ereignis: ${tpl.title}.`, newsCategory, regionId ?? tpl.regionId)
    );
  };

  tryMilestone(
    'evt_erste_million',
    state.eur >= 1_000_000 || (state.stats.cumulativeGrossRevenueEur ?? 0) >= 1_000_000,
    'milestone'
  );
  tryMilestone('evt_halbzeit_welt', state.globalMarketShare >= 50, 'milestone');
  tryMilestone('evt_pizza_revolte_it', (state.regions.reg_it?.marketShare ?? 0) >= 18, 'info', 'reg_it');
  tryMilestone('evt_burger_lobby_us', (state.regions.reg_us?.marketShare ?? 0) >= 18, 'info', 'reg_us');
  tryMilestone(
    'evt_eis_blockade_gl',
    Boolean(state.regions.reg_gl && (state.regions.reg_gl.marketShare >= 8 || hasAnyFacility(state.regions.reg_gl))),
    'warning',
    'reg_gl'
  );
  tryMilestone('evt_tropen_hitze_in', (state.regions.reg_in?.marketShare ?? 0) >= 15, 'warning', 'reg_in');
  tryMilestone('evt_ramen_duell_jp', (state.regions.reg_jp?.marketShare ?? 0) >= 15, 'info', 'reg_jp');
  tryMilestone('evt_steuer_oase_check', state.finance.activeRegions >= 6 && state.day >= 25, 'info');
  tryMilestone(
    'evt_staatsreserve_angebot',
    state.unlockedEventGates.includes('evt_militaer_anfrage') &&
      isSecretDomainActive(state, 'militaer') &&
      state.physics.shelfLifeDays >= 60,
    'domain'
  );
  tryMilestone(
    'evt_orbit_vertrag',
    state.unlockedEventGates.includes('evt_raumfahrt_interesse') &&
      state.unlockedNodes.some((id) => NODE_MAP[id]?.domain === 'raumfahrt') &&
      state.finance.rndGain >= 5,
    'domain'
  );
  tryMilestone(
    'evt_ameisen_invasion',
    hasNode(state, 'inf_bio_ameisenstrassen') &&
      isSecretDomainActive(state, 'biologie') &&
      state.finance.activeRegions >= 4,
    'info'
  );
  tryMilestone(
    'evt_wunder_heilung',
    state.physics.naturalness >= 75 &&
      state.unlockedEventGates.includes('evt_guru_resonanz') &&
      isSecretDomainActive(state, 'guru'),
    'domain'
  );
  tryMilestone(
    'evt_wurstketten_gipfel',
    state.mods.fastFoodBreak >= 30 && state.globalMarketShare >= 30,
    'milestone'
  );
  tryMilestone(
    'evt_trinkwasser_debatte',
    hasNode(state, 'inf_ind_trinkwasser'),
    'crisis'
  );

  // Situational Path-Discovery Events (direct real gameplay triggers — no dead paths, no 0-100 bars!)
  const hasCoastalFacility = (state.placedFacilities ?? []).some((fac) => {
    const reg = REGION_MAP[fac.regionId];
    return Boolean(reg && (reg.isIsland || reg.hasPort));
  });
  const unlockedPathsSet = new Set(state.unlockedPaths ?? []);
  const spicyRecipeOwned =
    hasNode(state, 'rez_kuerbis') ||
    hasNode(state, 'rez_kokos_curry') ||
    hasNode(state, 'rez_gulasch');
  const pressureNodeOwned =
    hasNode(state, 'rez_ind_verdicker') ||
    hasNode(state, 'rez_ind_konservierung') ||
    hasNode(state, 'inf_vakuum_pack');

  tryMilestone(
    'evt_kuechen_rascheln',
    !unlockedPathsSet.has('path_rats') &&
      (hasNode(state, 'inf_hinterhof_lager') ||
        hasNode(state, 'spc_nacht_kontakte') ||
        (totalFacilities >= 2 && state.day >= 18)),
    'domain'
  );
  tryMilestone(
    'evt_tipping_biologie',
    !unlockedPathsSet.has('path_swarm') &&
      (hasNode(state, 'inf_bio_kompost') ||
        (hasNode(state, 'inf_keller_lager') && totalFacilities >= 2)),
    'domain'
  );
  tryMilestone(
    'evt_unterwelt_angebot',
    !unlockedPathsSet.has('path_underworld') &&
      (hasNode(state, 'spc_nacht_kontakte') ||
        hasNode(state, 'spc_steuer_berater') ||
        (totalFacilities >= 3 && (state.pressures.kostenDruck?.value ?? 0) > 35) ||
        hasAnyBlockedRegion),
    'domain'
  );
  tryMilestone(
    'evt_espresso_unfall',
    !unlockedPathsSet.has('path_stimulants') &&
      (hasNode(state, 'rez_ind_roestaroma') ||
        (hasNode(state, 'rez_zwiebeln') && hasNode(state, 'spc_nacht_kontakte')) ||
        state.physics.addiction >= 18),
    'domain'
  );
  tryMilestone(
    'evt_virale_welle',
    !unlockedPathsSet.has('path_showbiz') &&
      !unlockedPathsSet.has('path_wellness_cult') &&
      (hasNode(state, 'spc_social_media') || hasNode(state, 'spc_foodblogger')) &&
      totalFacilities >= 2 &&
      state.day >= 14,
    'domain'
  );
  tryMilestone(
    'evt_guru_resonanz',
    !unlockedPathsSet.has('path_wellness_cult') &&
      (hasNode(state, 'spc_lifestyle_mag') || hasNode(state, 'inf_tee_bar')) &&
      state.physics.naturalness >= 75 &&
      totalFacilities >= 3,
    'domain'
  );
  tryMilestone(
    'evt_militaer_anfrage',
    !unlockedPathsSet.has('path_military') &&
      totalFacilities >= 3 &&
      ((state.physics.shelfLifeDays >= 20 && state.physics.nutrition >= 45) ||
        hasNode(state, 'spc_kantine_deal')),
    'domain'
  );
  tryMilestone(
    'evt_tipping_pyro',
    !unlockedPathsSet.has('path_pyro') &&
      spicyRecipeOwned &&
      totalFacilities >= 3,
    'domain'
  );
  tryMilestone(
    'evt_tipping_explosiv',
    !unlockedPathsSet.has('path_mining_boom') &&
      pressureNodeOwned &&
      totalFacilities >= 4,
    'domain'
  );
  tryMilestone(
    'evt_raumfahrt_interesse',
    !unlockedPathsSet.has('path_space') &&
      totalFacilities >= 5 &&
      ((state.physics.stability >= 35 && state.physics.shelfLifeDays >= 35) ||
        (hasNode(state, 'inf_vakuum_pack') && state.rnd >= 140)),
    'domain'
  );
  tryMilestone(
    'evt_kuesten_sturm',
    !unlockedPathsSet.has('path_deepsea') &&
      hasCoastalFacility &&
      (activeRegionsCount >= 2 || hasNode(state, 'inf_ind_kuehlhafen') || hasNode(state, 'inf_ind_frachtschiff')),
    'domain'
  );
  tryMilestone(
    'evt_vc_investor',
    !unlockedPathsSet.has('path_techbro') &&
      ((hasNode(state, 'spc_kunden_app') && hasNode(state, 'spc_tech_messe')) ||
        (hasNode(state, 'spc_kunden_app') && state.rnd >= 120)),
    'domain'
  );

  return {
    pressures: nextPressures,
    authoritiesDelta: round2(authoritiesDelta),
    triggeredEvents,
    newNews,
    newStoryItems,
    pressureSignalStage: nextSignalStage,
    updatedQueue,
    unlockedGates,
  };
}

// ============================================================================
// 6. APPLY EVENT OPTION
// ============================================================================

export function getScaledEventOptionCost(
  baseCostEur: number | undefined,
  state: GameState
): number {
  if (!baseCostEur || baseCostEur <= 0) return 0;
  const cap = Math.max(baseCostEur, 60000);
  return Math.min(
    cap,
    Math.max(baseCostEur, Math.round(Math.max(0, state.finance.netRevenueEur) * 0.14))
  );
}

export function applyEventOption(state: GameState, event: GameEvent, optionId: string): GameState {
  const option: EventOption | undefined = event.options.find((o) => o.id === optionId);
  if (!option) return state;

  const eff = option.effects;

  const isGear = Boolean(option.isGearCounter);
  let eurDelta = 0;
  if (isGear) {
    eurDelta = eff.eurDelta !== undefined ? Math.max(0, eff.eurDelta) : 0;
  } else if (eff.eurDelta !== undefined) {
    eurDelta =
      eff.eurDelta < 0
        ? -getScaledEventOptionCost(-eff.eurDelta, state)
        : eff.eurDelta;
  } else if (option.costEur && option.costEur > 0) {
    eurDelta = -getScaledEventOptionCost(option.costEur, state);
  }
  const dirtyEurDelta = eff.dirtyEurDelta ?? 0;
  const rndDelta = eff.rndDelta !== undefined ? eff.rndDelta : -(option.costRnd ?? 0);
  const infDelta = eff.infDelta !== undefined ? eff.infDelta : -(option.costInf ?? 0);

  const nextEur = Math.max(0, round2(state.eur + eurDelta));
  const nextDirtyEur = Math.max(0, round2((state.domainSystems?.mafia?.dirtyEur ?? 0) + dirtyEurDelta));
  const nextRnd = Math.max(0, round2(state.rnd + rndDelta));
  const nextInf = Math.max(0, round2(state.inf + infDelta));
  const nextAuthorities = clamp(round2(state.authoritiesLevel + (eff.authoritiesDelta ?? 0)), 0, 100);

  const nextDomainSystems =
    dirtyEurDelta !== 0 && state.domainSystems
      ? {
          ...state.domainSystems,
          mafia: {
            ...state.domainSystems.mafia,
            dirtyEur: nextDirtyEur,
            peakDirtyEur: Math.max(state.domainSystems.mafia.peakDirtyEur, nextDirtyEur),
          },
        }
      : state.domainSystems;

  const nextPressures: Record<PressureId, PressureState> = { ...state.pressures };
  if (eff.pressureDeltas) {
    for (const [k, delta] of Object.entries(eff.pressureDeltas)) {
      const pid = k as PressureId;
      if (typeof delta !== 'number' || !nextPressures[pid]) continue;
      nextPressures[pid] = {
        ...nextPressures[pid],
        value: clamp(round2(nextPressures[pid].value + delta), 0, 100),
      };
    }
  }

  let nextRegions = state.regions;
  if (eff.clearBlockades) {
    nextRegions = { ...state.regions };
    for (const [rid, reg] of Object.entries(nextRegions)) {
      if (reg.isBlocked || reg.blockadeDaysLeft > 0) {
        nextRegions[rid] = {
          ...reg,
          isBlocked: false,
          blockadeDaysLeft: 0,
        };
      }
    }
  }
  if (eff.blockRegionId && nextRegions[eff.blockRegionId]) {
    if (nextRegions === state.regions) {
      nextRegions = { ...state.regions };
    }
    const target = nextRegions[eff.blockRegionId];
    const days = Math.max(1, eff.blockDays ?? 7);
    nextRegions[eff.blockRegionId] = {
      ...target,
      isBlocked: true,
      blockadeDaysLeft: Math.max(target.blockadeDaysLeft, days),
    };
  }

  const nextUnlockedGates =
    eff.unlockEventGate && !state.unlockedEventGates.includes(eff.unlockEventGate)
      ? [...state.unlockedEventGates, eff.unlockEventGate]
      : state.unlockedEventGates;

  const nextQueue = [...state.causalQueue];
  if (eff.queueFollowUp) {
    const q = eff.queueFollowUp;
    if (!nextQueue.some((item) => item.eventId === q.eventId)) {
      nextQueue.push({
        id: `cq_d${state.day}_${q.eventId}_${nextQueue.length}`,
        eventId: q.eventId,
        title: q.title,
        daysLeft: Math.max(1, q.delayDays),
        sourceLabel: q.sourceLabel,
        preventedByTag: q.preventedByTag,
        regionId: event.regionId,
      });
    }
  }

  const nextNews = [...state.news];
  if (eff.newsText) {
    nextNews.unshift(
      makeNews(
        state.day,
        `res_${event.id}_${option.id}`,
        eff.newsText,
        event.category === 'domain_gate'
          ? 'domain'
          : event.category === 'milestone'
          ? 'milestone'
          : event.category === 'crisis'
          ? 'warning'
          : 'info',
        event.regionId
      )
    );
  }

  const nextHistory = [
    ...state.eventHistory,
    {
      day: state.day,
      eventId: event.id,
      optionId: option.id,
      title: event.title,
    },
  ];

  const isOneTime = event.category === 'domain_gate' || event.category === 'milestone';
  const nextResolvedOneTime =
    isOneTime && !state.resolvedOneTimeEvents.includes(event.id)
      ? [...state.resolvedOneTimeEvents, event.id]
      : state.resolvedOneTimeEvents;

  const GATE_DOMAIN_MAP: Record<string, DomainId> = {
    evt_militaer_anfrage: 'militaer',
    evt_raumfahrt_interesse: 'raumfahrt',
    evt_unterwelt_angebot: 'mafia',
    evt_guru_resonanz: 'guru',
    evt_tipping_pyro: 'pyro',
    evt_tipping_explosiv: 'explosiv',
    evt_tipping_biologie: 'biologie',
  };
  const gateDomain = GATE_DOMAIN_MAP[event.id];
  const prevDiscovered = state.discoveredSecrets ?? [];
  const prevDeclined = state.declinedSecrets ?? [];
  let nextDiscoveredSecrets = prevDiscovered;
  let nextDeclinedSecrets = prevDeclined;
  let secretOutcome: 'accepted' | 'declined' | null = null;

  if (gateDomain) {
    if (eff.unlockEventGate) {
      if (!prevDiscovered.includes(gateDomain)) {
        nextDiscoveredSecrets = [...prevDiscovered, gateDomain];
      }
      secretOutcome = 'accepted';
    } else if (option.id.includes('decline')) {
      if (!prevDeclined.includes(gateDomain)) {
        nextDeclinedSecrets = [...prevDeclined, gateDomain];
      }
      secretOutcome = 'declined';
    }
  }

  const mitigated = Boolean(option.isGearCounter) || (eff.authoritiesDelta ?? 0) < 0;
  const authEvtDelta = eff.authoritiesDelta ?? 0;
  const nextAuthEvents = [
    ...(state.telemetry?.authoritiesEventsLast10Days ?? []).filter((e) => state.day - e.day <= 10),
    ...(authEvtDelta !== 0 ? [{ day: state.day, delta: authEvtDelta }] : []),
  ];
  const nextTelemetry = state.telemetry
    ? {
        ...state.telemetry,
        diagnostics: {
          ...state.telemetry.diagnostics,
          gearCountersUsed:
            state.telemetry.diagnostics.gearCountersUsed + (option.isGearCounter ? 1 : 0),
          standardResponsesUsed:
            state.telemetry.diagnostics.standardResponsesUsed + (option.isGearCounter ? 0 : 1),
        },
        actions: [
          ...state.telemetry.actions,
          {
            day: state.day,
            kind: 'EVENT' as const,
            summary: `${event.title} → ${option.label}${option.isGearCounter ? ' (Gear-Konter)' : ''}`,
          },
        ].slice(-250),
        eventLedger: [
          ...(state.telemetry.eventLedger ?? []),
          {
            day: state.day,
            eventId: event.id,
            triggerCause: event.triggerReason,
            optionsOffered: event.options.map((o) => o.id),
            chosenOption: option.id,
            wasGearCounter: Boolean(option.isGearCounter),
            authoritiesDelta: authEvtDelta,
            cashDelta: eurDelta,
          },
        ],
        secretDiscoveries:
          gateDomain && secretOutcome
            ? [
                ...(state.telemetry.secretDiscoveries ?? []),
                {
                  day: state.day,
                  domain: gateDomain,
                  eventId: event.id,
                  triggerCondition: event.triggerReason,
                  outcome: secretOutcome,
                },
              ]
            : state.telemetry.secretDiscoveries ?? [],
        authoritiesEventsLast10Days: nextAuthEvents,
      }
    : state.telemetry;

  let resolvedBranch: DomainId | undefined = option.branchDomain;
  if (!resolvedBranch && option.requiredTag) {
    switch (option.requiredTag) {
      case 'staatsgeheimnis':
      case 'militaer_freigabe':
        resolvedBranch = 'militaer';
        break;
      case 'tarnung':
      case 'grenz_umgehung':
        resolvedBranch = 'mafia';
        break;
      case 'religionsschutz':
      case 'kult_hingabe':
        resolvedBranch = 'guru';
        break;
      case 'orbital_immunitaet':
      case 'orbital_logistik':
        resolvedBranch = 'raumfahrt';
        break;
      case 'ratten_kueche':
      case 'bio_alchemie':
      case 'schwarm_logistik':
        resolvedBranch = 'biologie';
        break;
      case 'medien_kontrolle':
      case 'festkost_sabotage':
        resolvedBranch = 'industrie';
        break;
    }
  }

  const nextBranchDecisionCounts = resolvedBranch
    ? {
        ...(state.branchDecisionCounts ?? {}),
        [resolvedBranch]: ((state.branchDecisionCounts ?? {})[resolvedBranch] ?? 0) + 1,
      }
    : state.branchDecisionCounts;

  const nextStoryFlags =
    eff.setStoryFlags && eff.setStoryFlags.length > 0
      ? Array.from(new Set([...(state.storyFlags ?? []), ...eff.setStoryFlags]))
      : state.storyFlags ?? [];

  const memoryEntry = {
    day: state.day,
    eventId: event.id,
    optionId: option.id,
    ...(eff.setStoryFlags?.[0] ? { flag: eff.setStoryFlags[0] } : {}),
    ...(event.regionId ? { regionId: event.regionId } : {}),
    summary: eff.memorySummary ?? `${event.title}: ${option.label}`,
  };
  const nextStoryMemory = [...(state.storyMemory ?? []), memoryEntry].slice(-40);
  const nextEventEscalation = {
    ...(state.eventEscalation ?? {}),
    [event.id]: ((state.eventEscalation ?? {})[event.id] ?? 0) + 1,
  };

  return {
    ...state,
    eur: nextEur,
    rnd: nextRnd,
    inf: nextInf,
    authoritiesLevel: nextAuthorities,
    domainSystems: nextDomainSystems,
    pressures: nextPressures,
    regions: nextRegions,
    unlockedEventGates: nextUnlockedGates,
    discoveredSecrets: nextDiscoveredSecrets,
    declinedSecrets: nextDeclinedSecrets,
    causalQueue: nextQueue,
    news: nextNews.slice(0, 80),
    eventHistory: nextHistory,
    resolvedOneTimeEvents: nextResolvedOneTime,
    branchDecisionCounts: nextBranchDecisionCounts,
    storyFlags: nextStoryFlags,
    storyMemory: nextStoryMemory,
    eventEscalation: nextEventEscalation,
    lastDynamicEventDay: state.day,
    telemetry: nextTelemetry,
    activeEvent: null,
    stats: {
      ...state.stats,
      eventsResolved: state.stats.eventsResolved + 1,
      crisesMitigated: state.stats.crisesMitigated + (mitigated ? 1 : 0),
    },
  };
}

// ============================================================================
// 7. EVALUATE ACHIEVEMENTS (All 30 deterministically checked)
// ============================================================================

export function evaluateAchievements(state: GameState): {
  newlyUnlocked: AchievementDef[];
  news: NewsItem[];
} {
  const activeRegionCount = Object.values(state.regions).filter(
    (r) => hasAnyFacility(r) || r.marketShare > 0
  ).length;

  const hasIsland20 = REGIONS.some(
    (r) => r.isIsland && (state.regions[r.id]?.marketShare ?? 0) >= 20
  );

  const activeTagCount = Object.values(state.mods.activeTags).filter((v) => v > 0).length;

  const checks: Record<string, boolean> = {
    // expansion
    ach_exp_first_branch: activeRegionCount >= 2,
    ach_exp_continent: activeRegionCount >= 8,
    ach_exp_island: hasIsland20,
    ach_exp_half_world: state.globalMarketShare >= 50,
    ach_exp_global_total: state.globalMarketShare >= 95 || state.phase === 'victory',

    // physics
    ach_phy_immortal: state.physics.shelfLifeDays >= 365,
    ach_phy_dual_temp: state.physics.temp === 'dual',
    ach_phy_gel_master: state.physics.stability >= 85,
    ach_phy_pure_bio: state.physics.naturalness >= 90 && state.globalMarketShare >= 15,
    ach_phy_addict: state.physics.addiction >= 70,

    // domain
    ach_dom_militaer:
      state.unlockedEventGates.includes('evt_militaer_anfrage') &&
      getDomainNodeCount(state, 'militaer') >= 3,
    ach_dom_raumfahrt:
      state.unlockedEventGates.includes('evt_raumfahrt_interesse') &&
      getDomainNodeCount(state, 'raumfahrt') >= 3,
    ach_dom_mafia:
      state.unlockedEventGates.includes('evt_unterwelt_angebot') &&
      getDomainNodeCount(state, 'mafia') >= 3,
    ach_dom_guru:
      state.unlockedEventGates.includes('evt_guru_resonanz') &&
      getDomainNodeCount(state, 'guru') >= 3,
    ach_dom_biologie: getDomainNodeCount(state, 'biologie') >= 6,

    // synergy
    ach_syn_first: state.activeSynergies.length >= 1,
    ach_syn_trio: state.activeSynergies.length >= 3,
    ach_syn_seven: state.activeSynergies.length >= 7,
    ach_syn_fifteen: state.activeSynergies.length >= 15,
    ach_syn_all_tags: activeTagCount >= 12,

    // crisis
    ach_cri_first_resolve: state.stats.eventsResolved >= 1,
    ach_cri_gear_counter: state.stats.crisesMitigated >= 3,
    ach_cri_survivor: state.stats.eventsResolved >= 8 && state.authoritiesLevel < 85,
    ach_cri_high_wire:
      state.authoritiesLevel >= 75 && (state.phase === 'playing' || state.phase === 'victory'),
    ach_cri_clean_sheet: state.day >= 60 && state.authoritiesLevel <= 15,

    // economy
    ach_eco_profit_1k: state.stats.peakDailyProfit >= 1000,
    ach_eco_profit_5k: state.stats.peakDailyProfit >= 5000,
    ach_eco_cash_25k: state.eur >= 25000,
    ach_eco_builders: state.stats.totalFacilitiesBuilt >= 20,
    ach_eco_low_spoilage: state.finance.activeRegions >= 5 && state.finance.avgSpoilageRate <= 0.015,
  };

  const newlyUnlocked: AchievementDef[] = [];
  const news: NewsItem[] = [];

  for (const ach of ACHIEVEMENTS) {
    if (state.unlockedAchievements.includes(ach.id)) continue;
    if (checks[ach.id]) {
      newlyUnlocked.push(ach);
      news.push(
        makeNews(
          state.day,
          `ach_${ach.id}`,
          `Erfolg freigeschaltet: „${ach.title}“ – ${ach.desc}`,
          'milestone'
        )
      );
    }
  }

  return { newlyUnlocked, news };
}

// ============================================================================
// 8. CONTEXT NEWS FOR TICK (100% deterministic, paced nicely)
// ============================================================================

const SHARE_MILESTONES = [5, 10, 20, 35, 50, 65, 80, 90];

export function getContextNewsForTick(state: GameState, prevShare: number): NewsItem[] {
  const items: NewsItem[] = [];

  // Share milestone headlines
  for (const m of SHARE_MILESTONES) {
    if (prevShare < m && state.globalMarketShare >= m) {
      const topRegion = getHighestShareRegionId(state);
      items.push(
        makeNews(
          state.day,
          `share_m_${m}`,
          `Suopdeutsche Zeitung: ${state.companyName} überschreitet ${m} % Weltmarktanteil – Festkost-Branche sucht nach Antworten.`,
          'milestone',
          topRegion
        )
      );
      break;
    }
  }

  // Domain-flavored periodic news every 10 days (offset cleanly so it doesn't spam)
  if (state.day > 0 && state.day % 10 === 3) {
    const blockedId = getBlockedRegionId(state);
    if (blockedId && REGION_MAP[blockedId]) {
      items.push(
        makeNews(
          state.day,
          `ctx_blk_${blockedId}`,
          `Lagebericht ${REGION_MAP[blockedId].name}: Lokale Übergänge weiterhin unter behördlicher Aufsicht.`,
          'warning',
          blockedId
        )
      );
    } else if (state.unlockedEventGates.includes('evt_raumfahrt_interesse') && state.day % 20 === 3) {
      items.push(
        makeNews(
          state.day,
          'ctx_space',
          'Raumfahrt-Ressort: Erste Testchargen bestehen Vibrationsprüfung mit Auszeichnung.',
          'domain'
        )
      );
    } else if (state.unlockedEventGates.includes('evt_guru_resonanz') && state.day % 20 === 13) {
      items.push(
        makeNews(
          state.day,
          'ctx_guru',
          'Kulturseite: Morgendliche Brühen-Kreise verzeichnen weiter starken Zulauf in Innenstädten.',
          'domain'
        )
      );
    } else if (state.unlockedEventGates.includes('evt_unterwelt_angebot') && state.day % 30 === 3) {
      items.push(
        makeNews(
          state.day,
          'ctx_mafia',
          'Polizeibericht: Unauffällige Nachttransporte verlassen pünktlich und völlig störungsfrei das Hafenbecken.',
          'info'
        )
      );
    } else if (state.unlockedEventGates.includes('evt_militaer_anfrage') && state.day % 30 === 13) {
      items.push(
        makeNews(
          state.day,
          'ctx_mil',
          'Wehrtechnik-Notiz: Feldküchen loben die verkürzte Zubereitungszeit bei Manövern im Regen.',
          'domain'
        )
      );
    } else {
      const idx = Math.floor(state.day / 10 + state.unlockedNodes.length * 3 + state.activeSynergies.length * 7) % NEWS_TEMPLATES.length;
      items.push(makeNews(state.day, `tpl_${idx}`, NEWS_TEMPLATES[idx], 'info'));
    }
  }

  return items;
}
