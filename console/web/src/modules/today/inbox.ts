// What the Today wizard reads (Goal N, #577): today's tasks, gathered with the console's existing read routes only.
// Missing patches come from the Patching page's own facts (so the call and the deferral are the same ones). The other
// sources are counted and linked: each is decided on its own page. A source that cannot be read says so, in its row.
import type { Deferral } from '../../../../contract/deferrals.ts';
import type { NoticeRow } from '../../../../contract/notice.ts';
import type { Containers, Patching, Rules } from '../../../../contract/operations.ts';
import type { Overview } from '../../../../contract/overview.ts';
import { CALL_WORDS, type Call } from '../../../../../app/src/core/call.ts';
import type { ViewKit } from '../../kernel/module.ts';
import type { Tone } from '../../kernel/ui/index.ts';
import { patchingFacts, type Row } from '../operations/api.ts';

export type Choice = 'now' | 'plan' | 'defer';
export const CHOICE_WORDS: Record<Choice, string> = { now: 'Patch now', plan: 'Plan', defer: 'Defer' };

/** One missing patch of the inbox. */
export interface Item {
  id: string;
  title: string;
  /** The call's reason and the servers, as the Patching page writes them. */
  text: string;
  call?: Call;
  badge?: { text: string; tone: Tone };
  /** What the Defer button needs. Absent: the row cannot be deferred by this page. */
  defer?: NonNullable<Row['defer']>;
  /** A deferral stands on this row already. */
  kept: boolean;
}

/** A source that is counted here and decided on its own page. */
export interface Source {
  id: string;
  title: string;
  text: string;
  to?: string;
  badge: { text: string; tone: Tone };
}

export interface Inbox {
  patching: Patching;
  items: Item[];
  /** Missing patches of the whole list that the page's rows do not show (the card lists at most 300). */
  unlisted: number;
  sources: Source[];
}

const failed = (what: string, e: unknown): Source['text'] =>
  `${what} could not be read: ${e instanceof Error ? e.message : 'no answer'}.`;

/** What a call suggests for a row: Patch now, else Plan. A person decides; Defer always needs a reason. */
export const suggested = (item: Item): Choice => (item.call === 'patch-now' ? 'now' : 'plan');

function itemsOf(p: Patching, deferrals: { data?: Deferral[] } | null): Item[] {
  const panel = patchingFacts(p, new Date(), deferrals).panels.find((x) => x.title === 'Missing patches');
  return (panel?.rows ?? [])
    .filter((r) => r.id !== 'more')
    .map((r) => ({
      id: r.id,
      title: r.title,
      text: r.text,
      ...(r.call ? { call: r.call } : {}),
      ...(r.badge ? { badge: r.badge } : {}),
      ...(r.defer ? { defer: r.defer } : {}),
      kept: r.deferState === 'standing',
    }));
}

/** Goal AB (#618): a fix whose newest check says it no longer holds comes back to the top of the day. No row when none is gone. */
export function stillSource(overview: Pick<Overview, 'still'> | null): Source | null {
  const gone = overview?.still.gone ?? 0;
  if (gone <= 0) return null;
  return {
    id: 'still-gone',
    title: 'Fixes that no longer hold',
    text: `${gone} proof${gone === 1 ? '' : 's'} of a fix from the last 90 days ${gone === 1 ? 'was' : 'were'} read again and the server no longer has the fixed version. Look at ${gone === 1 ? 'it' : 'them'} in the Audit.`,
    to: '/audit?kind=approved',
    badge: { text: `${gone} to look at`, tone: 'danger' },
  };
}

/** Goal AA (#617): the open critical notices, the least time left first, as rows at the top of Today. Red when over, amber under 24 hours. */
export function dueSources(overview: Pick<Overview, 'due'> | null): Source[] {
  return (overview?.due ?? []).map((d) => ({
    id: `due-${d.dropId}-${d.file}`,
    title: `Critical notice: ${d.file}`,
    text: `Reply: ${d.reply}. Fix: ${d.fix}.${d.from ? ` ${d.from}` : ''}`,
    to: `/notice/reply?drop=${encodeURIComponent(d.dropId)}&file=${encodeURIComponent(d.file)}`,
    badge:
      d.state === 'overdue'
        ? { text: 'Overdue', tone: 'danger' as const }
        : d.state === 'soon'
          ? { text: 'Under 24 hours', tone: 'warn' as const }
          : { text: 'Open', tone: 'info' as const },
  }));
}

/** Reads every source. Patching is the one the wizard cannot do without: when it fails, the read fails. */
export async function readInbox(kit: ViewKit): Promise<Inbox> {
  const [patching, deferrals, notices, rules, containers, overview] = await Promise.allSettled([
    kit.get<Patching>('/v1/operations/patching'),
    kit.get<{ data?: Deferral[] }>('/v1/deferrals/items'),
    kit.get<{ data: NoticeRow[] }>('/v1/notice/samples?limit=200'),
    kit.get<Rules>('/v1/operations/rules'),
    kit.get<Containers>('/v1/operations/containers'),
    kit.get<Overview>('/v1/overview/summary'),
  ]);
  if (patching.status === 'rejected') throw patching.reason;
  const p = patching.value;
  const items = itemsOf(p, deferrals.status === 'fulfilled' ? deferrals.value : null);

  const sources: Source[] = dueSources(overview.status === 'fulfilled' ? overview.value : null);
  const still = stillSource(overview.status === 'fulfilled' ? overview.value : null);
  if (still) sources.push(still);
  if (notices.status === 'rejected')
    sources.push({
      id: 'notices',
      title: 'Notices read so far',
      text: failed('The notice list', notices.reason),
      to: '/notice',
      badge: { text: 'Not read', tone: 'warn' },
    });
  else {
    const list = notices.value.data;
    const fixes = list.filter((n) => n.state === 'fixes');
    const servers = fixes.reduce((n, x) => n + x.servers, 0);
    sources.push({
      id: 'notices',
      title: 'Notices read so far',
      text: `${list.length} read; ${fixes.length} ask for a fix (${servers} server${servers === 1 ? '' : 's'}). A notice fix is run in Notice.`,
      to: '/notice',
      badge: fixes.length
        ? { text: `${fixes.length} to look at`, tone: 'info' }
        : { text: 'Nothing', tone: 'plain' },
    });
  }
  if (rules.status === 'rejected')
    sources.push({
      id: 'rules',
      title: 'Rule findings (account rules)',
      text: failed('The rules check', rules.reason),
      to: '/rules',
      badge: { text: 'Not read', tone: 'warn' },
    });
  else if (!rules.value.checked || !rules.value.counts)
    sources.push({
      id: 'rules',
      title: 'Rule findings (account rules)',
      text: 'Not checked yet. Run the check in Rules.',
      to: '/rules',
      badge: { text: 'Not checked', tone: 'plain' },
    });
  else {
    const c = rules.value.counts;
    sources.push({
      id: 'rules',
      title: 'Rule findings (account rules)',
      text: `${c.fail} failed findings (${c.critical} critical, ${c.high} high). A rule fix is asked in Rules.`,
      to: '/rules',
      badge: c.fail ? { text: `${c.fail} failed`, tone: 'warn' } : { text: 'None failed', tone: 'ok' },
    });
  }
  sources.push({
    id: 's3-sg',
    title: 'S3 and security group findings',
    text: 'Skipped here: the console has no read route of its own for them. When the rules check lists one, it is in the row above.',
    badge: { text: 'No route', tone: 'plain' },
  });
  if (containers.status === 'rejected')
    sources.push({
      id: 'images',
      title: 'Container images (ECR)',
      text: failed('The image scan', containers.reason),
      to: '/containers',
      badge: { text: 'Not read', tone: 'warn' },
    });
  else if (!containers.value.checked)
    sources.push({
      id: 'images',
      title: 'Container images (ECR)',
      text: 'Not checked yet. Run the check in Containers.',
      to: '/containers',
      badge: { text: 'Not checked', tone: 'plain' },
    });
  else {
    // Two sources, as the Containers page counts them: an image is open when EITHER Trivy or Amazon Inspector found a
    // critical or high one, and unread when either could not scan it (not proven, never "none").
    const all = [...(containers.value.images ?? []), ...(containers.value.inspector ?? [])];
    const tags = [...new Set(all.map((i) => i.tag))];
    const of = (tag: string) => all.filter((i) => i.tag === tag);
    const open = tags.filter((t) => of(t).some((i) => i.scanned && i.counts.CRITICAL + i.counts.HIGH > 0));
    const unread = tags.filter((t) => !open.includes(t) && of(t).some((i) => !i.scanned));
    const look = open.length + unread.length;
    sources.push({
      id: 'images',
      title: 'Container images (ECR)',
      text: `${open.length} of ${tags.length} images have a critical or high finding${
        unread.length ? `; ${unread.length} could not be scanned (not proven)` : ''
      }. A rebuild is asked in Containers.`,
      to: '/containers',
      badge: look ? { text: `${look} to look at`, tone: 'warn' } : { text: 'None', tone: 'ok' },
    });
  }
  return { patching: p, items, unlisted: Math.max(0, p.patches - p.missing.length), sources };
}

export const callWords = (call: Call | undefined): string => (call ? CALL_WORDS[call] : 'No call');
