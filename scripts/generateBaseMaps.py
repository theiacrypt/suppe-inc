#!/usr/bin/env python3
"""
Generates 1440x720 (2:1 EPSG:4326 Equirectangular) offline base map layers
from public/map/*.bin and cities_lod.json into public/maps/:
  - relief.webp    (Dark Tactical Shaded Relief)
  - satellite.webp (Biome Satellite View)
  - night.webp     (Earth at Night / City Lights)
"""
import json
import math
import os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

MAP_DIR = Path("public/map")
OUT_DIR = Path("public/maps")
OUT_DIR.mkdir(parents=True, exist_ok=True)

TEX_W, TEX_H = 720, 360
OUT_W, OUT_H = 1440, 720

terrain = (MAP_DIR / "terrain_mask.bin").read_bytes()
pop = (MAP_DIR / "population.bin").read_bytes()
temp_jan = (MAP_DIR / "temp_01.bin").read_bytes()
temp_jul = (MAP_DIR / "temp_07.bin").read_bytes()
cities = json.loads((MAP_DIR / "cities_lod.json").read_text("utf-8"))

# Build smooth relief, satellite, night images at 720x360 first then upscale with lanczos/bicubic + crisp city lights
relief_img = Image.new("RGB", (TEX_W, TEX_H))
sat_img = Image.new("RGB", (TEX_W, TEX_H))
night_img = Image.new("RGB", (TEX_W, TEX_H))

rp = relief_img.load()
sp = sat_img.load()
np_ = night_img.load()

def pseudo_elev(gx, gy, t):
    if t == 0:
        # slight bathymetry variation
        return 0.0
    n = (
        math.sin(gx * 0.17 + gy * 0.11) * 0.35
        + math.sin(gx * 0.43 - gy * 0.29) * 0.2
        + math.cos(gx * 0.08 + gy * 0.37) * 0.25
    )
    base = {1: 0.15, 2: 0.35, 3: 0.9, 4: 0.45, 5: 0.55}.get(t, 0.3)
    return base + n * (0.28 if t == 3 else 0.12)

elev = [pseudo_elev(x, y, terrain[y * TEX_W + x]) for y in range(TEX_H) for x in range(TEX_W)]

for gy in range(TEX_H):
    lat = 90.0 - (gy + 0.5) * 0.5
    abs_lat = abs(lat)
    for gx in range(TEX_W):
        idx = gy * TEX_W + gx
        t = terrain[idx]
        p = pop[idx] / 255.0
        t_avg = ((temp_jan[idx] + temp_jul[idx]) * 0.5) / 255.0 * 75.0 - 30.0  # approx C

        # Hillshade
        e_l = elev[gy * TEX_W + max(0, gx - 1)]
        e_r = elev[gy * TEX_W + min(TEX_W - 1, gx + 1)]
        e_u = elev[max(0, gy - 1) * TEX_W + gx]
        e_d = elev[min(TEX_H - 1, gy + 1) * TEX_W + gx]
        shade = max(-0.5, min(0.6, ((e_l - e_r) + (e_u - e_d)) * 1.4))

        if t == 0:
            # Ocean bathymetry gradient
            near_land = (
                terrain[gy * TEX_W + max(0, gx - 1)] != 0
                or terrain[gy * TEX_W + min(TEX_W - 1, gx + 1)] != 0
                or terrain[max(0, gy - 1) * TEX_W + gx] != 0
                or terrain[min(TEX_H - 1, gy + 1) * TEX_W + gx] != 0
                or terrain[gy * TEX_W + max(0, gx - 2)] != 0
                or terrain[gy * TEX_W + min(TEX_W - 1, gx + 2)] != 0
            )
            polar = max(0.0, (abs_lat - 65.0) / 25.0)
            wave = math.sin(gx * 0.09 + gy * 0.07) * 3.0
            # Relief (dark slate ocean)
            rc = 16 + (10 if near_land else 0) + int(wave * 0.6)
            gc = 24 + (12 if near_land else 0) + int(wave * 0.7)
            bc = 36 + (16 if near_land else 0) + int(wave)
            rp[gx, gy] = (rc, gc, bc)

            # Satellite ocean (deep navy -> shelf teal)
            sr = 10 + (12 if near_land else 0) + int(polar * 25)
            sg = 28 + (28 if near_land else 0) + int(polar * 28) + int(wave * 0.8)
            sb = 56 + (34 if near_land else 0) + int(polar * 22) + int(wave)
            sp[gx, gy] = (sr, sg, sb)

            # Night ocean (near black blue)
            np_[gx, gy] = (4, 8, 16)
        else:
            # Relief (tactical dark gray-slate shaded)
            base_val = {1: 48, 2: 52, 3: 74, 4: 58, 5: 68}.get(t, 52)
            v = max(24, min(125, int(base_val + shade * 42)))
            rp[gx, gy] = (v - 2, v, v + 6)

            # Satellite biome colors
            if t == 5 or abs_lat > 72:
                br, bg, bb = (212, 222, 232)
            elif t == 4:
                br, bg, bb = (176, 150, 108)
            elif t == 3:
                br, bg, bb = (118, 112, 104) if abs_lat < 58 else (165, 170, 176)
            elif abs_lat < 20 and t_avg > 20:
                br, bg, bb = (38, 86, 46)  # tropical forest
            elif t == 1:
                br, bg, bb = (72, 106, 64)
            else:
                # temperate/boreal
                mix = max(0.0, min(1.0, (abs_lat - 25.0) / 38.0))
                br = int(68 * (1 - mix) + 54 * mix)
                bg = int(108 * (1 - mix) + 78 * mix)
                bb = int(58 * (1 - mix) + 56 * mix)

            sh = 1.0 + shade * 0.45
            sp[gx, gy] = (
                max(10, min(245, int(br * sh))),
                max(10, min(245, int(bg * sh))),
                max(10, min(245, int(bb * sh))),
            )

            # Night land (subtle dark continent + warm amber population glow)
            glow = math.pow(p, 0.72) if p > 0.08 else 0.0
            nr = max(10, min(255, int(10 + glow * 215 + (14 if t == 5 else 0))))
            ng = max(12, min(240, int(13 + glow * 160 + (18 if t == 5 else 0))))
            nb = max(20, min(210, int(21 + glow * 72 + (24 if t == 5 else 0))))
            np_[gx, gy] = (nr, ng, nb)

# Upscale to 1440x720 with smooth filtering
relief_hi = relief_img.resize((OUT_W, OUT_H), Image.Resampling.BICUBIC)
sat_hi = sat_img.resize((OUT_W, OUT_H), Image.Resampling.BICUBIC)
night_hi = night_img.resize((OUT_W, OUT_H), Image.Resampling.BICUBIC)

# Crisp night city light clusters from cities_lod.json
glow_layer = Image.new("RGB", (OUT_W, OUT_H), (0, 0, 0))
draw = ImageDraw.Draw(glow_layer)
city_list = cities.get("cities", cities) if isinstance(cities, dict) else cities
for c in city_list:
    lon = c.get("lon")
    lat = c.get("lat")
    pop_m = c.get("popM", 2.0) or 2.0
    if lon is None or lat is None:
        continue
    px = (lon + 180.0) / 360.0 * OUT_W
    py = (90.0 - lat) / 180.0 * OUT_H
    r = max(1.6, min(7.5, 1.5 + math.sqrt(pop_m) * 1.15))
    draw.ellipse((px - r, py - r, px + r, py + r), fill=(255, 210, 120))

glow_blur = glow_layer.filter(ImageFilter.GaussianBlur(radius=3.5))
night_final = Image.new("RGB", (OUT_W, OUT_H))
n_base = night_hi.load()
g_sharp = glow_layer.load()
g_soft = glow_blur.load()
nf = night_final.load()
for y in range(OUT_H):
    for x in range(OUT_W):
        br, bg, bb = n_base[x, y]
        sr, sg, sb = g_soft[x, y]
        hr, hg, hb = g_sharp[x, y]
        nf[x, y] = (
            min(255, br + int(sr * 0.85) + int(hr * 0.65)),
            min(255, bg + int(sg * 0.65) + int(hg * 0.55)),
            min(255, bb + int(sb * 0.25) + int(hb * 0.30)),
        )

relief_hi.save(OUT_DIR / "relief.webp", "WEBP", quality=86, method=4)
sat_hi.save(OUT_DIR / "satellite.webp", "WEBP", quality=85, method=4)
night_final.save(OUT_DIR / "night.webp", "WEBP", quality=85, method=4)

for fname in ("relief.webp", "satellite.webp", "night.webp"):
    size_kb = (OUT_DIR / fname).stat().st_size / 1024
    print(f"[maps] Wrote {OUT_DIR / fname} ({size_kb:.1f} KB)")
