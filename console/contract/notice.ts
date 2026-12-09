// The Notice module's rows (docs/foundation/M2.md, slice 4). Shared by the server and the page.
import type { CallAnswer } from '../../app/src/core/call.ts';
import type { CveIntel } from '../../app/src/core/intel.ts';

/** One fix that a notice asks for, on the servers that need it. */
export interface NoticeFix {
  pkg: string;
  fixedVersion: string;
  urgency: 'urgent' | 'soon' | 'routine';
  servers: number;
  /** Goal P (#593): the names of those servers. */
  on?: string[];
  /** Goal P: set when the fix takes effect only after a restart. Absent: not known. */
  restart?: true;
  cves: string;
  /** Why it is critical. Empty when it is not. */
  critical: string;
  /** Goal G (#545): the CISA list and EPSS for each CVE number of this fix. A source that was not read says so; it is never "not listed". */
  intel?: CveIntel[];
  /** Goal G (#545): Patch now, Plan, or Defer for now (rule version 1), with its reason. Absent: no call could be made. */
  call?: CallAnswer;
}

/** Goal H (#551): a scanner finding with no fixed version, on one server: nothing to apply; the call is "No fix yet: watch". */
export interface NoticeWatch {
  pkg: string;
  server: string;
  cves: string;
  /** The scanner's rating: critical, high, medium, low or unknown. */
  severity: string;
  intel?: CveIntel[];
  call: CallAnswer;
}

/** Goal S (#606): one product that a person must look at, so it gets a card, an owner and a place for an answer. */
export interface NoticeNeed {
  name: string;
  cves: string[];
  /** Why a person must look (the first reason, when there are several). */
  why: string;
  /** The servers it was seen on, when a server gave the line. */
  on?: string[];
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
  /** Goal C (milestone 3): set when the file was a scan of one server, not a notice: the words that name the scanner as the source. */
  source?: string;
  /** Goal H (#551): for a scan, what the scanner found on the server in all, and how much of it this answer holds. A total that was not read says so. */
  coverage?: string;
  /** Goal H (#551): findings with no fixed version, one line each (at most 50), most severe first. */
  watch?: NoticeWatch[];
  /** Goal H (#551): how many findings with no fixed version there are in all, when more than `watch` shows. */
  watchTotal?: number;
  /** Goal R (#605): what the unlisted no-fix findings hold (CISA list, highest EPSS). */
  watchLeft?: string;
  /** Goal P (#593): the rows come from an inventory file (pilot mode): no scanner or read-back shows them. */
  fromFile?: true;
  /** Servers where a person must check a package (the matcher could not decide). */
  person: string[];
  /** Goal S: the same lines by product, at most 30; `needsTotal` counts them all when there are more. A finding with no
   * fixed version has its own line in `watch`. */
  needs?: NoticeNeed[];
  needsTotal?: number;
  /** LIVE: what the AI reader used (calls and tokens), when it read free text. */
  agent?: string;
  /** Pilot mode and LIVE (Goal 41): each row of the notice gets one of the four answers, counted once per package. */
  answers?: NoticeAnswers;
  /** LIVE: one line per row that was handled before: the package, its CVE numbers, and the day of that proof. */
  handled?: string[];
  /** LIVE: the AI reader read the notice as the same advice as an earlier one, whose items were checked again. */
  sameAs?: string;
  /** Pilot mode and LIVE (Goal 41, slice 2.2b): the rows a second source closed, each with its source ("CVE: why");
   * an advisory id is a link. */
  safe?: string[];
  /** LIVE (Goal 41, slice 2.2b): what the product register said about rows that no server has: a plain name, its CVE
   * numbers, and whether a person confirmed it before. No reason and no free text of the notice. */
  register?: {
    outcome: 'hosted' | 'not-ours' | 'person';
    name: string;
    cves: string[];
    before: boolean;
  }[];
  /** LIVE (Goal 41, slice 2.2b): rows that could not be checked, because no lab server answered ("name (CVE-…)"). */
  unchecked?: string[];
  /** LIVE (Goal 41, slice 2.4c): products we run where the register's version is at or above the fixed version of the
   * notice: no action, as the old page's own box said. A plain name, its CVE numbers and the register's sentence. */
  current?: { name: string; cves: string[]; reason: string }[];
  /** LIVE (Goal 41, slice 2.2f): a server runs an older version than the notice asks for, although the scanner
   * lists nothing: the scanner may not have finished, so a person reads the notice again in a few minutes. */
  behind?: boolean;
}

/** The four answers of a notice (Goal 4), as the old pilot page counted them. */
export interface NoticeAnswers {
  fix: number;
  hosted: number;
  notOurs: number;
  person: number;
}

/** Pilot mode (Goal 41): the person's inventory, as the page shows it. Null when pilot mode is off. */
export interface PilotInfo {
  label: string;
  /** False: the file cannot be read, and a notice is refused with `problems`. */
  ok: boolean;
  problems: string[];
}

/** A notice a read or one record takes: at most ten files, and 1 MB of text in all (the drawer's own limit). */
export const MAX_FILES = 10;
export const MAX_FILES_BYTES = 1024 * 1024;
export const TOO_MANY_FILES = `Send ${MAX_FILES} files at most.`;
export const FILES_TOO_LARGE = 'The files are larger than 1 MB in all.';

/** A notice is only read in pilot mode: nothing is recorded, so nothing can be fixed. */
export const PILOT_READS_ONLY = 'Pilot mode reads notices only: nothing is recorded or fixed.';

/** How fresh each source of the fixed version is (LIVE: the bridge's /api/feeds). */
export interface NoticeSources {
  alas: { fetchedAt: string | null; newestUpdated: string | null };
  inspector: { ok: boolean | null; at?: string };
  /** Pilot mode: one line per cache on this Mac, as the old pilot page said it; a problem line sends its rows to a person. */
  lines?: { id: string; text: string; problem: boolean }[];
}

/** The mail folder on the bridge's Mac (M5 slice 6): the mails that wait, by name. MOCK has none. */
export interface MailFolder {
  files: { name: string; bytes: number; at: string }[];
  /** How many mails wait in all (the list shows the first 5). */
  waiting: number;
  /** Mails over 8 MB: a person reads them. */
  tooBig: string[];
  /** Whether a test mailbox is set up, so "Get new mail" can copy from it. */
  mailbox: boolean;
  /** Why there is no folder here, or "". */
  words: string;
}
/** One readable part of a mail: its words, or one attachment as text. */
export interface MailPart {
  name: string;
  text: string;
}
export interface MailRead {
  name: string;
  subject: string;
  from: string;
  date: string;
  parts: MailPart[];
  /** Attachments that are not read: pictures, archives, anything over a limit. */
  skipped: string[];
  problems: string[];
}

/** A mail file of the bridge's mail folder: a plain name that ends in .eml (the bridge's own rule). */
export const MAIL_NAME = /^[^/\\\u0000-\u001f.][^/\\\u0000-\u001f]{0,149}\.eml$/i;
