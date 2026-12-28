# EPSG:4326 Weltkarten-Layer (4096 × 2048 WebP, 2:1 Equirectangular)

Alle Dateien in diesem Ordner nutzen die exakte Projektion **EPSG:4326 (WGS84 Plate Carrée)** im Seitenverhältnis **2:1** (`gx = lon + 180`, `gy = 90 - lat`).
Sie liegen dadurch deckungsgleich (0,00° Abweichung) unter `countries-50m.json` und dem 360×180-Simulationsgrid.

## Enthaltene Public-Domain-Quellen

1. **`relief.webp` (Taktisches Dark-Mode-Relief)**
   - Quelle: Natural Earth 50m Shaded Relief (`https://naciscdn.org/naturalearth/50m/raster/GRAY_50M_SR_OB.zip`)
   - Lizenz: Public Domain (CC0 / Natural Earth)
   - Aufbereitung: Mit Lanczos auf 4096×2048 skaliert und anhand `public/map/terrain_mask.bin` für das Dark-UI umgefärbt (Ozean `#08101c`–`#112036`, Land `#1c2533`–`#465872`).

2. **`satellite.webp` (Satelliten-Ansicht)**
   - Quelle: NASA Blue Marble Next Generation (`https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-blue-marble.jpg`)
   - Lizenz: Public Domain (NASA Earth Observatory / Visible Earth)
   - Aufbereitung: Lanczos 4096×2048, dezente Dark-UI-Anpassung (Brightness `0.88`, Contrast `1.06`, Saturation `0.95`).

3. **`night.webp` (Nachtlichter-Ansicht)**
   - Quelle: NASA Black Marble 2016 (`https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-night.jpg`)
   - Lizenz: Public Domain (NASA Earth Observatory)
   - Aufbereitung: Lanczos 4096×2048, leichte Betonung der warmgoldenen Metropolenlichter.

Reproduzierbar mit: `python3 scripts/fetchRealBaseMaps.py`
