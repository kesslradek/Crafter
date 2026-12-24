// The six fixed layers, as inserted by migration 0001. The migration is the
// source; this copy lets code refer to a layer by code without a query, and
// library.test.ts fails if the two differ.

export const fixedLayers = [
  { id: '01MAM8ZCJTHK0BC093QCV8C977', code: 'base', name: 'Shared base', sortOrder: 1 },
  { id: '01MAM8ZCJVYKT8XK590CBC33W0', code: 'wood', name: 'Wood', sortOrder: 2 },
  { id: '01MAM8ZCJVYKT8XK590CBC33W1', code: 'electrical', name: 'Electrical', sortOrder: 3 },
  { id: '01MAM8ZCJVYKT8XK590CBC33W2', code: 'stone', name: 'Stone and metal', sortOrder: 4 },
  { id: '01MAM8ZCJVYKT8XK590CBC33W3', code: 'finish', name: 'Finish', sortOrder: 5 },
  { id: '01MAM8ZCJVYKT8XK590CBC33W4', code: 'safety', name: 'Safety', sortOrder: 6 },
] as const;

export type LayerCode = (typeof fixedLayers)[number]['code'];
