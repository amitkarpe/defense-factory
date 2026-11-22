// Goal J (#561): "Where it listens" on a missing patch. Pure: the words of one server's answer, for one package. It says what the
// server's own socket table showed and what it did not. It never says "reachable", "safe" or "exploitable", and a server that was
// not read is never "nothing listens".
import {
  listenerLine,
  listenersOf,
  unownedOf,
  type ServerExposure,
} from '../../../../../app/src/core/exposure.ts';
import { plural } from '../../../../../app/src/core/plural.ts';

export interface ListenLine {
  text: string;
  quiet?: boolean;
}

/** One line group for each of these servers, then the limits. */
export function listenLines(
  pkg: string,
  servers: readonly string[],
  answer: { servers: ServerExposure[]; limits: string },
): ListenLine[] {
  const lines: ListenLine[] = servers.flatMap((name): ListenLine[] => {
    const one = answer.servers.find((s) => s.name === name);
    if (!one) return [{ text: `${name}: not read (this server gave no answer).` }];
    if (!one.read) return [{ text: `${name}: ${one.message}` }];
    const mine = listenersOf(one.listeners, pkg).map((l) => ({ text: `${name}: ${listenerLine(l)}` }));
    const unknown = unownedOf(one.listeners).length;
    const unsure = unknown
      ? ` ${plural(unknown, 'listener')} of this server ${unknown === 1 ? 'has' : 'have'} an unknown owner (a program from no package, or a script run by an interpreter).`
      : '';
    if (mine.length) return unknown ? [...mine, { text: `${name}:${unsure}`, quiet: true }] : mine;
    return [{ text: `${name}: no listening socket of ${pkg} was found in its own socket table.${unsure}` }];
  });
  return [...lines, { text: answer.limits, quiet: true }];
}
