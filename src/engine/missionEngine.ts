import type {
  ActiveMissionState,
  GameState,
  MissionDef,
  MissionSystemState,
  NewsItem,
} from '../types/game';
import { NODE_MAP } from '../data';

export const MISSION_DEFS: MissionDef[] = [
  // --- 5 SIGNATURE MULTI-PHASE STORY ARCS (with custom mini-widgets!) ---
  {
    id: 'mis_sterne_ratte',
    title: 'Operation Sterne-Ratte',
    tagline: 'Ein 12 cm großer Chefkoch will Platin.',
    domain: 'biologie',
    secondaryDomains: ['gastro'],
    category: 'story_arc',
    widgetKind: 'rat_stealth',
    storyHook: 'Kritiker Jean-Luc Löffel kündigt einen Überraschungsbesuch an. Die Küche ist brillant – nur etwas behaart.',
    completionHeadline: 'Jean-Luc Löffel verleiht den „Platin-Schöpfer“ – ahnt aber nichts von Remington IV.!',
    rewardEur: 28000,
    rewardRnd: 35,
    rewardInf: 25,
    trophyId: 'trophy_sterne_ratte',
    phases: [
      { id: 'p1', title: 'Gourmet-Vorbereitung', objective: '3 Rezepte oder 10 Filialen betreiben', targetValue: 10, unitLabel: 'Filialen' },
      { id: 'p2', title: 'Kritiker-Inspektion', objective: 'Geschmacks-Begeisterung auf 100 % treiben (Tarnung halten)', targetValue: 100, unitLabel: '%' },
      { id: 'p3', title: 'Platin-Verleihung', objective: '50.000 € Tagesumsatz oder 15 Tage stabil bleiben', targetValue: 15, unitLabel: 'Tage' },
    ],
  },
  {
    id: 'mis_arktis_strandbar',
    title: 'Arktis-Strandbar',
    tagline: 'Grönland abtauen und Palmen pflanzen.',
    domain: 'pyro',
    category: 'story_arc',
    widgetKind: 'thermometer',
    storyHook: 'Warum eine Heizung kaufen, wenn die Suppe auch selbst brennt?',
    completionHeadline: 'Grönland eröffnet sein erstes Palmen-Suppen-Resort bei wohlig-warmen +12 °C!',
    rewardEur: 45000,
    rewardRnd: 45,
    rewardInf: 30,
    trophyId: 'trophy_arktis_strandbar',
    phases: [
      { id: 'p1', title: 'Flammpunkt anheben', objective: 'Suppen-Entflammbarkeit auf 35+ steigern', targetValue: 35, unitLabel: '°C' },
      { id: 'p2', title: 'Heißkessel-Betrieb', objective: 'Grönland-Schmelz-Fortschritt auf 100 % bringen', targetValue: 100, unitLabel: '%' },
      { id: 'p3', title: 'Strand-Eröffnung', objective: '7 Tage Palmen-Saison überstehen', targetValue: 7, unitLabel: 'Tage' },
    ],
  },
  {
    id: 'mis_apollo_eintopf',
    title: 'Apollo-Eintopf 13',
    tagline: 'Tropffreies Gulasch für den niedrigen Erdorbit.',
    domain: 'raumfahrt',
    secondaryDomains: ['pyro'],
    category: 'story_arc',
    widgetKind: 'rocket_checklist',
    storyHook: '„Houston, die Nudeln schweben im Cockpit.“ Zeit für echte kulinarische Raumfahrt.',
    completionHeadline: 'Erster Orbital-Eintopf erfolgreich gestartet! Ein kleiner Löffel für die Menschheit.',
    rewardEur: 120000,
    rewardRnd: 80,
    rewardInf: 50,
    trophyId: 'trophy_apollo_13',
    phases: [
      { id: 'p1', title: 'Start-Checkliste', objective: 'Treibstoff, Nutzlast, Wetter & Startrampe abhaken', targetValue: 4, unitLabel: 'Checks' },
      { id: 'p2', title: 'ZÜNDUNG!', objective: 'Startknopf im Missions-Widget drücken', targetValue: 1, unitLabel: 'Start' },
    ],
  },
  {
    id: 'mis_loeffel_schisma',
    title: 'Das Große Löffel-Schisma',
    tagline: 'Askese-Brüder vs. Orden der Heiligen Croutons.',
    domain: 'guru',
    category: 'story_arc',
    widgetKind: 'sect_scale',
    storyHook: 'Deine Anhänger streiten über die einzig wahre Crouton-Lehre. Verkaufe im Zweifel an beide Merch.',
    completionHeadline: 'Die Suppen-Sekte ist wiedervereinigt – mit doppelt so vielen Souvenir-Kellen!',
    rewardEur: 38000,
    rewardRnd: 20,
    rewardInf: 45,
    trophyId: 'trophy_schisma',
    phases: [
      { id: 'p1', title: 'Balance halten', objective: 'Sekten-Spaltung über 14 Tage moderieren', targetValue: 14, unitLabel: 'Tage' },
      { id: 'p2', title: 'Friedens-Gala', objective: '25 Einfluss ansammeln & Frieden schließen', targetValue: 25, unitLabel: 'INF' },
    ],
  },
  {
    id: 'mis_gulasch_mech',
    title: 'Das Erz aus dem Suppentopf',
    tagline: 'Vom Keller-Durchbruch zum wandelnden Gulasch-Mech.',
    domain: 'explosiv',
    secondaryDomains: ['militaer'],
    category: 'story_arc',
    widgetKind: 'mech_foundry',
    storyHook: 'Ein zu stark gewürzter Druckkochtopf legte eine Erzader frei. Jetzt bauen wir Großgerät.',
    completionHeadline: 'Der erste zwölf Meter hohe Gulasch-Mech stampft friedlich durch die Innenstadt!',
    rewardEur: 95000,
    rewardRnd: 60,
    rewardInf: 40,
    trophyId: 'trophy_gulasch_mech',
    phases: [
      { id: 'p1', title: 'Erz abbauen', objective: '100 Einheiten Tagebau-Fortschritt erreichen', targetValue: 100, unitLabel: 't Erz' },
      { id: 'p2', title: 'Stahl gießen', objective: 'Suppenstahl-Hülle schmieden', targetValue: 100, unitLabel: 't Stahl' },
      { id: 'p3', title: 'Mech-Endmontage', objective: 'Straßenzulassung als Lieferwagen abschließen', targetValue: 100, unitLabel: '%' },
    ],
  },

  // --- 27 SNAP IDEAS & CROSS-DOMAIN MISSIONS ---
  {
    id: 'mis_oma_pur',
    title: 'Omas Geheimrezept-Challenge',
    tagline: 'Ganz ehrlich, ganz heiß, null Tricks.',
    domain: 'gastro',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '15–25 Tage',
    storyHook: 'Beweise dem Feuilleton, dass man auch ohne Chemie-Labor richtig abräumen kann.',
    completionHeadline: 'Omas Rezept knackt die 50.000-€-Marke – völlig ohne Labor-Beistand!',
    rewardEur: 12000,
    rewardRnd: 15,
    rewardInf: 14,
    trophyId: 'trophy_oma_pur',
    phases: [{ id: 'p1', title: 'Umsatz sammeln', objective: '50.000 € Gesamtumsatz erreichen', targetValue: 50000, unitLabel: '€' }],
  },
  {
    id: 'mis_erste_kette',
    title: 'Die Kleine Kette',
    tagline: 'Aus einem Stand werden fünf.',
    domain: 'gastro',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '10–20 Tage',
    storyHook: 'Zeit für das erste echte Regional-Gefühl und zweites Paar Schürzen.',
    completionHeadline: 'Fünf aktive Standorte dampfen gleichzeitig im Takt!',
    rewardEur: 5500,
    rewardRnd: 12,
    rewardInf: 10,
    phases: [{ id: 'p1', title: 'Standorte bauen', objective: '5 Filialen gleichzeitig betreiben', targetValue: 5, unitLabel: 'Filialen' }],
  },
  {
    id: 'mis_marken_duo',
    title: 'Zwei Länder, ein Löffel',
    tagline: 'Erste internationale Präsenz.',
    domain: 'gastro',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '15–30 Tage',
    storyHook: 'Grenzen sind doch nur dünne Linien auf einer Speisekarte.',
    completionHeadline: 'Die Brühe überschreitet erfolgreich die erste Landesgrenze!',
    rewardEur: 8000,
    rewardRnd: 16,
    rewardInf: 12,
    phases: [{ id: 'p1', title: 'Regionen erschließen', objective: 'In 2 Regionen aktiv sein', targetValue: 2, unitLabel: 'Regionen' }],
  },
  {
    id: 'mis_heisser_feger',
    title: 'Die schärfste Suppe der Welt',
    tagline: 'Augenbrauen optional.',
    domain: 'pyro',
    category: 'snap_idea',
    widgetKind: 'thermometer',
    durationHint: '15–25 Tage',
    storyHook: 'Dreh die Scoville-Skala so weit hoch, bis die Kunden beim Lesen schwitzen.',
    completionHeadline: 'Rekord-Schärfe bestätigt! Ein Glas Milch kostet jetzt 14 Euro Aufpreis.',
    rewardEur: 18000,
    rewardRnd: 22,
    rewardInf: 18,
    trophyId: 'trophy_scoville_king',
    phases: [{ id: 'p1', title: 'Schärfe testen', objective: '100.000 Scoville im Kombo-Kessel erreichen', targetValue: 100000, unitLabel: 'SHU' }],
  },
  {
    id: 'mis_ameisen_zoll',
    title: 'Ameisen-Express ohne Zoll',
    tagline: 'Sechsbeinig, staufrei, steueroptimiert.',
    domain: 'biologie',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '15–30 Tage',
    storyHook: 'Wenn LKW im Stau stehen, läuft die Schwarm-Logistik einfach durch die Leitplanke.',
    completionHeadline: 'Der Zoll meldet null Verstöße – und verdächtig frische Krümel auf dem Parkplatz.',
    rewardEur: 16000,
    rewardRnd: 20,
    rewardInf: 15,
    phases: [{ id: 'p1', title: 'Biologie ausbauen', objective: '2 Biologie-Upgrades besitzen', targetValue: 2, unitLabel: 'Upgrades' }],
  },
  {
    id: 'mis_flotte_12',
    title: 'Dutzend-Imperium',
    tagline: '12 Standorte auf der Weltkarte.',
    domain: 'industrie',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '20–35 Tage',
    storyHook: 'Bei zwölf Filialen lohnt sich langsam ein eigener Mengenrabatt für Pfeffer.',
    completionHeadline: '12 Suppen-Standorte versorgen jetzt zehntausende hungrige Mäuler!',
    rewardEur: 14000,
    rewardRnd: 24,
    rewardInf: 18,
    phases: [{ id: 'p1', title: 'Filialnetz', objective: '12 Filialen errichten', targetValue: 12, unitLabel: 'Filialen' }],
  },
  {
    id: 'mis_erste_synergie',
    title: 'Alchemie des Zufalls',
    tagline: 'Löse deine erste echte Synergie aus.',
    domain: 'gastro',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '10–20 Tage',
    storyHook: 'Die besten Erfindungen beginnen mit „Was passiert, wenn wir das mischen?“',
    completionHeadline: 'Erste Synergie entdeckt! Der Kombo-Kessel brodelt stolz.',
    rewardEur: 6500,
    rewardRnd: 18,
    rewardInf: 12,
    trophyId: 'trophy_first_combo',
    phases: [{ id: 'p1', title: 'Synergie zünden', objective: '1 aktive Synergie freischalten', targetValue: 1, unitLabel: 'Synergie' }],
  },
  {
    id: 'mis_synergie_sammler',
    title: 'Kombo-Meister',
    tagline: '5 aktive Wechselwirkungen gleichzeitig.',
    domain: 'industrie',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '25–45 Tage',
    storyHook: 'Jetzt wird nicht mehr gekocht, jetzt wird konspirativ kombiniert.',
    completionHeadline: 'Fünf Synergien laufen im Gleichklang – die Konkurrenz ruft den Notstand aus!',
    rewardEur: 28000,
    rewardRnd: 40,
    rewardInf: 26,
    trophyId: 'trophy_combo_5',
    phases: [{ id: 'p1', title: 'Wechselwirkungen', objective: '5 aktive Synergien erreichen', targetValue: 5, unitLabel: 'Synergien' }],
  },
  {
    id: 'mis_mafia_waschtag',
    title: 'Großer Waschtag',
    tagline: 'Saubere Löffel, noch sauberere Bilanzen.',
    domain: 'mafia',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '15–25 Tage',
    storyHook: 'Don Alfredo empfiehlt dringend mindestens einen Schleudergang auf 60 Grad.',
    completionHeadline: 'Sämtliche Kassen glänzen wie frisch gebügelt.',
    rewardEur: 22000,
    rewardRnd: 14,
    rewardInf: 22,
    phases: [{ id: 'p1', title: 'Mafia-Präsenz', objective: '2 Mafia-Upgrades freischalten', targetValue: 2, unitLabel: 'Upgrades' }],
  },
  {
    id: 'mis_tiefsee_tauchgang',
    title: 'Geheimnis im Marianengraben',
    tagline: 'Erste echte Tiefsee-Expedition.',
    domain: 'tiefsee',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '20–30 Tage',
    storyHook: 'Da unten gibt es Mineralien, Algen und null Gewerbeaufsichtsämter.',
    completionHeadline: 'Unsere ersten Tiefsee-Becher leuchten zuverlässig bis in 4.000 Meter Tiefe!',
    rewardEur: 32000,
    rewardRnd: 30,
    rewardInf: 24,
    trophyId: 'trophy_tiefsee',
    phases: [{ id: 'p1', title: 'Ozean-Start', objective: '2 Tiefsee-Upgrades freischalten', targetValue: 2, unitLabel: 'Upgrades' }],
  },
  {
    id: 'mis_tech_unicorn',
    title: 'Pitch-Deck zum Einhorn',
    tagline: 'Drei Buzzwords, zehn Folien, unendlich Geld.',
    domain: 'tech',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '20–35 Tage',
    storyHook: '„We are the Uber of lukewarm broth.“ Fertig ist die Serie-A.',
    completionHeadline: 'Tech-Magazine küren dich zur „disruptivsten Flüssigkeit des Jahrzehnts“!',
    rewardEur: 40000,
    rewardRnd: 42,
    rewardInf: 26,
    trophyId: 'trophy_tech_bro',
    phases: [{ id: 'p1', title: 'Tech-Hype', objective: '2 Tech-Upgrades freischalten', targetValue: 2, unitLabel: 'Upgrades' }],
  },
  {
    id: 'mis_showbiz_premiere',
    title: 'Roter Teppich mit Suppenfleck',
    tagline: 'Hollywood-Premiere und Merch-Explosion.',
    domain: 'medien',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '18–30 Tage',
    storyHook: 'Jeder Film wird besser, wenn der Hauptdarsteller kurz umrührt.',
    completionHeadline: 'Weltpremiere gefeiert! Der Merch-Stand machte mehr Umsatz als die Kinokasse.',
    rewardEur: 36000,
    rewardRnd: 24,
    rewardInf: 38,
    trophyId: 'trophy_hollywood',
    phases: [{ id: 'p1', title: 'Showbiz-Aufstieg', objective: '2 Showbiz-Upgrades freischalten', targetValue: 2, unitLabel: 'Upgrades' }],
  },
  {
    id: 'mis_million_kasse',
    title: 'Die erste Million im Topf',
    tagline: 'Der Buchhalter darf endlich lächeln.',
    domain: 'industrie',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '30–60 Tage',
    storyHook: 'Zeit für einen etwas größeren vergoldeten Kochlöffel im Foyer.',
    completionHeadline: '1.000.000 € Gesamtumsatz überschritten!',
    rewardEur: 35000,
    rewardRnd: 35,
    rewardInf: 25,
    trophyId: 'trophy_millionaire',
    phases: [{ id: 'p1', title: 'Umsatz-Ziel', objective: '1.000.000 € kumulierter Umsatz', targetValue: 1000000, unitLabel: '€' }],
  },
  {
    id: 'mis_markt_5',
    title: 'Kontinentale Suppen-Welle',
    tagline: '5 % Weltmarktanteil erreichen.',
    domain: 'gastro',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '25–50 Tage',
    storyHook: 'Jeder zwanzigste Mensch auf Erden löffelt bereits bei dir.',
    completionHeadline: '5 % Weltmarkt! Die Pizzakartons werden nervös.',
    rewardEur: 45000,
    rewardRnd: 30,
    rewardInf: 30,
    phases: [{ id: 'p1', title: 'Marktanteil', objective: '5 % globalen Marktanteil erreichen', targetValue: 5, unitLabel: '%' }],
  },
  {
    id: 'mis_markt_25',
    title: 'Viertel-Imperium',
    tagline: '25 % der Menschheit löffeln mit.',
    domain: 'industrie',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '45–90 Tage',
    storyHook: 'Deine Suppen sind inzwischen weiter verbreitet als vernünftiges WLAN.',
    completionHeadline: '25 % Weltmarktanteil – globaler Suppen-Standard bestätigt!',
    rewardEur: 120000,
    rewardRnd: 60,
    rewardInf: 55,
    trophyId: 'trophy_quarter_world',
    phases: [{ id: 'p1', title: 'Weltmarkt', objective: '25 % globalen Marktanteil erreichen', targetValue: 25, unitLabel: '%' }],
  },
  {
    id: 'mis_chaos_ueberleben',
    title: 'Fail-Forward-Veteran',
    tagline: 'Überstehe eine spielbare Chaos-Episode.',
    domain: 'mafia',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: 'Offen',
    storyHook: 'Ein echter Suppenbaron wächst an Razzien, Streiks und brennenden Lagern.',
    completionHeadline: 'Du lachst im Angesicht der Zwangsumfirmierung!',
    rewardEur: 25000,
    rewardRnd: 20,
    rewardInf: 28,
    trophyId: 'trophy_chaos_vet',
    phases: [{ id: 'p1', title: 'Chaos meistern', objective: '1 Chaos-Episode erfolgreich überstehen', targetValue: 1, unitLabel: 'Episode' }],
  },
  {
    id: 'mis_forschungs_sprint',
    title: 'Kessel-Laboratorium',
    tagline: '20 Upgrades insgesamt freischalten.',
    domain: 'tech',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '20–40 Tage',
    storyHook: 'Jeder Hex-Knoten macht die Brühe ein kleines bisschen verrückter.',
    completionHeadline: '20 aktive Upgrades – dein Labor gleicht einem fröhlichen Hexenhaus!',
    rewardEur: 18000,
    rewardRnd: 30,
    rewardInf: 20,
    phases: [{ id: 'p1', title: 'Forschung', objective: '20 Upgrades freischalten', targetValue: 20, unitLabel: 'Upgrades' }],
  },
  {
    id: 'mis_forschungs_titan',
    title: 'Enzyklopädie der Brühe',
    tagline: '50 Upgrades freischalten.',
    domain: 'industrie',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '40–70 Tage',
    storyHook: 'Die Bibliothek von Alexandria hatte weniger Rezepte als du.',
    completionHeadline: '50 Upgrades freigeschaltet! Dein Entwicklungsnetz sieht aus wie ein Meisterwerk.',
    rewardEur: 55000,
    rewardRnd: 50,
    rewardInf: 35,
    trophyId: 'trophy_nodes_50',
    phases: [{ id: 'p1', title: 'Baum ausbauen', objective: '50 Upgrades besitzen', targetValue: 50, unitLabel: 'Upgrades' }],
  },
  {
    id: 'mis_npc_freund',
    title: 'Diplomat der Kelle',
    tagline: 'Freunde dich mit einem Charakter an.',
    domain: 'guru',
    category: 'snap_idea',
    widgetKind: 'sect_scale',
    durationHint: 'Offen',
    storyHook: 'Ein freundliches Gespräch (oder gute Trüffelsuppe) öffnet viele Türen.',
    completionHeadline: 'Ein wichtiger Kontakt steht jetzt offiziell auf deiner Kurzwahl!',
    rewardEur: 15000,
    rewardRnd: 18,
    rewardInf: 24,
    phases: [{ id: 'p1', title: 'Beziehung aufbauen', objective: 'Beziehungswert >= 40 bei 1 NPC erreichen', targetValue: 40, unitLabel: 'Sympathie' }],
  },
  {
    id: 'mis_weiche_reibung',
    title: 'Kreativer Widerspruch',
    tagline: 'Erzeuge 1 weiche Reibung im Kombo-Kessel.',
    domain: 'gastro',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '10–25 Tage',
    storyHook: 'Mische zwei Dinge, die eigentlich nicht zusammenpassen – genau dort wohnt der Spaß!',
    completionHeadline: 'Deine erste absurde Reibung sorgt für grandios verwirrte Kundenrezensionen!',
    rewardEur: 14000,
    rewardRnd: 22,
    rewardInf: 16,
    trophyId: 'trophy_friction_master',
    phases: [{ id: 'p1', title: 'Reibung auslösen', objective: '1 Nebenwirkung auslösen', targetValue: 1, unitLabel: 'Reibung' }],
  },
  {
    id: 'mis_brueckenbauer',
    title: 'Brückenbauer',
    tagline: 'Schalte ein Verbund-Upgrade frei.',
    domain: 'industrie',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '25–45 Tage',
    storyHook: 'Zwei völlig getrennte Welten mit einem einzigen heißen Löffel verbinden.',
    completionHeadline: 'Dein erstes Verbund-Upgrade vereint zwei Suppen-Disziplinen!',
    rewardEur: 32000,
    rewardRnd: 36,
    rewardInf: 26,
    trophyId: 'trophy_bridge',
    phases: [{ id: 'p1', title: 'Brücke bauen', objective: '1 Verbund-Upgrade freischalten', targetValue: 1, unitLabel: 'Verbund' }],
  },
  {
    id: 'mis_militaer_kantine',
    title: 'Taktische Mittagsruhe',
    tagline: 'Beliefere Generalin von Kelle.',
    domain: 'militaer',
    category: 'snap_idea',
    widgetKind: 'mech_foundry',
    durationHint: '20–35 Tage',
    storyHook: 'Die beste Strategie ist eine warme Schüssel Erbsen vor dem Abmarsch.',
    completionHeadline: 'Generalin von Kelle grüßt mit zackiger Suppenkelle!',
    rewardEur: 48000,
    rewardRnd: 28,
    rewardInf: 30,
    phases: [{ id: 'p1', title: 'Militär-Pakt', objective: '2 Militär-Upgrades freischalten', targetValue: 2, unitLabel: 'Upgrades' }],
  },
  {
    id: 'mis_globus_30',
    title: 'Weltenbummler-Netz',
    tagline: '30 aktive Filialen weltweit.',
    domain: 'industrie',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '35–60 Tage',
    storyHook: 'Überall auf dem Planeten riecht es inzwischen leicht nach Lorbeer.',
    completionHeadline: '30 Standorte dampfen rund um den Globus!',
    rewardEur: 42000,
    rewardRnd: 34,
    rewardInf: 28,
    phases: [{ id: 'p1', title: 'Weltnetz', objective: '30 Filialen betreiben', targetValue: 30, unitLabel: 'Filialen' }],
  },
  {
    id: 'mis_tag_30',
    title: 'Der erste Monat',
    tagline: '30 Tage im Kessel überstanden.',
    domain: 'gastro',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '30 Tage',
    storyHook: 'Die ersten vier Wochen entscheiden über Schürze oder Insolvenz.',
    completionHeadline: 'Ein voller Monat Suppen-Erfahrung – weiter geht die Fahrt!',
    rewardEur: 4500,
    rewardRnd: 10,
    rewardInf: 8,
    phases: [{ id: 'p1', title: 'Durchhalten', objective: 'Tag 30 erreichen', targetValue: 30, unitLabel: 'Tag' }],
  },
  {
    id: 'mis_tag_100',
    title: 'Hundert Tage Dampf',
    tagline: 'Vom Geheimtipp zur Institution.',
    domain: 'gastro',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '100 Tage',
    storyHook: '100 Tage lang kein einziger vergessener Deckel. Fast.',
    completionHeadline: 'Jubiläum an Tag 100! Es gibt Gratis-Croutons für alle.',
    rewardEur: 20000,
    rewardRnd: 25,
    rewardInf: 20,
    trophyId: 'trophy_day_100',
    phases: [{ id: 'p1', title: 'Jubiläum', objective: 'Tag 100 erreichen', targetValue: 100, unitLabel: 'Tag' }],
  },
  {
    id: 'mis_eigen_name',
    title: 'Taufpaten der Brühe',
    tagline: 'Gib deiner Signatur-Suppe einen eigenen Namen.',
    domain: 'medien',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '1 Minute',
    storyHook: 'Öffne den Kombo-Kessel und verpasse deinem Meisterwerk einen legendären Namen.',
    completionHeadline: 'Die neue Flaggschiff-Suppe sorgt bereits für Ohrwürmer!',
    rewardEur: 3500,
    rewardRnd: 8,
    rewardInf: 12,
    phases: [{ id: 'p1', title: 'Umbenennen', objective: 'Im Kombo-Kessel eigenen Namen vergeben', targetValue: 1, unitLabel: 'Name' }],
  },
  {
    id: 'mis_kapsel_regionen',
    title: 'Sechs-Regionen-Tournee',
    tagline: 'Expansion über sechs Märkte.',
    domain: 'tiefsee',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: '30–60 Tage',
    storyHook: 'Land, Meer oder Luft – Hauptsache die Schüssel kommt warm an.',
    completionHeadline: 'Sechs Weltregionen sind offiziell im Löffel-Rausch!',
    rewardEur: 38000,
    rewardRnd: 32,
    rewardInf: 28,
    phases: [{ id: 'p1', title: 'Tournee', objective: 'In 6 Regionen vertreten sein', targetValue: 6, unitLabel: 'Regionen' }],
  },
  {
    id: 'mis_review_liebling',
    title: 'Kunden-Liebling',
    tagline: 'Sammle 15 dynamische Kundenrezensionen.',
    domain: 'medien',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: 'Offen',
    storyHook: 'Echte Gäste sind die ehrlichsten Komiker der Welt.',
    completionHeadline: '15 legendäre Kundenstimmen zieren nun dein Gästebuch!',
    rewardEur: 12000,
    rewardRnd: 14,
    rewardInf: 18,
    phases: [{ id: 'p1', title: 'Stimmen sammeln', objective: '15 Kundenrezensionen auslösen', targetValue: 15, unitLabel: 'Reviews' }],
  },
  {
    id: 'mis_kasse_100k',
    title: 'Sechsstellig flüssig',
    tagline: '100.000 € sauber auf dem Konto.',
    domain: 'industrie',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: 'Offen',
    storyHook: 'Ein beruhigendes Polster für plötzliche Salzpreise oder Raketenstarts.',
    completionHeadline: '100.000 € Reserve! Der Steuerberater bestellt Schampus.',
    rewardEur: 15000,
    rewardRnd: 20,
    rewardInf: 15,
    phases: [{ id: 'p1', title: 'Liquidität', objective: '100.000 € Kassenbestand erreichen', targetValue: 100000, unitLabel: '€' }],
  },
  {
    id: 'mis_guru_frieden',
    title: 'Innere Kellen-Ruhe',
    tagline: '2 Guru-Upgrades aktivieren.',
    domain: 'guru',
    category: 'snap_idea',
    widgetKind: 'sect_scale',
    durationHint: 'Offen',
    storyHook: 'Wer die Gegenwart schlürft, fürchtet keine Konkurrenz.',
    completionHeadline: 'Zwei Guru-Weisheiten machen das ganze Bistro merklich entspannter!',
    rewardEur: 19000,
    rewardRnd: 18,
    rewardInf: 30,
    phases: [{ id: 'p1', title: 'Weisheit', objective: '2 Guru-Upgrades freischalten', targetValue: 2, unitLabel: 'Upgrades' }],
  },
  {
    id: 'mis_raum_test',
    title: 'Vor dem Abflug',
    tagline: 'Erste Raumfahrt-Forschung starten.',
    domain: 'raumfahrt',
    category: 'snap_idea',
    widgetKind: 'rocket_checklist',
    durationHint: 'Offen',
    storyHook: 'Irgendjemand muss dem Mond ja endlich vernünftiges Gulasch bringen.',
    completionHeadline: 'Die Bodenkontrolle hebt feierlich den Daumen!',
    rewardEur: 52000,
    rewardRnd: 48,
    rewardInf: 32,
    phases: [{ id: 'p1', title: 'Orbit-Basis', objective: '1 Raumfahrt-Upgrade freischalten', targetValue: 1, unitLabel: 'Node' }],
  },
  {
    id: 'mis_tiefkuehl_plus',
    title: 'Fünfzig-Tage-Stabilität',
    tagline: 'Haltbarkeit auf 50+ Tage schrauben.',
    domain: 'industrie',
    category: 'snap_idea',
    widgetKind: 'standard',
    durationHint: 'Offen',
    storyHook: 'Eine Suppe, die den Jahresurlaub überlebt, spart enorm Nerven.',
    completionHeadline: '50 Tage Haltbarkeit! Deine Vorratskammer lächelt gelassen.',
    rewardEur: 22000,
    rewardRnd: 26,
    rewardInf: 14,
    phases: [{ id: 'p1', title: 'Haltbarkeit', objective: '50 Tage Haltbarkeit erreichen', targetValue: 50, unitLabel: 'Tage' }],
  },
];

export const MISSION_MAP: Record<string, MissionDef> = Object.fromEntries(
  MISSION_DEFS.map((m) => [m.id, m])
);

export function createInitialMissionSystem(): MissionSystemState {
  return {
    active: [
      {
        defId: 'mis_erste_kette',
        phaseIndex: 0,
        progress: 0,
        paused: false,
        startedDay: 1,
      },
    ],
    completedIds: [],
    offeredIds: ['mis_oma_pur', 'mis_erste_synergie', 'mis_marken_duo', 'mis_sterne_ratte'],
    dismissedIds: [],
    lastRefreshDay: 1,
  };
}

export function acceptMission(state: GameState, defId: string): GameState {
  const prev = state.missions ?? createInitialMissionSystem();
  if (prev.active.length >= 3) return state;
  if (prev.active.some((a) => a.defId === defId)) return state;
  if (prev.completedIds.includes(defId)) return state;
  const def = MISSION_MAP[defId];
  if (!def) return state;

  const entry: ActiveMissionState = {
    defId,
    phaseIndex: 0,
    progress: 0,
    secondaryValue: def.widgetKind === 'rat_stealth' ? 18 : def.widgetKind === 'sect_scale' ? 50 : 0,
    paused: false,
    startedDay: state.day,
    checklistDone: def.widgetKind === 'rocket_checklist' ? [false, false, false, false] : undefined,
  };

  return {
    ...state,
    missions: {
      ...prev,
      active: [...prev.active, entry],
      offeredIds: prev.offeredIds.filter((id) => id !== defId),
    },
  };
}

export function cancelMission(state: GameState, defId: string): GameState {
  const prev = state.missions ?? createInitialMissionSystem();
  return {
    ...state,
    missions: {
      ...prev,
      active: prev.active.filter((a) => a.defId !== defId),
    },
  };
}

export function togglePauseMission(state: GameState, defId: string): GameState {
  const prev = state.missions ?? createInitialMissionSystem();
  return {
    ...state,
    missions: {
      ...prev,
      active: prev.active.map((a) => (a.defId === defId ? { ...a, paused: !a.paused } : a)),
    },
  };
}

export function toggleRocketChecklistItem(
  state: GameState,
  defId: string,
  idx: number
): GameState {
  const prev = state.missions ?? createInitialMissionSystem();
  return {
    ...state,
    missions: {
      ...prev,
      active: prev.active.map((a) => {
        if (a.defId !== defId || !a.checklistDone) return a;
        const nextList = a.checklistDone.map((v, i) => (i === idx ? !v : v));
        return { ...a, checklistDone: nextList, progress: nextList.filter(Boolean).length };
      }),
    },
  };
}

export function launchMissionRocket(state: GameState, defId: string): { state: GameState; news: NewsItem | null } {
  const prev = state.missions ?? createInitialMissionSystem();
  const active = prev.active.find((a) => a.defId === defId);
  if (!active) return { state, news: null };
  const def = MISSION_MAP[defId];
  if (!def) return { state, news: null };

  const completedState: GameState = {
    ...state,
    eur: state.eur + def.rewardEur,
    rnd: state.rnd + def.rewardRnd,
    inf: state.inf + def.rewardInf,
    missions: {
      ...prev,
      active: prev.active.filter((a) => a.defId !== defId),
      completedIds: Array.from(new Set([...prev.completedIds, defId])),
    },
    almanac: state.almanac
      ? {
          ...state.almanac,
          discoveredTrophies: def.trophyId
            ? Array.from(new Set([...state.almanac.discoveredTrophies, def.trophyId]))
            : state.almanac.discoveredTrophies,
          records: {
            ...state.almanac.records,
            totalRocketsLaunched: state.almanac.records.totalRocketsLaunched + 1,
          },
          unseenCount: state.almanac.unseenCount + 1,
        }
      : state.almanac,
  };

  return {
    state: completedState,
    news: {
      id: `news_rocket_${state.day}`,
      day: state.day,
      headline: def.completionHeadline,
      category: 'milestone',
    },
  };
}

function measureMissionProgress(state: GameState, def: MissionDef, active: ActiveMissionState): number {
  const activeRegions = Object.values(state.regions).filter((r) => r.facilities.length > 0).length;
  const domainNodeCount = (dom: string) =>
    state.unlockedNodes.filter((id) => NODE_MAP[id]?.domain === dom).length;

  switch (def.id) {
    case 'mis_erste_kette':
    case 'mis_flotte_12':
    case 'mis_globus_30':
      return state.placedFacilities.length;
    case 'mis_marken_duo':
    case 'mis_kapsel_regionen':
      return activeRegions;
    case 'mis_oma_pur':
    case 'mis_million_kasse':
      return Math.round(state.stats.totalRevenueEur ?? 0);
    case 'mis_erste_synergie':
    case 'mis_synergie_sammler':
      return state.activeSynergies.length;
    case 'mis_heisser_feger':
      return state.comboLab?.spicyScoville ?? 0;
    case 'mis_ameisen_zoll':
      return domainNodeCount('biologie');
    case 'mis_mafia_waschtag':
      return domainNodeCount('mafia');
    case 'mis_tiefsee_tauchgang':
      return domainNodeCount('tiefsee');
    case 'mis_tech_unicorn':
      return domainNodeCount('tech');
    case 'mis_showbiz_premiere':
      return domainNodeCount('medien');
    case 'mis_militaer_kantine':
      return domainNodeCount('militaer');
    case 'mis_guru_frieden':
      return domainNodeCount('guru');
    case 'mis_raum_test':
      return domainNodeCount('raumfahrt');
    case 'mis_markt_5':
    case 'mis_markt_25':
      return Math.floor(state.globalMarketShare);
    case 'mis_chaos_ueberleben':
      return state.chaosHistory?.length ?? 0;
    case 'mis_forschungs_sprint':
    case 'mis_forschungs_titan':
      return state.unlockedNodes.length;
    case 'mis_npc_freund':
      return Math.max(...Object.values(state.characters ?? {}).map((c) => c.relation), 0);
    case 'mis_weiche_reibung':
      return state.comboLab?.activeSideEffects.length ?? 0;
    case 'mis_brueckenbauer':
      return state.unlockedNodes.filter((id) => NODE_MAP[id]?.tileKind === 'bridge').length;
    case 'mis_tag_30':
    case 'mis_tag_100':
      return state.day;
    case 'mis_eigen_name':
      return state.comboLab?.customName ? 1 : 0;
    case 'mis_review_liebling':
      return state.reviews?.length ?? 0;
    case 'mis_kasse_100k':
      return Math.round(state.eur);
    case 'mis_tiefkuehl_plus':
      return Math.round(state.physics.shelfLifeDays);
    case 'mis_sterne_ratte':
      if (active.phaseIndex === 0) return state.placedFacilities.length;
      if (active.phaseIndex === 1) return Math.min(100, active.progress + 8);
      return active.progress + 1;
    case 'mis_arktis_strandbar':
      if (active.phaseIndex === 0) return Math.round(state.physics.flammability ?? 0);
      if (active.phaseIndex === 1) return Math.min(100, Math.round((state.domainSystems?.pyro?.arcticMeltPct ?? 0) + (active.progress + 5)));
      return active.progress + 1;
    case 'mis_loeffel_schisma':
      if (active.phaseIndex === 0) return active.progress + 1;
      return Math.round(state.inf);
    case 'mis_gulasch_mech':
      return Math.min(100, active.progress + 6);
    case 'mis_apollo_eintopf':
      return active.phaseIndex === 0 ? (active.checklistDone ?? []).filter(Boolean).length : active.progress;
    default:
      return active.progress;
  }
}

export function refreshMissionOffers(prev: MissionSystemState, day: number): string[] {
  const unavailable = new Set([
    ...prev.completedIds,
    ...prev.active.map((a) => a.defId),
  ]);
  const pool = MISSION_DEFS.filter((m) => !unavailable.has(m.id));
  if (pool.length <= 4) return pool.map((m) => m.id);
  const start = Math.abs(day * 3 + prev.completedIds.length * 5) % pool.length;
  const picks: string[] = [];
  for (let i = 0; i < 4; i++) {
    picks.push(pool[(start + i * 2) % pool.length].id);
  }
  return Array.from(new Set(picks));
}

export function tickMissionSystem(state: GameState): { state: GameState; news: NewsItem[] } {
  const prev = state.missions ?? createInitialMissionSystem();
  const news: NewsItem[] = [];
  const remaining: ActiveMissionState[] = [];
  const completedIds = [...prev.completedIds];
  let eur = state.eur;
  let rnd = state.rnd;
  let inf = state.inf;
  const trophies = new Set(state.almanac?.discoveredTrophies ?? []);
  let unseen = state.almanac?.unseenCount ?? 0;

  for (const active of prev.active) {
    const def = MISSION_MAP[active.defId];
    if (!def) continue;
    if (active.paused) {
      remaining.push(active);
      continue;
    }

    const phase = def.phases[active.phaseIndex];
    if (!phase) continue;
    const nextVal = measureMissionProgress(state, def, active);

    // Subtle secondary widget motion (rat stealth % / sect balance)
    const nextSecondary =
      def.widgetKind === 'rat_stealth'
        ? Math.max(8, Math.min(39, 15 + ((state.day * 7) % 22)))
        : def.widgetKind === 'sect_scale'
        ? Math.max(25, Math.min(75, 50 + Math.round(Math.sin(state.day * 0.25) * 18)))
        : active.secondaryValue;

    if (nextVal >= phase.targetValue) {
      if (active.phaseIndex < def.phases.length - 1) {
        remaining.push({
          ...active,
          phaseIndex: active.phaseIndex + 1,
          progress: 0,
          secondaryValue: nextSecondary,
        });
        news.push({
          id: `news_mis_phase_${def.id}_${active.phaseIndex}_${state.day}`,
          day: state.day,
          headline: `Projekt „${def.title}“: Phase ${active.phaseIndex + 2} gestartet!`,
          category: 'milestone',
        });
      } else {
        // Completed!
        completedIds.push(def.id);
        eur += def.rewardEur;
        rnd += def.rewardRnd;
        inf += def.rewardInf;
        if (def.trophyId) {
          trophies.add(def.trophyId);
          unseen += 1;
        }
        news.push({
          id: `news_mis_done_${def.id}_${state.day}`,
          day: state.day,
          headline: def.completionHeadline,
          category: 'milestone',
        });
      }
    } else {
      remaining.push({
        ...active,
        progress: nextVal,
        secondaryValue: nextSecondary,
      });
    }
  }

  const shouldRefresh =
    prev.offeredIds.length < 3 || state.day - prev.lastRefreshDay >= 15;

  const nextMissions: MissionSystemState = {
    ...prev,
    active: remaining,
    completedIds,
    offeredIds: shouldRefresh
      ? refreshMissionOffers({ ...prev, active: remaining, completedIds }, state.day)
      : prev.offeredIds,
    lastRefreshDay: shouldRefresh ? state.day : prev.lastRefreshDay,
  };

  return {
    state: {
      ...state,
      eur,
      rnd,
      inf,
      missions: nextMissions,
      almanac: state.almanac
        ? {
            ...state.almanac,
            discoveredTrophies: Array.from(trophies),
            unseenCount: unseen,
          }
        : state.almanac,
    },
    news,
  };
}
