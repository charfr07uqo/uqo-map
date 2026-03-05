# Project Structure

```
index.html          # App entry point (lang="fr")
index.tsx           # React root mount
index.css           # Global styles + Tailwind + CSS variables
src/
  App.tsx           # Root component, floor config, sector/display info, wires everything together
  types/index.ts    # All TypeScript interfaces and type aliases (Room, Corridor, Point, MapData, etc.)
  hooks/
    useAppLogic.ts  # Main application state hook (selection, history, floor switching, search, pathfinding)
    useBlobImageLoader.ts  # Loads background images as blob URLs
  services/
    mapService.ts   # Pure business logic: merge, split, add, move rooms/corridors/doors/connectors
  utils/
    geometry.ts     # Geometric helpers: distance, center calculation, closest point on segment
    pathfinding.ts  # Dijkstra shortest path over corridor graph
  data/
    map-data.json   # Combined multi-floor map data (rooms, corridors, doors, connectors per floor + global vertical connectors)
    rooms*.json     # Legacy per-floor room data files
  lib/
    utils.ts        # cn() class merge utility
  components/
    Map/            # SVG map renderer + interaction hook (useMapInteraction)
    Toolbar/        # Tool selection + drag-and-drop element palette
    SearchBar/      # Room/door search with autocomplete
    EditPanel/      # Room property editor (geometry, doors, sector)
    CorridorEditPanel/
    AnchorEditPanel/
    ExteriorDoorEditPanel/
    StairElevatorEditPanel/
    MergePanel/     # Multi-room merge UI
    GroupTransformPanel/  # Batch translate/scale
    DisplayOptionsPanel/  # Layout/image config editor
    PathPanel/      # Start point / pathfinding controls
    FloorSelector/  # Floor tab switcher
    Legend/         # Sector + special type legend
    JsonViewer/     # Raw JSON data viewer
    ConfirmationModal/
    AnimatedPathFollower/  # Animated dot following computed path
    Footer/
    DebugPanel/
    ui/             # shadcn/ui primitives (button, card, input, select, slider, etc.)
public/
  assets/           # Floor plan images (JPG/PNG) and PDF
```

## Conventions

- Each component lives in its own folder with an `index.tsx` entry point
- CSS modules are co-located when needed (e.g., `Map/Map.css`, `DebugPanel/DebugPanel.css`)
- UI primitives in `src/components/ui/` are shadcn/ui generated components — avoid editing directly
- Business logic is separated into `services/` (map operations) and `utils/` (pure math/algorithms)
- All types are centralized in `src/types/index.ts`
- State management is via a single large custom hook (`useAppLogic`) — no external state library
- Imports use explicit `.ts`/`.tsx` extensions (e.g., `import type { Room } from '../types/index.ts'`)
