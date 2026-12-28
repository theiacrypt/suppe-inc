import type { TabId } from '../types/game';

export interface TourStep {
  id: string;
  title: string;
  text: string;
  tip?: string;
  target?: string; // CSS selector, typically [data-tour="..."]
  view?: 'map' | 'upgrades';
  subTab?: TabId;
}

export interface TourDef {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  steps: TourStep[];
}

export const TOURS: TourDef[] = [
  {
    id: 'quickstart',
    title: 'Schnellstart-Tour',
    subtitle: 'In 7 Schritten vom ersten Suppenstand zum globalen Kessel-Imperium.',
    badge: 'Empfohlen',
    steps: [
      {
        id: 'qs_welcome',
        title: 'Willkommen bei Suppe Inc.!',
        text: 'Diese kurze Spotlight-Tour zeigt dir die wichtigsten Werkzeuge auf einen Blick. Die Simulation ist während der Tour automatisch pausiert.',
        tip: 'Du kannst alle Touren jederzeit über den „?“-Button oben im HUD erneut öffnen.',
        view: 'map',
      },
      {
        id: 'qs_resources',
        title: 'Deine Konzern-Kennzahlen',
        text: 'Oben siehst du Kasse (€), Forschung (F&E), Einfluss (INF) sowie deinen globalen Marktanteil. F&E und INF schalten nicht nur den Skill-Tree frei, sondern auch Spezialrollen und Module für deine Filialen.',
        tip: 'Wenn dein Tagesgewinn steigt, lohnt es sich oft zuerst in eine zweite Filiale zu investieren.',
        target: '[data-tour="hud-resources"]',
        view: 'map',
      },
      {
        id: 'qs_authorities',
        title: 'Behörden-Aufmerksamkeit',
        text: 'Hygiene, Konkurrenz und dunkle Geschäfte steigern den Behördendruck. Erreicht er 100 %, droht kein Game Over, sondern ein turbulenter Fail-Forward-Chaos-Arc.',
        tip: 'Mit überschüssigem Einfluss (INF) kannst du aktiv Krisen-PR & Lobbying starten.',
        target: '[data-tour="hud-authorities"]',
        view: 'map',
      },
      {
        id: 'qs_buildbar',
        title: 'Auswahl-Modus vs. Bauen',
        text: 'Standardmäßig bist du im „Auswählen“-Modus: Klicke auf jede beliebige Filiale, um sie zu bearbeiten, aufzuwerten oder ihr eine Rolle zu geben. Wähle erst dann ein Gebäude, wenn du neu bauen willst.',
        tip: 'Drücke ESC oder mache einen Rechtsklick auf die Karte, um sofort wieder in den Auswahl-Modus zu springen.',
        target: '[data-tour="build-bar-select"]',
        view: 'map',
      },
      {
        id: 'qs_map',
        title: 'Präzise Weltkarte',
        text: 'Zoome tief hinein, um Stände, Food-Trucks oder Bistros kilometergenau in Städten zu platzieren. Die Karte verzieht sich beim Öffnen von Panels nicht mehr.',
        tip: 'Realistische Einzugsradien: Ein Stand versorgt ~35 km, ein Food-Truck ~85 km – vermeide unnötige Überlappung.',
        target: '[data-tour="world-map"]',
        view: 'map',
      },
      {
        id: 'qs_upgrades',
        title: 'Skill-Tree & Synergien',
        text: 'Über diesen Button öffnest du die drei Hex-Trees: Rezept, Infrastruktur und Specials. Viele Nodes kombinieren sich zu starken Synergien oder schalten Module & geheime Domänen frei.',
        tip: 'Achte auf das regionale Kapazitäts-Limit: Nur forschen ohne neue Filialen bremst deinen Marktanteil aus.',
        target: '[data-tour="hud-upgrades-btn"]',
        view: 'map',
      },
      {
        id: 'qs_speed',
        title: 'Tempo & Pause',
        text: 'Steuere hier Pause sowie 1×, 2× oder 4× Spielgeschwindigkeit. Viel Erfolg – die Welt wartet auf ihren nächsten Löffel!',
        target: '[data-tour="hud-speed"]',
        view: 'map',
      },
    ],
  },
  {
    id: 'facilities_roles',
    title: 'Filialen, Module & Rollen',
    subtitle: 'Werte bestehende Gebäude auf, weise Spezialrollen zu und nutze F&E/INF sinnvoll.',
    badge: 'Neu in v4.2',
    steps: [
      {
        id: 'fr_select',
        title: 'In den Auswahl-Modus wechseln',
        text: 'Stelle sicher, dass „Auswählen“ aktiv ist (kein Bau-Tool gewählt). Klicke anschließend auf einen Pin auf der Karte oder einen Eintrag im Regionspanel.',
        target: '[data-tour="build-bar-select"]',
        view: 'map',
      },
      {
        id: 'fr_inspector',
        title: 'Der Filial-Inspector',
        text: 'Im Inspector kannst du jede Filiale umbenennen, ihre echte Tages-P&L (Umsatz, Miete, Personal, Verderb, Kannibalisierung) prüfen und direkt zum versorgenden Hub springen.',
        tip: 'Nicht mehr rentable Kleinstände kannst du mit 55 % Rückerstattung abreißen.',
        target: '[data-tour="facility-inspector"]',
        view: 'map',
      },
      {
        id: 'fr_upgrade',
        title: 'Tier-Upgrade vor Ort',
        text: 'Statt 70 kleine Stände anzuhäufen, kannst du Stand → Dreirad → Food-Truck → Bistro → Diner → Flagship → Mega-Kuppel direkt vor Ort aufwerten. Name und Module bleiben erhalten.',
        tip: 'Größere Gebäude arbeiten günstiger pro Portion und sparen Overhead!',
        view: 'map',
      },
      {
        id: 'fr_roles',
        title: 'Spezialrollen zuweisen',
        text: 'Gib strategischen Standorten besondere Rollen: z. B. das „Sekten-Hauptquartier“ (Guru), die „Schatten-Waschküche“ (Mafia), ein „Gourmet-Flaggschiff“, „F&E-Versuchsküche“ oder „PR-Zentrale“.',
        tip: 'Schatten-Waschküchen lösen Schwarzgeld-Staus schon im Midgame ohne 680k-Hürde.',
        view: 'map',
      },
      {
        id: 'fr_modules',
        title: 'Module = Upgrades für Upgrades',
        text: 'Abhängig von der Gebäudestufe hat jede Filiale 1–3 Modul-Slots (z. B. Kühl-Puffer, Allwetter-Heizung, App-Terminal, Solar-Kessel, Hinterzimmer-Safe oder Hub-Turbo-Flotte).',
        tip: 'Module kosten € + F&E/INF und verwandeln überschüssige Forschung in handfeste Marge.',
        view: 'upgrades',
        subTab: 'infrastruktur',
      },
    ],
  },
  {
    id: 'logistics_pricing',
    title: 'Logistik, Hubs & Preise',
    subtitle: 'Halte deine Lieferketten grün, steuere Auto-Expansion und schütze deine Marge.',
    badge: 'Strategie',
    steps: [
      {
        id: 'lp_radii',
        title: 'Realistische Einzugsgebiete',
        text: 'Kleine Stände (~35 km) und Food-Trucks (~85 km) versorgen echte Städte statt halber Kontinente. Die gestrichelten großen Ringe gehören ausschließlich zu Liefer-Hubs.',
        target: '[data-tour="world-map"]',
        view: 'map',
      },
      {
        id: 'lp_hubs',
        title: 'Load-Balancing bei Hubs',
        text: 'Zentralküchen (1.550 km) und Großküchen (2.850 km) teilen sich die Last automatisch: Läuft ein Hub über 85 %, fließen neue Filialen zum nächstfreien Hub über.',
        tip: 'Baue Hubs erst, wenn eine Region mehr als 3 Kleinstände oder große Bistros braucht.',
        view: 'upgrades',
        subTab: 'infrastruktur',
      },
      {
        id: 'lp_auto',
        title: 'Auto-Expansion pausierbar',
        text: 'Sobald du Franchise-Automatik freischaltest, erscheint oben ein Auto-Toggle. Du kannst den Auto-Expander jederzeit pausieren, wenn du gezielt sparen oder umbauen willst.',
        target: '[data-tour="hud-resources"]',
        view: 'map',
      },
      {
        id: 'lp_price',
        title: 'Preise aktiv steuern',
        text: 'Steigen Mieten & Löhne bei hohem Marktanteil, drehe im Regionspanel den Preisregler vorsichtig nach oben – besonders wenn dein Sucht- oder Gourmet-Wert hoch ist.',
        tip: 'Sinkt die Konzernmarge unter 10 %, hilft oft eine Kombination aus Preis + Tier-Upgrade.',
        target: '[data-tour="region-price"]',
        view: 'map',
      },
      {
        id: 'lp_synergy',
        title: 'Rezept- & Infrastruktur-Synergien',
        text: 'Im Skill-Tree sorgen passende Kombinationen für spürbare Cross-Tree-Synergien. Schaue regelmäßig in den Codex, welche Tags sich gut ergänzen.',
        target: '[data-tour="skill-tree-canvas"]',
        view: 'upgrades',
        subTab: 'rezept',
      },
    ],
  },
  {
    id: 'crises_secrets',
    title: 'Krisen, Behörden & Secrets',
    subtitle: 'Behalte Druckspeicher im Griff und nutze geheime Domänen klug.',
    badge: 'Fortgeschritten',
    steps: [
      {
        id: 'cs_auth',
        title: 'Behörden-Druck verstehen',
        text: 'Steigende Fahndung, Hygiene oder Konkurrenz füllen die Druckbalken. Ab 58 % steigt die Behörden-Aufmerksamkeit täglich an – rechtzeitig gegensteuern lohnt sich.',
        target: '[data-tour="hud-authorities"]',
        view: 'map',
      },
      {
        id: 'cs_lobby',
        title: 'INF-Lobbying als aktiver Konter',
        text: 'Mit 120 Einfluss (INF) kannst du im HUD alle 15 Tage „Krisen-PR & Lobbying“ auslösen: -14 Behörden-Aufmerksamkeit und -20 Fahndungsdruck auf Knopfdruck.',
        target: '[data-tour="hud-authorities"]',
        view: 'map',
      },
      {
        id: 'cs_secrets',
        title: 'Geheim-Domänen & Risiken',
        text: 'Mafia (Schwarzgeld), Guru (Kult-Aussteiger), Militär, Biologie, Raumfahrt, Pyro & Explosiv bringen eigene Stärken und Gegenmittel mit – achte auf Waschküchen und Medienkontrolle.',
        target: '[data-tour="skill-tree-canvas"]',
        view: 'upgrades',
        subTab: 'specials',
      },
      {
        id: 'cs_failforward',
        title: 'Kein klassisches Game Over',
        text: 'Bei 100 % Behörden-Aufmerksamkeit erwartet dich ein unterhaltsamer Chaos-Arc (z. B. Zwangsumfirmierung) statt abruptem Spielende. Alles wird im Almanach und in der Telemetrie festgehalten.',
        view: 'map',
      },
    ],
  },
];

export const TOUR_MAP: Record<string, TourDef> = Object.fromEntries(
  TOURS.map((t) => [t.id, t])
);
