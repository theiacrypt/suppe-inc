import { FACILITY_TIER_LABELS, NODE_MAP, REGION_MAP, SYNERGY_MAP } from '../data';
import { getDisplaySoupName } from './comboLabEngine';
import { getActiveSpecialDomains } from './domainSystems';
import { getSeasonInfo } from './worldGrid';
import {
  DOMAIN_META,
  type DomainId,
  type EventOption,
  type GameEvent,
  type GameState,
  type NewsItem,
  type PressureId,
  type StoryModalItem,
  type SynergyDef,
} from '../types/game';

export interface CrossBranchRippleDef {
  triggerDomain: DomainId;
  eventId: string;
  title: string;
  delayDays: number;
  sourceLabel: string;
  preventedByTag?: string;
}

function toFollowUp(ripple: CrossBranchRippleDef) {
  return {
    eventId: ripple.eventId,
    title: ripple.title,
    delayDays: ripple.delayDays,
    sourceLabel: ripple.sourceLabel,
    ...(ripple.preventedByTag ? { preventedByTag: ripple.preventedByTag } : {}),
  };
}

export const CROSS_BRANCH_RIPPLES: Record<string, CrossBranchRippleDef> = {
  ripple_bio_to_mil: {
    triggerDomain: 'militaer',
    eventId: 'evt_veteranen_ausschuss',
    title: 'Veteranen-Ausschuss fordert Einblick in geheime Feldküchen',
    delayDays: 10,
    sourceLabel: 'Nager-Vorfall unter militärischem Verschluss',
    preventedByTag: 'staatsgeheimnis',
  },
  ripple_mafia_to_guru: {
    triggerDomain: 'guru',
    eventId: 'evt_rekordspenden_pruefung',
    title: 'Finanzamt prüft auffällige Rekordspenden',
    delayDays: 11,
    sourceLabel: 'Diskrete Zuwendung über den Tempelkreis',
    preventedByTag: 'religionsschutz',
  },
  ripple_raum_to_un: {
    triggerDomain: 'raumfahrt',
    eventId: 'evt_un_orbit_debatte',
    title: 'UN-Ausschuss debattiert Suppen-Hoheit im Orbit',
    delayDays: 12,
    sourceLabel: 'Berufung auf exterritoriales Recht',
    preventedByTag: 'orbital_immunitaet',
  },
  ripple_ind_to_bericht: {
    triggerDomain: 'industrie',
    eventId: 'evt_ernaehrungsbericht',
    title: 'Unabhängiger Ernährungsbericht sorgt für Wirbel',
    delayDays: 9,
    sourceLabel: 'Einflussnahme auf den Branchenverband',
    preventedByTag: 'medien_kontrolle',
  },
  ripple_guru_to_doku: {
    triggerDomain: 'guru',
    eventId: 'evt_heilige_kelle_doku',
    title: 'Dokumentarfilm über die Heilige Kelle',
    delayDays: 12,
    sourceLabel: 'Aussteiger-Stimmen nach offensiver Kult-Verteidigung',
  },
  ripple_mil_to_presse: {
    triggerDomain: 'militaer',
    eventId: 'evt_pressefreiheit_brief',
    title: 'Offener Brief der Hauptstadt-Redaktionen',
    delayDays: 8,
    sourceLabel: 'Verhängte Informationssperre',
    preventedByTag: 'medien_kontrolle',
  },
  ripple_mafia_to_hafen: {
    triggerDomain: 'mafia',
    eventId: 'evt_hafen_zeugen',
    title: 'Nachtschicht-Protokolle aus dem Containerhafen',
    delayDays: 9,
    sourceLabel: 'Gekaufte Prüfer und Hinterzimmer-Absprachen',
    preventedByTag: 'grenz_umgehung',
  },
  ripple_bio_to_demo: {
    triggerDomain: 'biologie',
    eventId: 'evt_tierschutz_demo',
    title: 'Sitzblockade vor der Musterküche',
    delayDays: 10,
    sourceLabel: 'Berufung auf Artenschutz-Bestimmungen',
    preventedByTag: 'gourmet_status',
  },
  ripple_ind_to_verbraucher: {
    triggerDomain: 'industrie',
    eventId: 'evt_inhaltsstoff_protest',
    title: 'Verbraucherzentrale untersucht Haltbarkeitswunder',
    delayDays: 11,
    sourceLabel: 'Industrielle Lobby-Rettung',
    preventedByTag: 'medien_kontrolle',
  },
  ripple_mafia_to_strom: {
    triggerDomain: 'mafia',
    eventId: 'evt_stromrechnung_anomalie',
    title: 'Stadtwerke wundern sich über Waschsalon-Verbrauch',
    delayDays: 10,
    sourceLabel: 'Umleitung über Tarn-Waschsalons',
    preventedByTag: 'tarnung',
  },
  ripple_raum_to_koeche: {
    triggerDomain: 'raumfahrt',
    eventId: 'evt_astronauten_neid',
    title: 'Sterneköche klagen gegen Orbit-Vorzugsbehandlung',
    delayDays: 11,
    sourceLabel: 'Weltraumrecht-Einwand in einer irdischen Prüfung',
    preventedByTag: 'gourmet_status',
  },
  ripple_bio_to_mafia: {
    triggerDomain: 'biologie',
    eventId: 'evt_schwarzmarkt_trueffel',
    title: 'Schmuggelbande kopiert dein Spezialgewürz',
    delayDays: 10,
    sourceLabel: 'Aroma-Forschung trifft Schattenmärkte',
  },
  ripple_mil_to_haushalt: {
    triggerDomain: 'militaer',
    eventId: 'evt_parlaments_anfrage',
    title: 'Kleine Anfrage im Haushaltsausschuss',
    delayDays: 9,
    sourceLabel: 'Wiederholter Verweis auf Staatsgeheimnis',
  },
  ripple_guru_to_etikett: {
    triggerDomain: 'guru',
    eventId: 'evt_etiketten_debatte',
    title: 'Streit um „gesegnete“ Konservierungsstoffe',
    delayDays: 10,
    sourceLabel: 'Spirituelles Siegel auf Konserven-Charge',
  },
};

export const HIDDEN_ISLAND_STORY_COPY: Record<
  string,
  { title: string; body: string; domainId: DomainId }
> = {
  H1: {
    title: 'Nach Ladenschluss an der Hintertür',
    body: 'Ein Lieferant ohne Firmenschild bietet dir nach Ladenschluss seltsame Gewürze an und schwärmt von „zollfreier Nachtlogistik“. Auf dem Lieferschein steht nur ein Kaffeefleck.',
    domainId: 'mafia',
  },
  H2: {
    title: 'Frostiger Durchbruch im Labor',
    body: 'Forschungsteams finden neue Verfahren zur Tiefkühl-Konservierung. Das Ergebnis erinnert verdächtig an Proviant, den man theoretisch Jahre später – oder sehr weit oben – wieder aufgießen könnte.',
    domainId: 'raumfahrt',
  },
  B4b: {
    title: 'Platznot zwingt zu Kreativität',
    body: 'Die steigenden Mieten in den Innenstädten erzwingen diskrete Hinterhof-Alternativen. Zwischen Fahrradschuppen und Altglascontainern eröffnen sich überraschend günstige Quadratmeter.',
    domainId: 'gastro',
  },
  H3: {
    title: 'Post mit Briefkopf aus der Stratosphäre',
    body: 'Raumfahrt-Ingenieure melden sich wegen deiner Vakuum-Technik. Sie suchen eine Flüssigkeit, die weder bei 4 g noch vor kritischen Haushaltsprüfern ins Schwanken gerät.',
    domainId: 'raumfahrt',
  },
  C4b: {
    title: 'Rampenlicht auf der Messehalle',
    body: 'Dein wachsender Umsatz weckt Interesse auf der internationalen Food-Tech-Messe. Zwischen Protein-Pulver und smarten Kochlöffeln wirkst du plötzlich wie der einzige Erwachsene im Raum.',
    domainId: 'gastro',
  },
  C5: {
    title: 'Achtsamkeit in 400 Millilitern',
    body: 'Achtsamkeits-Blogs entdecken deine besondere Brühe als „warmes Ritual gegen den digitalen Lärm“. Die ersten Gäste schlürfen mit geschlossenen Augen und nickendem Lächeln.',
    domainId: 'guru',
  },
};

const PRESSURE_LABELS: Record<PressureId, string> = {
  hygieneDruck: 'Hygiene-Belastung',
  fahndungsDruck: 'Ermittlungsdruck',
  konkurrenzDruck: 'Wettbewerbsdruck',
  kostenDruck: 'Kostendruck',
  militaerInteresse: 'Interesse der Beschaffungsämter',
  raumfahrtInteresse: 'Aufmerksamkeit der Raumfahrt',
  unterweltAngebot: 'Annäherung der Schattenmärkte',
  guruResonanz: 'Spirituelle Nachfrage',
};

const MOD_KEY_LABELS: Record<string, string> = {
  demand: 'Nachfrage',
  prestige: 'Ansehen',
  revenueMult: 'Umsatz',
  opCostMult: 'Betriebskosten',
  rndRate: 'Forschung',
  infRate: 'Einfluss',
  expansionSpeed: 'Expansionstempo',
  spoilageReduction: 'Verderb-Schutz',
  fastFoodBreak: 'Festkost-Durchschlag',
};

const HUMAN_TAG_LABELS: Record<string, string> = {
  medien_kontrolle: 'Medieneinfluss',
  tarnung: 'Tarn-Struktur',
  staatsgeheimnis: 'Sperrvermerk',
  orbital_immunitaet: 'Weltraumrecht',
  religionsschutz: 'Kultus-Schutz',
  grenz_umgehung: 'Schmuggel-Netz',
  schwarm_logistik: 'Schwarm-Logistik',
  ratten_kueche: 'Nachtschicht-Team',
  bio_alchemie: 'Biologische Schutz-Klausel',
  gourmet_status: 'Sterne-Ruf',
  kult_hingabe: 'Freiwilligen-Kreis',
  festkost_sabotage: 'Markt-Offensive',
};

function fmtEur(value: number): string {
  return Math.round(value).toLocaleString('de-DE');
}

function getActiveRegionEntries(state: GameState) {
  return Object.values(state.regions).filter(
    (rs) => rs.marketShare > 0 || rs.facilities.some((f) => f.count > 0)
  );
}

function resolveBestRegion(state: GameState): { id: string; name: string } {
  const entries = getActiveRegionEntries(state);
  if (entries.length === 0) {
    const fallbackId = state.hqRegionId ?? 'reg_de';
    return { id: fallbackId, name: REGION_MAP[fallbackId]?.name ?? 'Europa' };
  }
  entries.sort((a, b) => b.marketShare - a.marketShare || b.dailyRevenueEur - a.dailyRevenueEur);
  const top = entries[0];
  return { id: top.id, name: REGION_MAP[top.id]?.name ?? top.id };
}

function resolveWorstRegionId(state: GameState, event: GameEvent): string {
  if (event.regionId && REGION_MAP[event.regionId]) {
    return event.regionId;
  }

  const active = getActiveRegionEntries(state);
  if (active.length === 0) {
    return state.hqRegionId ?? 'reg_de';
  }

  switch (event.pressureId) {
    case 'hygieneDruck': {
      active.sort(
        (a, b) =>
          b.spoilageRate - a.spoilageRate ||
          b.dailyPortions - a.dailyPortions ||
          b.marketShare - a.marketShare
      );
      return active[0].id;
    }
    case 'konkurrenzDruck': {
      active.sort((a, b) => {
        const compA = (REGION_MAP[a.id]?.fastFoodResistance ?? 0) + a.dynamicCompetitionBonus;
        const compB = (REGION_MAP[b.id]?.fastFoodResistance ?? 0) + b.dynamicCompetitionBonus;
        return compB - compA || b.marketShare - a.marketShare;
      });
      return active[0].id;
    }
    case 'fahndungsDruck': {
      const mafiaActive = (state.domainSystems?.mafia?.dirtyEur ?? 0) > 0;
      active.sort((a, b) => {
        if (mafiaActive) {
          const scoreA = a.marketShare * (a.facilities.some((f) => f.tierKey === 'waschsalon') ? 1.4 : 1);
          const scoreB = b.marketShare * (b.facilities.some((f) => f.tierKey === 'waschsalon') ? 1.4 : 1);
          return scoreB - scoreA;
        }
        return b.marketShare - a.marketShare || b.dailyRevenueEur - a.dailyRevenueEur;
      });
      return active[0].id;
    }
    case 'kostenDruck': {
      active.sort((a, b) => a.dailyProfitEur - b.dailyProfitEur || b.dailyUpkeepEur - a.dailyUpkeepEur);
      return active[0].id;
    }
    default: {
      active.sort((a, b) => b.marketShare - a.marketShare || b.dailyRevenueEur - a.dailyRevenueEur);
      return active[0].id;
    }
  }
}

function getAllActiveDomains(state: GameState): DomainId[] {
  const active = new Set<DomainId>(['gastro']);
  for (const d of getActiveSpecialDomains(state.unlockedNodes)) {
    active.add(d);
  }
  return Array.from(active);
}

function buildDomainContextSentences(
  state: GameState,
  event: GameEvent,
  regionName: string,
  regionSpoilagePct: number
): string[] {
  const active = new Set<DomainId>(getAllActiveDomains(state));
  const sentences: string[] = [];

  const isHygiene = event.pressureId === 'hygieneDruck' || event.id === 'evt_hygiene_razzia';
  const isInterpol = event.pressureId === 'fahndungsDruck' || event.id === 'evt_interpol_ermittlung';
  const isKartell = event.pressureId === 'konkurrenzDruck' || event.id === 'evt_kartell_offensive';
  const isKosten = event.pressureId === 'kostenDruck' || event.id === 'evt_liquiditaets_krise';

  if (isHygiene) {
    if (active.has('industrie')) {
      sentences.push(
        `Auf der Route nach ${regionName} notiert der Prüfer zudem ${regionSpoilagePct} % Schwund und stirnrunzelnd eine verdächtig glatte Haltbarkeitskurve dank deiner Konservierungsstoffe.`
      );
    } else if (regionSpoilagePct >= 4) {
      sentences.push(
        `Ausgerechnet auf der Strecke nach ${regionName} sind laut Frachtpapieren zuletzt ${regionSpoilagePct} % der Auslieferungen gekippt.`
      );
    }
    if (active.has('biologie')) {
      sentences.push(
        'Im Hinterhof wuseln auffällig disziplinierte Nager mit winzigen weißen Kochmützen durch die Gewürzregale und mustern die Kontrolleure beleidigt.'
      );
    }
    if (active.has('mafia')) {
      sentences.push(
        'In der Kasse des Hinterzimmers liegen noch ungebuchte Scheine aus dem Nachtgeschäft, für die niemand einen ordentlichen Beleg für Petersilie findet.'
      );
    }
    if (active.has('guru')) {
      sentences.push(
        'Mehrere Pilger-Gäste unterbrechen die Beamten freundlich, weil laute Messgeräte angeblich die Schwingung der Brühe stören.'
      );
    }
    if (active.has('militaer')) {
      sentences.push(
        'Im Regal lehnen vertrauliche Abrufmengen für die Armee – ein peinlicher Befund jetzt würde im Ministerium äußerst schlecht altern.'
      );
    }
    if (active.has('raumfahrt')) {
      sentences.push(
        'Zwischen den Kochtöpfen stehen versiegelte Testbeutel aus deinem Orbital-Labor, deren Inhaltsangabe streng genommen für null Schwerkraft geschrieben wurde.'
      );
    }
  } else if (isInterpol) {
    if (active.has('mafia')) {
      sentences.push(
        `Besonders dick ist der Ordner zu ${regionName}: Die Ermittler zählen nächtliche Lieferwagen und Waschsalon-Umsätze, die kaum von Buntwäsche stammen können.`
      );
    }
    if (active.has('industrie')) {
      sentences.push(
        'Mehrere Verbände liefern sich gleichzeitig einen Zettelstreit darüber, ob deine Rezepturen überhaupt noch dem Lebensmittelrecht oder schon der Werkstoffkunde unterliegen.'
      );
    }
    if (active.has('biologie')) {
      sentences.push(
        'Ein beiliegender Vermerk erwähnt „ungewöhnlich geradlinige Ameisenstraßen“ direkt vom Hafen bis zu deinem Lager in ' + regionName + '.'
      );
    }
    if (active.has('guru')) {
      sentences.push(
        'Die Finanzaufsicht hebt die Augenbrauen über spontane Großspenden, die überraschend genau den Lücken deiner Tageskasse entsprechen.'
      );
    }
    if (active.has('militaer')) {
      sentences.push(
        'Mehrere Passagen der Ermittlungsakte sind bereits ab Werk geschwärzt, was den Fahnder in Lyon sichtbar noch neugieriger macht.'
      );
    }
    if (active.has('raumfahrt')) {
      sentences.push(
        'Als Firmensitz eines Zulieferers findet sich im Register ein Postfach außerhalb nationaler Lufträume – der Ermittler blättert ratlos durch das Seerecht.'
      );
    }
  } else if (isKartell) {
    if (active.has('industrie')) {
      sentences.push(
        `In ${regionName} fluten deine Großküchen-Preise das Viertel, während alteingesessene Burger-Ketten hektisch ihre Brötchen-Studien zusammenkopieren.`
      );
    }
    if (active.has('biologie')) {
      sentences.push(
        'Die Konkurrenz verbreitet Gerüchte über deine „Verdächtig begeisterten“ Stammgäste und fordert Laboranalysen deiner Brühe.'
      );
    }
    if (active.has('mafia')) {
      sentences.push(
        'Hinter den Kulissen melden deine Nachtkontakte, dass die Lieferanten der Gegenseite plötzlich überraschend pünktliche Reifenpannen haben.'
      );
    }
    if (active.has('guru')) {
      sentences.push(
        'Während die Brötchen-Allianz Plakate klebt, halten deine Anhänger in der Fußgängerzone stille Löffel-Mahnwachen ab.'
      );
    }
    if (active.has('militaer')) {
      sentences.push(
        'Im Beschaffungsamt schmunzelt man bereits über die Debatte: Im Regen übersteht kein sesambestreuter Burger das Manöver.'
      );
    }
    if (active.has('raumfahrt')) {
      sentences.push(
        'Deine Gegner wirken leicht überfordert, seit deine Werbung in der Dämmerung über den Wolken von ' + regionName + ' durchzieht.'
      );
    }
  } else if (isKosten) {
    if (active.has('industrie')) {
      sentences.push(
        `Gerade in ${regionName} laufen Großküchen-Pacht und Energiepreise schneller hoch als die Ersparnis durch industrielle Abfüllung.`
      );
    }
    if (active.has('mafia')) {
      sentences.push(
        'Eigentlich läge genug Bargeld in dunklen Kisten – allein die offizielle Buchhaltung weigert sich beharrlich, es ohne Umweg zu zählen.'
      );
    }
    if (active.has('biologie')) {
      sentences.push(
        'Deine ungewöhnlichen Küchen- und Transportteams senken zwar die Löhne, machen die Kostenstellen-Prüfung aber ausgesprochen gesprächig.'
      );
    }
    if (active.has('guru')) {
      sentences.push(
        'Einige treue Anhänger bieten bereits an, ihre Schichten aus Überzeugung zu übernehmen – sehr zur Irritation des Arbeitsrechts.'
      );
    }
    if (active.has('militaer')) {
      sentences.push(
        'Ausstehende Zahlungen aus dem Beschaffungsvertrag könnten das Loch stopfen, sobald der nächste Prüfbericht abgezeichnet ist.'
      );
    }
    if (active.has('raumfahrt')) {
      sentences.push(
        'Die laufenden Kosten für Startfenster und Vakuum-Versuche erinnern deine Buchhaltung schmerzlich daran, dass die Schwerkraft leider mietfrei arbeitet.'
      );
    }
  } else if (event.category !== 'domain_gate') {
    // Light cross-domain flavor for follow-up / regional events
    const specials = getActiveSpecialDomains(state.unlockedNodes);
    if (specials.includes('mafia') && specials.includes('guru')) {
      sentences.push(
        'Die Mischung aus ungebuchten Nachtgeschäften und steuerbefreiter Spiritualität verleiht diesem Vorgang eine ganz eigene Rechtslage.'
      );
    } else if (specials.includes('biologie') && specials.includes('militaer')) {
      sentences.push(
        'Dass biologisch optimierte Küchen direkt neben geschützten Behörden-Aufträgen laufen, macht selbst abgebrühte Sachbearbeiter kurz sprachlos.'
      );
    } else if (specials.includes('raumfahrt') && regionName) {
      sentences.push(
        `Selbst im Tagesgeschäft von ${regionName} schwingt inzwischen die Frage mit, ob irdische Vorschriften für deinen Konzern überhaupt noch vollständig gelten.`
      );
    }
  }

  // Mention active synergies concisely without IDs or numeric spam
  if (state.activeSynergies.length > 0 && event.category === 'crisis') {
    const firstSyn = SYNERGY_MAP[state.activeSynergies[0]];
    if (firstSyn) {
      sentences.push(
        `Zugleich wirkt das Zusammenspiel aus „${firstSyn.name}“ bis in die Schlagzeilen von ${regionName} hinein.`
      );
    }
  }

  // Reflect repeated branch decision patterns (dry satire!)
  const counts = state.branchDecisionCounts ?? {};
  const milCount = counts.militaer ?? 0;
  const mafiaCount = counts.mafia ?? 0;
  const guruCount = counts.guru ?? 0;
  const raumCount = counts.raumfahrt ?? 0;

  if (event.category === 'crisis') {
    if (milCount >= 3 && milCount >= mafiaCount) {
      sentences.push(
        'In der Redaktion kursiert längst ein Witz über deinen Reflex, jede Küchenprüfung kurzerhand zum Staatsgeheimnis zu erklären.'
      );
    } else if (mafiaCount >= 3) {
      sentences.push(
        'Die dritte auffällig lautlos verschwundene Akte in Folge weckt inzwischen selbst bei gutmütigen Sachbearbeitern leises Stirnrunzeln.'
      );
    } else if (milCount === 2) {
      sentences.push(
        'Zum wiederholten Mal ruft deine Rechtsabteilung lieber beim Verteidigungsministerium als beim Klempner an.'
      );
    } else if (mafiaCount === 2) {
      sentences.push(
        'Prüfer bemerken zunehmend, wie oft Probleme in deinem Umfeld plötzlich durch „ein ruhiges Gespräch am Abend“ gelöst werden.'
      );
    } else if (guruCount >= 2) {
      sentences.push(
        'Selbst deine Anwälte zitieren inzwischen häufiger aus deiner Brühen-Lehre als aus dem Handelsgesetzbuch.'
      );
    } else if (raumCount >= 2) {
      sentences.push(
        'Immer öfter landet ein ordinäres Erd-Problem mit Verweis auf den Orbit in der Wiedervorlage.'
      );
    }
  }

  return sentences;
}

interface BranchCounterTemplate {
  nodeId: string;
  branchDomain: DomainId;
  optionId: string;
  label: string;
  desc: string;
  relevantTo: Array<'hygiene' | 'interpol' | 'kartell' | 'kosten' | 'followup'>;
  priority: number;
  rippleKey: string;
  buildEffects: (state: GameState, event: GameEvent) => EventOption['effects'];
}

const BRANCH_COUNTER_TEMPLATES: BranchCounterTemplate[] = [
  {
    nodeId: 'spc_mil_staatsgeheimnis',
    branchDomain: 'militaer',
    optionId: 'opt_branch_mil_secret',
    label: 'Zum Staatsgeheimnis erklären',
    desc: 'Lege einen Sperrvermerk über die gesamte Akte. Schützt sofort – weckt aber parlamentarische Neugier.',
    relevantTo: ['hygiene', 'interpol', 'followup'],
    priority: 95,
    rippleKey: 'ripple_bio_to_mil',
    buildEffects: (state, event) => {
      const hasBio = getActiveSpecialDomains(state.unlockedNodes).includes('biologie');
      return {
        authoritiesDelta: -8,
        rndDelta: 4,
        pressureDeltas: {
          ...(event.pressureId ? { [event.pressureId]: -38 } : {}),
          hygieneDruck: -22,
          fahndungsDruck: -18,
        },
        queueFollowUp: toFollowUp(
          hasBio ? CROSS_BRANCH_RIPPLES.ripple_bio_to_mil : CROSS_BRANCH_RIPPLES.ripple_mil_to_haushalt
        ),
        newsText:
          'Mit einem knappen Sperrvermerk verlassen zivile Prüfer das Gebäude – im Ausschuss runzelt man bereits die Stirn.',
      };
    },
  },
  {
    nodeId: 'spc_mafia_pruefer_kauf',
    branchDomain: 'mafia',
    optionId: 'opt_branch_mafia_bribe',
    label: 'Prüfer diskret „einstimmen“',
    desc: 'Ein ruhiges Gespräch und ein gut gepolsterter Umschlag lassen die Mängelliste schrumpfen.',
    relevantTo: ['hygiene', 'interpol', 'followup'],
    priority: 90,
    rippleKey: 'ripple_mafia_to_hafen',
    buildEffects: (state, event) => {
      const hasGuru = getActiveSpecialDomains(state.unlockedNodes).includes('guru');
      return {
        eurDelta: -320,
        authoritiesDelta: -6,
        pressureDeltas: {
          ...(event.pressureId ? { [event.pressureId]: -34 } : {}),
        },
        queueFollowUp: toFollowUp(
          hasGuru ? CROSS_BRANCH_RIPPLES.ripple_mafia_to_guru : CROSS_BRANCH_RIPPLES.ripple_mafia_to_hafen
        ),
        newsText:
          'Die Beanstandungen verwandeln sich überraschend in ein „Lob für Rustikalität“ – an der Kaimauer bleiben Fragen offen.',
      };
    },
  },
  {
    nodeId: 'spc_guru_religion',
    branchDomain: 'guru',
    optionId: 'opt_branch_guru_religion',
    label: 'Als heiliges Ritual deklarieren',
    desc: 'Verweise auf die Religionsfreiheit deiner Brühen-Gemeinschaft und beruhige Prüfer mit Räucherstäbchen.',
    relevantTo: ['hygiene', 'interpol', 'kosten', 'followup'],
    priority: 88,
    rippleKey: 'ripple_guru_to_doku',
    buildEffects: (state, event) => {
      const hasMafia = getActiveSpecialDomains(state.unlockedNodes).includes('mafia');
      const hasInd = getActiveSpecialDomains(state.unlockedNodes).includes('industrie');
      return {
        authoritiesDelta: -7,
        infDelta: 5,
        pressureDeltas: {
          ...(event.pressureId ? { [event.pressureId]: -34 } : {}),
        },
        queueFollowUp: toFollowUp(
          hasMafia
            ? CROSS_BRANCH_RIPPLES.ripple_mafia_to_guru
            : hasInd
            ? CROSS_BRANCH_RIPPLES.ripple_guru_to_etikett
            : CROSS_BRANCH_RIPPLES.ripple_guru_to_doku
        ),
        newsText:
          'Das Gericht zögert, in die kulinarische Glaubensfreiheit einzugreifen. Erste Reporter planen schon eine Doku.',
      };
    },
  },
  {
    nodeId: 'spc_raum_weltraumrecht',
    branchDomain: 'raumfahrt',
    optionId: 'opt_branch_raum_law',
    label: 'Weltraumrecht geltend machen',
    desc: 'Ziehe die Akte in die Zuständigkeit außerhalb irdischer Grenzen und gewinne reichlich Zeit.',
    relevantTo: ['interpol', 'kartell', 'hygiene', 'followup'],
    priority: 92,
    rippleKey: 'ripple_raum_to_un',
    buildEffects: (_state, event) => {
      const isKartell = event.pressureId === 'konkurrenzDruck';
      return {
        authoritiesDelta: -9,
        infDelta: 4,
        pressureDeltas: {
          ...(event.pressureId ? { [event.pressureId]: -40 } : {}),
        },
        queueFollowUp: toFollowUp(
          isKartell ? CROSS_BRANCH_RIPPLES.ripple_raum_to_koeche : CROSS_BRANCH_RIPPLES.ripple_raum_to_un
        ),
        newsText:
          'Die Zuständigkeit wandert zwischen drei Ministerien und einem Satellitenbetreiber im Kreis.',
      };
    },
  },
  {
    nodeId: 'spc_ind_suopdeutsche',
    branchDomain: 'industrie',
    optionId: 'opt_branch_ind_press',
    label: 'Schlagzeile im eigenen Blatt drehen',
    desc: 'Über die Suopdeutsche Zeitung erscheint der Vorfall morgen als lobenswerte Qualitätsinitiative.',
    relevantTo: ['kartell', 'hygiene', 'interpol', 'followup'],
    priority: 86,
    rippleKey: 'ripple_ind_to_bericht',
    buildEffects: (_state, event) => ({
      authoritiesDelta: -5,
      infDelta: 7,
      pressureDeltas: {
        ...(event.pressureId ? { [event.pressureId]: -32 } : {}),
        konkurrenzDruck: -18,
      },
      queueFollowUp: toFollowUp(CROSS_BRANCH_RIPPLES.ripple_ind_to_bericht),
      newsText:
        'Am nächsten Morgen fragt die Titelseite besorgt, warum die Konkurrenz keine so ehrlichen Töpfe führt.',
    }),
  },
  {
    nodeId: 'spc_ind_lobby',
    branchDomain: 'industrie',
    optionId: 'opt_branch_ind_lobby',
    label: 'Branchenverband einschalten',
    desc: 'Lass einen höflichen Brief mit vielen Stempeln den zuständigen Ausschuss sanft umstimmen.',
    relevantTo: ['kartell', 'kosten', 'hygiene'],
    priority: 75,
    rippleKey: 'ripple_ind_to_verbraucher',
    buildEffects: (_state, event) => ({
      eurDelta: -250,
      authoritiesDelta: -4,
      infDelta: 4,
      pressureDeltas: {
        ...(event.pressureId ? { [event.pressureId]: -26 } : {}),
      },
      queueFollowUp: toFollowUp(CROSS_BRANCH_RIPPLES.ripple_ind_to_verbraucher),
      newsText:
        'Der Lobbyverband überreicht eine erstaunlich beruhigende Kurzstudie; Verbraucherschützer schauen genauer hin.',
    }),
  },
  {
    nodeId: 'spc_bio_artenschutz',
    branchDomain: 'biologie',
    optionId: 'opt_branch_bio_protect',
    label: 'Unter Artenschutz stellen',
    desc: 'Erkläre deine außergewöhnlichen Küchenhelfer zum schützenswerten Stadt-Biotop.',
    relevantTo: ['hygiene', 'kosten', 'followup'],
    priority: 82,
    rippleKey: 'ripple_bio_to_demo',
    buildEffects: (state, event) => {
      const hasMafia = getActiveSpecialDomains(state.unlockedNodes).includes('mafia');
      return {
        authoritiesDelta: -5,
        infDelta: 3,
        pressureDeltas: {
          ...(event.pressureId ? { [event.pressureId]: -28 } : {}),
        },
        queueFollowUp: toFollowUp(
          hasMafia ? CROSS_BRANCH_RIPPLES.ripple_bio_to_mafia : CROSS_BRANCH_RIPPLES.ripple_bio_to_demo
        ),
        newsText:
          'Eine Räumung der Küche ist nun genehmigungspflichtig – Tierfreunde sammeln sich bereits vor dem Tor.',
      };
    },
  },
  {
    nodeId: 'inf_mafia_waschsalon',
    branchDomain: 'mafia',
    optionId: 'opt_branch_mafia_launder',
    label: 'Über Tarn-Waschsalons abfedern',
    desc: 'Stopfe das Loch vorübergehend mit Bar-Überschüssen aus den unermüdlichen Schleudergängen.',
    relevantTo: ['kosten', 'interpol'],
    priority: 80,
    rippleKey: 'ripple_mafia_to_strom',
    buildEffects: (state, event) => {
      const hasDirty = (state.domainSystems?.mafia?.dirtyEur ?? 0) >= 200;
      return {
        eurDelta: hasDirty ? 650 : 350,
        dirtyEurDelta: hasDirty ? -350 : 0,
        authoritiesDelta: 1,
        pressureDeltas: {
          ...(event.pressureId ? { [event.pressureId]: -28 } : {}),
        },
        queueFollowUp: toFollowUp(CROSS_BRANCH_RIPPLES.ripple_mafia_to_strom),
        newsText:
          'Die Kasse stimmt wieder bis auf den letzten Cent. Bloß der Stromzähler im Keller dreht eine Ehrenrunde.',
      };
    },
  },
  {
    nodeId: 'spc_mil_zensur',
    branchDomain: 'militaer',
    optionId: 'opt_branch_mil_censor',
    label: 'Informationssperre anordnen',
    desc: 'Streiche das Thema schlicht aus der öffentlichen Berichterstattung und den Abendnachrichten.',
    relevantTo: ['interpol', 'kartell', 'followup'],
    priority: 84,
    rippleKey: 'ripple_mil_to_presse',
    buildEffects: (_state, event) => ({
      authoritiesDelta: -6,
      infDelta: 2,
      pressureDeltas: {
        ...(event.pressureId ? { [event.pressureId]: -30 } : {}),
      },
      queueFollowUp: toFollowUp(CROSS_BRANCH_RIPPLES.ripple_mil_to_presse),
      newsText:
        'Statt der Reportage läuft heute eine sehr entspannte Sendung über schottische Leuchttürme.',
    }),
  },
];

function classifyEventBucket(
  event: GameEvent
): 'hygiene' | 'interpol' | 'kartell' | 'kosten' | 'followup' | null {
  if (event.category === 'domain_gate' || event.category === 'milestone') return null;
  if (event.pressureId === 'hygieneDruck' || event.id === 'evt_hygiene_razzia') return 'hygiene';
  if (event.pressureId === 'fahndungsDruck' || event.id === 'evt_interpol_ermittlung') {
    return 'interpol';
  }
  if (event.pressureId === 'konkurrenzDruck' || event.id === 'evt_kartell_offensive') {
    return 'kartell';
  }
  if (event.pressureId === 'kostenDruck' || event.id === 'evt_liquiditaets_krise') {
    return 'kosten';
  }
  if (event.category === 'followup') return 'followup';
  return null;
}

function detectBranchDomainForOption(option: EventOption): DomainId | undefined {
  if (option.branchDomain) return option.branchDomain;
  switch (option.requiredTag) {
    case 'staatsgeheimnis':
    case 'militaer_freigabe':
      return 'militaer';
    case 'tarnung':
    case 'grenz_umgehung':
      return 'mafia';
    case 'religionsschutz':
    case 'kult_hingabe':
      return 'guru';
    case 'orbital_immunitaet':
    case 'orbital_logistik':
      return 'raumfahrt';
    case 'ratten_kueche':
    case 'bio_alchemie':
    case 'schwarm_logistik':
      return 'biologie';
    case 'medien_kontrolle':
    case 'festkost_sabotage':
      return 'industrie';
    default:
      return undefined;
  }
}

function enrichTriggerReason(event: GameEvent, regionName: string): string {
  const raw = event.triggerReason?.trim() ?? '';
  if (event.pressureId && raw.includes('100 %')) {
    const humanPressure = PRESSURE_LABELS[event.pressureId];
    return `${humanPressure} hat die kritische Schwelle erreicht (${regionName}).`;
  }
  return raw || `Lagebericht aus ${regionName}.`;
}

interface LiveEventContext {
  companyName: string;
  soupName: string;
  regionName: string;
  seasonName: string;
  climateTempHint: string;
  facilityLabel: string;
  spoilagePct: number;
  pricePct: number;
  flags: Set<string>;
  escalation: number;
}

function buildLiveContext(state: GameState, regionId: string, eventId: string): LiveEventContext {
  const region = REGION_MAP[regionId];
  const rs = state.regions[regionId];
  const season = getSeasonInfo(state.day);
  const facs = (state.placedFacilities ?? []).filter((f) => f.regionId === regionId);
  const primaryFac = facs[0];
  const facilityLabel = primaryFac
    ? FACILITY_TIER_LABELS[primaryFac.tierKey] ?? 'Filiale'
    : 'Filiale';

  const climateTempHint =
    region?.climate === 'hot' || region?.climate === 'tropical'
      ? season.monthIndex >= 5 && season.monthIndex <= 8
        ? 'drückender Sommerhitze'
        : 'feuchtwarmer Luft'
      : region?.climate === 'cold'
      ? 'klirrender Kälte'
      : season.monthIndex <= 1 || season.monthIndex >= 10
      ? 'eisigem Winterwind'
      : 'mildem Wetter';

  return {
    companyName: state.effectiveCompanyName ?? state.companyName,
    soupName: getDisplaySoupName(state.comboLab),
    regionName: region?.name ?? 'deinem Kernmarkt',
    seasonName: season.monthName,
    climateTempHint,
    facilityLabel,
    spoilagePct: Math.round((rs?.spoilageRate ?? 0) * 100),
    pricePct: Math.round((rs?.priceMultiplier ?? 1) * 100),
    flags: new Set(state.storyFlags ?? []),
    escalation: (state.eventEscalation ?? {})[eventId] ?? 0,
  };
}

function buildEscalationLead(event: GameEvent, ctx: LiveEventContext): string | null {
  if (event.category !== 'crisis') return null;

  if (event.pressureId === 'hygieneDruck') {
    if (ctx.escalation === 1) {
      return `Wiederholungsbesuch im ${ctx.seasonName}: Derselbe Prüfer steht bei ${ctx.climateTempHint} erneut vor deinem ${ctx.facilityLabel} in ${ctx.regionName} – diesmal mit zwei Praktikanten und einem Klemmbrett aus gebürstetem Edelstahl.`;
    }
    if (ctx.escalation >= 2) {
      return `Dritte Eskalationsstufe in ${ctx.regionName}: Sogar der Pförtner deines ${ctx.facilityLabel} kennt inzwischen die Durchwahl der Lebensmittelaufsicht auswendig, während deine Flaggschiff-Kreation „${ctx.soupName}“ bei ${ctx.spoilagePct} % Schwund fröhlich weiterdampft.`;
    }
    if (ctx.spoilagePct >= 8) {
      return `Bei ${ctx.climateTempHint} im ${ctx.seasonName} kippen auf dem Weg zu deinem ${ctx.facilityLabel} in ${ctx.regionName} derzeit ${ctx.spoilagePct} % der Lieferungen – ein gefundenes Fressen für jeden Prüfer.`;
    }
  }

  if (event.pressureId === 'fahndungsDruck') {
    if (ctx.escalation === 1) {
      return `Die Akte über ${ctx.companyName} ist dicker geworden: Zwischen Belegen aus ${ctx.regionName} findet sich ein eigener Reiter nur für „${ctx.soupName}“.`;
    }
    if (ctx.escalation >= 2) {
      return `Inzwischen sitzen zwei Ermittler fest im Café gegenüber deines ${ctx.facilityLabel} in ${ctx.regionName} und bestellen verdächtig regelmäßig nach.`;
    }
  }

  if (event.pressureId === 'konkurrenzDruck') {
    if (ctx.escalation === 1) {
      return `Runde zwei im ${ctx.seasonName}: Die Festkost-Allianz in ${ctx.regionName} druckt jetzt eigene Beilagen-Hefte mit Warnungen vor deiner „${ctx.soupName}“.`;
    }
    if (ctx.pricePct >= 120) {
      return `Bei einem Preisniveau von ${ctx.pricePct} % in ${ctx.regionName} reiben sich die konkurrierenden Ketten bereits die Hände und starten eine Rabatt-Schlacht direkt vor deinem ${ctx.facilityLabel}.`;
    }
  }

  return null;
}

function buildStoryMemoryCallback(state: GameState, event: GameEvent, ctx: LiveEventContext): string | null {
  if (event.category !== 'crisis' && event.category !== 'followup') return null;

  const recentMem = [...(state.storyMemory ?? [])].reverse();
  if (event.pressureId === 'hygieneDruck' && ctx.flags.has('flag_hired_rats')) {
    return 'Eine Randnotiz auf dem Prüfbericht lautet lapidar: „Auffallend kleine Kochmütze im Vorratsraum gesichtet – bitte um Stellungnahme.“';
  }
  if (event.pressureId === 'fahndungsDruck' && ctx.flags.has('flag_underworld_deal')) {
    return 'Im Ordner liegt eine Kopie genau jener Serviette mit den drei Hafen-Codes – nur ohne Kaffeefleck.';
  }
  if (event.pressureId === 'konkurrenzDruck' && ctx.flags.has('flag_showbiz_deal')) {
    return 'Ein Kamerateam filmt das Spektakel bereits live aus dem Nachbarhaus und fragt nach einem schnellen O-Ton.';
  }
  if (ctx.flags.has('flag_pyro_research') && event.pressureId === 'hygieneDruck') {
    return 'Die Brandschutz-Beauftragte liest die Temperaturkurve deiner Gewürzmischung mit einer Mischung aus Ehrfurcht und Angst.';
  }
  if (recentMem.length > 0 && event.category === 'crisis') {
    const last = recentMem[0];
    if (state.day - last.day <= 40 && last.summary) {
      return `Im Hinterkopf schwingt noch deine frühere Entscheidung von Tag ${last.day} nach („${last.summary}“).`;
    }
  }
  return null;
}

export function composeDynamicEvent(state: GameState, baseEvent: GameEvent): GameEvent {
  const worstRegionId = resolveWorstRegionId(state, baseEvent);
  const ctx = buildLiveContext(state, worstRegionId, baseEvent.id);

  // Title enrichment for crises without already naming the region
  let title = baseEvent.title;
  if (
    baseEvent.category === 'crisis' &&
    !title.includes(ctx.regionName) &&
    !baseEvent.regionId
  ) {
    title = `${baseEvent.title} in ${ctx.regionName}`;
  }

  // Body enrichment: escalation variant + base body + live context + story memory callback
  const escalationLead = buildEscalationLead(baseEvent, ctx);
  const contextSentences = buildDomainContextSentences(
    state,
    baseEvent,
    ctx.regionName,
    ctx.spoilagePct
  );
  const memoryLine = buildStoryMemoryCallback(state, baseEvent, ctx);

  const paragraphs: string[] = [];
  if (escalationLead) paragraphs.push(escalationLead);
  paragraphs.push(baseEvent.body);
  if (contextSentences.length > 0) paragraphs.push(contextSentences.join(' '));
  if (memoryLine) paragraphs.push(memoryLine);
  const body = paragraphs.join('\n\n');

  // Dynamic Option Injection (keep at most 2 standard options, inject up to 3 matching unlocked options -> max 5)
  const bucket = classifyEventBucket(baseEvent);
  const owned = new Set(state.unlockedNodes);
  let finalOptions: EventOption[];

  if (!bucket) {
    finalOptions = baseEvent.options.map((opt) => ({
      ...opt,
      branchDomain: detectBranchDomainForOption(opt),
    }));
  } else {
    const standardOptions = baseEvent.options
      .filter((o) => !o.isGearCounter && !o.branchDomain)
      .slice(0, 2);

    const injected: EventOption[] = [];
    const usedDomains = new Set<DomainId>();
    const usedIds = new Set(standardOptions.map((o) => o.id));

    const candidates = BRANCH_COUNTER_TEMPLATES.filter(
      (tpl) => owned.has(tpl.nodeId) && tpl.relevantTo.includes(bucket)
    ).sort((a, b) => b.priority - a.priority);

    for (const tpl of candidates) {
      if (injected.length >= 3) break;
      if (usedIds.has(tpl.optionId)) continue;
      if (usedDomains.has(tpl.branchDomain)) continue;

      const node = NODE_MAP[tpl.nodeId];
      const tagId = node?.tags?.[0];
      injected.push({
        id: tpl.optionId,
        label: tpl.label,
        desc: tpl.desc,
        requiredTag: tagId,
        isGearCounter: true,
        branchDomain: tpl.branchDomain,
        effects: tpl.buildEffects(state, baseEvent),
      });
      usedDomains.add(tpl.branchDomain);
      usedIds.add(tpl.optionId);
    }

    for (const opt of baseEvent.options) {
      if (injected.length >= 3) break;
      if (!opt.isGearCounter) continue;
      if (opt.requiredTag && (state.mods.activeTags[opt.requiredTag] ?? 0) <= 0) continue;
      const dom = detectBranchDomainForOption(opt);
      if (dom && usedDomains.has(dom)) continue;
      injected.push({
        ...opt,
        label: opt.label.replace(/^Zahnrad-Konter:\s*/i, ''),
        branchDomain: dom,
      });
      if (dom) usedDomains.add(dom);
      usedIds.add(opt.id);
    }

    finalOptions = [...standardOptions, ...injected].slice(0, 5);
  }

  return {
    ...baseEvent,
    regionId: worstRegionId,
    title,
    body,
    triggerReason: enrichTriggerReason(baseEvent, ctx.regionName),
    options: finalOptions,
  };
}

export function composeSynergyStoryItem(state: GameState, synergy: SynergyDef): StoryModalItem {
  const isFriction = synergy.kind === 'friction';

  const modParts: string[] = [];
  for (const [k, v] of Object.entries(synergy.effects)) {
    if (typeof v !== 'number' || v === 0) continue;
    const label = MOD_KEY_LABELS[k] ?? k;
    const sign = v > 0 ? '+' : '';
    const isPercent =
      k === 'revenueMult' ||
      k === 'opCostMult' ||
      k === 'spoilageReduction' ||
      k === 'expansionSpeed' ||
      k === 'demand' ||
      k === 'fastFoodBreak';
    modParts.push(`${label} ${sign}${isPercent ? `${Math.round(v)} %` : v}`);
  }
  if (synergy.pressureMod) {
    for (const [pid, v] of Object.entries(synergy.pressureMod)) {
      if (typeof v !== 'number' || v === 0) continue;
      const pLabel = PRESSURE_LABELS[pid as PressureId] ?? pid;
      const sign = v > 0 ? '+' : '';
      modParts.push(`${pLabel} ${sign}${Math.round(v * 100)} %`);
    }
  }

  // Use rich bespoke storyText directly — NO broken generic boilerplate!
  const body =
    synergy.storyText && synergy.storyText.trim().length > 0
      ? synergy.storyText.trim()
      : synergy.desc;

  return {
    kind: 'synergy',
    id: `story_syn_${synergy.id}`,
    day: state.day,
    title: synergy.name,
    subtitle: isFriction ? 'Absurde Reibung entstanden' : 'Neue Symbiose entdeckt',
    body,
    accentColor: isFriction ? '#fb7185' : '#14b8a6',
    iconKeys: [...synergy.requiredNodes],
    synergyId: synergy.id,
    detailsText: modParts.length > 0 ? modParts.join(' · ') : synergy.newsHeadline,
    dismissLabel: isFriction ? 'Klingt nach uns' : 'Großartig',
  };
}

export function composeDomainUnlockStoryItem(
  state: GameState,
  domainId: DomainId,
  title: string,
  body: string,
  idSuffix?: string
): StoryModalItem {
  return {
    kind: 'domain',
    id: `story_dom_${domainId}_${idSuffix ?? state.day}`,
    day: state.day,
    title,
    subtitle: 'Neue Entwicklung',
    body,
    accentColor: DOMAIN_META[domainId].color,
    iconKeys: [domainId],
    domainId,
    dismissLabel: 'OK',
  };
}

export function composeMilestoneStoryItem(
  state: GameState,
  title: string,
  body: string,
  idSuffix: string,
  detailsText?: string
): StoryModalItem {
  return {
    kind: 'milestone',
    id: `story_ms_${idSuffix}`,
    day: state.day,
    title,
    subtitle: 'Suopdeutsche Zeitung · Eilmeldung',
    body,
    accentColor: '#38bdf8',
    iconKeys: ['gastro'],
    detailsText,
    dismissLabel: 'Weiter',
  };
}

export function eventToStoryItem(state: GameState, event: GameEvent): StoryModalItem {
  const composed = composeDynamicEvent(state, event);
  const isDomainGate = composed.category === 'domain_gate';
  const isCrisis = composed.category === 'crisis';

  let gateDomain: DomainId | undefined;
  if (isDomainGate) {
    if (composed.id.includes('militaer')) gateDomain = 'militaer';
    else if (composed.id.includes('raumfahrt')) gateDomain = 'raumfahrt';
    else if (composed.id.includes('unterwelt')) gateDomain = 'mafia';
    else if (composed.id.includes('guru')) gateDomain = 'guru';
  }

  const accentColor =
    isDomainGate && gateDomain
      ? DOMAIN_META[gateDomain].color
      : isCrisis
      ? '#ef4444'
      : '#f59e0b';

  const subtitle = isDomainGate
    ? 'Unerwartete Anfrage'
    : isCrisis
    ? 'Dringender Vorgang'
    : composed.category === 'followup'
    ? 'Spätfolge einer früheren Entscheidung'
    : 'Konzernmeldung';

  return {
    kind: isDomainGate ? 'domain' : 'event',
    id: `story_evt_${composed.id}_${state.day}`,
    day: state.day,
    title: composed.title,
    subtitle,
    body: composed.body,
    accentColor,
    iconKeys: gateDomain ? [gateDomain] : undefined,
    domainId: gateDomain,
    event: composed,
    detailsText: composed.triggerReason,
  };
}

export function getHumanTagLabel(tagId: string): string {
  return HUMAN_TAG_LABELS[tagId] ?? 'aktive Konzern-Struktur';
}

/**
 * Legacy stub retained for compatibility. Real path reveals now run exclusively through
 * `checkAndUnlockPaths()` in gearEngine.ts so single starter nodes never fire phantom popups.
 */
export function checkAndRevealHiddenIslands(_state: GameState): {
  revealedIds: string[];
  storyItems: StoryModalItem[];
  news: NewsItem[];
} {
  return { revealedIds: [], storyItems: [], news: [] };
}

export function enqueueStoryItems(
  existingQueue: StoryModalItem[],
  incoming: StoryModalItem[]
): StoryModalItem[] {
  if (incoming.length === 0) return existingQueue;
  const existingIds = new Set(existingQueue.map((item) => item.id));
  const uniqueIncoming = incoming.filter((item) => {
    if (existingIds.has(item.id)) return false;
    existingIds.add(item.id);
    return true;
  });
  if (uniqueIncoming.length === 0) return existingQueue;

  // Prioritize synergies before events when enqueued in the same batch
  const priority: Record<StoryModalItem['kind'], number> = {
    synergy: 0,
    domain: 1,
    milestone: 2,
    event: 3,
  };
  uniqueIncoming.sort((a, b) => priority[a.kind] - priority[b.kind]);

  // If queue already has items, keep the front item undisturbed and insert synergies before waiting events
  if (existingQueue.length === 0) {
    return uniqueIncoming;
  }

  const head = existingQueue[0];
  const tail = [...existingQueue.slice(1), ...uniqueIncoming];
  tail.sort((a, b) => priority[a.kind] - priority[b.kind]);
  return [head, ...tail];
}

export function formatRevenueEur(value: number): string {
  return fmtEur(value);
}
