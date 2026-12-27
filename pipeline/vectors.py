"""
Lecture vectorielle du PDF des plans.

Transforme chaque page (un étage) en segments, repère les battants de porte à
partir des arcs de cercle, et récupère les aplats de couleur des secteurs ainsi
que les pictogrammes (toilettes, ascenseurs, portes automatiques).
"""
import warnings

warnings.filterwarnings("ignore")
from collections import defaultdict
from multiprocessing import Pool
from pathlib import Path
import pickle

import numpy as np
import pymupdf

HERE = Path(__file__).parent
PDF = HERE / "source" / "plan-uqo-tache.pdf"
CACHE = HERE / "intermediate" / "vectors.pkl"

# Couleur de remplissage -> secteur
SECTOR_COLORS = {
    "A": (0.51, 0.70, 0.74), "B": (0.0, 0.68, 0.94), "C": (0.08, 0.46, 0.74),
    "D": (0.35, 0.40, 0.43), "E": (0.16, 0.69, 0.54), "F": (0.0, 0.66, 0.71),
}
GREEN, BLUE = (0.02, 0.41, 0.22), (0.08, 0.46, 0.74)


def close_color(a, b):
    return a is not None and max(abs(x - y) for x, y in zip(a, b)) < 0.03


def path_segments(items):
    """Aplati les courbes et rectangles d'un tracé en segments (x0, y0, x1, y1)."""
    out = []
    for it in items:
        if it[0] == "l":
            out.append((it[1].x, it[1].y, it[2].x, it[2].y))
        elif it[0] == "c":
            p = [np.array([q.x, q.y]) for q in it[1:]]
            prev = p[0]
            for t in np.linspace(0, 1, 9)[1:]:
                q = (1 - t) ** 3 * p[0] + 3 * (1 - t) ** 2 * t * p[1] + 3 * (1 - t) * t * t * p[2] + t**3 * p[3]
                out.append((*prev, *q))
                prev = q
        elif it[0] == "re":
            r = it[1]
            out += [(r.x0, r.y0, r.x1, r.y0), (r.x1, r.y0, r.x1, r.y1), (r.x1, r.y1, r.x0, r.y1), (r.x0, r.y1, r.x0, r.y0)]
        elif it[0] == "qu":
            c = [it[1].ul, it[1].ur, it[1].lr, it[1].ll]
            out += [(c[k].x, c[k].y, c[(k + 1) % 4].x, c[(k + 1) % 4].y) for k in range(4)]
    return out


def read_page(index):
    page = pymupdf.open(PDF)[index]
    segments, sectors, icons = [], [], []
    for d in page.get_drawings():
        color, fill, r = d.get("color"), d.get("fill"), d["rect"]
        if "s" in d["type"] and color and max(color) < 0.2:
            segments += path_segments(d["items"])
        if not fill or max(fill) - min(fill) < 0.05:
            continue
        # la légende occupe le coin supérieur droit de la page
        if r.x0 > 685 and r.y1 < 210 or r.x1 < 130 and r.y1 < 70:
            continue
        if r.width < 40 and r.height < 40:
            c = ((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2)
            if close_color(fill, BLUE):
                icons.append(("washroom", *c))
            elif close_color(fill, GREEN):
                icons.append(("elevator" if r.height > r.width * 1.25 else "autodoor", *c))
        else:
            name = next((n for n, c in SECTOR_COLORS.items() if close_color(fill, c)), None)
            if name:
                sectors.append((name, [(s[0], s[1]) for s in path_segments(d["items"])]))
    seg = np.array(segments)
    return dict(segments=seg, sectors=sectors, icons=icons, doors=find_doors(seg))


def find_doors(A):
    """
    Repère les portes battantes : une chaîne de segments courts qui forme un quart
    de cercle, plus le vantail reliant le centre à une extrémité de l'arc.
    Renvoie des dictionnaires {hinge, jamb, tip, center, radius, points}.
    """
    L = np.hypot(A[:, 0] - A[:, 2], A[:, 1] - A[:, 3])
    key = lambda x, y: (round(x * 8), round(y * 8))
    ends = defaultdict(list)
    ok = np.nonzero((L > 0.12) & (L < 3.2))[0]
    for i in ok:
        ends[key(*A[i, :2])].append((i, 0))
        ends[key(*A[i, 2:])].append((i, 1))

    def near(x, y):
        kx, ky = key(x, y)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for i, e in ends.get((kx + dx, ky + dy), ()):
                    if np.hypot(A[i, 2 * e] - x, A[i, 2 * e + 1] - y) < 0.09:
                        yield i, e

    def grow(i, e):
        chain, turn = [i], None
        pts = [A[i, 2 * (1 - e) : 2 * (1 - e) + 2], A[i, 2 * e : 2 * e + 2]]
        while len(chain) < 40:
            d, best = pts[-1] - pts[-2], None
            for j, f in near(*pts[-1]):
                if j in chain:
                    continue
                q = A[j, 2 * (1 - f) : 2 * (1 - f) + 2]
                d2 = q - pts[-1]
                a = np.degrees(np.arctan2(d[0] * d2[1] - d[1] * d2[0], d @ d2))
                if 2 < abs(a) < 32 and (turn is None or np.sign(a) == turn) and (best is None or abs(a) < abs(best[0])):
                    best = (a, j, q)
            if best is None:
                break
            turn = np.sign(best[0])
            chain.append(best[1])
            pts.append(best[2])
        return chain, pts

    used, found = set(), []
    for i in ok:
        if i in used:
            continue
        (c1, p1), (c2, p2) = grow(i, 1), grow(i, 0)
        cand = [(c1, p1), (c2, p2)]
        if len(c1) > 1 and len(c2) > 1:
            cand.append((c2[::-1][:-1] + c1, p2[::-1][:-2] + p1))
        c, p = max(cand, key=lambda q: len(q[0]))
        if len(c) < 4:
            continue
        P = np.array(p)
        sol, *_ = np.linalg.lstsq(np.c_[2 * P, np.ones(len(P))], (P**2).sum(1), rcond=None)
        ce, r = sol[:2], np.sqrt(max(sol[2] + sol[:2] @ sol[:2], 0))
        if not 1.6 < r < 7.5 or np.abs(np.hypot(*(P - ce).T) - r).max() > 0.12 * r + 0.05:
            continue
        a = np.unwrap(np.arctan2(*(P - ce).T[::-1]))
        if not 55 < np.degrees(abs(a[-1] - a[0])) < 125:
            continue
        used.update(c)
        found.append(dict(center=ce, radius=r, points=P))

    big = np.nonzero((L > 1.0) & (L < 12))[0]
    U, V = np.r_[A[big][:, :2], A[big][:, 2:]], np.r_[A[big][:, 2:], A[big][:, :2]]
    LL = np.r_[L[big], L[big]]
    doors = []
    for d in found:
        r, best = d["radius"], None
        for tip, jamb in ((d["points"][0], d["points"][-1]), (d["points"][-1], d["points"][0])):
            g = np.hypot(*(U - tip).T) + np.hypot(*(V - d["center"]).T) + np.where(abs(LL - r) > 0.35 * r, 99, 0)
            i = g.argmin()
            if g[i] < 0.35 * r and (best is None or g[i] < best[0]):
                best = (g[i], tip, jamb, V[i])
        if best is None:
            continue
        d.update(tip=best[1], jamb=best[2], hinge=best[3])
        # certains battants sont dessinés en double dans le PDF
        if all(np.hypot(*(d["hinge"] - e["hinge"])) > 0.8 or np.hypot(*(d["jamb"] - e["jamb"])) > 0.8 for e in doors):
            doors.append(d)
    return doors


def load():
    """Vecteurs des cinq étages (mis en cache, l'extraction prend environ une minute)."""
    if CACHE.exists():
        return pickle.loads(CACHE.read_bytes())
    with Pool(4) as pool:
        data = pool.map(read_page, range(5))
    CACHE.parent.mkdir(exist_ok=True)
    CACHE.write_bytes(pickle.dumps(data))
    return data


if __name__ == "__main__":
    for k, f in enumerate(load()):
        print(k, len(f["segments"]), "segments", len(f["doors"]), "portes", [s[0] for s in f["sectors"]], f["icons"])
