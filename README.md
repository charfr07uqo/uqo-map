# Carte de l'UQO

Trouver un local du pavillon Alexandre-Taché (UQO, Gatineau) et le chemin pour s'y rendre, en français ou en anglais.

![Vue 3D sur ordinateur](docs/ordinateur.jpg)

- Vues **2D**, **2,5D** et **3D**. En 3D, s'approcher d'un étage ou le toucher y fait entrer ; s'éloigner ramène au bâtiment.
- Fond **satellite** et rues environnantes, calés sur le bâtiment et livrés avec l'application.
- Recherche tolérante : `C0424`, `c-424`, `piscine`, `porte 6`.
- Itinéraires entre étages, avec option **sans marches ni escaliers**. Ils évitent les accès restreints.
- **Éditeur de plan** pour l'administration.
- Secteurs en couleurs, ascenseurs, toilettes et numéros des portes extérieures.
- Trois interfaces : ordinateur, téléphone et borne tactile.
- Administration protégée par mot de passe ; les modifications s'affichent aussitôt sur tous les écrans ouverts.

| Téléphone | Borne |
| --- | --- |
| <img src="docs/telephone.jpg" width="260" alt="Itinéraire sur téléphone"> | <img src="docs/borne.jpg" width="320" alt="Borne tactile en portrait"> |

## Démarrer

Il faut [Node.js](https://nodejs.org) 22.18 ou plus récent.

```bash
npm install
npm run build
npm start
```

L'application répond sur <http://localhost:3000>. Au **premier démarrage**, le mot de passe d'administration s'affiche une seule fois dans la console. Pour le changer : `npm run mot-de-passe`, puis redémarrer.

Après un nouveau `npm run build`, redémarrer le serveur : il garde les fichiers en mémoire.

Pour développer, `npm run dev` lance le serveur et l'interface avec rechargement automatique (<http://localhost:5173>).

### Réglages du serveur

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `PORT` | Port d'écoute | `3000` |
| `HOST` | Adresse d'écoute | toutes |
| `DATA_DIR` | Dossier des modifications et du mot de passe haché : **à sauvegarder** | `./data` |
| `UQO_ADMIN_PASSWORD` | Impose le mot de passe (10 caractères ou plus) | aucun |
| `TRUST_PROXY` | `1` si le serveur est derrière un relais HTTPS | non |

En production, placer le serveur derrière un relais HTTPS : le mot de passe ne doit pas circuler en clair.

## Adresses

| Adresse | Écran |
| --- | --- |
| `/` | Carte publique (ordinateur ou téléphone selon la largeur) |
| `/?lieu=RDC:B-0250` | Un lieu |
| `/?de=porte:6&vers=RDC:B-0280&sansmarches=1` | Un itinéraire |
| `/borne/<identifiant>` | Borne tactile |
| `/admin` | Administration |

## Administration

**Locaux** : chercher un local ou le toucher sur la carte, puis changer son numéro, lui donner un nom (« GYMNASE »), ajouter des mots-clés ou le masquer. « Revenir au plan d'origine » annule tout.

**Plan** : modifier le plan d'un étage.

- Toucher un local, puis tirer ses murs ou ses coins ; les locaux voisins suivent. Les flèches du clavier ajustent de 5 cm.
- Dessiner un nouveau local, en couper un, en réunir deux, poser ou retirer une porte.
- **Accès** : réserver une porte, un corridor ou un local aux personnes autorisées. Les itinéraires l'évitent ; s'il n'y a pas d'autre chemin, la carte prévient. Tout est ouvert au grand public au départ.
- Un local sans accès est signalé en rouge. Rien n'est public avant « Enregistrer », et chaque étage peut revenir à son plan d'origine.

![Éditeur de plan](docs/editeur.jpg)

**Bornes** : ajouter une borne, toucher la carte pour la placer, puis régler la direction du regard pour que la carte soit orientée comme la personne qui la consulte. Ouvrir ensuite `/borne/<identifiant>` en plein écran sur l'appareil, par exemple :

```bash
chromium --kiosk https://exemple.uqo.ca/borne/entree
```

La borne revient à l'accueil, en français, après 60 secondes d'inactivité et un avertissement de 15 secondes. Le code QR ouvre l'itinéraire sur le téléphone ; il est caché si la borne est ouverte par `localhost`, que le téléphone ne pourrait pas joindre.

## Limites des données

Les plans fournis datent de **janvier 2014**. Des locaux ont pu changer depuis : l'administration sert à les corriger.

- Les noms de personnes inscrits sur les plans ont été volontairement écartés.
- Le sous-sol ne couvre que la partie publique du secteur C.
- Le mode sans marches se fie aux dessins. **À vérifier sur place** avant de le recommander.
- `B-2209` (terrasse du 2ᵉ étage) n'a pas d'accès dessiné, donc pas d'itinéraire.
- Sans trajet connu sans marches : la mezzanine du gymnase, le balcon de l'auditorium, `R-0100` et `R-0200`.

## Structure

| Dossier | Contenu |
| --- | --- |
| `src/map` | Moteur de carte (three.js) |
| `src/utils` | Recherche, itinéraires, consignes |
| `src/layouts`, `src/components`, `src/admin` | Interfaces |
| `src/data/building.json` | Bâtiment complet, produit par `pipeline` |
| `src/data/surroundings.json`, `public/surroundings` | Rues, bâtiments voisins et photo aérienne |
| `server` | Serveur Node sans dépendance |
| `pipeline` | Extraction des plans (Python) |
| `tests` | `npm test` |

### Refaire l'extraction

Nécessaire seulement si les plans changent. Elle lit le PDF vectoriel, reconnaît les numéros par OCR, aligne les étages et construit le graphe des déplacements.

```bash
pip install -r pipeline/requirements.txt
python pipeline/vectors.py
python pipeline/ocr.py
python pipeline/build.py
python pipeline/check.py
```

`pipeline/normalize.py`, appelé par `build.py`, redresse les locaux : angles droits, murs alignés, arcs lissés. Les corrections manuelles (portes, marches, liens, noms) sont dans `pipeline/curation.py`. Un numéro mal lu se corrige plus vite dans l'administration.

### Mettre à jour le fond satellite

```bash
pip install pyarrow
python pipeline/surroundings.py
```

Le script télécharge la photo la plus récente et les rues, puis les place dans le repère du plan.

- Photo : service d'imagerie du gouvernement du Québec. Le jeu [Imagerie orthorectifiée du Québec](https://www.donneesquebec.ca/recherche/fr/dataset/imagerie-orthorectifiee-du-quebec) est sous licence CC-BY 4.0.
- Rues, bâtiments et eau : [Overture Maps](https://overturemaps.org), d'après OpenStreetMap (licence ODbL).

Les sources sont citées au bas de la carte ; il faut garder cette mention.

## Image de marque

Couleurs et logo suivent le guide graphique de l'UQO. L'usage du logo par des étudiants ou des partenaires externes demande l'**autorisation écrite** de la DCR, selon le guide graphique.
