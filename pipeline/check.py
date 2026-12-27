"""
Contrôle visuel et topologique de `buildings/tache.json`.

Dessine chaque étage (espaces, murs, portes, graphe) et vérifie que tous les
espaces codés sont atteignables, en général et en parcours sans marches.
Usage : python check.py [dossier_images]
"""
import json
import sys
from collections import defaultdict
from pathlib import Path

import cv2
import networkx as nx
import numpy as np

B = json.loads((Path(__file__).parent.parent / "src/data/buildings/tache.json").read_text())
Z = 9  # pixels par mètre
COL = dict(A="#84B1BE", B="#9BD8F5", C="#BCD3E6", D="#B1B5BA", E="#8DD8C0", F="#73D0D8", R="#EBD9B0")


def rgb(h):
    return tuple(int(h[i : i + 2], 16) for i in (5, 3, 1))


def ring(r, o):
    return np.int32((np.array(r).reshape(-1, 2) - o) * Z)


def draw(folder):
    folder.mkdir(parents=True, exist_ok=True)
    nodes = B["nav"]["nodes"]
    for k, f in enumerate(B["floors"]):
        pts = np.concatenate([np.array(p[0]).reshape(-1, 2) for p in f["outline"]])
        o, hi = pts.min(0) - 3, pts.max(0) + 3
        im = np.full((*((hi - o) * Z).astype(int)[::-1], 3), 255, np.uint8)
        for p in f["outline"]:
            cv2.fillPoly(im, [ring(r, o) for r in p], (235, 225, 235))
        for s in B["spaces"]:
            if s["floor"] != f["id"]:
                continue
            c = rgb(COL.get(s["sector"], "#dddddd"))
            if s["kind"] == "corridor":
                c = tuple(int(v * 0.4 + 153) for v in c)
            if s["kind"] in ("stair", "elevator", "washroom"):
                c = dict(stair=(120, 190, 250), elevator=(120, 220, 120), washroom=(230, 150, 120))[s["kind"]]
            cv2.fillPoly(im, [ring(r, o) for r in s["rings"]], c)
        for w in f["walls"]:
            cv2.fillPoly(im, [ring(r, o) for r in w], (70, 60, 60))
        for d in f["doors"]:
            cv2.line(im, *[tuple(int(v) for v in (np.array(q) - o) * Z) for q in (d[:2], d[2:4])], (0, 0, 230) if d[4] else (0, 160, 230), 2)
        for a, b, t in B["nav"]["edges"]:
            if nodes[a][0] == k:
                cv2.line(im, *[tuple(int(v) for v in (np.array(nodes[q][1:]) - o) * Z) for q in (a, b)], [(200, 0, 160), (190, 160, 60), (0, 0, 255), (0, 140, 0)][t], 1, 16)
        for s in B["spaces"]:
            if s["floor"] == f["id"]:
                p = (np.array(s["center"]) - o) * Z
                t = s["code"] or s["id"].split(":")[1]
                cv2.putText(im, t, (int(p[0]) - 3 * len(t), int(p[1]) + 4), 0, 0.33, (0, 0, 0) if s["code"] else (0, 0, 200), 1, 16)
        for e in B["entrances"]:
            if e["floor"] == f["id"]:
                p = tuple(int(v) for v in (np.array(e["p"]) - o) * Z)
                cv2.circle(im, p, 9, (0, 0, 0), -1)
                cv2.putText(im, str(e["number"]), (p[0] - 7, p[1] + 4), 0, 0.36, (255, 255, 255), 1, 16)
        for a in B["amenities"]:
            if a["floor"] == f["id"]:
                p = tuple(int(v) for v in (np.array(a["p"]) - o) * Z)
                cv2.circle(im, p, 5, (200, 80, 0) if a["kind"] == "washroom" else (0, 120, 0), -1)
        cv2.imwrite(str(folder / f"niveau-{k}.png"), im)


def graph(step_free=False):
    g = nx.Graph()
    g.add_nodes_from(range(len(B["nav"]["nodes"])))
    P = np.array([n[1:] for n in B["nav"]["nodes"]])
    for a, b, t in B["nav"]["edges"]:
        if not (step_free and t == 2):
            g.add_edge(a, b, w=float(np.hypot(*(P[a] - P[b]))) * (3 if t == 1 else 1))
    for c in B["connectors"]:
        if step_free and c["kind"] == "stairs":
            continue
        for a, b in zip(c["stops"], c["stops"][1:]):
            g.add_edge(a["node"], b["node"], w=15)
    return g


def connectivity():
    for sf in (False, True):
        g = graph(sf)
        main = max(nx.connected_components(g), key=len)
        lost = defaultdict(list)
        for s in B["spaces"]:
            if s["node"] not in main and (s["code"] or not sf):
                lost[s["floor"]].append(s["code"] or s["id"].split(":")[1])
        print("sans marches" if sf else "tous parcours", ":", {k: len(v) for k, v in lost.items()})
        for k, v in lost.items():
            print("  ", k, *v[:90])
        print("   entrées isolées :", [e["number"] for e in B["entrances"] if e["node"] not in main])


if __name__ == "__main__":
    if len(sys.argv) > 1:
        draw(Path(sys.argv[1]))
    connectivity()
