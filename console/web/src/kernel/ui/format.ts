// One way to write a number and a time, for every part and every module.
const NUMBER = new Intl.NumberFormat('en-SG');
const TIME = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'medium', hour12: false });
const CLOCK = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium', hour12: false });

export const count = (n: number): string => NUMBER.format(n);
/** "1 line", "12,000 lines". `noun` is the one and the many. */
export const countOf = (n: number, noun: readonly [string, string]): string =>
  `${count(n)} ${n === 1 ? noun[0] : noun[1]}`;

/** A time of the server (ISO text) in this computer's own time. A text that is no time stays as it is. */
export function time(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? iso : TIME.format(at);
}
/** Only the time of day, with seconds. */
export function clock(at: number | string): string {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? String(at) : CLOCK.format(date);
}

const SGT = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Asia/Singapore',
});
/** A time as Singapore time, hours and minutes: "21:43 SGT". The people of the console work in Singapore time. */
export function sgt(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? iso : `${SGT.format(at)} SGT`;
}
