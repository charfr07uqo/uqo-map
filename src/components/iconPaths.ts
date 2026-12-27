/**
 * Tracés des pictogrammes (grille de 24), partagés entre l'interface et la
 * carte. « fill » : formes pleines ; « stroke » : traits.
 */
export interface IconShape {
  fill?: string
  stroke?: string
}

export const ICONS = {
  washroom: {
    fill: 'M7 2.6a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8ZM17 2.6a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8ZM5 7.4h4c.6 0 1.1.4 1.2 1l1.8 6.2-1.5.5L9 10.4l1.4 6.1H8.7V21.4H7.4v-4.9h-.8v4.9H5.3v-4.9H3.6L5 10.4l-1.500 4.700-1.500-.500L3.800 8.400c.1-.6.6-1 1.200-1ZM14.700 7.400h4.600c.9 0 1.600.7 1.600 1.600v5.700h-1.500V9.900h-.5v11.500h-1.500v-6.600h-.8v6.600h-1.500V9.900h-.5v4.800h-1.500V9c0-.9.7-1.600 1.600-1.600Z',
  },
  elevator: { stroke: 'M5 3h14v18H5zM12 3v18M8.500 9.500 7 7.800 5.900 9.500M15.500 14.500l1.300 1.700 1.300-1.700M7.200 7.900v5M16.800 11v5' },
  stairs: { stroke: 'M3 20h4.500v-4H12v-4h4.500V8H21V4' },
  search: { stroke: 'M10.500 4a6.500 6.500 0 1 1 0 13 6.500 6.500 0 0 1 0-13ZM15.500 15.500 21 21' },
  close: { stroke: 'M5 5l14 14M19 5 5 19' },
  back: { stroke: 'M14.500 5 7.500 12l7 7' },
  route: { stroke: 'M6 21a2.500 2.500 0 1 1 0-5 2.500 2.500 0 0 1 0 5ZM18 8a2.500 2.500 0 1 1 0-5 2.500 2.500 0 0 1 0 5ZM8.500 18.500H16a3.250 3.250 0 0 0 0-6.500H8a3.250 3.250 0 0 1 0-6.500h7.500' },
  swap: { stroke: 'M8 4v15M4.500 15.500 8 19l3.500-3.500M16 20V5M12.500 8.500 16 5l3.500 3.500' },
  plus: { stroke: 'M12 5v14M5 12h14' },
  minus: { stroke: 'M5 12h14' },
  pin: { stroke: 'M12 21.500s7-6.700 7-12A7 7 0 0 0 5 9.500c0 5.300 7 12 7 12ZM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z' },
  door: { stroke: 'M6 21V3h12v18M3 21h18M14.500 12v.5' },
  stepfree: { stroke: 'M10 8.500v5.500h5.500l2.500 5.500M10 10.500h5M12.900 17.400A4.600 4.600 0 1 1 8 12.300', fill: 'M10 3.200a1.900 1.900 0 1 1 0 3.800 1.900 1.900 0 0 1 0-3.800Z' },
  left: { stroke: 'M18 20v-7a4 4 0 0 0-4-4H5M9 4.500 4.500 9 9 13.500' },
  right: { stroke: 'M6 20v-7a4 4 0 0 1 4-4h9M15 4.500 19.500 9 15 13.500' },
  start: { stroke: 'M12 20V5M6 10.500 12 4.500l6 6' },
  flag: { stroke: 'M6 21V4M6 4.500h12l-3 4 3 4H6' },
  globe: { stroke: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18ZM3 12h18M12 3c5 5.500 5 12.500 0 18M12 3c-5 5.500-5 12.500 0 18' },
  layers: { stroke: 'M12 3 3 8l9 5 9-5-9-5ZM3 12l9 5 9-5M3 16l9 5 9-5' },
  share: { stroke: 'M12 15V3.500M7.500 7.500 12 3l4.500 4.500M5 12v8h14v-8' },
  lock: { stroke: 'M6 11h12v9.500H6zM8.500 11V7.500a3.500 3.500 0 0 1 7 0V11' },
  warning: { stroke: 'M12 4 2.500 20h19L12 4ZM12 10v4.500M12 17.300v.1' },
  undo: { stroke: 'M8.500 5 4 9.500 8.500 14M4 9.500h10a6 6 0 0 1 0 11h-3' },
  redo: { stroke: 'M15.500 5 20 9.500 15.500 14M20 9.500H10a6 6 0 0 0 0 11h3' },
  cursor: { stroke: 'M5 3.500 19 11l-6 2-2.500 6.500L5 3.500Z' },
  room: { stroke: 'M4 5h16v14H4zM12 9v6M9 12h6' },
  split: { stroke: 'M4 5h16v14H4zM12 2.500v19' },
  merge: { stroke: 'M4 5h16v14H4zM12 5v2.500M12 16.500V19M7 12h3.500M17 12h-3.500M9 10.500l1.500 1.500L9 13.500M15 10.500 13.500 12l1.500 1.500' },
  corner: { stroke: 'M4 19V8L12 4l8 4v11M12 4v.01M9 4a3 3 0 1 0 6 0 3 3 0 0 0-6 0Z' },
  square: { stroke: 'M5 4v15h15M5 14h5v5' },
  frame: { stroke: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5' },
  check: { stroke: 'M4.500 12.500 10 18 19.500 6.500' },
  edit: { stroke: 'M4 20h4L19.500 8.500l-4-4L4 16v4ZM13 7l4 4' },
  trash: { stroke: 'M4 6.500h16M9 6.500V4h6v2.500M6 6.500 7 21h10l1-14.500M10 10.500v6.500M14 10.500v6.500' },
  kiosk: { stroke: 'M7 2.500h10v14H7zM12 16.500V21M8 21h8' },
  eyeoff: { stroke: 'M3 3l18 18M10 6a9 9 0 0 1 11 6 13 13 0 0 1-2.500 3.700M6.500 7.500A12 12 0 0 0 3 12s3 6 9 6a9 9 0 0 0 4-.9M9.800 9.800a3 3 0 0 0 4.300 4.300' },
  logout: { stroke: 'M10 4H4v16h6M9 12h11M16 8l4 4-4 4' },
  backspace: { stroke: 'M8 5h13v14H8l-6-7 6-7ZM11.500 9.500l5 5M16.500 9.500l-5 5' },
  food: { stroke: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 3c-2.500 1.500-3 5-3 9h3M17 3v18' },
  sport: { stroke: 'M7 12h10M4.500 8v8M7 6v12M17 6v12M19.500 8v8M2.500 12h2M19.500 12h2' },
  water: { stroke: 'M3 15c2-1.700 4-1.700 6 0s4 1.700 6 0 4-1.700 6 0M3 19.500c2-1.700 4-1.700 6 0s4 1.700 6 0 4-1.700 6 0M8 11.500V6a2.500 2.500 0 0 1 5 0M16 11.500V6a2.500 2.500 0 0 1 5 0M8 8.500h8' },
  book: { stroke: 'M12 6.500C10 5 7 4.500 3.500 5v13.500C7 18 10 18.500 12 20c2-1.500 5-2 8.500-1.500V5C17 4.500 14 5 12 6.500ZM12 6.500V20' },
  stage: { stroke: 'M3 4h18v11H3zM8 20h8M12 15v5' },
} satisfies Record<string, IconShape>

export type IconName = keyof typeof ICONS
