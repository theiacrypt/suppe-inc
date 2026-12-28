import type { ChaosArcState, GameState, NewsItem } from '../types/game';
import { createInitialCharacters, updateCharacterRelation } from './characterEngine';

interface ChaosArcTemplate {
  id: string;
  title: string;
  summary: string;
  durationDays: number;
  severity: ChaosArcState['severity'];
  characterId: ChaosArcState['characterId'];
  disguiseName?: string;
  saltBanned?: boolean;
  prisonHq?: boolean;
  bonusTag?: string;
  choices: ChaosArcState['choices'];
}

export const CHAOS_ARC_TEMPLATES: ChaosArcTemplate[] = [
  {
    id: 'chaos_zwangsumfirmierung',
    title: 'Großrazzia: Zwangsumfirmierung',
    summary:
      'Kein Game Over! Nach einem leicht überenthusiastischen Prüfbericht heißen alle deine Filialen vorübergehend „Definitiv Keine Suppe GmbH“. Die Kundschaft lacht – und kauft erst recht.',
    durationDays: 15,
    severity: 'chaos',
    characterId: 'bedenklich',
    disguiseName: 'Definitiv Keine Suppe GmbH',
    choices: [
      {
        id: 'ch_umfirm_tee',
        label: 'Als „Heißwasser-Teehaus“ aussitzen',
        description: 'Gratis-PR durch verwirrte Passanten, Aufmerksamkeit sinkt kräftig.',
        relationCharacter: 'bedenklich',
        relationDelta: 8,
        outcomeHeadline: '„Definitiv Keine Suppe GmbH“ meldet Rekordschlange für „Gemüsetee mit Einlage“.',
        outcomeBody: 'Dr. Bedenklich nickt widerwillig. Das Schild bleibt 15 Tage hängen, der Umsatz läuft weiter.',
      },
      {
        id: 'ch_umfirm_spende',
        label: 'Bußgeld & Kellen-Spende (4.000 €)',
        description: 'Beendet den Ärger sofort und senkt die Aufmerksamkeit drastisch.',
        eurCost: 4000,
        relationCharacter: 'bedenklich',
        relationDelta: 18,
        outcomeHeadline: 'Vergleich geschlossen: Alle Suppentöpfe dürfen wieder Suppentöpfe heißen.',
        outcomeBody: 'Das Gesundheitsamt bedankt sich für den neuen Edelstahl-Kochtopf im Pausenraum.',
      },
      {
        id: 'ch_umfirm_combo',
        label: '[Showbiz] Eine eigene Merch-Linie aus der Umfirmierung machen',
        description: 'Verwandelt die Razzia in ein ausverkauftes Pop-Culture-Ereignis.',
        isCombo: true,
        requiresDomain: 'medien',
        relationCharacter: 'bedenklich',
        relationDelta: -6,
        outcomeHeadline: 'Hoodies mit „Definitiv Keine Suppe“ binnen 12 Minuten weltweit ausverkauft!',
        outcomeBody: 'Der Krisen-PR-Gag bringt dir Ruhm und ein extra Lächeln im Almanach.',
      },
    ],
  },
  {
    id: 'chaos_insolvenz_salz',
    title: 'Insolvenzverwalter kocht mit',
    summary:
      'Ein übergenauer Beamter zieht für 12 Tage ins Hauptquartier ein und streicht vorsorglich das Salz aus dem Budget. Bekehre ihn – oder würze diskret weiter.',
    durationDays: 12,
    severity: 'mild',
    characterId: 'bedenklich',
    saltBanned: true,
    choices: [
      {
        id: 'ch_salz_gourmet',
        label: 'Den Beamten mit Trüffelsud bekehren',
        description: 'Er weint vor Glück und gibt dir den Salzstreuer persönlich zurück.',
        relationCharacter: 'bedenklich',
        relationDelta: 25,
        outcomeHeadline: 'Staatsdiener wechselt nach Mittagspause die Seiten: „Salz ist ein Menschenrecht.“',
        outcomeBody: 'Der Verwalter hinterlässt eine 5-Sterne-Bewertung und einen entspannten Kontrollpegel.',
      },
      {
        id: 'ch_salz_schwarz',
        label: '[Mafia] Salz im Koffer durch den Hintereingang',
        description: 'Riskant, aber die Stammkunden bleiben begeistert.',
        isCombo: true,
        requiresDomain: 'mafia',
        relationCharacter: 'alfredo',
        relationDelta: 15,
        outcomeHeadline: 'Geheimer Salz-Ring versorgt Filialen – niemand merkt den Unterschied.',
        outcomeBody: 'Don Alfredo schmunzelt über die bisher würzigste Schmuggelaktion des Jahres.',
      },
    ],
  },
  {
    id: 'chaos_uhaft_catering',
    title: 'U-Haft-Catering-Episode',
    summary:
      'Das HQ wird kurzerhand in die gemütliche Vollzugsküche verlegt. Die Geschäfte laufen weiter – und die neuen Stammgäste haben hervorragende Kontakte!',
    durationDays: 14,
    severity: 'legendary',
    characterId: 'alfredo',
    prisonHq: true,
    choices: [
      {
        id: 'ch_haft_kantine',
        label: 'Den ganzen Trakt mit 5-Sterne-Gulasch versorgen',
        description: 'Baut Einfluss auf und erschließt ein loyaleres Netzwerk.',
        relationCharacter: 'alfredo',
        relationDelta: 22,
        outcomeHeadline: 'Justiz-Kantine erhält erstmals eine Auszeichnung für beste Abendbrühe.',
        outcomeBody: 'Nach deiner Entlassung verabschieden dich drei Wärter mit feuchten Augen und Vorbestellungen.',
      },
      {
        id: 'ch_haft_combo',
        label: '[Tiefsee] Fluchtplan? Nein, wir liefern einfach per Kutter!',
        description: 'Verwandelt das Ganze in eine internationale Legende.',
        isCombo: true,
        requiresDomain: 'tiefsee',
        relationCharacter: 'alfredo',
        relationDelta: 26,
        outcomeHeadline: 'Kaper-Küche versorgt das Küstengefängnis pünktlich um 12 Uhr mittags.',
        outcomeBody: 'Ein Shanty über diesen Tag wird sofort zum Ohrwurm.',
      },
    ],
  },
  {
    id: 'chaos_ameisen_streik',
    title: 'Ameisen-Gewerkschaftsstreik',
    summary:
      'Die Schwarm-Logistik legt die Arbeit nieder und formt auf dem Parkplatz in exakter Druckschrift das Wort: „MEHR ZUCKER“.',
    durationDays: 10,
    severity: 'mild',
    characterId: 'remington',
    choices: [
      {
        id: 'ch_ant_zucker',
        label: 'Sofort 2.000 € für feinsten Puderzucker lockermachen',
        description: 'Die Kolonne kehrt hochmotiviert und leicht überdreht an die Arbeit zurück.',
        eurCost: 2000,
        relationCharacter: 'remington',
        relationDelta: 12,
        outcomeHeadline: 'Tarifeinigung im Insekten-Sektor: +10 % Zucker pro Schicht.',
        outcomeBody: 'Alle Lieferungen sind fortan 14 Minuten früher am Ziel.',
      },
      {
        id: 'ch_ant_rat',
        label: 'Auf Nachtschicht-Ratten umschwenken',
        description: 'Ersatz-Besetzung übernimmt vorübergehend – die Ameisen schauen neidisch zu.',
        relationCharacter: 'remington',
        relationDelta: 18,
        outcomeHeadline: 'Streikbrecher auf vier Pfoten sichern die Mittagsversorgung.',
        outcomeBody: 'Remington IV. erhält eine kleine silberne Trillerpfeife.',
      },
    ],
  },
  {
    id: 'chaos_spontane_flambe',
    title: 'Spontane Selbstentzündung im Lager',
    summary:
      'Ein Eimer Chili-Reduktion hat sich selbständig gemacht. Kostet kurz etwas Kleingeld – legt aber eine seltene Erzader frei und sorgt für kostenlose „Flambierte Suppe“-PR.',
    durationDays: 8,
    severity: 'chaos',
    characterId: 'ursula',
    choices: [
      {
        id: 'ch_fire_pr',
        label: 'Als „Live-Flambier-Event“ vermarkten',
        description: 'Touristen strömen herbei, um die rauchende Fassade zu fotografieren.',
        relationCharacter: 'ursula',
        relationDelta: 14,
        outcomeHeadline: 'Rauchsäule über dem Lager lockt 3.000 Schaulustige – alle kaufen einen Becher.',
        outcomeBody: 'Die Feuerwehr stellt zwei Schüsseln auf die Stoßstange und grüßt freundlich.',
      },
      {
        id: 'ch_fire_mine',
        label: 'Die freigesprengte Erzader sofort sichern',
        description: 'Mehr Forschung & Stahl-Potenzial aus dem Krater.',
        relationCharacter: 'ursula',
        relationDelta: 18,
        outcomeHeadline: 'Kulinarischer Unfall entdeckt wertvolle Rohstoff-Ader unter dem Vorratsschrank!',
        outcomeBody: 'Generalin von Kelle nennt es ein „vorbildliches taktisches Versehen“.',
      },
    ],
  },
  {
    id: 'chaos_skandal_doku',
    title: 'Skandal-Doku im Abendprogramm',
    summary:
      'Ein Investigativ-Team enthüllt deine „kreativste“ Suppe. Doch plötzlich pilgern Katastrophen-Touristen in alle Filialen: „Ich will die Leucht-Suppe probieren!“',
    durationDays: 10,
    severity: 'chaos',
    characterId: 'lukas',
    choices: [
      {
        id: 'ch_doku_hype',
        label: 'Sich live in der Talkshow selbst feiern',
        description: 'Skandal wird zum Kult-Moment – bringt Einfluss & Gäste.',
        relationCharacter: 'lukas',
        relationDelta: 20,
        outcomeHeadline: 'Katastrophen-Tourismus rettet das Quartal: Ausverkauft trotz 2-Sterne-Warnung!',
        outcomeBody: 'Löffel-Lukas nennt die Doku „kostenlose Schattenarbeit für die Marke“.',
      },
      {
        id: 'ch_doku_combo',
        label: '[Tech] Den Skandal als „Beta-Test“ umdeuten',
        description: 'Alle Bugs sind plötzlich Features.',
        isCombo: true,
        requiresDomain: 'tech',
        relationCharacter: 'astra',
        relationDelta: 14,
        outcomeHeadline: 'Pressemitteilung: „Leucht-Brühe v0.9 war absichtlich für Early Adopters gedacht.“',
        outcomeBody: 'Tech-Blogs jubeln über die mutige Produkt-Roadmap.',
      },
    ],
  },
];

export function triggerFailForwardChaosArc(
  state: GameState,
  preferredId?: string
): { state: GameState; news: NewsItem; arc: ChaosArcState; telemetrySummary: string } {
  const tpl = preferredId
    ? CHAOS_ARC_TEMPLATES.find((t) => t.id === preferredId) ?? CHAOS_ARC_TEMPLATES[0]
    : CHAOS_ARC_TEMPLATES[Math.abs(state.day + (state.chaosHistory?.length ?? 0) * 3) % CHAOS_ARC_TEMPLATES.length];

  const arc: ChaosArcState = {
    id: tpl.id,
    title: tpl.title,
    summary: tpl.summary,
    startedDay: state.day,
    daysLeft: tpl.durationDays,
    totalDays: tpl.durationDays,
    severity: tpl.severity,
    disguiseName: tpl.disguiseName,
    saltBanned: tpl.saltBanned,
    prisonHq: tpl.prisonHq,
    bonusTag: tpl.bonusTag,
    choices: tpl.choices,
    characterId: tpl.characterId,
  };

  const telemetrySummary = `Chaos-Arc ausgelöst: ${tpl.title} (Behörden 100 → 42 %)`;
  const nextPopupSeq = (state.telemetry?.nextPopupSeq ?? 1) + 1;
  const nextTelemetry = state.telemetry
    ? {
        ...state.telemetry,
        nextPopupSeq,
        actions: [
          ...state.telemetry.actions,
          {
            day: state.day,
            kind: 'CHAOS' as const,
            summary: telemetrySummary,
          },
        ].slice(-250),
        popupLog: [
          ...(state.telemetry.popupLog ?? []),
          {
            seq: nextPopupSeq - 1,
            day: state.day,
            category: 'chaos' as const,
            popupId: arc.id,
            title: arc.title,
            optionsOffered: arc.choices.map((c) => c.id),
          },
        ],
      }
    : state.telemetry;

  // Fail-Forward resets attention to a lively, playable 42% instead of killing the run!
  const nextState: GameState = {
    ...state,
    phase: 'playing',
    speed: 0,
    authoritiesLevel: 42,
    activeChaosArc: arc,
    effectiveCompanyName: tpl.disguiseName ?? state.effectiveCompanyName,
    telemetry: nextTelemetry,
    comedyDirector: {
      lastModalDay: state.day,
      lastReviewDay: state.comedyDirector?.lastReviewDay ?? 0,
      lastChaosDay: state.day,
      lastNpcDay: state.comedyDirector?.lastNpcDay ?? 0,
      cooldownDays: 6,
      activePace: 'eskalation',
    },
  };

  const news: NewsItem = {
    id: `news_chaos_${tpl.id}_${state.day}`,
    day: state.day,
    headline: `EILMELDUNG: ${tpl.title} – Kein Game Over, jetzt wird erst recht improvisiert!`,
    category: 'crisis',
  };

  return { state: nextState, news, arc, telemetrySummary };
}

export function resolveChaosArcChoice(
  state: GameState,
  choiceId: string
): {
  state: GameState;
  news: NewsItem | null;
  arc: ChaosArcState | null;
  choice: ChaosArcState['choices'][number] | null;
  telemetrySummary: string | null;
} {
  const arc = state.activeChaosArc;
  if (!arc) {
    return { state, news: null, arc: null, choice: null, telemetrySummary: null };
  }
  const choice = arc.choices.find((c) => c.id === choiceId) ?? arc.choices[0];
  const characters = state.characters ?? createInitialCharacters();
  const nextChars = choice.relationCharacter
    ? updateCharacterRelation(
        characters,
        choice.relationCharacter,
        choice.relationDelta ?? 0,
        state.day
      )
    : characters;

  const eurCost = choice.eurCost ?? 0;
  const nextEur = Math.max(0, state.eur - eurCost);
  const actualCashDelta = Math.round((nextEur - state.eur) * 100) / 100;
  const nextAuthorities = Math.max(15, state.authoritiesLevel - 18);
  const actualAuthDelta = Math.round((nextAuthorities - state.authoritiesLevel) * 100) / 100;

  const nextHistory = [
    ...(state.chaosHistory ?? []),
    { day: state.day, arcId: arc.id, title: arc.title, outcome: choice.outcomeHeadline },
  ];

  const prevRecords = state.almanac?.records ?? {
    maxScoville: 1200,
    maxPricePerPortion: 5,
    maxIceMeltedPct: 0,
    totalChaosArcsSurvived: 0,
    maxDirtyCashEur: 0,
    longestRunDay: state.day,
    totalReviewsGenerated: 0,
    totalRocketsLaunched: 0,
  };

  const telemetrySummary = `Chaos-Arc gelöst: ${arc.title} → ${choice.label}`;
  const nextPopupSeq = (state.telemetry?.nextPopupSeq ?? 1) + 1;
  const nextTelemetry = state.telemetry
    ? {
        ...state.telemetry,
        nextPopupSeq,
        actions: [
          ...state.telemetry.actions,
          {
            day: state.day,
            kind: 'CHAOS' as const,
            summary: telemetrySummary,
          },
        ].slice(-250),
        eventLedger: [
          ...(state.telemetry.eventLedger ?? []),
          {
            day: state.day,
            eventId: arc.id,
            triggerCause: 'authorities_100_fail_forward',
            optionsOffered: arc.choices.map((c) => c.id),
            chosenOption: choice.id,
            wasGearCounter: Boolean(choice.isCombo),
            authoritiesDelta: actualAuthDelta,
            cashDelta: actualCashDelta,
          },
        ],
        popupLog: [
          ...(state.telemetry.popupLog ?? []),
          {
            seq: nextPopupSeq - 1,
            day: state.day,
            category: 'chaos' as const,
            popupId: arc.id,
            title: arc.title,
            optionsOffered: arc.choices.map((c) => c.id),
            chosenOptionId: choice.id,
            chosenOptionLabel: choice.label,
            outcomeSummary: choice.outcomeHeadline,
          },
        ],
      }
    : state.telemetry;

  const nextState: GameState = {
    ...state,
    activeChaosArc: null,
    effectiveCompanyName: state.companyName,
    eur: nextEur,
    inf: state.inf + 8,
    authoritiesLevel: nextAuthorities,
    characters: nextChars,
    chaosHistory: nextHistory,
    telemetry: nextTelemetry,
    speed: 1,
    almanac: {
      discoveredComboNames: state.almanac?.discoveredComboNames ?? [],
      discoveredTrophies: Array.from(
        new Set([...(state.almanac?.discoveredTrophies ?? []), 'trophy_fail_forward'])
      ),
      records: {
        ...prevRecords,
        totalChaosArcsSurvived: prevRecords.totalChaosArcsSurvived + 1,
      },
      unseenCount: (state.almanac?.unseenCount ?? 0) + 1,
    },
  };

  const news: NewsItem = {
    id: `news_chaos_done_${arc.id}_${state.day}`,
    day: state.day,
    headline: choice.outcomeHeadline,
    category: 'milestone',
  };

  return { state: nextState, news, arc, choice, telemetrySummary };
}
