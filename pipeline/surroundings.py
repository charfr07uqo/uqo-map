"""Prépare les alentours des pavillons : photos aériennes, rues, bâtiments voisins et eau.

Les campus et les pavillons sont décrits dans src/data/sites.json. Pour chacun :
- `origin`, `scale`, `angle` et `shift` placent le repère du campus sur le terrain ;
- `zone` est la partie gardée, en mètres : [x min, y min, x max, y max].

Sources (aucune clé requise) :
- service d'imagerie du gouvernement du Québec (couche Imagerie_GQ) ;
- Overture Maps, qui reprend OpenStreetMap (licence ODbL).

Tout est converti dans le repère du campus (mètres, y vers le bas), puis enregistré
dans public/surroundings et src/data/sites : la carte ne dépend d'aucun service
extérieur une fois installée.

Usage : pip install pyarrow, puis
    python pipeline/surroundings.py            (environ 2 minutes)
    python pipeline/surroundings.py --photo    (photos seulement)
    python pipeline/surroundings.py --rues     (rues et bâtiments seulement)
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
DATA = ROOT / "src" / "data"
PHOTOS = ROOT / "public" / "surroundings"
CACHE = ROOT / "pipeline" / "work" / "surroundings"
CATALOG = json.loads((DATA / "sites.json").read_text(encoding="utf-8"))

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


class Site:
    """Campus : son repère (x et y en mètres) et ses pavillons."""

    def __init__(self, item):
        self.id, self.zone = item["id"], item["zone"]
        self.lat, self.lon = item["origin"]
        self.scale, self.angle = item["scale"], math.radians(item["angle"])
        self.east, self.south = item["shift"]
        self.m_lon, self.m_lat = math.cos(math.radians(self.lat)) * 111319.49, 111139.0
        self.buildings = [building for building in CATALOG["buildings"] if building["site"] == self.id]
        x0, y0, x1, y1 = self.zone
        corners = [self.to_lonlat(x, y) for x in (x0, x1) for y in (y0, y1)]
        (self.west, self.eastmost), (self.southmost, self.north) = ((min(c), max(c)) for c in zip(*corners))

    def to_lonlat(self, x, y):
        """Repère du campus (m) vers longitude et latitude."""
        c, s = self.scale * math.cos(self.angle), self.scale * math.sin(self.angle)
        return self.lon + (c * x - s * y + self.east) / self.m_lon, self.lat - (s * x + c * y + self.south) / self.m_lat

    def to_plan(self, lon, lat):
        """Longitude et latitude vers le repère du campus (m)."""
        u, v = (np.asarray(lon) - self.lon) * self.m_lon - self.east, -(np.asarray(lat) - self.lat) * self.m_lat - self.south
        c, s = math.cos(self.angle) / self.scale, math.sin(self.angle) / self.scale
        return c * u + s * v, -s * u + c * v

    def meets(self, xmin, xmax, ymin, ymax):
        """Vrai si une boîte en longitude et latitude touche la zone gardée."""
        return xmin <= self.eastmost and xmax >= self.west and ymin <= self.north and ymax >= self.southmost


SITES = [Site(item) for item in CATALOG["sites"]]


# --- Photo aérienne ------------------------------------------------------------


def photo(site, name, area, pixel, zoom, quality):
    """Assemble les tuiles, puis les redresse dans le repère du campus ; pixel en mètres."""
    x0, y0, x1, y1 = area
    width, height = round((x1 - x0) / pixel), round((y1 - y0) / pixel)
    xs = x0 + (np.arange(width) + 0.5) / width * (x1 - x0)
    ys = y0 + (np.arange(height) + 0.5) / height * (y1 - y0)
    lon, lat = site.to_lonlat(*np.meshgrid(xs, ys))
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
    """Éléments d'un thème Overture autour de chaque campus, dans le repère de celui-ci."""
    import pyarrow.parquet as parquet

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
            stats = {side: meta.row_group(i).column(at[side]).statistics for side in at}
            if any(site.meets(stats["xmin"].min, stats["xmax"].max, stats["ymin"].min, stats["ymax"].max) for site in SITES):
                keep.append((item, i))
        return keep

    def rows(group):
        (key, length), i = group
        return parquet.ParquetFile(Remote(key, int(length))).read_row_group(i, columns=["geometry", "bbox", *columns]).to_pylist()

    items = {site.id: [] for site in SITES}
    with concurrent.futures.ThreadPoolExecutor(16) as pool:
        found = [group for result in pool.map(groups, files) for group in result]
        for row in (row for result in pool.map(rows, found) for row in result):
            area = row.pop("bbox")
            for site in SITES:
                if site.meets(area["xmin"], area["xmax"], area["ymin"], area["ymax"]):
                    shape = shapely.from_wkb(row["geometry"])
                    points = shapely.get_coordinates(shape)
                    items[site.id].append({**row, "geometry": shapely.set_coordinates(shape, np.column_stack(site.to_plan(points[:, 0], points[:, 1])))})
    print(f"{kind} : " + ", ".join(f"{len(found)} à {name}" for name, found in items.items()))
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


def street_labels(roads, zone):
    """Endroits où écrire le nom des rues : [nom, x, y, dx, dy, longueur droite]."""
    labels, by_name = [], {}
    inside = box(*zone).buffer(-60)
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
                if span < 38 or line.project(p) < 0 or shapely.LineString([a, b]).distance(p) > 3 or not inside.contains(p):
                    continue
                labels.append([name, round(p.x, 1), round(p.y, 1), round((b.x - a.x) / span, 3), round((b.y - a.y) / span, 3), round(min(line.length, 130))])
    return labels


def footprint(site, building, houses):
    """Emprise d'un pavillon : celle de son plan s'il existe, sinon celle du bâtiment à son adresse."""
    plan = DATA / "buildings" / f"{building['id']}.json"
    if plan.exists():
        floors = json.loads(plan.read_text(encoding="utf-8"))["floors"]
        return unary_union([shapely.Polygon(np.reshape(part[0], (-1, 2))).buffer(0) for floor in floors for part in floor["outline"]])
    at = shapely.Point(*site.to_plan(building["at"][1], building["at"][0]))
    house = min(houses, key=at.distance)
    if at.distance(house) > 40:
        raise SystemExit(f"Aucun bâtiment près de « {building['id']} » : vérifier « at » dans sites.json.")
    return house


def vectors(site, segments, waters, buildings):
    """Écrit les rues, les voisins, l'eau et l'emprise des pavillons d'un campus."""
    zone = box(*site.zone)
    houses = [item["geometry"].buffer(0) for item in buildings]
    pavilions = {building["id"]: footprint(site, building, houses) for building in site.buildings}
    own = unary_union([shape.buffer(2) for shape in pavilions.values()])

    roads = [item for item in segments if item["subtype"] == "road" and not any("is_tunnel" in (flag["values"] or []) for flag in item["road_flags"] or [])]
    wide = unary_union([item["geometry"].buffer(WIDTHS[item["class"]] / 2) for item in roads if item["class"] in WIDTHS])
    narrow = unary_union([item["geometry"].buffer(0.9) for item in roads if item["class"] in PATHS])
    water = unary_union([item["geometry"] for item in waters if item["geometry"].geom_type.endswith("Polygon") and item["subtype"] not in ("human_made",)])
    # les pavillons sont dessinés à part
    others = unary_union([shape for shape in houses if shape.intersection(own).area < 0.3 * shape.area])

    clean = lambda shape, slack: shape.intersection(zone).simplify(slack)
    data = {
        "zone": site.zone,
        "photos": [{"name": f"campus-{site.id}", "area": site.zone}, *({"name": building["id"], "area": near(pavilions[building["id"]]), "building": building["id"]} for building in site.buildings)],
        "pavilions": {name: rings(shape.simplify(0.2)) for name, shape in pavilions.items()},
        "roads": rings(clean(wide.difference(own), 0.25)),
        "paths": rings(clean(narrow.difference(wide).difference(own), 0.25), 4),
        "buildings": rings(clean(others.difference(own), 0.3), 15),
        "water": rings(clean(water, 0.8), 60),
        "streets": street_labels(roads, site.zone),
    }
    out = DATA / "sites" / f"{site.id}.json"
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(f"{out.name} {out.stat().st_size // 1024} Ko, " + ", ".join(f"{len(v)} {k}" for k, v in data.items() if isinstance(v, list)))


def near(shape, margin=130):
    """Zone de la photo détaillée d'un pavillon."""
    x0, y0, x1, y1 = shape.bounds
    return [math.floor(x0 - margin), math.floor(y0 - margin), math.ceil(x1 + margin), math.ceil(y1 + margin)]


def photos(site):
    """Photo d'ensemble du campus, puis photo détaillée de chaque pavillon."""
    for item in json.loads((DATA / "sites" / f"{site.id}.json").read_text(encoding="utf-8"))["photos"]:
        photo(site, item["name"], item["area"], *((0.2, 20, 72) if "building" in item else (0.81, 18, 68)))


if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        if "--photo" not in sys.argv:
            found = list(pool.map(lambda theme: overture(*theme), [
                ("transportation", "segment", ["names", "class", "subtype", "road_flags"]),
                ("base", "water", ["subtype"]),
                ("buildings", "building", ["height"]),
            ]))
            for site in SITES:
                vectors(site, *(items[site.id] for items in found))
        if "--rues" not in sys.argv:
            list(pool.map(photos, SITES))
