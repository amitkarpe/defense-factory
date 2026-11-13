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
}
