"""
Curation manuelle des plans du pavillon Alexandre-Taché.

Ce fichier regroupe toutes les décisions humaines qui complètent l'extraction
automatique : corrections d'OCR, codes masqués, cloisons à fermer, zones hors
bâtiment, escaliers/ascenseurs, portes extérieures et libellés fonctionnels.

Les coordonnées sont en points PDF, dans le repère de la page de l'étage visé.
Étages : 0 = sous-sol, 1 = rez-de-chaussée, 2 = 1er, 3 = 2e, 4 = 3e.
Les noms de personnes imprimés sur les plans de 2014 sont volontairement exclus.
"""

# --- Corrections des codes lus par OCR --------------------------------------
RENAME = {
    (1, "D3408"): "C0340B", (1, "C0401M"): "C0401", (1, "B0250F"): "B0250B",
    (1, "E-0203E"): "E-0203", (1, "E-0178"): "F-0178", (1, "R-0200"): "R-0200",
    (2, "A1503"): "C1503", (2, "D-1238"): "D-1288", (2, "D-1412"): "D-1417",
    (2, "C1821L"): "C1821", (2, "F-1308"): "E-1308",
    (3, "C-2603"): "E-2603", (3, "E2507"): "C2507", (3, "E-2617E"): "E-2617",
    (3, "C2309I"): "C2309", (3, "C2338"): "C2332",
    (4, "B3804"): "C3804",
}
REMOVE = {
    (1, "C0413C"), (1, "CS070"), (1, "C0071"), (1, "C0072"), (4, "AS515"),
}
# Codes ajoutés ou déplacés (étiquette illisible, masquée ou imprimée hors de la pièce)
PLACE = {
    0: {"CS070A": (654, 388.4), "CS069": (701.5, 347)},
    1: {
        "E-0219": (273.1, 60.7), "B-0255": (323.3, 178), "B-0253": (323.3, 199), "B-0239": (340, 198),
        "B-0271": (298, 249.4), "B-0300": (412.5, 149), "B-0301": (413.2, 140.9), "B-0302": (423, 140.9),
        "B-0303": (431.9, 142.3), "B-0304": (439.9, 141.6), "B-0305": (439.9, 148.6), "B-0259A": (178, 205),
        "B-0224": (506.5, 214.6), "C0307": (554.1, 315.1), "C0340A": (657, 349.3), "C0404": (667.2, 411.3),
        "C0413": (664.8, 500.8), "C0413A": (676.6, 500.8), "C0427": (506.9, 494), "C0423": (563.9, 522),
        "C0402A": (725.2, 392), "D-0415": (262.5, 544), "D-0440A": (244.4, 439), "D-0440B": (253.1, 446.2),
        "D-0447A": (287.3, 349.1), "D-0447B": (300, 345.6), "D0428": (240.6, 492), "D0417": (251.2, 508.1),
        "F-0111A": (74.4, 371.7), "F-0101A": (61.2, 314.3), "F-0163": (60.3, 320), "F-0247": (75.4, 387.2),
        "F-0249": (75.4, 379.8), "F-0237": (84.6, 440.5), "F-0133": (83.9, 454), "A-0106": (413.8, 418.8),
        "C0422": (597.6, 499.8), "R-0200": (333, 523.8), "D-0445": (262, 353), "D-0443": (262.5, 410), "D-0407": (199, 501),
    },
    2: {
        "A-1100": (441.9, 363.3), "A-1101A": (442.8, 372.8), "A-1101B": (452.5, 372.8), "A-1101C": (461, 372.8),
        "C1318": (532.2, 328.7), "C1333": (568.8, 337.2), "C1335": (579, 336.5), "C1404": (657.8, 409.7),
        "C1410": (670.2, 455.1), "C1508": (714.4, 532.7), "C1509": (704.4, 532.7), "C1807": (624, 531.8),
        "C1809": (612.6, 531.8), "C1818": (561.1, 510.3), "C1819": (555, 532.2), "C1820": (549.6, 510.3),
        "B-1260": (240, 246.2), "D1419": (252.4, 502), "R-1003": (323.9, 524.4),
    },
    3: {
        "F2063": (60.8, 311.8), "E-2200": (290.6, 73.8), "E-2607": (244.7, 113.4), "E-2605": (253.7, 114),
        "E-2500": (171.9, 75), "B2226": (497.5, 206), "C2314": (524.1, 306.4), "C2320": (530.6, 336.5),
        "C2330": (543.4, 350.4), "C2338": (605.2, 349.6), "C2334": (573.8, 349.6), "C2336": (588.6, 350),
        "C2333": (565.7, 335.8), "C2335": (580.5, 335.8), "C2337": (594.4, 335.8), "C2339": (608.5, 335.8),
        "C2343": (637.5, 335.8), "C2910": (540, 508.4), "C2401": (658.4, 372.1), "C2505": (704.8, 483.6), "C2818": (595.6, 507.9),
        "C2820": (585.4, 497.9), "C2507": (742.8, 484),
    },
    4: {"C3314": (525, 312.5), "C3319": (547.2, 328.1), "C-3346": (671, 341)},
}

# --- Cloisons ajoutées -------------------------------------------------------
# "mur" : cloison réelle absente ou interrompue sur le dessin ; "limite" : simple
# frontière entre deux espaces ouverts, franchissable à pied.
WALLS = {
    0: [(701.4, 385, 701.4, 463)],
    1: [(546.8, 474, 546.8, 520.4), (615.4, 474, 615.4, 520.4)],
    2: [(502, 535.6, 541, 535.6)],
    3: [], 4: [],
}
LIMITS = {
    0: [],
    1: [
        # cafétéria et aire commune (lignes pointillées du plan)
        (435.7, 259, 435.7, 320), (435.7, 320, 484.5, 320), (435.7, 259, 492, 259),
        (363.5, 259, 426.5, 259), (426.5, 259, 426.5, 321.5), (398, 321.5, 426.5, 321.5),
        # musculation / gymnase
        (280, 163, 280, 222.5), (280, 222.5, 284.7, 230.3), (284.7, 230.3, 313.5, 230.3),
        (280, 181.6, 313.5, 181.6),
    ],
    2: [(516.9, 238, 516.9, 297)], 3: [], 4: [],
}
# Ouvertures sans porte battante (portes pliantes ou coulissantes) à percer dans le dessin
OPENINGS = {
    0: [(692.8, 345.6, 710.5, 352.6)],
    1: [
        # lien E-B : marches, rampe et palier
        (329.8, 159.3, 336.6, 163.4), (329.8, 174.5, 334.3, 187), (337.7, 151.5, 341.8, 187),
        # tapis des vestibules 6 et 43
        (474.6, 511.8, 494.4, 517), (474.6, 529.6, 494.4, 534.2),
        # rampe entre le hall D et le couloir de l'auditorium
        (258.4, 482.6, 265.6, 494.2),
        # marches entre le hall B et le couloir de la piscine, changement de niveau de ce couloir
        (325.4, 251, 333.4, 258.8), (318.4, 263, 325.7, 265.2),
        # rampe dessinée en « V » entre B-0228 et le hall de la cafétéria
        (395.4, 324.4, 406.4, 331.2),
    ],
    # portes pliantes, puis rampes dessinées en « V »
    2: [(429.6, 275, 437.9, 283.5), (536.6, 243.4, 539.1, 253), (517.9, 293.8, 526.8, 302.3)],
    # marches entre la bibliothèque et l'aile C
    3: [(544.9, 239, 551.2, 243.4), (524.8, 297.4, 528.6, 302.6)], 4: [],
}
# Traits à effacer : marches, rampes et projections de l'étage supérieur, sans mur au sol
ERASE = {
    0: [],
    # couloir D0446, à l'ouest de l'auditorium : nez de marches et tracé de la rampe
    1: [(208.8, 357.2, 215.6, 355.3), (209, 358.4, 212.6, 357.3), (209.2, 359.5, 213, 358.4), (209.4, 360.5, 213.2, 359.4),
        (215.4, 355.7, 220.1, 379.9), (215.6, 355.7, 222.2, 375.4), (220.5, 379.7, 222.4, 379.1)],
    2: [(454.1, 242, 457.2, 274.2), (456.6, 274.1, 501, 274.1), (503.2, 238.4, 499.4, 296)], 3: [], 4: [],
}
# Seuils de portes dessinées sans arc (vantail en diagonale) : traités comme des portes
PASSAGES = {
    0: [],
    1: [(550.9, 257, 553.8, 257), (551, 236.6, 557.2, 236.6), (530.9, 287.6, 530.9, 290.6), (336.7, 521.2, 336.7, 526.6), (309.6, 521.2, 309.6, 526.6), (654.6, 342.6, 654.2, 348.6), (657.8, 345.4, 662, 347.4), (661.4, 337.2, 660.4, 341.2)],
    2: [(539.6, 253, 539.6, 256.2), (548, 256.8, 551.2, 256.8), (557.8, 257, 561.2, 257), (537.9, 276.3, 537.9, 279.8),
        (544.4, 272.2, 544.4, 275.5), (544.4, 283.3, 544.4, 287), (524.9, 256.4, 528.3, 256.4)],
    3: [(660.4, 342.9, 660.4, 346.2)], 4: [],
}
# Trajets extérieurs directs entre deux portes, pour les locaux sans lien intérieur
OUTDOOR = [("12", "8"), ("26", "32")]
# Liens intérieurs par des marches que le dessin ne permet pas de déduire
LINKS = {1: [((170.2, 136.2), (172, 108))]}

# --- Regroupements : tous les morceaux dont le centre tombe dans le polygone
# rejoignent l'espace indiqué (gradins, rayonnages, bassin, bacs...) ----------
MERGE = {
    0: [],
    1: [
        ("B-0202", [(397, 339), (426, 339), (426, 375.5), (397, 375.5)]),
        ("B-0280", [(201, 265), (315.6, 265), (315.6, 320), (201, 320)]),
        ("E-0218", [(235, 39), (271, 39), (271, 73), (235, 73)]),
        ("D-0443", [(226, 351), (298, 351), (283, 424), (240, 424)]),
        ("A-0105", [(437, 376), (461, 376), (461, 443), (437, 443)]),
    ],
    2: [("B-1264", [(232.7, 162.5), (282, 162.5), (282, 242.5), (232.7, 242.5)]),
        ("B-1220", [(464.5, 270), (515, 270), (515, 292.8), (464.5, 292.8)])],
    3: [("B2226", [(461, 197.5), (552, 197.5), (552, 234), (461, 234)]), ("B2200", [(447.5, 278.5), (518, 278.5), (518, 298), (447.5, 298)]),
        ("B2200", [(506, 244.5), (514, 244.5), (514, 274.5), (506, 274.5)])],
    4: [],
}

# --- Espaces exclus (vides sur étage inférieur, toitures, cours) ou forcés ----
EXCLUDE = {
    0: [],
    1: [(420, 160), (432, 175), (420, 187), (408, 175), (501, 159), (716, 357), (384, 156), (716, 454),
        (700, 430), (716, 400), (735, 430), (700, 372), (311, 430), (341, 428)],
    2: [(258, 278), (258, 307), (231, 292), (290, 292), (188, 241), (346, 426), (264, 372), (264, 409),
        (359, 247), (359, 317), (422, 167), (95, 404), (103, 418), (94, 443), (94, 370), (91, 415), (225, 399),
        (218, 356), (144, 514), (338, 164), (371, 408), (249, 420), (268, 430), (230, 431), (294, 429)],
    3: [(95, 402), (94, 441), (94, 368), (91, 413), (479, 245), (467, 255), (478, 264), (492, 255), (453, 262),
        (436, 292)],
    4: [(96, 403), (94, 442), (94, 368), (91, 414), (720, 480), (739, 368), (700, 381), (739, 381), (701, 368),
        (721, 514), (731, 503), (742, 514), (731, 524), (736, 484), (705, 503), (722, 481), (748, 375),
        (705, 526), (725, 375), (713, 375), (705, 481), (691, 375), (745, 484), (724, 356)],
}
INCLUDE = {
    0: [(650, 434), (655, 470), (708, 498), (708, 467), (666, 473)],
    1: [(323, 523.5), (379, 523.5)],
    2: [(323.9, 524.4)], 3: [], 4: [],
}
# Sous-sol : seule la portion publique du secteur C est cartographiée
SS_CLIP = (624, 336, 746, 526)

# --- Circulation -------------------------------------------------------------
CORRIDORS = set("""
A-0114 A-0115 A-0116 B-0204 B-0206 B-0220 B-0227 B-0228 B-0229 B-0230 B-0251 B-0274 B-0275 B-0276 B-0279 B-0285
B-0286 C0350 C0400 C0411 C0322 C0428 D-0400 D0400A D-0415 D-0416 D-0439 D-0445 D0446 E-0200 E-0239 F-0110
F-0163 F-0171 F-0172 F-0173 F-0177 F-0179 F-0180 B-0222 B0225 B0224A
A-1113 B-1231 B-1233 B-1254 B-1260 C1350 C1400 C1411 C1411A C1412 C1502 D1400 E-1320 F1070 F1073 R-1000 R-1001
E-2900 C2350 C2400 C2411 C2412 C2500 C2900 F2008 F2073 F2077 C2351 E-2000
C3350 C3351 C3400 C3411 C3412 F3070 F3073 F3074 F3076 F3077
CS070 CS074 CS069 C1300 C2312
""".split())

# --- Liaisons verticales -------------------------------------------------------
# étage -> (code de l'espace, [rectangles de la cage], point d'arrêt)
STAIRS = {
    "esc-e-ouest": {1: ("E-0237", [(163, 102.5, 177, 135.5)], (172, 108)), 2: ("E-1322", [(165, 103, 178.5, 135)], (174, 108)),
                    3: ("E-2800", [(164.6, 105.9, 179, 134.4)], (175.5, 131))},
    "esc-e-est": {1: ("E-0238", [(336.9, 116.2, 342.6, 132.6)], (339.6, 130)), 2: ("E-1321", [(331.3, 103, 344.4, 134.8)], (334.5, 106)),
                  3: ("E-2700", [(330.4, 101.5, 344.2, 120), (337.3, 111, 344, 127.5)], (334, 107))},
    "esc-f-nord": {1: ("F-0164", [(47.4, 292.4, 57, 322.7)], (54.5, 321)), 2: ("F1064", [(48, 293, 57.9, 316)], (52, 313.6)),
                   3: ("F2064", [(48.2, 291.5, 57.9, 314.7)], (52, 312.4)), 4: ("F3064", [(48.2, 293, 57.9, 314.8)], (52, 312.8))},
    "esc-f-sud": {1: ("F-0169", [(50.5, 465.5, 63, 489.8)], (60, 464.6)), 2: ("F1066", [(51.3, 460.4, 63.6, 483)], (55, 481)),
                  3: ("F2066", [(51.7, 457.8, 63.9, 481.2)], (55, 479)), 4: ("F3066", [(51.7, 458.5, 64.1, 482)], (55, 480))},
    "esc-b-piscine": {1: ("B-0266", [(247.3, 244.4, 258.5, 263.1)], (253, 246)), 2: ("B-1259", [(249, 244.4, 260.8, 263.1)], (255, 246.5))},
    "esc-b-gymnase": {1: (None, [(231.5, 162.8, 253.1, 167.9)], (253, 165.4)), 2: (None, [(226.3, 162.8, 254, 167.8)], (229, 165.4))},
    "esc-b-mezzanine": {1: ("B-0255", [(321, 176.3, 325.6, 203.1)], (323.3, 178)), 2: ("B-M103", [(322.8, 182.3, 328.5, 207)], (325.6, 204.8))},
    "esc-b-centre": {1: ("B-0200", [(446, 339.4, 461, 346.8)], (444, 344)), 2: ("B-1232", [(443.8, 339.4, 468.5, 353.1)], (447, 346.3))},
    "esc-b-biblio": {2: (None, [(457.5, 250.6, 464.1, 264.4)], (460.8, 251)), 3: (None, [(457, 242.4, 463.8, 262.9)], (460.4, 262))},
    "esc-c-nord": {1: ("C0300", [(549.7, 236.8, 560.3, 256.8)], (555.5, 253.5)), 2: ("C1352", [(552.1, 237.9, 562.9, 256.3)], (557.5, 254)),
                   3: ("C2301", [(551.9, 236.2, 562.6, 254.5)], (556, 251.5)), 4: ("C3301", [(552.8, 237.3, 563.4, 256.5)], (557, 253))},
    "esc-c-ouest": {1: ("C0312", [(504.5, 304.9, 524.3, 316.2)], (521.5, 310.5)), 2: ("C1314", [(507.1, 305.3, 529.4, 316.8)], (525.5, 311)),
                    3: ("C2314", [(506.7, 303.4, 528.6, 314.9)], (525, 309.5)), 4: ("C3314", [(508.3, 304, 530.5, 315.4)], (526.5, 310))},
    "esc-c-centre": {1: ("C0343", [(642.6, 321.7, 652.9, 341)], (647.6, 339)), 2: ("C1345", [(645, 322.3, 655.5, 341.4)], (650.2, 339.4)),
                     3: ("C2345", [(644.7, 320.7, 655, 339.9)], (650, 338)), 4: ("C3345", [(645.9, 320.9, 656.5, 340)], (651.2, 338))},
    "esc-c-est": {0: ("CS079", [(648.3, 440.4, 659.4, 462.3)], (656.5, 459)), 1: ("C0410", [(662.2, 452.5, 673.4, 473.9)], (668, 471)),
                  2: ("C1410", [(664.2, 452.4, 676.4, 474.9)], (670, 472)), 3: ("C2410", [(664.3, 450.7, 675.5, 472.6)], (670, 470)),
                  4: ("C3410", [(665, 451.4, 676.5, 473)], (671, 470.5))},
    "esc-c-sud": {1: ("C0427", [(501.1, 474.1, 512.3, 498.5)], (506, 496)), 2: ("C1427", [(503.6, 476.1, 514.9, 498)], (509, 495.5)),
                  3: ("C2427", [(503.2, 473.9, 514.2, 495.8)], (509, 493)), 4: ("C3427", [(503.9, 474.2, 515.1, 496.4)], (509.5, 494))},
    "esc-c-renaud": {0: (None, [(660.6, 357.5, 683.1, 374.4)], (661.5, 366.5)), 1: (None, [(674.7, 369, 696.6, 385.6)], (676.5, 378.2))},
    "esc-a": {1: ("A-0117", [(408, 510, 422.8, 516.5)], (419.5, 516.8)), 2: ("A-1112", [(404.1, 510.3, 428.4, 523)], (424, 517))},
    "esc-d-ouest": {1: ("D0400B", [(148.8, 486.9, 158.8, 508.8)], (151, 499)), 2: ("D-1401", [(150.6, 490, 161, 511.9)], (155.8, 509.5))},
    "esc-d-centre": {1: ("D0431", [(235.6, 471.9, 257.5, 482.5)], (254.5, 477)), 2: ("D1425", [(237.5, 473.5, 259.6, 484)], (256, 479))},
    "esc-d-balcon-ouest": {1: ("D0448", [(240, 339.4, 250.4, 353.1)], (244.5, 343.5)), 2: ("D-1288", [(241.3, 340.6, 251.9, 355)], (246, 342.6))},
    "esc-d-balcon-est": {1: ("D0447", [(274.4, 339.4, 279.5, 353.8)], (281, 344.5)), 2: ("D-1287", [(275.4, 340.6, 286.3, 353)], (281, 342.6))},
    "esc-rotonde": {1: ("R-0200", [(309.5, 520.3, 336.7, 527.4)], (331, 524)), 2: ("R-1003", [(313.1, 521.2, 334.8, 527.5)], (314.5, 524.4))},
}
# étage -> (rectangle de la cabine, point d'embarquement dans le couloir)
ELEVATORS = {
    "asc-e": {1: ((307.3, 112.6, 316.3, 118.8), (312.5, 109.6)), 2: ((309.4, 112.3, 319, 120), (307, 116.2)), 3: ((309.4, 111.5, 318.9, 119.5), (307, 115.5))},
    "asc-f": {1: ((71, 312.8, 82, 325.5), (76.5, 328.5)), 2: ((72.4, 314.3, 81.5, 326), (77, 330.5)), 3: ((72.4, 312, 81.5, 324.3), (77, 328.5)), 4: ((72.4, 313, 81.5, 325), (77, 329))},
    "asc-d": {1: ((237, 489.3, 244.8, 494.8), (240.5, 498)), 2: ((240, 490.5, 247.3, 496.3), (243.6, 499.5))},
    "asc-b": {2: ((447.5, 229.3, 456.4, 234.2), (459, 231.7)), 3: ((447.4, 226, 456.4, 232.3), (459, 230))},
    "asc-c": {1: ((541.3, 334.8, 548.8, 341.5), (545, 344.8)), 2: ((545.2, 335.3, 551, 341.4), (548, 344.5)), 3: ((544.3, 333.3, 552, 339.4), (548, 342.6)), 4: ((545.5, 333.8, 553, 340), (549, 342.6))},
    "asc-c-est": {0: ((637.7, 356.4, 647.3, 367.7), (642.5, 370)), 1: ((651.5, 366, 662, 379), (656.6, 382)), 2: ((653.5, 368, 664, 381), (658.8, 383.5)),
                  3: ((653.3, 365.3, 663.7, 377.5), (658.4, 380)), 4: ((654.3, 366, 664.3, 378), (659.4, 380.5))},
}
# Zones de marches ou de paliers décalés sur un même étage (évitées en mode « sans marches »)
STEPS = {
    0: [], 1: [(326.3, 249.5, 332.6, 259.5), (206, 356.5, 213.4, 363), (330, 159, 337, 163.5)], 2: [],
    3: [(543.5, 238.5, 552, 243), (525.3, 296.5, 528.3, 303.5)], 4: [],
}

# --- Portes extérieures : numéro -> (étage, position approx. de la porte, type, automatique) ---
ENTRANCES = [
    ("1", 0, (701.5, 344), "porte", True),
    ("2", 1, (752, 484), "porte", False), ("3", 1, (752, 515), "porte", False), ("4", 1, (706.5, 534.5), "porte", False),
    ("5", 1, (569.8, 534.5), "porte", False), ("6", 1, (481.5, 535), "porte", True), ("7", 1, (431.3, 541), "porte", False),
    ("8", 1, (355, 524), "porte", False), ("10", 1, (323, 349.6), "porte", False), ("11", 1, (293, 426.5), "porte", False),
    ("12", 1, (340, 524), "porte", False), ("13", 1, (262.7, 546), "porte", True), ("14", 1, (141.7, 500), "porte", False),
    ("15", 1, (233.5, 477), "porte", False), ("16", 1, (225, 428.5), "porte", False), ("17", 1, (115.4, 364.5), "porte", False),
    ("18", 1, (116.2, 394.5), "porte", False), ("19", 1, (108.8, 481.3), "porte", True), ("20", 1, (50.6, 467), "porte", False),
    ("21", 1, (46.5, 306), "porte", False), ("22", 1, (108.5, 311.3), "porte", True), ("23", 1, (174.6, 233.5), "porte", True),
    ("24", 1, (328.1, 151), "porte", False), ("25", 1, (170.2, 136.2), "porte", False), ("26", 1, (342.7, 143), "porte", True),
    ("32", 1, (401.2, 136.2), "service", False), ("34", 1, (482, 199.5), "porte", False), ("35", 1, (555, 235.5), "porte", False),
    ("38", 1, (647.5, 320.6), "porte", False), ("39", 1, (467, 346), "porte", False), ("40", 1, (530.7, 364.5), "porte", False),
    ("41", 1, (641, 401), "porte", False), ("42", 1, (641, 426.5), "porte", False), ("43", 1, (481.5, 511.6), "porte", True),
]
# Numéros encadrés : quais et portes de service, affichés à titre de repère seulement
SERVICE_MARKS = [
    ("27", 1, (353.5, 198)), ("28", 1, (363.5, 198)), ("29", 1, (373, 198)), ("30", 1, (381.5, 198)), ("31", 1, (390, 198)),
    ("33", 1, (462, 140)), ("36", 1, (576, 310)), ("37", 1, (590, 310)),
]

# --- Libellés fonctionnels : code -> (français, anglais) ------------------------
CM = ("Classe multimédia", "Multimedia classroom")
VC = ("Salle de vidéoconférence", "Videoconference room")
DEPOT = ("Dépôt", "Storage")
WC = ("Toilettes", "Washrooms")
CV = ("Clinique virtuelle", "Virtual clinic")
ST = ("Salle de thérapie", "Therapy room")
SE = ("Salle d'examen", "Examination room")
MEC = ("Salle mécanique", "Mechanical room")
CONC = ("Conciergerie", "Janitor's room")
ELEC = ("Salle électrique", "Electrical room")
PHOTO = ("Photocopieur", "Photocopier")
TEL = ("Télécommunications", "Telecommunications")
CC = ("Chargés de cours", "Lecturers' office")
ASSO = ("Association étudiante", "Student association")
CONF = ("Salle de conférence", "Conference room")
REU = ("Salle de réunion", "Meeting room")
BIB = ("Bibliothèque", "Library")
RECY = ("Recyclage", "Recycling")
LABELS = {
    0: {"CS070": ("Espace Robert-Renaud", "Espace Robert-Renaud"), "C0071": ("Grande salle", "Main hall"), "C0072": ("Grande salle", "Main hall"),
        "CS070A": ("Infirmerie", "Infirmary"), "CS073": CONC, "CS075": WC, "CS076": WC},
    1: {"B-0250": ("Gymnase", "Gymnasium"), "B-0252": ("Salle de musculation", "Weight room"), "B-0280": ("Piscine", "Swimming pool"),
        "B-0240": ("Librairie Coopsco", "Coopsco bookstore"), "B-0226": ("Cafétéria", "Cafeteria"), "B-0224": ("Café Tonik", "Café Tonik"),
        "B-0217": ("Radio étudiante", "Student radio"), "B-0212": ("Laboratoire d'enseignement", "Teaching lab"), "B-0213": ("Salle de contrôle", "Control room"),
        "B-0237": DEPOT, "B-0264": ("Vestiaire des hommes", "Men's changing room"), "B-0270": ("Vestiaire des femmes", "Women's changing room"),
        "B-0259": ("Salle de lavage", "Laundry room"), "B-0260": ("Papeterie", "Stationery"), "B0250C": ("Administration", "Administration"),
        "B0250B": ("Laboratoire de kinésiologie", "Kinesiology lab"), "B-0230": ("Associations étudiantes", "Student associations"),
        "B-0232": ASSO, "B-0233": ASSO, "B-0234": ASSO, "B-0235": ASSO, "B-0236": ("Association générale étudiante (AGE)", "General student association (AGE)"),
        "B-0214": WC, "B-0215": WC, "B-0263": WC, "A-0102": WC, "C0412": WC, "C0414": WC, "D-0436": WC, "D-0434": WC, "D0429": WC, "D0427": WC,
        "E-0216": WC, "E-0224": WC, "F-0167": ("Toilettes des hommes", "Men's washroom"), "F-0168": ("Toilettes des femmes", "Women's washroom"),
        "A-0103": ("Centre d'aide en français", "French help centre"), "A-0105": ("Didacthèque", "Teaching materials library"),
        "A-0106": CM, "A-0108": CM, "A-0110": CM, "A-0111": CM, "R-0100": DEPOT,
        "C0325": ("Département d'éducation", "Department of Education"), "C0330": ("Module de l'éducation", "Education module"),
        "C0420": ("Classe, 58 places", "Classroom, 58 seats"), "C0422": ("Classe, 58 places", "Classroom, 58 seats"), "C0424": ("Classe, 58 places", "Classroom, 58 seats"),
        "C0426": ("Classe, 59 places", "Classroom, 59 seats"), "D-0443": ("Auditorium", "Auditorium"), "D-0445": ("Foyer de l'auditorium", "Auditorium foyer"),
        "D-0438": VC, "D-0437": TEL, "D-0447B": ELEC, "E-0236": CM, "E-0230": CM, "E-0208": CM, "E-0204": CM, "E-0231": CM, "E-0225": CM,
        "E-0217": CM, "E-0209": CM, "E-0218": CM, "E-0226": DEPOT, "E-0212": CONC, "E-0201": ("Mécanique d'ascenseur", "Elevator machinery"),
        "F-0101": ("Laboratoire d'enseignement", "Teaching lab"), "F-0102": ("Laboratoire d'enseignement", "Teaching lab"), "F-0129": CONF, "F-0130": CONF,
        "F-0109": ELEC, "F-0250": ("DFCP, formation continue", "DFCP, continuing education"), "F-0236": ("Fondation de l'UQO", "UQO Foundation"),
        "F-0111": ("Salle du restaurateur", "Caterer's room"), "F-0133": ("Salle du traiteur", "Caterer's room"), "F-0249": CONC, "F-0247": DEPOT,
        "F-0101A": ("Imprimante", "Printer")},
    2: {"B-1226": BIB, "B-1220": BIB, "B-1214": ("Laboratoire de langues", "Language lab"), "B-1210": VC, "B-1211": VC, "B-1225": ("Recherche", "Research"),
        "B-1256": ("Santé et mieux-être", "Health and wellness"), "B-1263": MEC, "B-1265": MEC, "B-1266": ("Mezzanine", "Mezzanine"),
        "B-M101": ("Salle de performance", "Performance training room"), "B-M102": ("Salle de performance", "Performance training room"),
        "A-1100": WC, "A-1101": WC, "A-1102": ("Salle de travail informatique", "Computer work room"), "A-1106": ("Laboratoire informatique", "Computer lab"),
        "A-1107": ("Salle d'entrevue", "Interview room"), "A-1109": ("Salle d'observation", "Observation room"), "A-1110": ("Salle de cours multimédia", "Multimedia classroom"),
        "A-1111": ("Recherche", "Research"), "C1301": ("Multimédias", "Multimedia"), "C1305": VC, "C1306": VC, "C1309": VC, "C1316": CC, "C1318": WC, "C1320": WC,
        "C1326": ("Étudiants, études avancées", "Graduate students"), "C1331": PHOTO, "C1346": ("Décanat de la recherche", "Office of the Dean of Research"),
        "C1405": WC, "C1406": WC, "C1404": DEPOT, "C1407": DEPOT, "C1500": ("Laboratoire de sciences infirmières", "Nursing sciences lab"), "C1501A": ("Salle d'isolement", "Isolation room"),
        "C1503": ("Souillé", "Soiled utility"), "C1504": ("Rangement", "Storage"), "C1505": ("Utilité propre", "Clean utility"), "C1508": MEC, "C1804": SE, "C1808": SE, "C1810": SE,
        "C1512": ("Superviseure de clinique", "Clinic supervisor"), "C1615A": ("Clinique santé", "Health clinic"), "C1700": ("Département des sciences infirmières", "Department of Nursing"),
        "C1600": ("Module des sciences de la santé", "Health sciences module"), "C1824": CC, "C1814": MEC, "D1400": ("Service des technologies de l'information", "Information technology services"),
        "D1419": WC, "D1421": WC, "D-1290A": WC, "D-1291": WC, "E-1305": ("Salon du personnel", "Staff lounge"), "E-1200": ("Terrains et bâtiments", "Buildings and grounds"), "E-1400": ("Service des finances", "Finance department"),
        "E-1100": ("Vice-rectorat à l'administration et aux ressources", "Vice-Rector's Office, Administration and Resources"), "E-1710": ("Ressources humaines", "Human resources"),
        "E-1800": ("Direction des communications et du recrutement", "Communications and recruitment"), "E-1307": PHOTO, "E-1301": WC, "E-1308": WC, "E-1704": ELEC, "E-1706": DEPOT,
        "F1005": ("Études langagières", "Language studies"), "F1009": ("Salle d'étude", "Study room"), "F1010": ("Recherche, étudiants de 2e cycle", "Graduate student research"), "F1028": ("Salon de synergie", "Synergy lounge"),
        "F1029": REU, "F1030": REU, "F1031A": ("Serveurs", "Server room"), "F1032": TEL, "F1041": CC, "F1051": DEPOT, "R-1002": ("Rotonde", "Rotunda"), "D1417": ELEC},
    3: {"B2200": ("Bibliothèque, 2e étage", "Library, 2nd floor"), "B2226": ("Bibliothèque", "Library"), "E-2300": ("Salle du conseil", "Board room"), "E-2520": ("Décanat des études", "Office of the Dean of Studies"),
        "E-2400": ("Décanat de la gestion académique", "Office of the Dean of Academic Management"), "E-2200": ("Rectorat", "Rector's Office"), "E-2100": ("Secrétariat général", "Secretary General's Office"),
        "E-2610": ("Réception", "Reception"), "E-2600": ("Direction des communications et du recrutement", "Communications and recruitment"), "E-2615": ("Cuisine", "Kitchen"),
        "E-2620": ("Archives", "Archives"), "E-2607": DEPOT, "E-2624": DEPOT, "E-2606": CONC, "E-2613": ELEC, "E-2303": PHOTO, "E-2301": WC, "E-2306": WC,
        "E-2500": ("Vice-rectorat à l'enseignement et à la recherche", "Vice-Rector's Office, Teaching and Research"),
        "C2304": ("Jeux de la communication", "Communication Games"), "C2306": DEPOT, "C2310": CC, "C2318": WC, "C2320": WC, "C2331": PHOTO, "C2328": ("Module du travail social", "Social work module"),
        "C2346": ("Département du travail social", "Department of Social Work"), "C2402": ("QEMVIE", "QEMVIE"), "C2403": ("Douche", "Shower"), "C2404": DEPOT, "C2404A": TEL,
        "C2405": WC, "C2406": WC, "C2407": DEPOT, "C2407A": ELEC, "C2408": RECY, "C2409": PHOTO, "C2501": CV, "C2502": CV, "C2503": CV, "C2504": CV, "C2505": CV, "C2509": CV,
        "C2506": ("Salle immersive", "Immersive room"), "C2507": ("Régie", "Control room"), "C2508": ("Laboratoire de cyberpsychologie", "Cyberpsychology lab"),
        "C2610": ("Module de psychoéducation et de psychologie", "Psychoeducation and psychology module"), "C2700": ("Département de psychoéducation et de psychologie", "Department of Psychoeducation and Psychology"),
        "C2812": CC, "C2818": ("Laboratoire du sommeil", "Sleep lab"), "C2820": MEC, "C2900": ("Clinique, accueil", "Clinic reception"), "C2904": ST, "C2905": ST, "C2907": ST, "C2910": ("Régie", "Control room"),
        "C2912": ST, "C2914": ST, "C2916": ST, "F2028": ("Salle de synergie", "Synergy room"), "F2029": CONF, "F2030": CONF, "F2034": CONF, "F2031": DEPOT, "F2031A": ("Serveurs", "Server room"),
        "F2032": TEL, "F2067": WC, "F2068": WC},
    4: {"C3304": ("Laboratoire sur l'économie sociale", "Social economy lab"), "C3307": CC, "C3308": ("Solidarité et économie", "Solidarity and economy"), "C3313": ("Assistants", "Assistants"),
        "C3318": WC, "C3320": WC, "C3326": ("Module des sciences sociales", "Social sciences module"), "C3331": PHOTO, "C-3346": ("Département des sciences sociales", "Department of Social Sciences"),
        "C3402": ("Salon du personnel", "Staff lounge"), "C3403": CONC, "C3404": DEPOT, "C3404A": TEL, "C3405": WC, "C3406": WC, "C3407": DEPOT, "C3407A": ELEC, "C3408": RECY, "C3409": PHOTO,
        "C3606": CC, "C3610": ("Module de relations industrielles", "Industrial relations module"), "C3700": ("Département de relations industrielles", "Department of Industrial Relations"),
        "C3804": ("Étudiants au doctorat", "PhD students"), "C3818": ("Étudiants à la maîtrise", "Master's students"), "C3820": MEC, "C3826": REU, "C3832": ("Crises", "Crisis room"),
        "F3002": ("Imprimante et télécopieur", "Printer and fax"), "F3007": REU, "F3007A": DEPOT, "F3031A": ("Serveurs", "Server room"), "F3032": TEL, "F3051": DEPOT},
}
# Alias de recherche supplémentaires
KEYWORDS = {
    "B-0250": "gym sport", "B-0252": "gym poids entraînement workout fitness", "B-0280": "pool natation swimming bain",
    "B-0226": "cafétéria manger repas food lunch", "B-0224": "café bar coffee tonik", "B-0240": "coop livres books",
    "D-0443": "amphithéâtre auditorium salle spectacle", "D1400": "STI TI informatique IT helpdesk",
    "E-1710": "RH HR emploi", "E-1800": "DCR", "E-2600": "DCR", "E-1100": "VRAR", "E-2500": "VRER",
    "B-1220": "livres books étude", "B2200": "livres books étude",
}
