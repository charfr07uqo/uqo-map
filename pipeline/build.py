"""
Construction du modèle du bâtiment.

À partir des vecteurs du PDF, des codes de locaux et de la curation, ce script
produit `src/data/buildings/tache.json` : espaces (polygones), murs, portes, entrées,
services, liaisons verticales et graphe de navigation, le tout dans un repère
commun en mètres (x vers l'est du plan, y vers le bas du plan).
"""
import json
import sys
from collections import defaultdict
from multiprocessing import Pool
from pathlib import Path

import cv2
import networkx as nx
import numpy as np
from scipy import ndimage as ndi
from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.ops import transform, unary_union
from skimage.graph import route_through_array
from skimage.morphology import skeletonize
from skimage.segmentation import watershed

import curation as cur
import vectors
from normalize import normalize, straight_outline

HERE = Path(__file__).parent
S = 8  # pixels par point PDF
W, H = 792 * S, 612 * S
M = 0.2646  # mètres par point PDF (une porte simple de 36 po mesure 3,45 points)
ORIGIN = (400.0, 300.0)
ALIGN = {int(k): v for k, v in json.loads((HERE / "intermediate/alignment.json").read_text()).items()}
CODES = json.loads((HERE / "intermediate/codes.json").read_text())
TEXT = json.loads((HERE / "intermediate/text-boxes.json").read_text())
FLOORS = [
    ("SS", "Sous-sol", "Basement", -1), ("RDC", "Rez-de-chaussée", "Ground floor", 0),
    ("1", "1er étage", "1st floor", 1), ("2", "2e étage", "2nd floor", 2), ("3", "3e étage", "3rd floor", 3),
]


def to_m(k, pts):
    """Page de l'étage k -> repère commun en mètres."""
    s, tx, ty = ALIGN[k]
    p = np.asarray(pts, float).reshape(-1, 2)
    return np.c_[(p[:, 0] * s + tx - ORIGIN[0]) * M, (p[:, 1] * s + ty - ORIGIN[1]) * M]


def in_m(k, shape):
    """Forme shapely de la page de l'étage k -> repère commun en mètres."""
    s, tx, ty = ALIGN[k]
    return transform(lambda x, y: ((np.asarray(x) * s + tx - ORIGIN[0]) * M, (np.asarray(y) * s + ty - ORIGIN[1]) * M), shape)


def in_page(k, shape):
    """Opération inverse de `in_m`."""
    s, tx, ty = ALIGN[k]
    return transform(lambda x, y: ((np.asarray(x) / M + ORIGIN[0] - tx) / s, (np.asarray(y) / M + ORIGIN[1] - ty) / s), shape)


def r2(p):
    return [round(float(v), 2) for v in p]


def fix(p):
    """Coordonnées sous-pixel pour OpenCV (décalage de 4 bits)."""
    return round(float(p[0]) * S * 16), round(float(p[1]) * S * 16)


def line(im, a, b, value=255, t=2):
    cv2.line(im, fix(a), fix(b), value, t, 8, 4)


def point_segment(P, a, b):
    ab = b - a
    t = ((P - a) @ ab) / max(ab @ ab, 1e-9)
    return np.hypot(*(P - (a + np.clip(t, 0, 1)[:, None] * ab)).T), t


def text_mask(k, seg, L):
    """Segments appartenant à du texte : ceux dont tout le tracé tient dans une boîte de texte."""
    parent = np.arange(len(seg))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    seen = {}
    for i, (a, b, c, d) in enumerate(np.round(seg * 12).astype(int)):
        for q in ((a, b), (c, d)):
            j = seen.setdefault(q, i)
            ri, rj = find(i), find(j)
            if ri != rj:
                parent[ri] = rj
    root = np.array([find(i) for i in range(len(seg))])
    x0, x1 = np.minimum(seg[:, 0], seg[:, 2]), np.maximum(seg[:, 0], seg[:, 2])
    y0, y1 = np.minimum(seg[:, 1], seg[:, 3]), np.maximum(seg[:, 1], seg[:, 3])
    n = len(seg)
    lo = np.full((n, 2), 1e9)
    hi = np.full((n, 2), -1e9)
    np.minimum.at(lo, root, np.c_[x0, y0])
    np.maximum.at(hi, root, np.c_[x1, y1])
    out = np.zeros(n, bool)
    e = 0.45
    for b in (t[1:] for t in TEXT if t[0] == k):
        h = min(b[2] - b[0], b[3] - b[1])
        inside = (lo[root, 0] > b[0] - e) & (hi[root, 0] < b[2] + e) & (lo[root, 1] > b[1] - e) & (hi[root, 1] < b[3] + e)
        loose = (x0 > b[0] - 0.1) & (x1 < b[2] + 0.1) & (y0 > b[1] - 0.1) & (y1 < b[3] + 0.1) & (L < 0.45 * h)
        out |= (inside & (L < h * 1.15)) | loose
    return out


def rasterize(k, floor):
    """Image des murs (sans texte ni battants) et seuils de portes."""
    seg = floor["segments"]
    L = np.hypot(seg[:, 0] - seg[:, 2], seg[:, 1] - seg[:, 3])
    keep = ~text_mask(k, seg, L)
    P0, P1 = seg[:, :2], seg[:, 2:]
    for d in floor["doors"]:
        c, tip = d["hinge"], d["tip"]
        d0, t0 = point_segment(P0, c, tip)
        d1, t1 = point_segment(P1, c, tip)
        leaf = (d0 < 0.45) & (d1 < 0.45) & (t0 > -0.12) & (t1 > -0.12) & (t0 < 1.15) & (t1 < 1.15) & ~((t0 < 0.12) & (t1 < 0.12))
        r = np.hypot(*(tip - d["center"]))
        r0, r1 = np.hypot(*(P0 - d["center"]).T), np.hypot(*(P1 - d["center"]).T)
        lo, hi = d["points"].min(0) - 0.2, d["points"].max(0) + 0.2
        arc = (abs(r0 - r) < 0.35) & (abs(r1 - r) < 0.35) & (L < 2.5)
        for P in (P0, P1):
            arc &= (P > lo).all(1) & (P < hi).all(1)
        keep &= ~(leaf | arc)
    ink = np.zeros((H, W), np.uint8)
    for a in seg[keep]:
        line(ink, a[:2], a[2:])
    for x0, y0, x1, y1 in cur.OPENINGS[k]:
        ink[int(y0 * S) : int(y1 * S), int(x0 * S) : int(x1 * S)] = 0
    for w in cur.ERASE[k]:
        line(ink, w[:2], w[2:], 0, 11)
    for w in cur.PASSAGES[k]:
        line(ink, w[:2], w[2:], 0, 9)
    n, lab, st, _ = cv2.connectedComponentsWithStats(ink, connectivity=8)
    small = np.maximum(st[:, 2], st[:, 3]) < 4.2 * S
    small[0] = False
    ink[small[lab]] = 0
    for w in cur.WALLS[k]:
        line(ink, w[:2], w[2:])
    closed = ink.copy()
    floor["doors"] += [dict(hinge=np.array(w[:2], float), jamb=np.array(w[2:], float)) for w in cur.PASSAGES[k]]
    for d in floor["doors"]:
        u = (d["jamb"] - d["hinge"]) / max(np.hypot(*(d["jamb"] - d["hinge"])), 1e-6)
        line(closed, d["hinge"] - u * 0.4, d["jamb"] + u * 0.5)
    if k == 0:
        x0, y0, x1, y1 = [v * S for v in cur.SS_CLIP]
        m = np.zeros_like(ink)
        m[y0:y1, x0:x1] = 1
        ink *= m
        closed *= m
    return ink, closed


def room_codes(k):
    """Codes de l'étage après corrections : liste (code, x, y, largeur, hauteur)."""
    out, seen = [], set()
    for c in CODES:
        if c["floor"] != k or (k, c["code"]) in cur.REMOVE:
            continue
        code = cur.RENAME.get((k, c["code"]), c["code"])
        if code in cur.PLACE.get(k, {}) or code in seen:
            continue
        seen.add(code)
        b = c["box"]
        out.append((code, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, b[2] - b[0], b[3] - b[1]))
    for code, (x, y) in cur.PLACE.get(k, {}).items():
        out.append((code, x, y, 2.0, 2.0))
    return out


def rings(mask, off=(0, 0), eps=0.16):
    """Contours d'un masque -> polygone shapely en points PDF, petits trous (mobilier, colonnes) bouchés."""
    cs, hier = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    polys = []
    if hier is None:
        return Polygon()
    for i, c in enumerate(cs):
        if hier[0][i][3] >= 0 or len(c) < 4:
            continue
        holes, j = [], hier[0][i][2]
        while j >= 0:
            if cv2.contourArea(cs[j]) > 90 * S * S and len(cs[j]) >= 4:
                holes.append(cs[j][:, 0, :] / S + off)
            j = hier[0][j][0]
        p = Polygon((c[:, 0, :] + 0.5) / S + off, holes).buffer(0)
        polys.append(p.buffer(0.09, join_style=2).simplify(eps))
    return unary_union(polys)


def process(k):
    floor = vectors.load()[k]
    ink, closed = rasterize(k, floor)
    free = cv2.morphologyEx(255 - closed, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, lab, st, cen = cv2.connectedComponentsWithStats(free, connectivity=4)
    area = st[:, 4] / S**2
    thick = ndi.maximum(cv2.distanceTransform(free, cv2.DIST_L2, 5) / S, lab, np.arange(n))
    boxc = np.c_[(st[:, 0] + st[:, 2] / 2) / S, (st[:, 1] + st[:, 3] / 2) / S]

    # secteur dominant de chaque composante
    sect_im = np.zeros((H, W), np.uint8)
    for i, (name, pts) in enumerate(floor["sectors"]):
        cv2.fillPoly(sect_im, [np.int32(np.array(pts) * S)], i + 1)
    names = [""] + [s[0] for s in floor["sectors"]]
    votes = np.zeros((len(names), n))
    for i in range(len(names)):
        votes[i] = np.bincount(lab.ravel(), weights=(sect_im == i).ravel(), minlength=n)
    colored = 1 - votes[0] / np.maximum(st[:, 4], 1)
    sector = [names[i + 1] for i in votes[1:].argmax(0)] if len(names) > 1 else [""] * n

    outside = {0, lab[2, 2], lab[H - 3, W - 3]}

    def comp_at(x, y, w=0.6, h=0.6):
        x0, x1, y0, y1 = [int(v * S) for v in (x - w / 2, x + w / 2, y - h / 2, y + h / 2)]
        p = lab[max(y0, 0) : y1 + 1, max(x0, 0) : x1 + 1].ravel()
        p = p[p > 0]
        return int(np.bincount(p).argmax()) if len(p) else 0

    excluded = {comp_at(*p, 1.5, 1.5) for p in cur.EXCLUDE[k]}
    forced = {comp_at(*p, 1.5, 1.5) for p in cur.INCLUDE[k]}
    group = {}  # composante -> clé de l'espace
    codes = room_codes(k)
    code_pos = {c[0]: c for c in codes}
    by_comp = defaultdict(list)
    for c in codes:
        i = comp_at(*c[1:])
        if i in outside or i == 0:
            print("étage", k, "code hors pièce :", c[0], (round(c[1]), round(c[2])), file=sys.stderr)
            continue
        by_comp[i].append(c)
        group[i] = i
        excluded.discard(i)
    lab2 = lab.copy()  # étiquettes finales : une par espace
    key_code = {i: [c[0] for c in v] for i, v in by_comp.items()}
    nxt = n
    kind_of = {}
    # regroupements (gradins, bassin...) puis cages d'escalier
    merges = [(code, Polygon(poly), "room", None) for code, poly in cur.MERGE[k]]
    for sid, stops in cur.STAIRS.items():
        if k in stops:
            code, rects, _ = stops[k]
            merges.append((code, unary_union([Polygon([(a, b), (c, b), (c, d), (a, d)]) for a, b, c, d in rects]), "stair", sid))
    for eid, stops in cur.ELEVATORS.items():
        if k in stops:
            a, b, c, d = stops[k][0]
            code = next((q[0] for q in codes if a - 3 < q[1] < c + 3 and b - 3 < q[2] < d + 3 and area[comp_at(*q[1:])] < 200), None)
            merges.append((code, Polygon([(a, b), (c, b), (c, d), (a, d)]), "elevator", eid))
    stair_space = {}
    for code, poly, kd, sid in merges:
        host = next((i for i, cs in by_comp.items() if any(c[0] == code for c in cs)), None)
        if host is not None and (len(by_comp[host]) == 1 or kd == "room"):
            target = host
        else:
            target = nxt
            nxt += 1
            key_code[target] = [code] if code else []
            if host is not None:  # le code désigne la cage et non l'aire voisine
                key_code[host] = [c for c in key_code[host] if c != code]
                by_comp[host] = [c for c in by_comp[host] if c[0] != code]
        x0, y0, x1, y1 = [int(v * S) for v in poly.bounds]
        zone = np.zeros((y1 - y0 + 1, x1 - x0 + 1), np.uint8)
        for g in getattr(poly, "geoms", [poly]):
            cv2.fillPoly(zone, [np.int32(np.array(g.exterior.coords) * S - (x0, y0))], 1)
        sub, sub2 = lab[y0 : y1 + 1, x0 : x1 + 1], lab2[y0 : y1 + 1, x0 : x1 + 1]
        inside = np.bincount(sub[zone > 0], minlength=n)
        take = [i for i in np.unique(sub[zone > 0]) if i and i not in outside and inside[i] > 0.7 * st[i, 4] and (i not in by_comp or i == host)]
        m = np.isin(sub, take) & (zone > 0)
        m |= (zone > 0) & (sub == 0) & ((kd == "elevator") | (cv2.dilate(m.astype(np.uint8), np.ones((9, 9) if kd == "room" else (27, 27))) > 0))  # marches et mobilier
        m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((11, 11))) > 0
        m &= (zone > 0) & ((sub == 0) | np.isin(sub, take))
        sub2[m] = target
        for i in take:
            excluded.discard(i)
            if i != target:
                group.pop(i, None)
                lab2[lab2 == i] = target
        group[target] = target
        kind_of[target] = kd
        if sid:
            stair_space[sid] = target
    merged_away = set(range(1, n)) - set(np.unique(lab2))
    # autres pièces sans code
    for i in range(1, n):
        if i in group or i in outside or i in excluded or i in merged_away:
            continue
        if i in forced or (area[i] > 9 and thick[i] > 1.25 and colored[i] > 0.6 and k > 0):
            group[i] = i
            key_code.setdefault(i, [])
    for i in excluded:
        group.pop(i, None)

    # séparation des espaces ouverts portant plusieurs codes
    limits = np.zeros((H, W), np.uint8)
    for w in cur.LIMITS[k]:
        line(limits, w[:2], w[2:], 1, 3)
    space_comp = {}  # espace -> composante physique (pour la navigation)
    for i in list(group):
        cs = [c for c in by_comp.get(i, []) if c[0] in key_code[i]]
        space_comp[i] = i
        if len(cs) < 2:
            continue
        ys, xs = np.nonzero(lab2 == i)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        m = lab2[y0:y1, x0:x1] == i
        cut = m & (limits[y0:y1, x0:x1] == 0)
        f = 4  # résolution réduite
        dist = cv2.distanceTransform(cut.astype(np.uint8), cv2.DIST_L2, 5)[::f, ::f]
        mk = np.zeros(dist.shape, np.int32)
        for j, c in enumerate(cs):
            a, b = int((c[1] * S - x0) / f), int((c[2] * S - y0) / f)
            w2, h2 = max(int(c[3] * S / 2 / f), 2), max(int(c[4] * S / 2 / f), 2)
            blk = mk[max(b - h2, 0) : b + h2 + 1, max(a - w2, 0) : a + w2 + 1]
            blk[cut[::f, ::f][max(b - h2, 0) : b + h2 + 1, max(a - w2, 0) : a + w2 + 1]] = j + 1
        # relief : les étranglements (ouvertures) deviennent des lignes de partage
        ws = watershed(-np.minimum(dist, 9 * S), mk, mask=m[::f, ::f] & (cv2.dilate(limits[y0:y1, x0:x1], np.ones((5, 5)))[::f, ::f] == 0))
        full = cv2.resize(ws.astype(np.float32), (m.shape[1], m.shape[0]), interpolation=cv2.INTER_NEAREST).astype(np.int32)
        idx = ndi.distance_transform_edt(full == 0, return_distances=False, return_indices=True)
        full = full[idx[0], idx[1]]
        # lissage de la frontière
        for j, c in enumerate(cs):
            target = i if j == 0 else nxt
            if j:
                nxt += 1
                group[target] = target
                space_comp[target] = i
            key_code[target] = [c[0]]
            lab2[y0:y1, x0:x1][m & (full == j + 1)] = target

    # polygones
    spaces = {}
    objs = ndi.find_objects(lab2, max_label=nxt)
    for i in group:
        sl = objs[i - 1]
        if sl is None:
            continue
        pad = 6
        y0, x0 = max(sl[0].start - pad, 0), max(sl[1].start - pad, 0)
        m = (lab2[y0 : sl[0].stop + pad, x0 : sl[1].stop + pad] == i).astype(np.uint8)
        poly = rings(m, (x0 / S, y0 / S))
        if isinstance(poly, MultiPolygon):
            poly = max(poly.geoms, key=lambda g: g.area)
        if poly.area < 2:
            continue
        code = key_code[i][0] if key_code.get(i) else None
        sec = code[0] if code and code[0] in "ABCDEFR" else sector[space_comp[i]] if space_comp[i] < n else ""
        if code is None and not sec and space_comp[i] >= n:
            c = poly.representative_point()
            sec = names[sect_im[int(c.y * S), int(c.x * S)]]
        spaces[i] = dict(code=code, poly=poly, comp=space_comp[i], sector=sec, kind=kind_of.get(i, "room"), pos=code_pos.get(code))
    print(FLOORS[k][0], len(spaces), "espaces dont", sum(s["code"] is not None for s in spaces.values()), "codés", file=sys.stderr)
    return k, dict(spaces=spaces, stair_space=stair_space), ink, closed, lab2, floor


def side_spaces(lab2, d, spaces):
    """Espaces de part et d'autre d'un seuil de porte."""
    a, b = d["hinge"], d["jamb"]
    u = (b - a) / max(np.hypot(*(b - a)), 1e-6)
    nrm = np.array([-u[1], u[0]])
    mid, res = (a + b) / 2, []
    for sgn in (1, -1):
        hit = 0
        for t in np.arange(0.35, 3.2, 0.15):
            votes = []
            for w in (-0.8, 0, 0.8):
                x, y = (mid + nrm * sgn * t + u * w) * S
                if 0 <= int(y) < H and 0 <= int(x) < W:
                    votes.append(int(lab2[int(y), int(x)]))
            good = [v for v in votes if v in spaces]
            if good:
                hit = max(set(good), key=good.count)
                break
        res.append(hit)
    return mid, nrm, res


def skeleton_graph(mask, off):
    """Axe médian d'un masque -> graphe networkx (nœuds en points PDF)."""
    f = 2
    small = cv2.resize(mask, None, fx=1 / f, fy=1 / f, interpolation=cv2.INTER_NEAREST)
    small = np.pad(small, 2)
    sk = skeletonize(small > 0)
    dist = cv2.distanceTransform(small, cv2.DIST_L2, 5)
    ys, xs = np.nonzero(sk)
    ids = {(y, x): i for i, (y, x) in enumerate(zip(ys, xs))}
    g = nx.Graph()
    for (y, x), i in ids.items():
        g.add_node(i, p=(((x - 2) * f + 1) / S + off[0], ((y - 2) * f + 1) / S + off[1]), r=dist[y, x] * f / S)
    for (y, x), i in ids.items():
        for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
            j = ids.get((y + dy, x + dx))
            if j is None:
                continue
            if dy and dx and ((y + dy, x) in ids or (y, x + dx) in ids):
                continue
            g.add_edge(i, j, w=np.hypot(dx, dy) * f / S)
    # élagage des barbules plus courtes que la demi-largeur locale
    for _ in range(6):
        cut = []
        for leaf in [q for q in g if g.degree(q) == 1]:
            path, prev, cu, ln = [leaf], None, leaf, 0.0
            while g.degree(cu) <= 2:
                nb = [q for q in g[cu] if q != prev]
                if not nb:
                    break
                ln += g[cu][nb[0]]["w"]
                prev, cu = cu, nb[0]
                if g.degree(cu) <= 2:
                    path.append(cu)
            if g.degree(cu) > 2 and ln < max(1.5 * g.nodes[cu]["r"], 3.0):
                cut += path
        if not cut:
            break
        g.remove_nodes_from(cut)
    return g


def geodesic(mask, off, a, b):
    """Chemin libre entre deux points à l'intérieur d'un masque, en évitant les murs."""
    f = 4
    small = cv2.resize(mask, None, fx=1 / f, fy=1 / f, interpolation=cv2.INTER_AREA)
    d = cv2.distanceTransform((small > 0).astype(np.uint8), cv2.DIST_L2, 5) * f / S
    cost = np.where(small > 0, 1 + 3 / (0.4 + d), 400)
    q = [(int(np.clip((p[1] - off[1]) * S / f, 0, cost.shape[0] - 1)), int(np.clip((p[0] - off[0]) * S / f, 0, cost.shape[1] - 1))) for p in (a, b)]
    path, total = route_through_array(cost, *q, fully_connected=True, geometric=True)
    pts = [tuple(a)] + [((x + 0.5) * f / S + off[0], (y + 0.5) * f / S + off[1]) for y, x in path[1:-1]] + [tuple(b)]
    return list(LineString(pts).simplify(0.5).coords)


def visible(mask, off, a, b):
    n = int(np.hypot(a[0] - b[0], a[1] - b[1]) * S / 2) + 2
    x = ((np.linspace(a[0], b[0], n) - off[0]) * S).astype(int).clip(0, mask.shape[1] - 1)
    y = ((np.linspace(a[1], b[1], n) - off[1]) * S).astype(int).clip(0, mask.shape[0] - 1)
    ok = mask[y, x] > 0
    return ok[3:-3].all() if n > 8 else True


def finish(args):
    """Portes, navigation, murs et sérialisation d'un étage."""
    k, model, ink, closed, lab2, floor = args
    fid = FLOORS[k][0]
    spaces = model["spaces"]
    nodes, edges = [], []

    def node(p, **kw):
        nodes.append(dict(p=(float(p[0]), float(p[1])), **kw))
        return len(nodes) - 1

    def edge(a, b, pts=None, kind="walk"):
        pts = pts or [nodes[a]["p"], nodes[b]["p"]]
        prev = a
        for q in pts[1:-1]:
            cu = node(q)
            edges.append((prev, cu, kind))
            prev = cu
        edges.append((prev, b, kind))

    # identifiants et natures
    unnamed = 0
    for i, s in sorted(spaces.items(), key=lambda q: (q[1]["poly"].centroid.y, q[1]["poly"].centroid.x)):
        if s["code"]:
            s["id"] = f"{fid}:{s['code']}"
        else:
            unnamed += 1
            s["id"] = f"{fid}:x{unnamed}"
        lbl = cur.LABELS[k].get(s["code"])
        if s["kind"] == "room" and s["code"] in cur.CORRIDORS:
            s["kind"] = "corridor"
        elif lbl and (lbl[1].endswith("ashrooms") or lbl[1].endswith("washroom")):
            s["kind"] = "washroom"
        s["label"] = lbl
    lift_at = {}
    for eid, stops in cur.ELEVATORS.items():
        if k in stops:
            lift_at[eid] = stops[k][1]
            cabin = spaces.get(model["stair_space"][eid])
            if cabin:
                cabin["lift"] = eid

    # portes
    doors, comp_doors = [], defaultdict(list)
    for d in floor["doors"]:
        mid, nrm, (a, b) = side_spaces(lab2, d, spaces)
        if a == b or (not a and not b):
            continue
        ca, cb = (spaces[a]["comp"] if a else None), (spaces[b]["comp"] if b else None)
        doors.append(dict(mid=mid, hinge=d["hinge"], jamb=d["jamb"], spaces=(a, b), comps=(ca, cb)))
    # espaces sans code ni porte : gaines, meubles ou toitures, à ne pas cartographier
    served = {z for d in doors for z in d["spaces"]}
    for i in [i for i, s in spaces.items() if not s["code"] and s["kind"] == "room" and i not in served and s["poly"].area * M * M < 60]:
        del spaces[i]
    # deux battants d'une même porte double : un seul point de passage
    used = set()
    for i, d in enumerate(doors):
        if i in used:
            continue
        grp = [d]
        for j in range(i + 1, len(doors)):
            e = doors[j]
            if j not in used and set(e["spaces"]) == set(d["spaces"]) and np.hypot(*(e["mid"] - d["mid"])) < 5.2 and min(
                np.hypot(*(p - q)) for p in (e["jamb"], e["hinge"]) for q in (d["jamb"], d["hinge"])) < 1.2:
                grp.append(e)
                used.add(j)
        p = np.mean([g["mid"] for g in grp], 0)
        d["node"] = node(p, door=True)
        d["pass"] = p
        for c, s in zip(d["comps"], d["spaces"]):
            if c is not None:
                comp_doors[c].append((d["node"], s))

    # réseau de circulation, composante par composante
    comp_spaces = defaultdict(list)
    for i, s in spaces.items():
        comp_spaces[s["comp"]].append(i)
    solid = cv2.dilate(ink, np.ones((3, 3), np.uint8))
    for comp, members in comp_spaces.items():
        polys = [spaces[i]["poly"] for i in members]
        x0, y0, x1, y1 = unary_union(polys).bounds
        off = (int(x0 * S - 12) / S, int(y0 * S - 12) / S)
        shp = (int((y1 - y0) * S) + 28, int((x1 - x0) * S) + 28)
        mask = np.zeros(shp, np.uint8)
        for p in polys:
            cv2.fillPoly(mask, [np.int32((np.array(p.exterior.coords) - off) * S)], 1)
            for h in p.interiors:
                cv2.fillPoly(mask, [np.int32((np.array(h.coords) - off) * S)], 0)
        if len(polys) > 1:
            mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
        circ = any(spaces[i]["kind"] == "corridor" for i in members)
        # obstacles : murs et mobilier de plus de 6 points ; les colonnes isolées sont ignorées
        oy, ox = int(off[1] * S), int(off[0] * S)
        obs = np.zeros(shp, np.uint8)
        src = solid[max(oy, 0) : oy + shp[0], max(ox, 0) : ox + shp[1]]
        obs[: src.shape[0], : src.shape[1]] = src
        nn, ll, ss, _ = cv2.connectedComponentsWithStats(obs, connectivity=8)
        tiny = np.maximum(ss[:, 2], ss[:, 3]) < 6 * S
        tiny[0] = False
        obs[tiny[ll]] = 0
        if any(spaces[i]["kind"] == "stair" for i in members) or any(spaces[i]["code"] in ("D-0443", "B-0280") for i in members):
            obs[:] = 0
        walk = mask * (obs == 0)
        g = None
        if circ:
            g = skeleton_graph(walk.astype(np.uint8), off)
            if len(g):
                big = max(nx.connected_components(g), key=len)
                g = g.subgraph(big).copy()
        if g is not None and len(g):
            pix = list(g)
            P = np.array([g.nodes[q]["p"] for q in pix])
            anchors = {}

            def anchor(p, near=None):
                """Pixel d'axe le plus proche visible depuis p."""
                d = np.hypot(*(P - p).T)
                for j in np.argsort(d)[:4000:12]:
                    if visible(walk, off, p, P[j]):
                        return pix[j], None
                j = int(d.argmin())
                return pix[j], geodesic(walk, off, p, P[j])

            stubs = []
            for nd, sp in comp_doors.get(comp, []):
                q, path = anchor(np.array(nodes[nd]["p"]))
                stubs.append((nd, q, path))
            for i in members:
                s = spaces[i]
                c = s["pos"][1:3] if s["pos"] and s["poly"].contains(Point(s["pos"][1:3])) else s["poly"].representative_point().coords[0]
                s["node"] = node(c, space=s["id"])
                q, path = anchor(np.array(c))
                stubs.append((s["node"], q, path))
            keep = {q for q in g if g.degree(q) != 2} | {q for _, q, _ in stubs}
            for comp_nodes in nx.connected_components(g):  # boucle pure
                if not keep & comp_nodes:
                    keep.add(next(iter(comp_nodes)))
            nid = {q: node(g.nodes[q]["p"]) for q in keep}
            seen = set()
            for q in keep:
                for nb in g[q]:
                    if (q, nb) in seen:
                        continue
                    path, prev, cu = [q, nb], q, nb
                    while cu not in keep:
                        nxts = [z for z in g[cu] if z != prev]
                        prev, cu = cu, nxts[0]
                        path.append(cu)
                    seen.add((path[-1], path[-2]))
                    seen.add((q, nb))
                    if q == cu:
                        continue
                    pts = list(LineString([g.nodes[z]["p"] for z in path]).simplify(0.7).coords)
                    edge(nid[q], nid[cu], pts)
            for nd, q, path in stubs:
                edge(nd, nid[q], path)
        else:
            for i in members:
                s = spaces[i]
                c = s["pos"][1:3] if s["pos"] and s["poly"].contains(Point(s["pos"][1:3])) else None
                if c is None or not mask[int((c[1] - off[1]) * S), int((c[0] - off[0]) * S)]:
                    c = s["poly"].representative_point().coords[0]
                s["node"] = node(c, space=s["id"])
            first = spaces[members[0]]["node"]
            for i in members[1:]:
                b = spaces[i]["node"]
                edge(first, b, None if visible(walk, off, nodes[first]["p"], nodes[b]["p"]) else geodesic(walk, off, nodes[first]["p"], nodes[b]["p"]), "room")
            ds = comp_doors.get(comp, [])
            for nd, sp in ds:
                b = spaces[sp]["node"]
                pa, pb = nodes[nd]["p"], nodes[b]["p"]
                edge(nd, b, None if visible(walk, off, pa, pb) else geodesic(walk, off, pa, pb), "room")

    # arrêts des liaisons verticales
    comp_nodes = defaultdict(list)
    links = []

    def attach(p, name, own=None):
        """Relie un arrêt au réseau : espace qui le contient, sinon nœud le plus proche."""
        nd = node(p, stop=name)
        P = np.array([q["p"] for q in nodes[:-1]])
        d = np.hypot(*(P - p).T)
        d[[s["node"] for s in spaces.values() if s.get("lift")] + ([own] if own is not None else [])] = 1e6
        order = np.argsort(d)
        blocked = (ink > 0).astype(np.uint8)
        best = None
        for j in order[:60]:
            a, b = np.array(p), P[j]
            m = int(d[j] * S) + 2
            xs, ys = (np.linspace(a[0], b[0], m) * S).astype(int), (np.linspace(a[1], b[1], m) * S).astype(int)
            hits = blocked[ys, xs].sum()
            sc = d[j] + hits * 0.6
            if best is None or sc < best[0]:
                best = (sc, int(j))
        edges.append((nd, best[1], "walk"))
        return nd

    stops = {}
    for sid, st in cur.STAIRS.items():
        if k in st:
            sp = model["stair_space"].get(sid)
            p = st[k][2]
            own = spaces[sp]["node"] if sp in spaces else None
            if own is not None and any(own in e[:2] for e in edges):
                stops[sid] = node(p, stop=sid)
                edges.append((stops[sid], own, "walk"))
            else:  # cage ouverte, sans porte
                stops[sid] = attach(p, sid, own)
                if own is not None:
                    edges.append((stops[sid], own, "walk"))
            if sp in spaces:
                spaces[sp]["connector"] = sid
    for eid, front in lift_at.items():
        stops[eid] = attach(front, eid)
        for s in spaces.values():
            if s.get("lift") == eid:
                s["node"] = stops[eid]
                s["connector"] = eid

    # marches dessinées dans les cages d'escalier
    treads = []
    seg = floor["segments"]
    for sid, st_ in cur.STAIRS.items():
        if k not in st_:
            continue
        for a, b, c, d in st_[k][1]:
            m = (seg[:, [0, 2]].min(1) > a - 0.2) & (seg[:, [0, 2]].max(1) < c + 0.2) & (seg[:, [1, 3]].min(1) > b - 0.2) & (seg[:, [1, 3]].max(1) < d + 0.2)
            L = np.hypot(seg[:, 0] - seg[:, 2], seg[:, 1] - seg[:, 3])
            seen = set()
            for s in seg[m & (L > 1.6)]:
                q = tuple(sorted([tuple(np.round(s[:2] * 3).astype(int)), tuple(np.round(s[2:] * 3).astype(int))]))
                if q not in seen:
                    seen.add(q)
                    treads.append(s)

    # portes extérieures numérotées
    entrances = []
    for num, fl, p, kind, auto in cur.ENTRANCES:
        if fl != k:
            continue
        cand = [d for d in doors if "node" in d and 0 in d["spaces"]]
        d = min(cand, key=lambda d: np.hypot(*(d["pass"] - p)), default=None)
        gap = np.hypot(*(d["pass"] - p)) if d else 99
        if gap > 7:
            print(fid, "porte", num, "non rattachée, plus proche :", round(float(gap), 1), file=sys.stderr)
            nd, q = attach(p, None), p
        else:
            nd, q = d["node"], d["pass"]
        inner = next((spaces[z] for z in (d["spaces"] if d else ()) if z), None)
        entrances.append(dict(number=num, floor=fid, p=q, node=nd, kind=kind, automatic=auto, sector=inner["sector"] if inner else ""))
    for a, b in cur.LINKS.get(k, []):
        P = np.array([q["p"] for q in nodes])
        edges.append((*(int(np.hypot(*(P - q).T).argmin()) for q in (a, b)), "steps"))
    # battants extérieurs des tambours : dessinés même s'ils ne bordent aucun local
    known = [d["mid"] for d in doors]
    for d in floor["doors"]:
        mid = (d["hinge"] + d["jamb"]) / 2
        if any(np.hypot(*(mid - e["p"])) < 11 for e in entrances) and all(np.hypot(*(mid - q)) > 0.5 for q in known):
            doors.append(dict(hinge=d["hinge"], jamb=d["jamb"], spaces=(0, 0)))
    # frontière extérieure et masse des murs
    ext = np.zeros((H, W), np.uint8)
    for s in spaces.values():
        cv2.fillPoly(ext, [np.int32(np.array(s["poly"].exterior.coords) * S)], 1)
    n, lab, st, _ = cv2.connectedComponentsWithStats(cv2.morphologyEx(255 - closed, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)), connectivity=4)
    dist = cv2.distanceTransform(1 - ext, cv2.DIST_L2, 5) / S
    thick = cv2.distanceTransform((lab > 0).astype(np.uint8), cv2.DIST_L2, 5) / S
    tmax = ndi.maximum(thick, lab, np.arange(n))
    cavity = (tmax < 1.7) & (st[:, 4] / S**2 < 260)
    cavity[0] = False
    wall = ((closed > 0) | cavity[lab]) & (ext == 0) & (dist < 3.6)
    foot = cv2.morphologyEx((ext | wall).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((13, 13), np.uint8))
    foot = cv2.morphologyEx(foot, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
    # formes régulières : la navigation ci-dessus reste calculée sur le tracé fidèle des plans
    sills = [[*to_m(k, [d["hinge"]])[0], *to_m(k, [d["jamb"]])[0]] for d in doors]
    centers = {i: [tuple(to_m(k, [nodes[s["node"]]["p"]])[0])] for i, s in spaces.items() if s["kind"] != "elevator"}
    regular = normalize({i: in_m(k, s["poly"]) for i, s in spaces.items()}, sills, centers)
    for i, p in regular.items():
        spaces[i]["poly"] = in_page(k, p)
    building = unary_union([s["poly"].buffer(0.01) for s in spaces.values()])
    outline = in_page(k, straight_outline(in_m(k, rings(foot, eps=0.1).buffer(0)))).union(building).buffer(0)
    for d in doors:  # seuils droits, dans l'axe du mur
        a, b = np.array(d["hinge"], float), np.array(d["jamb"], float)
        for t in (0, 1):
            if abs(b[t] - a[t]) < 0.3 * abs(b[1 - t] - a[1 - t]):
                a[t] = b[t] = (a[t] + b[t]) / 2
        d["hinge"], d["jamb"] = a, b
    door_zone = unary_union([LineString([d["hinge"], d["jamb"]]).buffer(0.75, cap_style=2) for d in doors] or [Point(0, 0)])
    # l'épaisseur du mur au droit d'une porte appartient déjà à l'un des deux espaces
    walls = outline.difference(building.buffer(0.02)).difference(door_zone)
    walls = walls.buffer(-0.06, quad_segs=1, join_style=2).buffer(0.06, quad_segs=1, join_style=2).simplify(0.05)
    wall_polys = [g for g in getattr(walls, "geoms", [walls]) if g.area > 0.35]

    marks = [dict(number=num, floor=fid, p=p) for num, fl, p in cur.SERVICE_MARKS if fl == k]
    steps = [Polygon([(a, b), (c, b), (c, d), (a, d)]) for a, b, c, d in cur.STEPS[k]]
    flagged = []
    for a, b, kind in edges:
        ln = LineString([nodes[a]["p"], nodes[b]["p"]])
        flagged.append((a, b, "steps" if any(ln.intersects(z) for z in steps) else kind))
    return dict(k=k, spaces=spaces, nodes=nodes, edges=flagged, doors=doors, walls=wall_polys, outline=outline, treads=treads,
                steps=steps, stops=stops, entrances=entrances, marks=marks, icons=floor["icons"])


def poly_json(k, p):
    out = []
    for g in getattr(p, "geoms", [p]):
        if g.geom_type != "Polygon" or g.is_empty:
            continue
        out.append([[c for q in to_m(k, r.coords[:-1]) for c in r2(q)] for r in (g.exterior, *g.interiors)])
    return out


def natural_point(poly):
    """Point d'étiquette : centre du plus grand cercle inscrit."""
    from shapely import maximum_inscribed_circle

    ln = maximum_inscribed_circle(poly, tolerance=0.3)
    return ln.coords[0], ln.length


def export(results):
    out = dict(
        meta=dict(building="Pavillon Alexandre-Taché", address="283, boulevard Alexandre-Taché, Gatineau (Québec)", source="Plans UQO, février 2014", unit="m"),
        floors=[], spaces=[], entrances=[], marks=[], amenities=[], connectors=[], nav=dict(nodes=[], edges=[]),
    )
    base, node_floor = {}, []
    for r in results:
        k = r["k"]
        base[k] = len(node_floor)
        P = to_m(k, [n["p"] for n in r["nodes"]])
        node_floor += [k] * len(P)
        out["nav"]["nodes"] += [[k, *r2(p)] for p in P]
        code = {"walk": 0, "room": 1, "steps": 2}
        out["nav"]["edges"] += [[base[k] + a, base[k] + b, code[t]] for a, b, t in r["edges"] if a != b]
        fid, fr, en, level = FLOORS[k]
        out["floors"].append(dict(id=fid, level=level, name=dict(fr=fr, en=en), outline=poly_json(k, r["outline"]),
                                  walls=[p for w in r["walls"] for p in poly_json(k, w)],
                                  treads=[[*r2(to_m(k, [s[:2]])[0]), *r2(to_m(k, [s[2:]])[0])] for s in r["treads"]],
                                  steps=[poly_json(k, z)[0][0] for z in r["steps"]],
                                  doors=[[*r2(to_m(k, [d["hinge"]])[0]), *r2(to_m(k, [d["jamb"]])[0]), int(0 in d["spaces"])] for d in r["doors"]]))
        for i, s in sorted(r["spaces"].items(), key=lambda q: q[1]["id"]):
            c, rad = natural_point(s["poly"])
            item = dict(id=s["id"], floor=fid, code=s["code"], kind=s["kind"], sector=s["sector"], rings=poly_json(k, s["poly"])[0],
                        center=r2(to_m(k, [c])[0]), radius=round(rad * M, 2), area=round(s["poly"].area * M * M, 1), node=base[k] + s["node"])
            if s["label"]:
                item["label"] = dict(fr=s["label"][0], en=s["label"][1])
            if s["code"] in cur.KEYWORDS and k > 0:
                item["keywords"] = cur.KEYWORDS[s["code"]]
            if s.get("connector"):
                item["connector"] = s["connector"]
            if s["code"] == "B-0280":
                item["water"] = [c for q in to_m(k, [(221.1, 272), (305.6, 272), (305.6, 312.8), (221.1, 312.8)]) for c in r2(q)]
            out["spaces"].append(item)
        for e in r["entrances"]:
            out["entrances"].append(dict(number=e["number"], floor=fid, p=r2(to_m(k, [e["p"]])[0]), node=base[k] + e["node"], kind=e["kind"], automatic=e["automatic"], sector=e["sector"]))
        for m in r["marks"]:
            out["marks"].append(dict(number=m["number"], floor=fid, p=r2(to_m(k, [m["p"]])[0])))
        for kind, x, y in r["icons"]:
            if kind == "autodoor":
                continue
            q = to_m(k, [(x, y)])[0]
            wc = [z for z in out["spaces"] if z["floor"] == fid and z["kind"] == "washroom" and np.hypot(*(np.array(z["center"]) - q)) < 12]
            near = min(wc, key=lambda z: np.hypot(*(np.array(z["center"]) - q)))["node"] if wc else base[k] + int(np.hypot(*(P - q).T).argmin())
            out["amenities"].append(dict(kind=kind, floor=fid, p=r2(q), node=near))
    for table, kind in ((cur.ELEVATORS, "elevator"), (cur.STAIRS, "stairs")):
        for cid, st in table.items():
            stops = [dict(floor=FLOORS[k][0], node=base[k] + results[k]["stops"][cid]) for k in sorted(st)]
            out["connectors"].append(dict(id=cid, kind=kind, sector=cid.split("-")[1][0].upper(), stops=stops))
    door_node = {e["number"]: e["node"] for e in out["entrances"]}
    out["nav"]["edges"] += [[door_node[a], door_node[b], 3] for a, b in cur.OUTDOOR]
    return out


def main():
    with Pool(4) as pool:
        first = sorted(pool.imap_unordered(process, range(5), chunksize=1), key=lambda r: r[0])
        results = sorted(pool.imap_unordered(finish, first, chunksize=1), key=lambda r: r["k"])
    data = export(results)
    dst = HERE.parent / "src" / "data"
    dst.mkdir(parents=True, exist_ok=True)
    txt = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    (dst / "buildings" / "tache.json").write_text(txt)
    print(len(txt) // 1024, "Ko ;", len(data["spaces"]), "espaces ;", len(data["nav"]["nodes"]), "nœuds ;", len(data["nav"]["edges"]), "arêtes")


if __name__ == "__main__":
    main()
