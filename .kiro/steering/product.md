# Product Overview

Interactive building floor plan editor and wayfinding tool for UQO (Université du Québec en Outaouais) campus buildings.

## Core Features

- Multi-floor SVG map viewer with pan, zoom, and background image overlay
- Room search with autocomplete (by code or label)
- Pathfinding between a start point and a destination using Dijkstra's algorithm over corridor graphs
- Edit mode for creating/modifying rooms, corridors, exterior doors, stairs, and elevators
- Drag-and-drop placement of new elements (rooms, vertical connectors)
- Room merging, splitting, and geometric editing (resize, rotate)
- Door placement along room perimeters with swing direction
- Undo/redo history
- JSON data viewer for inspecting/exporting floor data
- Group selection and batch transform (translate, scale)

## Domain Language

- "Local" = Room/space in the building
- "Corridor" = Navigation path segment between two anchor points
- "Porte extérieure" = Exterior door (entry point to the building)
- "Connecteur vertical" = Stair or elevator connecting floors
- "Secteur" (A–F) = Color-coded zone/sector of the building
- Floor IDs: `sous-sol`, `rdc`, `1`, `2`, `3`

The UI is entirely in French.
