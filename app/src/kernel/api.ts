// One fetch for every call to the server. The server's own words are what the person sees.
export const API = (import.meta.env.VITE_DF_ESTATE_URL ?? 'http://127.0.0.1:4471') + '/api';

const KEY = 'df.person';
let person = (() => { try { return localStorage.getItem(KEY) ?? 'Asha Rao'; } catch { return 'Asha Rao'; } })();
export const actingPerson = () => person;
export function setActingPerson(name: string) { person = name; try { localStorage.setItem(KEY, name); } catch { /* kept until reload */ } }

export class ApiError extends Error {
  status: number; statusCode: number;
  constructor(status: number, message: string) { super(message); this.status = status; this.statusCode = status; }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(API + path, { ...init, headers: { 'Content-Type': 'application/json', 'x-df-person': person, ...init.headers } });
  } catch { throw new ApiError(0, 'The server does not answer. Start it, then retry.'); }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, body.error ?? 'The server could not answer');
  return body as T;
}
