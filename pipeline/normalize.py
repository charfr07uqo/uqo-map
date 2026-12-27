"""
Régularisation des formes : les contours tirés des plans suivent chaque niche,
seuil de porte et meneau. Ce module les ramène à des formes simples (angles
droits, murs alignés d'un local à l'autre, arcs réguliers) sans déplacer un mur
de plus d'une trentaine de centimètres. Toutes les longueurs sont en mètres.
"""
from collections import defaultdict

import numpy as np
from shapely.geometry import MultiPolygon, Point, Polygon
from shapely.ops import unary_union

JOG = 0.36  # décrochement absorbé par le mur voisin
NICHE = 0.5  # largeur maximale d'une niche ou d'une saillie effacée
ALIGN = 0.16  # écart maximal entre deux murs ramenés sur la même ligne
THIN = 0.1  # épaisseur minimale d'une cloison dessinée
SAME = 0.07  # deux espaces ouverts l'un sur l'autre partagent exactement leur limite


def biggest(shape):
    """Plus grand polygone d'une forme éventuellement multiple."""
    parts = [g for g in getattr(shape, "geoms", [shape]) if g.geom_type == "Polygon" and not g.is_empty]
    return max(parts, key=lambda g: g.area) if parts else Polygon()


def drop_details(poly):
    """Efface les saillies étroites et bouche les niches, sauf si elles sont assez grandes pour compter."""
    r = NICHE / 2
    opened = biggest(poly.buffer(-r / 2, join_style=2).buffer(r / 2, join_style=2).intersection(poly))
    if opened.area < 0.88 * poly.area:
        opened = poly
    closed = opened.buffer(r, join_style=2).buffer(-r, join_style=2)
    out = opened
    for part in getattr(closed.difference(opened), "geoms", [closed.difference(opened)]):
        if part.geom_type != "Polygon" or part.is_empty:
            continue
        x0, y0, x1, y1 = part.bounds
        # une longue cloison mince reste un mur ; un trumeau ou une colonne disparaît
        if max(x1 - x0, y1 - y0) < 1.3 or part.area < 0.12:
            out = out.union(part.buffer(0.01, join_style=2))
    return biggest(out)


def kind(a, b):
    """Orientation d'une arête : « h », « v », « o » (oblique) ou « c » (morceau d'arc régulier)."""
    if a[2] and a[2] == b[2]:
        return "c"
    dx, dy = abs(b[0] - a[0]), abs(b[1] - a[1])
    if dy <= max(0.03, 0.105 * dx) or (dy < 0.24 and dx > 3.2 * dy):
        return "h"
    if dx <= max(0.03, 0.105 * dy) or (dx < 0.24 and dy > 3.2 * dx):
        return "v"
    return "o"


def arcs(pts):
    """Remplace chaque suite d'arêtes obliques épousant un cercle par un arc régulier."""
    n = len(pts)
    kinds = [kind(pts[i], pts[(i + 1) % n]) for i in range(n)]
    lengths = [np.hypot(*(pts[(i + 1) % n] - pts[i])[:2]) for i in range(n)]
    curved = [kinds[i] == "o" or lengths[i] < 1.0 for i in range(n)]
    if all(curved):
        start = 0
    else:
        start = next(i for i in range(n) if not curved[i])
    order = [(start + i) % n for i in range(n)]
    out, i, arc = [], 0, 0
    while i < n:
        j = i
        while j < n and curved[order[j]]:
            j += 1
        run = order[i:j]
        if len(run) >= 4 and sum(kinds[q] == "o" for q in run) >= 3:
            chain = np.array([pts[q] for q in run] + [pts[(run[-1] + 1) % n]])
            pieces, arc = fit(chain[:, :2], arc)
            out += pieces[:-1]
            i = j
        elif j > i:
            out += [pts[q] for q in run]
            i = j
        else:
            out.append(pts[order[i]])
            i += 1
    return np.array(out)


def fit(chain, arc):
    """Plus longs arcs de cercle possibles le long d'une ligne brisée ; le reste est gardé tel quel."""
    n = len(chain)
    out, i = [], 0
    while i < n - 1:
        best = None
        for j in range(n - 1, i + 3, -1):
            part = chain[i : j + 1]
            ln = np.hypot(*np.diff(part, axis=0).T)
            # points répartis régulièrement, pour que les meneaux ne pèsent pas plus que le mur
            at = np.r_[0, np.cumsum(ln)]
            if at[-1] < 2.2:
                break
            u = np.linspace(0, at[-1], max(12, int(at[-1] / 0.25)))
            P = np.c_[np.interp(u, at, part[:, 0]), np.interp(u, at, part[:, 1])]
            w = np.ones(len(P))
            for _ in range(4):  # ajustement qui ignore peu à peu les saillies
                A = np.c_[2 * P, np.ones(len(P))]
                sol, *_ = np.linalg.lstsq(A * w[:, None], (P**2).sum(1) * w, rcond=None)
                c = sol[:2]
                r = np.sqrt(max(sol[2] + c @ c, 1e-9))
                err = np.abs(np.hypot(*(P - c).T) - r)
                w = 1 / (1 + (err / 0.08) ** 2)
            if not 1.0 < r < 45:
                continue
            ang = np.unwrap(np.arctan2(P[:, 1] - c[1], P[:, 0] - c[0]))
            span = ang[-1] - ang[0]
            # un vrai mur courbe : peu d'écart, pas de zigzag, et surtout des arêtes obliques
            slanted = sum(q for q, a, b in zip(ln, part[:-1], part[1:]) if kind((*a, 0), (*b, 0)) == "o") / at[-1]
            smooth = np.percentile(err, 85) < min(0.2, 0.07 * r) and err.max() < min(0.5, 0.2 * r) and max(err[0], err[-1]) < 0.3
            if smooth and abs(span) > 0.4 and at[-1] < 1.2 * r * abs(span) and slanted > 0.5:
                best = j, c, r, ang[0], span
                break
        if best is None:
            out.append(np.array([*chain[i], 0.0]))
            i += 1
            continue
        j, c, r, a0, span = best
        arc += 1
        steps = max(3, int(np.ceil(abs(span) / np.radians(14))), int(np.ceil(abs(span) * r / 2.5)))
        curve = [np.array([*(c + r * np.array([np.cos(a0 + span * t / steps), np.sin(a0 + span * t / steps)])), arc]) for t in range(steps + 1)]
        out += curve
        i = j
        if i == n - 1:
            return out, arc
        out.pop()
    out.append(np.array([*chain[-1], 0.0]))
    return out, arc


def tidy(pts):
    """Retire les sommets confondus ou alignés."""
    pts = [np.asarray(p, float) for p in pts]
    changed = True
    while changed and len(pts) > 3:
        changed = False
        for i in range(len(pts)):
            a, b, c = pts[i - 1], pts[i], pts[(i + 1) % len(pts)]
            if a[2] and a[2] == b[2] == c[2]:
                continue
            if np.hypot(*(b - a)[:2]) < 0.02 or abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 0.015 * max(np.hypot(*(c - a)[:2]), 0.02):
                if np.hypot(*(b - a)[:2]) < 0.02 and b[2] and not a[2]:
                    pts[i - 1][2] = b[2]
                del pts[i]
                changed = True
                break
    return np.array(pts)


def at_door(a, b, doors):
    """Vrai si une arête suit un seuil de porte et non la face d'un mur."""
    if not len(doors):
        return False
    mid = (a[:2] + b[:2]) / 2
    ln = np.hypot(*(b - a)[:2])
    u = doors[:, 2:] - doors[:, :2]
    size = np.hypot(*u.T)
    d = mid - (doors[:, :2] + doors[:, 2:]) / 2
    along, across = np.abs((d * u).sum(1)) / size, np.abs(d[:, 0] * u[:, 1] - d[:, 1] * u[:, 0]) / size
    parallel = np.abs((b - a)[:2] @ u.T) > 0.95 * ln * size
    return bool((parallel & (across < 0.3) & (along < 0.35) & (ln < size + 0.7)).any())


def square(pts, doors=()):
    """Redresse les arêtes presque droites et absorbe les petits décrochements."""
    for _ in range(400):
        pts = tidy(pts)
        n = len(pts)
        if n < 5:
            break
        E = [(np.hypot(*(pts[(i + 1) % n] - pts[i])[:2]), i) for i in range(n)]
        K = [kind(pts[i], pts[(i + 1) % n]) for i in range(n)]
        done = True
        for ln, i in sorted(E):
            if ln > JOG:
                break
            a, b = (i - 1) % n, (i + 1) % n
            p, q = i, (i + 1) % n  # extrémités de la petite arête
            ka, kb, la, lb = K[a], K[b], E[a][0], E[b][0]
            if K[i] == "c":
                continue
            if ka == kb and ka in "hv":
                la, lb = (v * (0.02 if at_door(pts[e], pts[(e + 1) % n], doors) else 1) for v, e in ((la, a), (lb, b)))
                axis = 1 if ka == "h" else 0
                value = pts[p][axis] if la >= lb else pts[q][axis]
                new = pts.copy()
                for v in ((a, p, q, (b + 1) % n)):
                    if v in (p, q) or (v == a and la < lb) or (v == (b + 1) % n and la >= lb):
                        new[v][axis] = value
            elif {ka, kb} == {"h", "v"}:
                h, v = (p, q) if ka == "h" else (q, p)
                corner = np.array([pts[v][0], pts[h][1], 0.0])
                new = pts.copy()
                new[p] = new[q] = corner
            elif ln < 0.2 and ka == kb == "o":
                new = pts.copy()
                new[p] = new[q] = (pts[p] + pts[q]) / 2
            elif ln < 0.3 and ka != kb and (ka in "hv" or kb in "hv"):
                new = pts.copy()  # mur droit contre oblique : on garde l'extrémité du mur droit
                new[p] = new[q] = pts[p] if ka in "hv" else pts[q]
            else:
                continue
            new = tidy(new)
            if len(new) >= 4 and Polygon(new[:, :2]).is_valid:
                pts, done = new, False
                break
        if done:
            break
    return pts


def snap(shapes, raw, doors):
    """Aligne les murs de tous les espaces d'un étage : une ligne commune par mur."""
    faces = {"h": [], "v": []}
    for key, loops in shapes.items():
        for li, pts in enumerate(loops):
            n = len(pts)
            area = sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n))
            for i in range(n):
                a, b = pts[i], pts[(i + 1) % n]
                k = kind(a, b)
                if k in "oc":
                    continue
                along = 0 if k == "h" else 1
                turn = np.sign(b[along] - a[along]) * np.sign(area)
                ln = abs(b[along] - a[along])
                value = (a[1 - along] + b[1 - along]) / 2
                if at_door(a, b, doors):
                    ln *= 0.02
                faces[k].append([value, min(a[along], b[along]), max(a[along], b[along]), turn, ln, key, li, i])
    def touching(k, f, g):
        """Vrai si les deux espaces sont ouverts l'un sur l'autre le long de ce trait."""
        lo, hi = max(f[1], g[1]), min(f[2], g[2])
        at = (f[0] + g[0]) / 2
        near = 0
        for t in np.linspace(lo, hi, 9)[1:-1]:
            p = Point(t, at) if k == "h" else Point(at, t)
            near += raw[f[5]].distance(p) < 0.045 and raw[g[5]].distance(p) < 0.045
        return near >= 5

    lines = {}
    for k, items in faces.items():
        items.sort(key=lambda q: q[0])
        parent = list(range(len(items)))

        def find(i):
            while parent[i] != i:
                parent[i] = parent[parent[i]]
                i = parent[i]
            return i

        facing = []
        for i, f in enumerate(items):
            for j in range(i + 1, len(items)):
                g = items[j]
                gap = g[0] - f[0]
                if gap > ALIGN:
                    break
                apart = max(f[1], g[1]) - min(f[2], g[2])
                if f[3] == g[3] and apart < 2.5:
                    parent[find(j)] = find(i)
                elif f[3] != g[3] and apart < -0.3 and gap < THIN and f[5] != g[5]:
                    facing.append((i, j))
        groups = defaultdict(list)
        for i in range(len(items)):
            groups[find(i)].append(i)
        value, team = {}, {}
        for group in groups.values():
            # les chaînes trop larges sont recoupées pour ne pas déplacer un mur
            group.sort(key=lambda i: items[i][0])
            while group:
                part = [i for i in group if items[i][0] - items[group[0]][0] <= 1.6 * ALIGN]
                group = group[len(part) :]
                w = np.array([items[i][4] for i in part])
                value[part[0]] = float(items[part[np.searchsorted(np.cumsum(w), w.sum() / 2)]][0])
                team.update({i: part[0] for i in part})
        own = {}
        for i, j in facing:
            f, g = items[i], items[j]
            if touching(k, f, g):
                if abs(f[0] - g[0]) < SAME:  # limite commune : la plus courte suit la plus longue
                    small, large = (i, j) if f[4] < g[4] else (j, i)
                    own[small] = value[team[large]]
            else:
                a, b = team[i], team[j]
                lack = THIN - (value[b] - value[a])
                if 0 < lack < 2 * THIN and (f[3] > 0) == (k == "v"):
                    value[a] -= lack / 2
                    value[b] += lack / 2
        for i, f in enumerate(items):
            lines[(f[5], f[6], f[7])] = (k, own.get(i, value[team[i]]))
    out = {}
    for key, loops in shapes.items():
        out[key] = []
        for li, pts in enumerate(loops):
            n, new = len(pts), []
            for i in range(n):
                before, after = lines.get((key, li, (i - 1) % n)), lines.get((key, li, i))
                p = pts[i].copy()
                same = before and after and before[0] == after[0]
                for ln in (before, after):
                    if ln:
                        p[1 if ln[0] == "h" else 0] = ln[1]
                if same and abs(before[1] - after[1]) > 0.01:
                    first = pts[i].copy()
                    first[1 if before[0] == "h" else 0] = before[1]
                    new.append(first)
                new.append(p)
            out[key].append(np.array(new))
    return out


def to_loops(poly):
    return [np.c_[np.array(r.coords[:-1]), np.zeros(len(r.coords) - 1)] for r in (poly.exterior, *poly.interiors)]


def to_poly(loops):
    loops = [tidy(q) for q in loops if len(q) > 2]
    if not loops or len(loops[0]) < 3:
        return Polygon()
    holes = [q[:, :2] for q in loops[1:] if len(q) > 2 and Polygon(q[:, :2]).area > 0.5]
    return biggest(Polygon(loops[0][:, :2], holes).buffer(0))


def score(a, b):
    """Recouvrement de deux formes, de 0 à 1."""
    return a.intersection(b).area / max(a.union(b).area, 1e-9) if a.is_valid and b.is_valid else 0


def normalize(polys, doors=(), keep=None):
    """
    Régularise tous les espaces d'un étage.

    polys : {clé: polygone en mètres} ; doors : [[x, y, x, y]] des seuils ; keep : {clé: points qui doivent rester à l'intérieur}.
    Renvoie {clé: polygone}, sans chevauchement ; une forme qui s'éloignerait trop du plan est
    seulement allégée.
    """
    keep = keep or {}
    doors = np.array(doors, float).reshape(-1, 4)
    base = {i: drop_details(p) for i, p in polys.items()}
    shapes = {}
    for i, p in base.items():
        loops = [square(arcs(q), doors) for q in to_loops(p.simplify(0.05))]
        good = to_poly(loops)
        shapes[i] = loops if score(good, p) > 0.88 else to_loops(p.simplify(0.12))
    for _ in range(2):
        shapes = {i: [square(q, doors) for q in loops] for i, loops in snap(shapes, polys, doors).items()}
    shapes = snap(shapes, polys, doors)
    out = {}
    for i, p in polys.items():
        q = to_poly(shapes[i])
        inside = all(q.buffer(0.05).contains(Point(z)) for z in keep.get(i, []))
        if score(q, p) < min(0.86, 0.97 * score(base[i], p)) or not inside:
            q = base[i].simplify(0.12)
        out[i] = biggest(q)
    # aucun chevauchement : le plus petit local garde sa forme
    order = sorted(out, key=lambda i: out[i].area)
    for n, i in enumerate(order):
        rest = [out[j] for j in order[:n] if out[j].intersects(out[i]) and out[j].intersection(out[i]).area > 1e-4]
        if rest:
            cut = biggest(out[i].difference(unary_union(rest)))
            out[i] = biggest(cut.buffer(-0.04, join_style=2).buffer(0.04, join_style=2)) if cut.area > 0.5 * out[i].area else out[i]
    return {i: to_poly(to_loops(p)) for i, p in out.items()}


def straight_outline(shape):
    """Contour extérieur du bâtiment, sans les dentelures des fenêtres."""
    parts = []
    for g in getattr(shape, "geoms", [shape]):
        loops = [square(arcs(q)) for q in to_loops(drop_details(g).simplify(0.05))]
        q = to_poly(loops)
        parts.append(q if score(q, g) > 0.9 else g.simplify(0.15))
    return MultiPolygon([p for p in parts if not p.is_empty]) if len(parts) > 1 else parts[0]
