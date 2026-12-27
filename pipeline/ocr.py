"""
Lecture optique des numéros de local.

Les plans ne contiennent aucun texte : les lettres sont tracées au trait. On
redessine donc chaque zone en trait fin, à plusieurs échelles et dans les deux
orientations, puis on lit le tout avec RapidOCR et on vote sur les codes
reconnus (A-0182, C0424, E-2607...). Compter une vingtaine de minutes.

Produit `intermediate/codes.json` et `intermediate/text-boxes.json` (boîtes
seulement : le texte brut, qui contient des noms de personnes, n'est pas gardé).
Usage : python ocr.py  |  python ocr.py essai   (une seule zone, sans écriture)
"""
import json
import re
import sys
from collections import Counter, defaultdict
from multiprocessing import Pool
from pathlib import Path

import cv2
import numpy as np

import vectors

OUT = Path(__file__).parent / "intermediate"
CODE = re.compile(r"^([A-FR])[-_. ]?([0-3MS][O0-9]{3})([A-Za-z]?)([.,]\d{1,2})?$")
# (échelle px/pt, côté de la tuile en pt, pas relatif, sans lignes longues ni battants)
PASSES = ((10, 80, 0.7, False), (18, 50, 0.7, False), (11, 72, 0.6, True))
_engine = None
_floors = None


def distance_to_segment(P, a, b):
    ab = b - a
    t = ((P - a) @ ab) / max(ab @ ab, 1e-9)
    return np.hypot(*(P - (a + np.clip(t, 0, 1)[:, None] * ab)).T)


def without_drawing(floor):
    """Segments restants une fois retirés les longs traits et les battants de porte."""
    s = floor["segments"]
    L = np.hypot(s[:, 0] - s[:, 2], s[:, 1] - s[:, 3])
    drop = L > 5.2
    for d in floor["doors"]:
        near = [distance_to_segment(P, d["hinge"], d["tip"]) < 0.45 for P in (s[:, :2], s[:, 2:])]
        r = np.hypot(*(d["tip"] - d["center"]))
        arc = [abs(np.hypot(*(P - d["center"]).T) - r) < 0.35 for P in (s[:, :2], s[:, 2:])]
        lo, hi = d["points"].min(0) - 0.2, d["points"].max(0) + 0.2
        box = (s[:, :2] > lo).all(1) & (s[:, 2:] > lo).all(1) & (s[:, :2] < hi).all(1) & (s[:, 2:] < hi).all(1)
        drop |= (near[0] & near[1]) | (arc[0] & arc[1] & box & (L < 2.5))
    return s[~drop]


def render(segments, x0, y0, side, scale):
    m = ((np.maximum(segments[:, 0], segments[:, 2]) > x0) & (np.minimum(segments[:, 0], segments[:, 2]) < x0 + side)
         & (np.maximum(segments[:, 1], segments[:, 3]) > y0) & (np.minimum(segments[:, 1], segments[:, 3]) < y0 + side))
    im = np.full((side * scale, side * scale), 255, np.uint8)
    for a, b, c, d in np.round((segments[m] - (x0, y0, x0, y0)) * scale * 16).astype(int).tolist():
        cv2.line(im, (a, b), (c, d), 0, 2, cv2.LINE_AA, 4)
    return im


def read_tile(job):
    global _engine
    k, x0, y0, side, scale, rotated, stripped = job
    if _engine is None:
        from rapidocr_onnxruntime import RapidOCR

        _engine = RapidOCR(intra_op_num_threads=1)
    im = render(_floors[stripped][k], x0, y0, side, scale)
    if (im < 200).mean() < 0.0005:
        return []
    if rotated:
        im = cv2.rotate(im, cv2.ROTATE_90_CLOCKWISE)
    found, _ = _engine(cv2.cvtColor(im, cv2.COLOR_GRAY2BGR), use_cls=False, box_thresh=0.4, text_score=0.3)
    out = []
    for quad, text, conf in found or []:
        pts = [(v, side * scale - u) if rotated else (u, v) for u, v in quad]
        p = np.array(pts) / scale + (x0, y0)
        out.append(dict(floor=k, rot=int(rotated), text=text, conf=float(conf), box=[*p.min(0), *p.max(0)]))
    return out


def normalize(text):
    """Corrige les confusions courantes (O/0, I/1, S/5...) ; None si ce n'est pas un code."""
    t = re.sub(r"[–—−一=]", "-", text.replace(" ", "")).replace("CSO", "CS0").replace("BM1O", "BM10")
    m = re.match(r"^([A-FR8])(-?)(.*)$", t)
    if not m:
        return None
    sector, dash, rest = m.groups()
    head = rest[:1] + rest[1:4].translate(str.maketrans("OoDQIlSZB", "000011528"))
    head = {"O": "0", "o": "0", "D": "0", "Q": "0", "I": "1", "l": "1", "|": "1"}.get(head[:1], head[:1]) + head[1:]
    code = ("B" if sector == "8" else sector) + dash + head + rest[4:].upper().replace(",", ".")
    return code if CODE.match(code) else None


def vote(readings):
    """Regroupe les lectures voisines et retient le code le plus souvent reconnu."""
    groups = defaultdict(list)
    for r in readings:
        code = normalize(r["text"])
        if not code:
            continue
        c = np.array([r["box"][0] + r["box"][2], r["box"][1] + r["box"][3]]) / 2
        g = next((g for g in groups[r["floor"]] if np.hypot(*(g["c"] - c)) < 2.6), None)
        if g is None:
            g = dict(c=c, items=[])
            groups[r["floor"]].append(g)
        g["items"].append((code, r))
    out = []
    for k in sorted(groups):
        for g in groups[k]:
            tally = Counter()
            for code, r in g["items"]:
                tally[code] += r["conf"]
            best = tally.most_common(1)[0][0]
            same = [r for code, r in g["items"] if code == best]
            out.append(dict(floor=k, code=best, box=np.median([r["box"] for r in same], 0).round(2).tolist(), rot=round(np.mean([r["rot"] for r in same]))))
    return out


def text_boxes(readings):
    out = set()
    for r in readings:
        b = [round(float(v), 1) for v in r["box"]]
        if r["conf"] >= 0.55 and sum(c.isalnum() and ord(c) < 400 for c in r["text"]) >= 3 and min(b[2] - b[0], b[3] - b[1]) <= 9:
            out.add((r["floor"], *b))
    return sorted(out)


def main():
    global _floors
    floors = vectors.load()
    _floors = {False: [f["segments"] for f in floors], True: [without_drawing(f) for f in floors]}
    if "essai" in sys.argv:
        found = [r for rot in (False, True) for r in read_tile((1, 560, 440, 80, 10, rot, False))]
        print([c["code"] for c in vote(found)])
        return
    jobs = [(k, x, y, side, scale, rot, stripped) for k in range(5) for scale, side, step, stripped in PASSES
            for x in np.arange(30, 770, side * step) for y in np.arange(25, 575, side * step)
            if not (x > 575 and y < 125) for rot in (False, True)]
    with Pool() as pool:
        readings = [r for part in pool.imap_unordered(read_tile, jobs, chunksize=8) for r in part]
    codes = vote(readings)
    (OUT / "codes.json").write_text(json.dumps(codes, indent=0))
    (OUT / "text-boxes.json").write_text(json.dumps(text_boxes(readings), separators=(",", ":")))
    print(len(codes), "codes")


if __name__ == "__main__":
    main()
