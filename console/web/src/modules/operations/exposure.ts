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
import { dayText } from '../../../../../app/src/core/intel.ts';
import { netRead, reachOf } from '../../../../../app/src/core/reach.ts';

export interface ListenLine {
  text: string;
  quiet?: boolean;
}

/** Said under every read: a server is matched to a package by the package that owns the program's file, not by the libraries it loads (Codex P1 on #564). */
export const LIBRARY_NOTE =
  'Only programs that this package itself owns are matched. A program from another package can still load this package as a library, so this list can be incomplete and an empty list does not mean nothing uses it.';

/** One line group for each of these servers, then the library note and the limits. */
export function listenLines(
  pkg: string,
  servers: readonly string[],
  answer: { servers: ServerExposure[]; limits: string },
): ListenLine[] {
  const lines: ListenLine[] = servers.flatMap((name): ListenLine[] => {
    const one = answer.servers.find((s) => s.name === name);
    if (!one) return [{ text: `${name}: not read (this server gave no answer).` }];
    if (!one.read) return [{ text: `${name}: ${one.message}` }];
    // Goal X (#613): with the network rules read, each line also says what they show for that port.
    const mine = listenersOf(one.listeners, pkg).map((l) => ({
      text: `${name}: ${listenerLine(l)}${one.net ? `. ${reachOf(l, one.net).text}` : ''}`,
    }));
    const unknown = unownedOf(one.listeners).length;
    const unsure = unknown
      ? ` ${plural(unknown, 'listener')} of this server ${unknown === 1 ? 'has' : 'have'} an unknown owner (a program from no package, or a script run by an interpreter).`
      : '';
    if (mine.length) return unknown ? [...mine, { text: `${name}:${unsure}`, quiet: true }] : mine;
    return [
      {
        text: `${name}: no listening program of the package ${pkg} was found in its own socket table.${unsure}`,
      },
    ];
  });
  return [...lines, { text: LIBRARY_NOTE, quiet: true }, { text: answer.limits, quiet: true }];
}

/**
 * Goal R (#605): one line for the score card's "Protection" question, after a read. It is a fact about the server's own socket
 * table and no more: what blocks the port stays "not known", and the call of the row does not change.
 */
export function listenFact(
  pkg: string,
  servers: readonly string[],
  answer: { servers: ServerExposure[] },
  now: Date = new Date(),
): string {
  const each = servers.map((name) => {
    const one = answer.servers.find((s) => s.name === name);
    if (!one?.read) return `${name}: not read`;
    const mine = listenersOf(one.listeners, pkg);
    // An empty list is not proof: this package can be a library inside another program.
    if (!mine.length)
      return `${name}: no listening program of this package found (another program may still use it)`;
    // Goal X (#613): with the network rules read, each listener says what they show for its port.
    const net = one.net;
    return `${name}: ${mine.map((l) => (net ? `${listenerLine(l)}. ${reachOf(l, net).text}` : listenerLine(l))).join(' ')}`;
  });
  const read = answer.servers.some((s) => s.read && netRead(s.net) && servers.includes(s.name));
  if (!read)
    return `What blocks it is not known. Listening, from the server's own socket table: ${each.join('; ')}.`;
  const day = dayText(new Date(now.getTime() + 8 * 3600_000).toISOString());
  const stops = each.map((t) => (/[.]$/.test(t) ? t : `${t}.`));
  return `AWS network rules, read ${day} (SGT), for IPv4 only. ${stops.join(' | ')} A firewall on the server, a load balancer and IPv6 are not known.`;
}
