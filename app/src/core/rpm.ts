// RPM version comparison, the same rules the rpm tool uses (rpmvercmp).
// Needed to pick the highest fixed version and to check a server after a fix.

export interface Evr { epoch: number; version: string; release: string }

/** Parses "1:3.2.2-1.amzn2023.0.4", "3.2.2-1.amzn2023.0.4" or "3.2.2". */
export function parseEvr(text: string): Evr {
  let rest = text.trim();
  let epoch = 0;
  const colon = rest.indexOf(":");
  if (colon > 0 && /^\d+$/.test(rest.slice(0, colon))) { epoch = Number(rest.slice(0, colon)); rest = rest.slice(colon + 1); }
  const dash = rest.lastIndexOf("-");
  return dash > 0 ? { epoch, version: rest.slice(0, dash), release: rest.slice(dash + 1) } : { epoch, version: rest, release: "" };
}

/** Compares two version or release strings. Returns -1, 0 or 1. */
export function rpmvercmp(a: string, b: string): -1 | 0 | 1 {
  if (a === b) return 0;
  let i = 0, j = 0;
  const alnum = /[A-Za-z0-9]/;
  while (i < a.length || j < b.length) {
    while (i < a.length && !alnum.test(a[i]) && a[i] !== "~" && a[i] !== "^") i++;
    while (j < b.length && !alnum.test(b[j]) && b[j] !== "~" && b[j] !== "^") j++;
    // A tilde sorts before everything, even the end of the string.
    if (a[i] === "~" || b[j] === "~") {
      if (a[i] !== "~") return 1;
      if (b[j] !== "~") return -1;
      i++; j++; continue;
    }
    // A caret sorts after the end of the string, before anything else.
    if (a[i] === "^" || b[j] === "^") {
      if (i >= a.length) return -1;
      if (j >= b.length) return 1;
      if (a[i] !== "^") return 1;
      if (b[j] !== "^") return -1;
      i++; j++; continue;
    }
    if (i >= a.length || j >= b.length) break;
    const numeric = /\d/.test(a[i]);
    const take = (s: string, from: number) => {
      let k = from;
      while (k < s.length && (numeric ? /\d/.test(s[k]) : /[A-Za-z]/.test(s[k]))) k++;
      return k;
    };
    const ei = take(a, i), ej = take(b, j);
    let x = a.slice(i, ei), y = b.slice(j, ej);
    // A number against letters: the number is newer.
    if (y === "") return numeric ? 1 : -1;
    if (numeric) {
      x = x.replace(/^0+/, ""); y = y.replace(/^0+/, "");
      if (x.length !== y.length) return x.length > y.length ? 1 : -1;
    }
    if (x !== y) return x > y ? 1 : -1;
    i = ei; j = ej;
  }
  if (i >= a.length && j >= b.length) return 0;
  return i < a.length ? 1 : -1;
}

/**
 * Compares version and release. The epoch is ignored on purpose: scanner data
 * and the installed package do not always agree on it, and it does not change
 * within one package line.
 */
export function compareVersionRelease(a: Evr, b: Evr): -1 | 0 | 1 {
  const v = rpmvercmp(a.version, b.version);
  if (v !== 0) return v;
  if (!a.release || !b.release) return 0;
  return rpmvercmp(a.release, b.release);
}

/**
 * The stricter of two fixed versions: the one a server must be at or above. The higher one wins. On a tie of different strings the one WITH a release wins:
 * a fixed version with no release ("1.9.15") asks for less than "1.9.15-1.amzn2023.0.3", because the comparison ignores a missing release (Issue #119, F7).
 * Equal strings, or a tie with the same shape: `a` (the first argument stays, so a caller picks which source wins a tie).
 */
export function stricter(a: string, b: string): string {
  const x = parseEvr(a), y = parseEvr(b);
  const c = compareVersionRelease(x, y);
  if (c !== 0) return c > 0 ? a : b;
  return !x.release && y.release ? b : a;
}

export function showEvr(e: Evr): string {
  return e.release ? `${e.version}-${e.release}` : e.version;
}
