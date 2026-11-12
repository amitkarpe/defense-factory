// How dates and numbers are written for people: Singapore time, named; plain words for "late" and "due".
const DAY = 86_400_000;
const sgt = new Intl.DateTimeFormat('en-SG', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
const sgtDay = new Intl.DateTimeFormat('en-SG', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric' });

export const num = (n: number) => n.toLocaleString('en-SG');
export const when = (iso: string) => `${sgt.format(new Date(iso))} SGT`;
export const day = (iso: string) => sgtDay.format(new Date(iso));
export const plural = (n: number, one: string, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;

/** "3 days late", "due today", "due in 5 days". `now` is the estate's own clock. */
export function due(dueAt: string, now: string): { text: string; late: boolean; soon: boolean } {
  const days = Math.floor((Date.parse(dueAt) - Date.parse(now)) / DAY);
  if (days < 0) return { text: `${plural(-days, 'day')} late`, late: true, soon: false };
  if (days === 0) return { text: 'due today', late: false, soon: true };
  return { text: `due in ${plural(days, 'day')}`, late: false, soon: days <= 7 };
}

/** "2 days ago", "5 hours ago". */
export function ago(iso: string, now: string): string {
  const ms = Math.max(0, Date.parse(now) - Date.parse(iso));
  if (ms < 3_600_000) return 'just now';
  if (ms < DAY) return `${plural(Math.floor(ms / 3_600_000), 'hour')} ago`;
  return `${plural(Math.floor(ms / DAY), 'day')} ago`;
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
