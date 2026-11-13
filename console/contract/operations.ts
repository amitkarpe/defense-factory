// The Operations cards (docs/foundation/M4.md): the old cards' own answers, shared by the server and the page.
// MOCK: the old cards' sample (app/src/sampleOps.ts). LIVE: the bridge's read routes, as they are.
export type {
  Containers,
  Costs,
  Functions,
  Images,
  Patching,
  Rules,
  ShownWaste,
} from '../../app/src/backend.ts';

/** The cards that the console reads, each by the bridge's read route of the same name (/api/<card>). */
export const CARDS = ['patching', 'images', 'rules', 'containers', 'functions', 'costs'] as const;
export type Card = (typeof CARDS)[number];
