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
}
const JOB_ID = /^[0-9a-f-]{36}$/;
export type BridgePort = (token: string | undefined) => Bridge;

/** The bridge is off, or the connection to it failed: it did not answer at all. */
export const NO_BRIDGE = 'The bridge on this Mac does not answer.';
/** The bridge answered but could not do it, and its own words cannot be shown (#253, finding 1). */
export const BRIDGE_FAILED = 'The bridge could not do this.';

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
      // A refused connection, or no answer in time: only here does the bridge "not answer".
      throw new Refusal(503, NO_BRIDGE);
    }
    const json = (await answer.json().catch(() => null)) as { error?: unknown } | null;
    if (answer.status === 200 && json && typeof json === 'object') return json;
    // The bridge's own refusal, in its own words.
    const said = typeof json?.error === 'string' && json.error.length <= 400 ? json.error : '';
    if (said && [400, 401, 403, 409, 413].includes(answer.status))
      throw new Refusal(answer.status as 400 | 401 | 403 | 409 | 413, said);
    // It answered, so it never "does not answer" (#253, finding 1). A bridge that could not do the work (an AWS
    // read that failed) is shown in its own words to a signed-in person; they can hold a file path, so a
    // signed-out reader gets "The bridge could not do this." and the words stay in the server log.
    if (said && answer.status >= 500) {
      if (token) throw new Refusal(503, said);
      console.error(`bridge ${answer.status}: ${said}`);
    }
    throw new Refusal(503, BRIDGE_FAILED);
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
  });
}
