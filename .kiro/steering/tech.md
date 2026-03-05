# Tech Stack

## Core

- React 19 with TypeScript (~5.8)
- Vite 6 (build tool, dev server)
- Tailwind CSS 3 with CSS variables for theming
- shadcn/ui (New York style, no RSC) via Radix UI primitives
- Font Awesome 6 icons (loaded via CDN)
- Zod 4 + react-hook-form for form validation
- `clsx` + `tailwind-merge` for class composition (`cn()` utility in `src/lib/utils.ts`)

## Path Alias

`@/*` maps to the project root (configured in both `tsconfig.json` and `vite.config.ts`).

## Environment

- `GEMINI_API_KEY` exposed via `.env.local` and injected through Vite's `define` config
- No backend; data is loaded from static JSON at runtime via `fetch('./src/data/map-data.json')`

## Commands

| Command           | Description                |
|--------------------|---------------------------|
| `npm run dev`      | Start Vite dev server      |
| `npm run build`    | Production build           |
| `npm run preview`  | Preview production build   |

No test framework is currently configured.
