// The Notice module's rows (docs/foundation/M2.md, slice 4). Shared by the server and the page.

/** One fix that a notice asks for, on the servers that need it. */
export interface NoticeFix {
  pkg: string;
  fixedVersion: string;
  urgency: 'urgent' | 'soon' | 'routine';
  servers: number;
  cves: string;
  /** Why it is critical. Empty when it is not. */
  critical: string;
}

export type NoticeState = 'fixes' | 'nothing' | 'person';

/** One notice, read as the old page reads it on sample data. */
export interface NoticeRow {
  /** The file name. */
  id: string;
  order: number;
  state: NoticeState;
  stateText: string;
  /** The rows the reader found. */
  items: number;
  fixes: NoticeFix[];
  /** Servers that need a fix. */
  servers: number;
  /** Packages of the notice that no server has. */
  notHere: string[];
  /** What a person must read, with the reason. */
  problems: string[];
  /** Servers where a person must check a package (the matcher could not decide). */
  person: string[];
  /** LIVE: what the AI reader used (calls and tokens), when it read free text. */
  agent?: string;
}

/** How fresh each source of the fixed version is (LIVE: the bridge's /api/feeds). */
export interface NoticeSources {
  alas: { fetchedAt: string | null; newestUpdated: string | null };
  inspector: { ok: boolean | null; at?: string };
}
