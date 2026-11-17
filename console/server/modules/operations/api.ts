// What other modules may use of the Operations module: the sample log, which the sample fixes add to (MOCK only).
import { FIX_SAMPLE } from './fixes.ts';

/** MOCK: what earlier sample fixes recorded. A read of a notice asks it which fixes were handled before. */
export const sampleLog = FIX_SAMPLE.ledger;
