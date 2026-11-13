// What other modules may use of the People module: who may act now.
import { SAMPLE_PEOPLE } from '../../kernel/auth.ts';
import { peopleFile, readFile } from './index.ts';

/** LIVE: the owner's people file, read-only. MOCK: the sample people. */
export const peopleNow = (
  mode: 'MOCK' | 'LIVE',
  env: Record<string, string | undefined> = process.env,
): readonly { name: string; role: string }[] =>
  mode === 'LIVE' ? readFile(peopleFile(env)).people : SAMPLE_PEOPLE;
