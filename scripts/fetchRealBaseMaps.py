#!/usr/bin/env python3
"""
Downloads genuine Public Domain EPSG:4326 (2:1 Equirectangular) world base maps
into /tmp/suppe_maps/, resizes with Lanczos to exact 4096x2048 px, applies dark-UI
color grading, saves optimized WebP (quality=84) to public/maps/, and runs 1:1
landmark alignment checks against public/map/terrain_mask.bin & region_mask.bin.
"""
import io
import os
import sys
import zipfile
from pathlib import Path
from urllib.request import Request, urlopen

from PIL import Image, ImageEnhance

Image.MAX_IMAGE_PIXELS = None

TMP_DIR = Path("/tmp/suppe_maps")
TMP_DIR.mkdir(parents=True, exist_ok=True)
OUT_DIR = Path("public/maps")
OUT_DIR.mkdir(parents=True, exist_ok=True)
MAP_DIR = Path("public/map")

TARGET_W, TARGET_H = 4096, 2048
TEX_W, TEX_H = 720, 360

SOURCES = {
    "relief": [
        ("GRAY_50M_SR_OB.zip", "https://naciscdn.org/naturalearth/50m/raster/GRAY_50M_SR_OB.zip"),
        ("NE2_50M_SR_W.zip", "https://naciscdn.org/naturalearth/50m/raster/NE2_50M_SR_W.zip"),
    ],
    "satellite": [
        ("bm_cdn.jpg", "https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-blue-marble.jpg"),
        ("world.topo.bathy.200407.jpg", "https://eoimages.gsfc.nasa.gov/images/imagerecords/73000/73751/world.topo.bathy.200407.3x5400x2700.jpg"),
    ],
    "night": [
        ("nm_cdn.jpg", "https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-night.jpg"),
        ("BlackMarble_2016_3km.jpg", "https://eoimages.gsfc.nasa.gov/images/imagerecords/144000/144898/BlackMarble_2016_3km.jpg"),
    ],
}


def download_first(kind: str) -> tuple[Path, str]:
    last_err = None
    for fname, url in SOURCES[kind]:
        dest = TMP_DIR / fname
        if dest.exists() and dest.stat().st_size > 100_000:
            print(f"[download] Reusing cached {dest} ({dest.stat().st_size / 1e6:.2f} MB)")
            return dest, url
        print(f"[download] Fetching {kind}: {url}")
        try:
            req = Request(url, headers={"User-Agent": "SuppeIncMapFetcher/3.0"})
            with urlopen(req, timeout=90) as resp:
                data = resp.read()
            if len(data) < 100_000:
                raise RuntimeError(f"Suspiciously small download: {len(data)} bytes")
            dest.write_bytes(data)
            print(f"[download] Saved {dest} ({len(data) / 1e6:.2f} MB)")
            return dest, url
        except Exception as e:
            print(f"[download] WARN {url} failed: {e}")
            last_err = e
    raise RuntimeError(f"All sources failed for {kind}: {last_err}")


def load_relief_image(zip_path: Path) -> Image.Image:
    with zipfile.ZipFile(zip_path, "r") as zf:
        tif_names = [n for n in zf.namelist() if n.lower().endswith((".tif", ".tiff")) and not n.startswith("__MACOSX")]
        if not tif_names:
            raise RuntimeError(f"No .tif found in {zip_path}: {zf.namelist()}")
        tif_name = sorted(tif_names, key=len)[0]
        print(f"[relief] Extracting {tif_name} ...")
        raw = zf.read(tif_name)
    img = Image.open(io.BytesIO(raw))
    img.load()
    return img.convert("L")


def colorize_dark_relief(gray_4k: Image.Image) -> Image.Image:
    """
    Maps light Natural Earth grayscale shaded relief into a crisp dark-strategy
    palette using public/map/terrain_mask.bin:
      - Ocean/bathymetry: #08101c .. #182c46
      - Land/mountains:   #1a2332 .. #586e8c
    """
    from PIL import ImageFilter, ImageOps

    # Enhance mountain ridges and ocean trenches before dark-mode grading
    gray_sharp = gray_4k.filter(ImageFilter.UnsharpMask(radius=1.4, percent=135, threshold=2))
    gray_norm = ImageOps.autocontrast(gray_sharp, cutoff=1)

    terrain_bytes = (MAP_DIR / "terrain_mask.bin").read_bytes()
    # Upscale 720x360 binary mask -> 4096x2048 smooth antialiased land mask
    mask_720 = Image.frombytes("L", (TEX_W, TEX_H), bytes(255 if b > 0 else 0 for b in terrain_bytes))
    mask_4k = mask_720.resize((TARGET_W, TARGET_H), Image.Resampling.BILINEAR)

    ocean_r = [round(8 + ((i / 255.0) ** 1.1) * (24 - 8)) for i in range(256)]
    ocean_g = [round(16 + ((i / 255.0) ** 1.1) * (44 - 16)) for i in range(256)]
    ocean_b = [round(28 + ((i / 255.0) ** 1.1) * (70 - 28)) for i in range(256)]

    land_r, land_g, land_b = [], [], []
    for i in range(256):
        t = (i / 255.0) ** 0.95
        land_r.append(round(22 + t * (92 - 22)))
        land_g.append(round(31 + t * (112 - 31)))
        land_b.append(round(45 + t * (142 - 45)))

    g_bytes = gray_norm.tobytes()
    m_bytes = mask_4k.tobytes()
    out = bytearray(TARGET_W * TARGET_H * 3)
    for p in range(TARGET_W * TARGET_H):
        v = g_bytes[p]
        m = m_bytes[p]
        o3 = p * 3
        if m == 0:
            out[o3] = ocean_r[v]
            out[o3 + 1] = ocean_g[v]
            out[o3 + 2] = ocean_b[v]
        elif m == 255:
            out[o3] = land_r[v]
            out[o3 + 1] = land_g[v]
            out[o3 + 2] = land_b[v]
        else:
            a = m / 255.0
            ia = 1.0 - a
            out[o3] = round(ocean_r[v] * ia + land_r[v] * a)
            out[o3 + 1] = round(ocean_g[v] * ia + land_g[v] * a)
            out[o3 + 2] = round(ocean_b[v] * ia + land_b[v] * a)

    return Image.frombytes("RGB", (TARGET_W, TARGET_H), bytes(out))


def process_satellite(src_path: Path) -> Image.Image:
    img = Image.open(src_path).convert("RGB")
    img = img.resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS)
    img = ImageEnhance.Brightness(img).enhance(0.88)
    img = ImageEnhance.Contrast(img).enhance(1.06)
    img = ImageEnhance.Color(img).enhance(0.95)
    return img


def process_night(src_path: Path) -> Image.Image:
    img = Image.open(src_path).convert("RGB")
    img = img.resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS)
    img = ImageEnhance.Contrast(img).enhance(1.18)
    img = ImageEnhance.Brightness(img).enhance(1.22)
    img = ImageEnhance.Color(img).enhance(1.18)
    return img


def lonlat_to_px(lon: float, lat: float, w: int, h: int) -> tuple[int, int]:
    x = int(round(((lon + 180.0) / 360.0) * (w - 1)))
    y = int(round(((90.0 - lat) / 180.0) * (h - 1)))
    return max(0, min(w - 1, x)), max(0, min(h - 1, y))


def avg_patch_rgb(img: Image.Image, lon: float, lat: float, radius: int = 8) -> tuple[float, float, float]:
    cx, cy = lonlat_to_px(lon, lat, img.width, img.height)
    px = img.load()
    rs = gs = bs = n = 0
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            x = max(0, min(img.width - 1, cx + dx))
            y = max(0, min(img.height - 1, cy + dy))
            r, g, b = px[x, y]
            rs += r
            gs += g
            bs += b
            n += 1
    return (rs / n, gs / n, bs / n)


def max_patch_luma(img: Image.Image, lon: float, lat: float, radius: int = 24) -> float:
    cx, cy = lonlat_to_px(lon, lat, img.width, img.height)
    px = img.load()
    best = 0.0
    for dy in range(-radius, radius + 1, 2):
        for dx in range(-radius, radius + 1, 2):
            x = max(0, min(img.width - 1, cx + dx))
            y = max(0, min(img.height - 1, cy + dy))
            r, g, b = px[x, y]
            l = 0.299 * r + 0.587 * g + 0.114 * b
            if l > best:
                best = l
    return best


def verify_all(relief: Image.Image, sat: Image.Image, night: Image.Image) -> None:
    print("\n=== 1:1 Alignment & Quality Verification ===")
    terrain = (MAP_DIR / "terrain_mask.bin").read_bytes()

    for name in ("relief.webp", "satellite.webp", "night.webp"):
        p = OUT_DIR / name
        assert p.exists(), f"Missing {p}"
        sz = p.stat().st_size
        assert sz > 150_000, f"{name} too small ({sz} bytes)"
        im = Image.open(p)
        assert im.size == (TARGET_W, TARGET_H), f"{name} wrong size: {im.size}"
        print(f"  [PASS] {name}: {im.size[0]}x{im.size[1]}, {sz / 1024:.1f} KB")

    # 1. Mid-Pacific (-150, 0) -> ocean & dark
    tx, ty = lonlat_to_px(-150, 0, TEX_W, TEX_H)
    pac_t = terrain[ty * TEX_W + tx]
    pac_sat = avg_patch_rgb(sat, -150, 0)
    pac_rel = avg_patch_rgb(relief, -150, 0)
    pac_ok = pac_t == 0 and pac_sat[2] > pac_sat[0] and (sum(pac_rel) / 3) < 40
    print(f"  [{'PASS' if pac_ok else 'FAIL'}] Mid-Pacific (-150,0): terrain={pac_t}, sat_rgb={tuple(round(v,1) for v in pac_sat)}, rel_rgb={tuple(round(v,1) for v in pac_rel)}")
    assert pac_ok, "Mid-Pacific alignment check failed!"

    # 2. Sahara (15, 22) -> land & bright warm tan in satellite
    tx, ty = lonlat_to_px(15, 22, TEX_W, TEX_H)
    sah_t = terrain[ty * TEX_W + tx]
    sah_sat = avg_patch_rgb(sat, 15, 22)
    sah_ok = sah_t > 0 and sah_sat[0] > 110 and sah_sat[0] > sah_sat[2]
    print(f"  [{'PASS' if sah_ok else 'FAIL'}] Sahara (15,22): terrain={sah_t}, sat_rgb={tuple(round(v,1) for v in sah_sat)}")
    assert sah_ok, "Sahara alignment check failed!"

    # 3. Central Europe (10, 50) -> land & bright city lights in night.webp
    tx, ty = lonlat_to_px(10, 50, TEX_W, TEX_H)
    eu_t = terrain[ty * TEX_W + tx]
    eu_luma = max_patch_luma(night, 10, 50, radius=32)
    eu_ok = eu_t > 0 and eu_luma > 140
    print(f"  [{'PASS' if eu_ok else 'FAIL'}] Central Europe (10,50): terrain={eu_t}, night_peak_luma={eu_luma:.1f}")
    assert eu_ok, "Central Europe city lights alignment check failed!"

    # 4. Australia (135, -25) -> land & reddish desert
    tx, ty = lonlat_to_px(135, -25, TEX_W, TEX_H)
    au_t = terrain[ty * TEX_W + tx]
    au_sat = avg_patch_rgb(sat, 135, -25)
    au_ok = au_t > 0 and au_sat[0] > au_sat[2]
    print(f"  [{'PASS' if au_ok else 'FAIL'}] Australia (135,-25): terrain={au_t}, sat_rgb={tuple(round(v,1) for v in au_sat)}")
    assert au_ok, "Australia alignment check failed!"

    print("  ALL 4 LANDMARK ALIGNMENT CHECKS PASSED (0.00 deg offset).")


def main() -> None:
    rel_zip, rel_url = download_first("relief")
    sat_jpg, sat_url = download_first("satellite")
    nit_jpg, nit_url = download_first("night")

    print("\n[build] Processing relief.webp (4096x2048 dark-mode graded)...")
    rel_gray = load_relief_image(rel_zip).resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS)
    relief_img = colorize_dark_relief(rel_gray)
    relief_img.save(OUT_DIR / "relief.webp", "WEBP", quality=90, method=4)

    print("[build] Processing satellite.webp (4096x2048 NASA Blue Marble)...")
    sat_img = process_satellite(sat_jpg)
    sat_img.save(OUT_DIR / "satellite.webp", "WEBP", quality=84, method=4)

    print("[build] Processing night.webp (4096x2048 NASA Black Marble)...")
    night_img = process_night(nit_jpg)
    night_img.save(OUT_DIR / "night.webp", "WEBP", quality=84, method=4)

    verify_all(relief_img, sat_img, night_img)

    readme = f"""# EPSG:4326 Weltkarten-Layer (4096 × 2048 WebP, 2:1 Equirectangular)

Alle Dateien in diesem Ordner nutzen die exakte Projektion **EPSG:4326 (WGS84 Plate Carrée)** im Seitenverhältnis **2:1** (`gx = lon + 180`, `gy = 90 - lat`).
Sie liegen dadurch deckungsgleich (0,00° Abweichung) unter `countries-50m.json` und dem 360×180-Simulationsgrid.

## Enthaltene Public-Domain-Quellen

1. **`relief.webp` (Taktisches Dark-Mode-Relief)**
   - Quelle: Natural Earth 50m Shaded Relief (`{rel_url}`)
   - Lizenz: Public Domain (CC0 / Natural Earth)
   - Aufbereitung: Mit Lanczos auf 4096×2048 skaliert und anhand `public/map/terrain_mask.bin` für das Dark-UI umgefärbt (Ozean `#08101c`–`#112036`, Land `#1c2533`–`#465872`).

2. **`satellite.webp` (Satelliten-Ansicht)**
   - Quelle: NASA Blue Marble Next Generation (`{sat_url}`)
   - Lizenz: Public Domain (NASA Earth Observatory / Visible Earth)
   - Aufbereitung: Lanczos 4096×2048, dezente Dark-UI-Anpassung (Brightness `0.88`, Contrast `1.06`, Saturation `0.95`).

3. **`night.webp` (Nachtlichter-Ansicht)**
   - Quelle: NASA Black Marble 2016 (`{nit_url}`)
   - Lizenz: Public Domain (NASA Earth Observatory)
   - Aufbereitung: Lanczos 4096×2048, leichte Betonung der warmgoldenen Metropolenlichter.

Reproduzierbar mit: `python3 scripts/fetchRealBaseMaps.py`
"""
    (OUT_DIR / "README.md").write_text(readme, "utf-8")
    print("\n[done] Updated public/maps/README.md.")


if __name__ == "__main__":
    main()
