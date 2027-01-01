import type {
  CharacterDialogEpisode,
  CharacterId,
  CharacterMood,
  CharacterState,
  DomainId,
  GameState,
} from '../types/game';
import { NODE_MAP } from '../data';

export function getCharacterMood(relation: number): CharacterMood {
  if (relation <= -55) return 'erzfeind';
  if (relation <= -15) return 'skeptisch';
  if (relation < 25) return 'neutral';
  if (relation < 65) return 'wohlgesonnen';
  return 'komplize';
}

export const CHARACTER_DEFS: Record<
  CharacterId,
  { name: string; title: string; domain: DomainId; startRelation: number; quote: string; accent: string }
> = {
  bedenklich: {
    name: 'Dr. Bernd Bedenklich',
    title: 'Oberamtsrat, Gesundheits- & Ordnungswesen',
    domain: 'industrie',
    startRelation: -10,
    quote: 'Ein Löffel ohne Prüfsiegel ist ein Risiko für die freiheitliche Grundordnung.',
    accent: '#94a3b8',
  },
  alfredo: {
    name: 'Don Alfredo „Il Brodo“',
    title: 'Senior-Berater für diskrete Logistik',
    domain: 'mafia',
    startRelation: 10,
    quote: 'Manche Konkurrenten müssen einfach etwas länger auf kleiner Flamme köcheln, capisce?',
    accent: '#ef4444',
  },
  remington: {
    name: 'Remington IV.',
    title: 'Chef de Cuisine (12 cm)',
    domain: 'biologie',
    startRelation: 25,
    quote: '*zupft energisch an der winzigen Kochmütze und deutet vorwurfsvoll auf den Thymian*',
    accent: '#34d399',
  },
  lukas: {
    name: 'Löffel-Lukas',
    title: 'Founder & Chief Mindfulness Officer',
    domain: 'guru',
    startRelation: 15,
    quote: 'Verlierst du den Halt im Leben, atme tief ein und schlürf dich in die Gegenwart.',
    accent: '#c084fc',
  },
  ursula: {
    name: 'Generalin Ursula von Kelle',
    title: 'Kommandeurin für taktische Sättigung',
    domain: 'militaer',
    startRelation: 5,
    quote: 'Sektor Nord meldet knurrende Mägen. Ich empfehle großflächige Linsensuppen-Überlegenheit.',
    accent: '#84cc16',
  },
  astra: {
    name: 'Dr. Astra Vakuum',
    title: 'Leiterin Orbitale Kulinarik',
    domain: 'raumfahrt',
    startRelation: 20,
    quote: 'Gravitation ist nur ein Vorurteil gegen gute Brühe in 400 Kilometern Höhe.',
    accent: '#22d3ee',
  },
};

export function createInitialCharacters(): Record<CharacterId, CharacterState> {
  const result = {} as Record<CharacterId, CharacterState>;
  (Object.keys(CHARACTER_DEFS) as CharacterId[]).forEach((id) => {
    const def = CHARACTER_DEFS[id];
    result[id] = {
      id,
      name: def.name,
      title: def.title,
      domain: def.domain,
      relation: def.startRelation,
      mood: getCharacterMood(def.startRelation),
      meetings: 0,
      lastSeenDay: 0,
      favoriteQuote: def.quote,
      unlockedEpisodes: [],
    };
  });
  return result;
}

export const CHARACTER_EPISODES: CharacterDialogEpisode[] = [
  {
    id: 'ep_bedenklich_routine',
    characterId: 'bedenklich',
    title: 'Die DIN-Norm für Löffelhaltung',
    line: 'Guten Tag. Ihr Sud dampft um 4,2 Prozent enthusiastischer als im Anhang 3b vorgesehen. Bitte erklären Sie mir unverzüglich Ihre Gewürz-Philosophie.',
    triggerHint: 'Erste Begegnung oder steigender Aufmerksamkeits-Pegel',
    choices: [
      {
        id: 'c_bed_1',
        label: 'Vollständigen Ordner in dreifacher Ausführung überreichen',
        relationDelta: 18,
        eurDelta: -1200,
        authoritiesDelta: -8,
        responseLine: '…sauber gelocht. Farblich getrennt. Ich bin ehrlich gerührt.',
      },
      {
        id: 'c_bed_2',
        label: 'Eine perfekte Trüffelsuppe ohne Kommentar servieren',
        relationDelta: 24,
        authoritiesDelta: -6,
        responseLine: 'Ich müsste dies protokollieren. Aber… dürfte ich noch ein Stück Brot?',
      },
      {
        id: 'c_bed_combo',
        label: '[Ameisen + Mafia] Den Prüfer von 40.000 Ameisen zur Tür eskortieren lassen',
        isCombo: true,
        comboTag: 'Ameisen + Mafia',
        requiresDomain: 'mafia',
        relationDelta: -14,
        infDelta: 12,
        authoritiesDelta: -14,
        responseLine: 'Das steht in keiner Vorschrift! Aber mein Klemmbrett wurde außergewöhnlich höflich getragen.',
      },
    ],
  },
  {
    id: 'ep_alfredo_zoll',
    characterId: 'alfredo',
    title: 'Ein Vorschlag unter Köchen',
    line: 'Die Behörden reden zu viel und essen zu wenig, capisce? Für eine kleine „Gewürz-Spende“ schicken wir deine Lastwagen durch Straßen, die nicht einmal Google kennt.',
    triggerHint: 'Unterwelt-Kontakt oder hoher Skandal-Pegel',
    choices: [
      {
        id: 'c_alf_1',
        label: 'Dankend ablehnen – ehrliche Arbeit schmeckt besser',
        relationDelta: -8,
        infDelta: 6,
        responseLine: 'Respekt. Langweilig, teuer, aber Respekt.',
      },
      {
        id: 'c_alf_2',
        label: 'Deal annehmen (5.000 € Gewürz-Spende)',
        relationDelta: 22,
        eurDelta: -5000,
        authoritiesDelta: -10,
        responseLine: 'Kluge Entscheidung. Die Straße gehört jetzt der Brühe.',
      },
      {
        id: 'c_alf_combo',
        label: '[Tiefsee] Die Ladung per U-Boot am Hafenamt vorbeischippern',
        isCombo: true,
        comboTag: 'Tiefsee',
        requiresDomain: 'tiefsee',
        relationDelta: 28,
        eurDelta: 4000,
        authoritiesDelta: -12,
        responseLine: 'Ha! Mein Onkel hat immer gesagt: Nasse Nudeln hinterlassen keine Fußspuren.',
      },
    ],
  },
  {
    id: 'ep_remington_stern',
    characterId: 'remington',
    title: 'Die Sache mit dem Thymian',
    line: '*starrt missbilligend in deinen Hauptkessel, niest leise und klopft zweimal mit einem Streichholz gegen die Pfeffer-Dose*',
    triggerHint: 'Biologie-Domäne oder aktive Gourmet-Expansion',
    choices: [
      {
        id: 'c_rem_1',
        label: 'Frischen Thymian nachlegen und höflich verbeugen',
        relationDelta: 25,
        rndDelta: 14,
        responseLine: '*nickt gnädig, faltet die winzigen Arme und weist mit dem Schwanz Richtung Herdplatte*',
      },
      {
        id: 'c_rem_2',
        label: '„Es ist nur eine Suppe, beruhig dich!“',
        relationDelta: -18,
        authoritiesDelta: 3,
        responseLine: '*wirft demonstrativ eine Erbse gegen deine Stirn und verschwindet im Lüftungsschacht*',
      },
      {
        id: 'c_rem_combo',
        label: '[Showbiz] Eine winzige Kamera für eine Kochshow-Folge aufstellen',
        isCombo: true,
        comboTag: 'Showbiz',
        requiresDomain: 'medien',
        relationDelta: 30,
        infDelta: 18,
        responseLine: '*richtet sofort die Mini-Kochmütze, posiert im Profil und lächelt charismatisch*',
      },
    ],
  },
  {
    id: 'ep_lukas_seminar',
    characterId: 'lukas',
    title: 'Flüssige Achtsamkeit 2.0',
    line: 'Mein Team hat ein Retreat entworfen: drei Tage Schweigen, eine Schüssel klare Brühe und 890 Euro Teilnahmegebühr. Sollen wir das co-branden?',
    triggerHint: 'Guru-Domäne oder hohe Markenbekanntheit',
    choices: [
      {
        id: 'c_luk_1',
        label: 'Co-Branding starten (+Einfluss, +Spenden)',
        relationDelta: 22,
        eurDelta: 4500,
        infDelta: 10,
        responseLine: 'Mega-Alignment! Ich mache direkt eine Sprachnachricht dazu.',
      },
      {
        id: 'c_luk_2',
        label: 'Lieber noch Croutons dazupacken',
        relationDelta: 12,
        eurDelta: 2000,
        responseLine: 'Mutiger Bruch mit der Askese. Ich verkaufe sie als „knusprige Manifestation“.',
      },
      {
        id: 'c_luk_combo',
        label: '[Tech] Den Kurs direkt als Abo-App mit Suppen-Coin starten',
        isCombo: true,
        comboTag: 'Tech',
        requiresDomain: 'tech',
        relationDelta: 28,
        eurDelta: 9000,
        rndDelta: 12,
        responseLine: 'Gänsehaut! Achtsamkeit auf der Blockchain – die Investoren weinen vor Glück.',
      },
    ],
  },
  {
    id: 'ep_ursula_manover',
    characterId: 'ursula',
    title: 'Taktische Sättigung',
    line: 'Mein Hauptquartier braucht 500 Liter sofort einsatzfähige Kraftbrühe. Stabil, transportfest und im Ernstfall als Türkeil verwendbar. Können Sie liefern?',
    triggerHint: 'Militär- oder Explosiv-Aktivitäten',
    choices: [
      {
        id: 'c_urs_1',
        label: 'Standard-Lieferung zusagen',
        relationDelta: 18,
        eurDelta: 6500,
        responseLine: 'Verstanden. Ab heute steht Ihr Rezept offiziell neben dem Klappspaten.',
      },
      {
        id: 'c_urs_combo',
        label: '[Pyro] Selbstwärmende Chili-Feldrationen schicken',
        isCombo: true,
        comboTag: 'Pyro',
        requiresDomain: 'pyro',
        relationDelta: 30,
        eurDelta: 10000,
        infDelta: 10,
        responseLine: 'Ausgezeichnet! Die Truppe meldet warme Füße bis in drei Kilometer Entfernung.',
      },
    ],
  },
  {
    id: 'ep_astra_orbit',
    characterId: 'astra',
    title: 'Houston, die Nudeln schweben',
    line: 'Wir testen nächste Woche Gulasch bei Null-G. Wenn eine einzige Erbse in den Hauptrechner gerät, wird es sehr teuer – aber historisch.',
    triggerHint: 'Raumfahrt-Domäne oder später Fortschritt',
    choices: [
      {
        id: 'c_ast_1',
        label: 'Gel-Stabilität nachjustieren und Daumen drücken',
        relationDelta: 20,
        rndDelta: 24,
        responseLine: 'Perfekt. Das ist ein kleiner Löffel für mich, aber ein großer Topf für die Menschheit.',
      },
      {
        id: 'c_ast_combo',
        label: '[Explosiv] Mit Hochdruck-Brühwürfel direkt durch die Wolkendecke',
        isCombo: true,
        comboTag: 'Explosiv',
        requiresDomain: 'explosiv',
        relationDelta: 26,
        rndDelta: 32,
        eurDelta: 8000,
        responseLine: 'Unkonventionell. Laut, leicht staubig – aber wir sparen 14 Prozent Raketentreibstoff!',
      },
    ],
  },
];

export function updateCharacterRelation(
  characters: Record<CharacterId, CharacterState>,
  id: CharacterId,
  delta: number,
  day: number
): Record<CharacterId, CharacterState> {
  const prev = characters[id];
  if (!prev) return characters;
  const nextRel = Math.max(-100, Math.min(100, prev.relation + delta));
  return {
    ...characters,
    [id]: {
      ...prev,
      relation: nextRel,
      mood: getCharacterMood(nextRel),
      meetings: prev.meetings + 1,
      lastSeenDay: day,
    },
  };
}

export function getUnlockedDomainsForState(state: GameState): Set<DomainId> {
  const s = new Set<DomainId>(['gastro']);
  for (const id of state.unlockedNodes) {
    const dom = NODE_MAP[id]?.domain;
    if (dom) s.add(dom);
  }
  return s;
}

export function pickCharacterEpisode(state: GameState, charId: CharacterId): CharacterDialogEpisode | null {
  const matching = CHARACTER_EPISODES.filter((ep) => ep.characterId === charId);
  if (matching.length === 0) return null;
  const idx = Math.abs(state.day + charId.length * 7) % matching.length;
  return matching[idx];
}

export function applyCharacterChoice(
  state: GameState,
  episode: CharacterDialogEpisode,
  choiceId: string
): { state: GameState; responseLine: string } {
  const choice = episode.choices.find((c) => c.id === choiceId);
  if (!choice) return { state, responseLine: '' };
  const characters = state.characters ?? createInitialCharacters();
  const nextChars = updateCharacterRelation(characters, episode.characterId, choice.relationDelta, state.day);

  const authDelta = choice.authoritiesDelta ?? 0;
  let nextFacilities = state.placedFacilities;
  let nextEq = state.equilibrium;
  let nextAuthMirror = state.authoritiesLevel;

  if (authDelta !== 0 && state.placedFacilities.length > 0) {
    nextFacilities = state.placedFacilities.map((f) => ({
      ...f,
      exposureScore: Math.round(
        Math.max(0, Math.min(100, (f.exposureScore ?? 0) + authDelta * 1.1)) * 100
      ) / 100,
    }));
    const maxExp = nextFacilities.reduce((m, f) => Math.max(m, f.exposureScore ?? 0), 0);
    nextAuthMirror = maxExp;
    if (nextEq) {
      nextEq = {
        ...nextEq,
        oversight: {
          ...nextEq.oversight,
          maxSiteExposure: maxExp,
        },
      };
    }
  } else if (authDelta !== 0) {
    nextAuthMirror = Math.max(0, Math.min(100, state.authoritiesLevel + authDelta));
  }

  const nextState: GameState = {
    ...state,
    characters: nextChars,
    placedFacilities: nextFacilities,
    equilibrium: nextEq,
    eur: Math.max(0, state.eur + (choice.eurDelta ?? 0)),
    rnd: Math.max(0, state.rnd + (choice.rndDelta ?? 0)),
    inf: Math.max(0, state.inf + (choice.infDelta ?? 0)),
    authoritiesLevel: nextAuthMirror,
  };
  return { state: nextState, responseLine: choice.responseLine };
}
