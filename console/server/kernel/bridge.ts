// The one seam from the console server to the old bridge (docs/foundation/M3.md, decision 4). LIVE only.
// It knows the routes below and nothing else. It sends the person's own session, so the bridge decides who acts.
// The console makes no AWS call itself (A10): the bridge reads AWS for it.
import { BRIDGE_OPERATIONS, type BridgeOperation, type Card } from '../../contract/operations.ts';
import { Refusal } from './auth.ts';

/** What a module may ask of the bridge, for the person of this request. */
export interface Bridge {
  /** Reads and matches notices. `readOnly`: the bridge writes no log line and starts nothing. */
  match(files: { name: string; text: string }[]): Promise<unknown>;
  /** How fresh each source of the fixed version is. */
  feeds(): Promise<unknown>;
  /** The old Operations card's read route, /api/<card> (M4). The bridge reads AWS for it and changes nothing. */
  card(card: Card): Promise<unknown>;
  /** Goal J (#561): where each lab server listens, from its own socket table. One read-only command to each server; nothing changes. */
  listeners(servers: string[]): Promise<unknown>;
  /** Goal Z (#616): the asked CVE numbers found in the libraries of a few app folders on each server (read only). */
  libraries(servers: string[], cves: string[]): Promise<unknown>;
  /** Goal Y (#619): the dry run of a shield on one server for one service. It reads; it changes nothing. */
  shield(server: string, service: string): Promise<unknown>;
  /** One fixed change (M5): the bridge route of the closed list, with this person's session. */
  post(operation: BridgeOperation, body: object): Promise<unknown>;
  /** A job that a change started, by the card's job read route (/api/<card>/jobs/<id>). It changes nothing. */
  job(card: Card, id: string): Promise<unknown>;
  /** A fix run of a notice (/api/runs/<id>, M5 slice 5). It changes nothing. */
  run(id: string): Promise<unknown>;
  /** The lab's example notice (M5 slice 6). */
  /** The mail folder on the bridge's Mac: the mail files that wait. */
  inbox(): Promise<unknown>;
  /** One mail file of the mail folder, as base64. It changes nothing. */
  inboxRead(name: string): Promise<unknown>;
  /** The text of a scanned PDF, read on the bridge's Mac. Nothing leaves the Mac. */
  scan(name: string, data: string): Promise<unknown>;
  /** AWS's own record (CloudTrail) of one line of the log. The bridge reads it; nothing is created. */
  trail(entryId: string): Promise<unknown>;
  /** The bridge's health: its mode, region, role name and how many commands it sent. */
  health(): Promise<unknown>;
  /** The AI agent's recent steps: what the bridge's event stream sends first, read for a moment, then closed. */
  agentEvents(): Promise<unknown[]>;
  /** The target names of the bridges this console talks to; the first is the default. */
  targets: string[];
  /** The bridge of one target. An unknown name is a 400, never the default bridge. */
  at(target: string): Bridge;
  /** The log of this bridge's account (read-only, newest first). */
  ledger(): Promise<unknown>;
  /** The servers of this bridge's account (read-only). */
  servers(): Promise<unknown>;
  /** Goal AE (#626): servers this product did not set up, read with a read-only role. */
  watched(): Promise<unknown>;
  /** Who the session is: the name and role, and the e-mail, method and start that the profile shows (M5 slice 5.1). */
  me(): Promise<unknown>;
}
const JOB_ID = /^[0-9a-f-]{36}$/;
/** A line of the log: its time and a short random part, for example "2026-11-14T01:00:00.000Z-ab12cd". */
const ENTRY_ID = /^[\w:.-]{1,80}$/;
export type BridgePort = (token: string | undefined) => Bridge;

const NO_BRIDGE = 'The bridge on this Mac does not answer.';
/** How long the console listens to the agent's event stream: the recent steps come at once. */
const EVENTS_MS = 1000;
/** The most text of the stream that is read. */
const EVENTS_MAX = 512 * 1024;
const BRIDGE_FAILED = 'The bridge on this Mac could not do this.';

export function bridgePort(options: {
  bridgeUrl: string;
  /** More than one bridge, by target name (the first is the default). Without it: one target, "lab", at bridgeUrl. */
  targets?: { name: string; bridgeUrl: string }[];
  fetch?: typeof fetch;
  timeoutMs?: number;
}): BridgePort {
  const ask = options.fetch ?? fetch;
  const targets = options.targets ?? [{ name: 'lab', bridgeUrl: options.bridgeUrl }];
  const callAt =
    (base: string) =>
    async (
      path:
        | '/api/match'
        | '/api/feeds'
        | `/api/${Card}`
        | `/api/${Card}/jobs/${string}`
        | `/api/runs/${string}`
        | '/api/inbox'
        | '/api/inbox/read'
        | '/api/scan'
        | `/api/trail?entry=${string}`
        | '/api/health'
        | '/api/ledger'
        | '/api/servers'
        | '/api/watched'
        | `/api/listeners?${string}`
        | `/api/libraries?${string}`
        | `/api/shield/plan?${string}`
        | '/api/signin/me'
        | (typeof BRIDGE_OPERATIONS)[BridgeOperation]['path'],
      body: unknown,
      token?: string,
    ): Promise<unknown> => {
      let answer: Response;
      try {
        answer = await ask(`${base}${path}`, {
          method: body === undefined ? 'GET' : 'POST',
          headers: {
            'x-defense-factory': 'page',
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
            ...(token ? { 'x-df-session': token } : {}),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          // The AI reader may take a while on a long notice.
          signal: AbortSignal.timeout(options.timeoutMs ?? 180_000),
        });
      } catch {
        throw new Refusal(503, NO_BRIDGE);
      }
      const json = (await answer.json().catch(() => null)) as { error?: unknown } | null;
      if (answer.status === 200 && json && typeof json === 'object') return json;
      // The bridge's own refusal, in its own words.
      const said = typeof json?.error === 'string' && json.error.length <= 400 ? json.error : '';
      if (said && [400, 401, 403, 404, 409, 413].includes(answer.status))
        throw new Refusal(answer.status as 400 | 401 | 403 | 404 | 409 | 413, said);
      // The bridge answered but could not do it (an AWS read that failed): its words go to a signed-in person only
      // (they can hold a file path). A signed-out reader gets "could not do this"; the words stay in the server log.
      if (said && answer.status >= 500) {
        if (token) throw new Refusal(503, said);
        console.error(`bridge ${answer.status}: ${said}`);
      }
      // Every other answer it gave is "could not do this": "does not answer" is only a refused connection above.
      throw new Refusal(503, BRIDGE_FAILED);
    };
  const build = (base: string, token: string | undefined, second = false): Bridge => {
    const call = (path: Parameters<ReturnType<typeof callAt>>[0], body: unknown, token?: string) =>
      callAt(base)(path, body, token);
    return {
      targets: targets.map((t) => t.name),
      at: (target) => {
        const found = targets.find((t) => t.name === target);
        if (!found) throw new Refusal(400, 'Unknown target.');
        // A session is a memory of ONE bridge: another bridge cannot know it. So a second account's bridge gets no
        // token, and a change there is refused (it needs that account's own console and sign-in).
        return build(
          found.bridgeUrl,
          found.bridgeUrl === targets[0].bridgeUrl ? token : undefined,
          found.bridgeUrl !== targets[0].bridgeUrl,
        );
      },
      ledger: () => call('/api/ledger', undefined, token),
      servers: () => call('/api/servers', undefined, token),
      watched: () => call('/api/watched', undefined, token),
      match: (files) => call('/api/match', { files, readOnly: true }, token),
      feeds: () => call('/api/feeds', undefined, token),
      card: (card) => call(`/api/${card}`, undefined, token),
      listeners: (servers) => {
        if (!servers.length || servers.length > 20 || servers.some((n) => !/^[\w.:-]{1,80}$/.test(n)))
          throw new Refusal(400, 'Name between 1 and 20 servers.');
        return call(
          `/api/listeners?${servers.map((n) => `server=${encodeURIComponent(n)}`).join('&')}`,
          undefined,
          token,
        );
      },
      libraries: (servers, cves) => {
        if (!servers.length || servers.length > 20 || servers.some((n) => !/^[\w.:-]{1,80}$/.test(n)))
          throw new Refusal(400, 'Name between 1 and 20 servers.');
        if (cves.length > 60 || cves.some((c) => !/^CVE-\d{4}-\d{4,7}$/.test(c)))
          throw new Refusal(400, 'Name at most 60 CVE numbers.');
        return call(
          `/api/libraries?${[...servers.map((n) => `server=${encodeURIComponent(n)}`), ...cves.map((c) => `cve=${encodeURIComponent(c)}`)].join('&')}`,
          undefined,
          token,
        );
      },
      shield: (server, service) => {
        if (!/^[\w.:-]{1,80}$/.test(server) || !/^[\w.@-]{1,60}$/.test(service))
          throw new Refusal(400, 'Name one server and one service.');
        return call(
          `/api/shield/plan?server=${encodeURIComponent(server)}&service=${encodeURIComponent(service)}`,
          undefined,
          token,
        );
      },
      post: (operation, body) => {
        if (second)
          throw new Refusal(
            409,
            'A change in this account is made in its own console, signed in there. This console reads it only.',
          );
        return call(BRIDGE_OPERATIONS[operation].path, body, token);
      },
      job: (card, id) => {
        if (!JOB_ID.test(id)) throw new Refusal(400, 'Name the job.');
        return call(`/api/${card}/jobs/${id}`, undefined, token);
      },
      run: (id) => {
        if (!JOB_ID.test(id)) throw new Refusal(400, 'Name the run.');
        return call(`/api/runs/${id}`, undefined, token);
      },
      inbox: () => call('/api/inbox', undefined, token),
      inboxRead: (name) => call('/api/inbox/read', { name }, token),
      scan: (name, data) => call('/api/scan', { name, data }, token),
      trail: (entryId) => {
        if (!ENTRY_ID.test(entryId)) throw new Refusal(400, 'Name a line of the log.');
        return call(`/api/trail?entry=${encodeURIComponent(entryId)}`, undefined, token);
      },
      health: () => call('/api/health', undefined, token),
      me: () => call('/api/signin/me', {}, token),
      agentEvents: async () => {
        let answer: Response;
        try {
          answer = await ask(`${base}/api/agent/events`, {
            headers: { 'x-defense-factory': 'page', ...(token ? { 'x-df-session': token } : {}) },
            signal: AbortSignal.timeout(EVENTS_MS),
          });
        } catch {
          throw new Refusal(503, NO_BRIDGE);
        }
        if (answer.status !== 200 || !answer.body) throw new Refusal(503, NO_BRIDGE);
        const reader = answer.body.getReader();
        const words = new TextDecoder();
        let text = '';
        try {
          while (text.length < EVENTS_MAX) {
            const { done, value } = await reader.read();
            if (done) break;
            text += words.decode(value, { stream: true });
          }
        } catch {
          // The time is over: what came is the recent steps.
        }
        void reader.cancel().catch(() => undefined);
        return text
          .split('\n')
          .filter((line) => line.startsWith('data: '))
          .flatMap((line) => {
            try {
              return [JSON.parse(line.slice(6)) as unknown];
            } catch {
              return [];
            }
          });
      },
    };
  };
  return (token) => build(targets[0].bridgeUrl, token);
}
