// The one seam from the console server to the old bridge (docs/foundation/M3.md, decision 4). LIVE only.
// It knows the routes below and nothing else. It sends the person's own session, so the bridge decides who acts.
// The console makes no AWS call itself (A10): the bridge reads AWS for it.
import type { Card } from '../../contract/operations.ts';
import { Refusal } from './auth.ts';

/** What a module may ask of the bridge, for the person of this request. */
export interface Bridge {
  /** Reads and matches notices. `readOnly`: the bridge writes no log line and starts nothing. */
  match(files: { name: string; text: string }[]): Promise<unknown>;
  /** How fresh each source of the fixed version is. */
  feeds(): Promise<unknown>;
  /** The old Operations card's read route, /api/<card> (M4). The bridge reads AWS for it and changes nothing. */
  card(card: Card): Promise<unknown>;
}
export type BridgePort = (token: string | undefined) => Bridge;

const NO_BRIDGE = 'The bridge on this Mac does not answer.';

export function bridgePort(options: {
  bridgeUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): BridgePort {
  const ask = options.fetch ?? fetch;
  const call = async (
    path: '/api/match' | '/api/feeds' | `/api/${Card}`,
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
    if (said && [400, 401, 403, 409, 413].includes(answer.status))
      throw new Refusal(answer.status as 400 | 401 | 403 | 409 | 413, said);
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
  });
}
