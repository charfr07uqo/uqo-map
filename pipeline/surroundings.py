"""Prépare les alentours du pavillon : photo aérienne, rues, bâtiments voisins et eau.

Sources (aucune clé requise) :
- service d'imagerie du gouvernement du Québec (couche Imagerie_GQ) ;
- Overture Maps, qui reprend OpenStreetMap (licence ODbL).

Tout est converti dans le repère du plan (mètres, y vers le bas de la feuille),
puis enregistré dans public/surroundings et src/data/surroundings.json : la carte
ne dépend d'aucun service extérieur une fois installée.

Usage : pip install pyarrow, puis
    python3 pipeline/surroundings.py          (environ 2 minutes)
    python3 pipeline/surroundings.py --photo  (photo seulement)
"""
import concurrent.futures
import io
import json
import math
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

import cv2
import numpy as np
import shapely
from shapely.geometry import box
from shapely.ops import linemerge, unary_union

ROOT = Path(__file__).resolve().parent.parent
PHOTOS = ROOT / "public" / "surroundings"
OUT = ROOT / "src" / "data" / "surroundings.json"
CACHE = ROOT / "pipeline" / "work" / "surroundings"

# Position du plan sur le terrain : autour de (LAT, LON), x vers l'est et y vers
# le sud, en mètres. Obtenue en faisant coïncider les contours du rez-de-chaussée
# et du 1er étage avec les bords des toits sur la photo (écart moyen < 1 m).
LAT, LON = 45.4225, -75.7385
SCALE, ANGLE, EAST, SOUTH = 1.00708, math.radians(171.3093), 0.6679, 67.4781
M_LON, M_LAT = math.cos(math.radians(LAT)) * 111319.49, 111139.0

RADIUS = 830  # demi-côté de la zone gardée, en mètres
TILES = "https://servicesmatriciels.mern.gouv.qc.ca/erdas-iws/ogc/wmts/Imagerie_Continue/Imagerie_GQ/default/GoogleMapsCompatibleExt2:epsg:3857/{z}/{y}/{x}.jpg"
OVERTURE = "https://overturemaps-us-west-2.s3.amazonaws.com/"
RELEASE = "2026-12-16.0"

# largeur dessinée de chaque catégorie de rue, en mètres
WIDTHS = {"motorway": 15, "trunk": 13, "primary": 13, "secondary": 13, "tertiary": 9.5, "residential": 7.5, "unclassified": 7.5, "living_street": 7, "service": 4.5}
PATHS = {"footway", "path", "cycleway", "pedestrian", "steps"}


def fetch(url, headers=None):
    """Télécharge une adresse, avec quelques essais."""
    for attempt in range(5):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", **(headers or {})})
            return urllib.request.urlopen(request, timeout=60).read()
        except OSError:
            if attempt == 4:
                raise
            time.sleep(1 + attempt)


# --- Repères -----------------------------------------------------------------


def to_lonlat(x, y):
    """Plan (m) vers longitude et latitude."""
    c, s = SCALE * math.cos(ANGLE), SCALE * math.sin(ANGLE)
    return LON + (c * x - s * y + EAST) / M_LON, LAT - (s * x + c * y + SOUTH) / M_LAT


def to_plan(lon, lat):
    """Longitude et latitude vers le plan (m)."""
    u, v = (np.asarray(lon) - LON) * M_LON - EAST, -(np.asarray(lat) - LAT) * M_LAT - SOUTH
    c, s = math.cos(ANGLE) / SCALE, math.sin(ANGLE) / SCALE
    return c * u + s * v, -s * u + c * v


# --- Photo aérienne ------------------------------------------------------------


def photo(name, half_x, half_y, size, zoom, quality):
    """Assemble les tuiles, puis les redresse dans le repère du plan."""
    width, height = size
    xs = (np.arange(width) + 0.5) / width * 2 * half_x - half_x
    ys = (np.arange(height) + 0.5) / height * 2 * half_y - half_y
    lon, lat = to_lonlat(*np.meshgrid(xs, ys))
    world = 2**zoom * 256
    px = (lon + 180) / 360 * world
    py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * world
    x0, x1, y0, y1 = (int(v // 256) for v in (px.min() - 2, px.max() + 2, py.min() - 2, py.max() + 2))
    mosaic = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256, 3), np.uint8)

    def tile(at):
        path = CACHE / f"{zoom}-{at[0]}-{at[1]}.jpg"
        if not path.exists():
            path.write_bytes(fetch(TILES.format(z=zoom, x=at[0], y=at[1])))
        return at, cv2.imread(str(path))

    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        for (x, y), image in pool.map(tile, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]):
            mosaic[(y - y0) * 256 : (y - y0 + 1) * 256, (x - x0) * 256 : (x - x0 + 1) * 256] = image
    result = cv2.remap(mosaic, (px - x0 * 256 - 0.5).astype(np.float32), (py - y0 * 256 - 0.5).astype(np.float32), cv2.INTER_CUBIC)
    PHOTOS.mkdir(parents=True, exist_ok=True)
    path = PHOTOS / f"{name}.webp"
    cv2.imwrite(str(path), result, [cv2.IMWRITE_WEBP_QUALITY, quality])
    print(f"{path.name} {width}×{height} {path.stat().st_size // 1024} Ko")


# --- Rues, bâtiments, eau ---------------------------------------------------------


class Remote(io.RawIOBase):
    """Fichier distant lu par morceaux : seuls les octets utiles sont téléchargés."""

    def __init__(self, key, length):
        self.key, self.length, self.at = key, length, 0

    def readable(self):
        return True

    def seekable(self):
        return True

    def seek(self, offset, whence=0):
        self.at = offset + (0, self.at, self.length)[whence]
        return self.at

    def tell(self):
        return self.at

    def read(self, count=-1):
        count = min(self.length - self.at if count < 0 else count, self.length - self.at)
        if count <= 0:
            return b""
        data = fetch(OVERTURE + self.key, {"Range": f"bytes={self.at}-{self.at + count - 1}"})
        self.at += count
        return data


def overture(theme, kind, columns):
    """Éléments d'un thème Overture autour du pavillon, dans le repère du plan."""
    import pyarrow.parquet as parquet

    corners = [to_lonlat(x, y) for x in (-RADIUS, RADIUS) for y in (-RADIUS, RADIUS)]
    (west, east), (south, north) = ((min(c), max(c)) for c in zip(*corners))
    files, token = [], ""
    while token is not None:
        page = fetch(f"{OVERTURE}?list-type=2&prefix=release/{RELEASE}/theme={theme}/type={kind}/" + (f"&continuation-token={urllib.parse.quote(token)}" if token else "")).decode()
        files += re.findall(r"<Key>([^<]*)</Key>.*?<Size>(\d+)</Size>", page)
        more = re.search("<NextContinuationToken>([^<]*)", page)
        token = more[1] if more else None

    def groups(item):
        source = parquet.ParquetFile(Remote(item[0], int(item[1])))
        meta = source.metadata
        if not meta.num_row_groups:
            return []
        names = [meta.row_group(0).column(i).path_in_schema for i in range(meta.num_columns)]
        at = {side: names.index(f"bbox.{side}") for side in ("xmin", "xmax", "ymin", "ymax")}
        keep = []
        for i in range(meta.num_row_groups):
            low = lambda side: meta.row_group(i).column(at[side]).statistics.min
            high = lambda side: meta.row_group(i).column(at[side]).statistics.max
            if low("xmin") <= east and high("xmax") >= west and low("ymin") <= north and high("ymax") >= south:
                keep.append((item, i))
        return keep

    with concurrent.futures.ThreadPoolExecutor(16) as pool:
        found = [group for result in pool.map(groups, files) for group in result]
    items = []
    for (key, length), i in found:
        for row in parquet.ParquetFile(Remote(key, int(length))).read_row_group(i, columns=["geometry", "bbox", *columns]).to_pylist():
            area = row.pop("bbox")
            if area["xmin"] <= east and area["xmax"] >= west and area["ymin"] <= north and area["ymax"] >= south:
                shape = shapely.from_wkb(row["geometry"])
                points = shapely.get_coordinates(shape)
                row["geometry"] = shapely.set_coordinates(shape, np.column_stack(to_plan(points[:, 0], points[:, 1])))
                items.append(row)
    print(f"{kind} : {len(items)}")
    return items


def rings(shape, smallest=6.0):
    """Polygones simplifiés, chacun sous forme d'anneaux [x, y, x, y…]."""
    out = []
    for part in getattr(shape, "geoms", [shape]):
        if part.geom_type != "Polygon" or part.area < smallest:
            continue
        holes = [ring for ring in part.interiors if shapely.Polygon(ring).area > smallest]
        out.append([[round(v, 1) for p in list(ring.coords)[:-1] for v in p[:2]] for ring in [part.exterior, *holes]])
    return out


def street_labels(roads):
    """Endroits où écrire le nom des rues : [nom, x, y, dx, dy, longueur droite]."""
    labels, by_name = [], {}
    for road in roads:
        name = (road["names"] or {}).get("primary")
        if name and road["class"] in WIDTHS and road["class"] != "service":
            by_name.setdefault(name, []).append(road["geometry"])
    for name, lines in by_name.items():
        union = unary_union(lines)
        merged = union if union.geom_type == "LineString" else linemerge(union)
        for line in getattr(merged, "geoms", [merged]):
            if line.length < 60:
                continue
            count = max(1, round(line.length / 130))
            for i in range(count):
                at = (i + 0.5) / count * line.length
                a, b, p = line.interpolate(max(at - 22, 0)), line.interpolate(min(at + 22, line.length)), line.interpolate(at)
                span = a.distance(b)
                # dans un virage serré, le nom sortirait de la rue
                if span < 38 or line.project(p) < 0 or shapely.LineString([a, b]).distance(p) > 3 or max(abs(p.x), abs(p.y)) > RADIUS - 60:
                    continue
                labels.append([name, round(p.x, 1), round(p.y, 1), round((b.x - a.x) / span, 3), round((b.y - a.y) / span, 3), round(min(line.length, 130))])
    return labels


def vectors():
    zone = box(-RADIUS, -RADIUS, RADIUS, RADIUS)
    plan = json.loads((ROOT / "src" / "data" / "building.json").read_text())
    footprint = unary_union([shapely.Polygon(np.reshape(part[0], (-1, 2))).buffer(0) for floor in plan["floors"] for part in floor["outline"]]).buffer(2)

    segments = overture("transportation", "segment", ["names", "class", "subtype", "road_flags"])
    roads = [item for item in segments if item["subtype"] == "road" and not any("is_tunnel" in (flag["values"] or []) for flag in item["road_flags"] or [])]
    wide = unary_union([item["geometry"].buffer(WIDTHS[item["class"]] / 2) for item in roads if item["class"] in WIDTHS])
    narrow = unary_union([item["geometry"].buffer(0.9) for item in roads if item["class"] in PATHS])
    water = unary_union([item["geometry"] for item in overture("base", "water", ["subtype"]) if item["geometry"].geom_type.endswith("Polygon") and item["subtype"] not in ("human_made",)])
    houses = [item["geometry"].buffer(0) for item in overture("buildings", "building", ["height"])]
    # le pavillon lui-même est dessiné à partir des plans
    others = unary_union([shape for shape in houses if shape.intersection(footprint).area < 0.3 * shape.area])

    clean = lambda shape, slack: shape.intersection(zone).simplify(slack)
    data = {
        "photos": {"near": [NEAR[1], NEAR[2]], "far": [FAR[1], FAR[2]]},
        "roads": rings(clean(wide.difference(footprint), 0.25)),
        "paths": rings(clean(narrow.difference(wide).difference(footprint), 0.25), 4),
        "buildings": rings(clean(others.difference(footprint), 0.3), 15),
        "water": rings(clean(water, 0.8), 60),
        "streets": street_labels(roads),
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    # direction du nord sur le plan, dans le sens horaire depuis le haut : à reporter dans src/map/surroundings.ts
    north = math.degrees(math.atan2(-math.sin(ANGLE), math.cos(ANGLE))) % 360
    print(f"{OUT.name} {OUT.stat().st_size // 1024} Ko, nord à {north:.1f}°, " + ", ".join(f"{len(v)} {k}" for k, v in data.items() if isinstance(v, list)))


# nom, demi-largeur et demi-hauteur (m), taille (px), niveau de zoom des tuiles, qualité
NEAR = ("near", 250, 230, (2500, 2300), 20, 72)
FAR = ("far", RADIUS, RADIUS, (2048, 2048), 18, 68)

if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True)
    photo(*FAR)
    photo(*NEAR)
    if "--photo" not in sys.argv:
        vectors()
