# Suppe Inc. (Suppenstudios Edition)

Ein **100 % deterministisches** Browser-Strategiespiel im Stil eines globalen Konzern- und Logistik-Dashboards. Übernimm mit einer klaren Gemüsebrühe den weltweiten Lebensmittelmarkt – über Gastronomie, Industrie, Militär, Unterwelt, Biologie-Schwärme, Wellness-Kult oder Raumfahrt.

Live: [https://inc.suppenstudios.work](https://inc.suppenstudios.work)

## Features
- **309 Hex-Upgrades** in drei miteinander verzahnten Skill-Trees (`Rezept`, `Infrastruktur`, `Specials` – je 103 Nodes, 0 Koordinaten-Kollisionen, 0 Zyklen)
- **5 Suppen-Physikwerte** (*Haltbarkeit*, *Temperatur-Profil*, *Transport-Stabilität*, *Nährwert*, *Natürlichkeit vs. Suchtfaktor*) mit harten Logistik-Schwellen
- **24 System-Tags & 45 benannte Cross-Tree-Synergien**
- **28 Weltkarten-Regionen** auf einer interaktiven SVG-Weltkarte (Zoom/Pan, Choroplethen-Färbung, animierte Logistik-Routen, manueller Bau-Modus)
- **8 deterministische Druckspeicher** (4 Krisen + 4 Domänen-Tore), Frühwarnungen ab 65 %, Causal Event Queue & **ZERO `Math.random()`**
- **32+ deterministische Events** mit Zahnrad-Konter-Optionen
- **Suopdeutsche Zeitung** News-Ticker mit 80+ kontextsensitiven Meldungen
- **30 Erfolge**, **Synergie-Codex**, prozeduraler Web-Audio-Synth und 3 lokale Speicherplätze + Autosave

## Entwicklung & Validierung
```bash
npm install
npm run validate    # Graph-Check, 0 Kollisionen, 0 Zyklen, 0 Math.random, Headless-Tests
npm run typecheck   # TypeScript Strict Check
npm run build       # Produktions-Build nach dist/
npm run dev         # Lokaler Entwicklungsserver
```

## Tech-Stack
React 19 · TypeScript · Vite · Tailwind CSS v4 · Lucide Icons · Web Audio API · Cloudflare Pages/Workers Static Assets
