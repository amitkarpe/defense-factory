// The Operations cards (docs/foundation/M4.md): the old cards' own answers, shared by the server and the page.
// MOCK: the old cards' sample (app/src/sampleOps.ts). LIVE: the bridge's read routes, as they are.
export type { Images, Patching, Rules } from '../../app/src/backend.ts';

/** The cards that the console reads, each by the bridge's read route of the same name (/api/<card>). */
export const CARDS = ['patching', 'images', 'rules'] as const;
export type Card = (typeof CARDS)[number];
