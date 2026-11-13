// The one door from the page to the console server. Every call goes through it: it adds who asks, it gives
// one shape of error, and it knows when the server last answered. No part and no module calls fetch.
export class DoorError extends Error {
  /** The HTTP status. 0: the server did not answer at all. */
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Does the server answer, and when did it last. */
export interface Contact {
  ok: boolean;
  /** The time of the last answer, in milliseconds. Null: no answer yet. */
  last: number | null;
}

export interface Door {
  base: string;
  get<T>(path: string): Promise<T>;
  /** A POST with a JSON body. `key` is the idempotency key of a command: one for each click. */
  post<T>(path: string, body: unknown, key?: string): Promise<T>;
  /** MOCK only: the sample person who asks, fixed when the page starts. The server ignores it in LIVE. */
  person(): string | null;
  contact(): Contact;
  /** Tells a listener when `contact().ok` changes. It returns the way to stop listening. */
  subscribe(listener: () => void): () => void;
}

export const NO_ANSWER = 'The console server does not answer.';

export function createDoor(options: {
  base: string;
  ask?: typeof fetch;
  now?: () => number;
  person?: string | null;
}): Door {
  const ask = options.ask ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const now = options.now ?? (() => Date.now());
  const listeners = new Set<() => void>();
  const person = options.person ?? null;
  let contact: Contact = { ok: true, last: null };
  const heard = (ok: boolean): void => {
    const changed = contact.ok !== ok;
    contact = { ok, last: ok ? now() : contact.last };
    if (changed) for (const listener of listeners) listener();
  };

  async function call<T>(path: string, init: RequestInit): Promise<T> {
    const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
    if (person) headers['x-df-person'] = person;
    let response: Response;
    try {
      // The session cookie (LIVE, M3) goes with each call. The page cannot read it.
      response = await ask(options.base + path, { ...init, headers, credentials: 'include' });
    } catch {
      heard(false);
      throw new DoorError(0, NO_ANSWER);
    }
    // Any answer, also a refusal, is contact.
    heard(true);
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
    if (!response.ok) {
      const words = typeof body?.error === 'string' ? body.error : 'The server could not answer.';
      throw new DoorError(response.status, words);
    }
    if (body === null) throw new DoorError(response.status, 'The server gave an answer that is not JSON.');
    return body as T;
  }

  return {
    base: options.base,
    get: (path) => call(path, { method: 'GET' }),
    post: (path, body, key) =>
      call(path, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-df-console': 'page',
          ...(key ? { 'idempotency-key': key } : {}),
        },
        body: JSON.stringify(body),
      }),
    person: () => person,
    contact: () => contact,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** A new idempotency key: one for each click on a command. */
export const newKey = (): string => crypto.randomUUID().replaceAll('-', '');
