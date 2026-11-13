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
  /** One fixed change (M5): the bridge route of the closed list, with this person's session. */
  post(operation: BridgeOperation, body: object): Promise<unknown>;
  /** A job that a change started, by the card's job read route (/api/<card>/jobs/<id>). It changes nothing. */
  job(card: Card, id: string): Promise<unknown>;
  /** A fix run of a notice (/api/runs/<id>, M5 slice 5). It changes nothing. */
  run(id: string): Promise<unknown>;
  /** The lab's example notice (M5 slice 6). */
  example(): Promise<unknown>;
  /** The mail folder on the bridge's Mac: the mail files that wait. */
  inbox(): Promise<unknown>;
  /** One mail file of the mail folder, as base64. It changes nothing. */
  inboxRead(name: string): Promise<unknown>;
  /** The text of a scanned PDF, read on the bridge's Mac. Nothing leaves the Mac. */
  scan(name: string, data: string): Promise<unknown>;
  /** AWS's own record (CloudTrail) of one line of the log. The bridge reads it; nothing is created. */
  trail(entryId: string): Promise<unknown>;
}
const JOB_ID = /^[0-9a-f-]{36}$/;
/** A line of the log: its time and a short random part, for example "2026-11-14T01:00:00.000Z-ab12cd". */
const ENTRY_ID = /^[\w:.-]{1,80}$/;
export type BridgePort = (token: string | undefined) => Bridge;

const NO_BRIDGE = 'The bridge on this Mac does not answer.';

export function bridgePort(options: {
  bridgeUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): BridgePort {
  const ask = options.fetch ?? fetch;
  const call = async (
    path:
      | '/api/match'
      | '/api/feeds'
      | `/api/${Card}`
      | `/api/${Card}/jobs/${string}`
      | `/api/runs/${string}`
      | '/api/example'
      | '/api/inbox'
      | '/api/inbox/read'
      | '/api/scan'
      | `/api/trail?entry=${string}`
      | (typeof BRIDGE_OPERATIONS)[BridgeOperation]['path'],
    body: unknown,
    token?: string,
  ): Promise<unknown> => {
    let answer: Response;
    try {
      answer = await ask(`${options.bridgeUrl}${path}`, {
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
    // The bridge's own refusal, in its own words. Anything else: it does not answer.
    const said = typeof json?.error === 'string' && json.error.length <= 400 ? json.error : '';
    if (said && [400, 401, 403, 404, 409, 413].includes(answer.status))
      throw new Refusal(answer.status as 400 | 401 | 403 | 404 | 409 | 413, said);
    // The bridge answered but could not do it (an AWS read that failed): its words go to a signed-in person only
    // (they can hold a file path). A signed-out reader gets "does not answer"; the words stay in the server log.
    if (said && answer.status >= 500) {
      if (token) throw new Refusal(503, said);
      console.error(`bridge ${answer.status}: ${said}`);
    }
    throw new Refusal(503, NO_BRIDGE);
  };
  return (token) => ({
    match: (files) => call('/api/match', { files, readOnly: true }, token),
    feeds: () => call('/api/feeds', undefined, token),
    card: (card) => call(`/api/${card}`, undefined, token),
    post: (operation, body) => call(BRIDGE_OPERATIONS[operation].path, body, token),
    job: (card, id) => {
      if (!JOB_ID.test(id)) throw new Refusal(400, 'Name the job.');
      return call(`/api/${card}/jobs/${id}`, undefined, token);
    },
    run: (id) => {
      if (!JOB_ID.test(id)) throw new Refusal(400, 'Name the run.');
      return call(`/api/runs/${id}`, undefined, token);
    },
    example: () => call('/api/example', undefined, token),
    inbox: () => call('/api/inbox', undefined, token),
    inboxRead: (name) => call('/api/inbox/read', { name }, token),
    scan: (name, data) => call('/api/scan', { name, data }, token),
    trail: (entryId) => {
      if (!ENTRY_ID.test(entryId)) throw new Refusal(400, 'Name a line of the log.');
      return call(`/api/trail?entry=${encodeURIComponent(entryId)}`, undefined, token);
    },
  });
}
