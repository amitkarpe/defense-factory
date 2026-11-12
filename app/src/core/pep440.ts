// PEP 440 version order for Python libraries (Issue #146, G3). Pure. A version that cannot be read gives undefined: the caller never guesses.
// Order: epoch, release (trailing zeros do not count), then dev < a < b < rc < final < post, with .devN below its base and +local above it.

const RE = /^v?(?:(\d+)!)?(\d+(?:\.\d+)*)(?:[-_.]?(alpha|a|beta|b|preview|pre|c|rc)[-_.]?(\d+)?)?(?:-(\d+)|([-_.]?(?:post|rev|r)[-_.]?(\d+)?))?([-_.]?dev[-_.]?(\d+)?)?(?:\+([a-z0-9]+(?:[-_.][a-z0-9]+)*))?$/;

interface Pep { epoch: number; release: number[]; pre?: [number, number]; post?: number; dev?: number; local?: (string | number)[] }

export function parsePep440(v: string): Pep | undefined {
  // A number above 15 digits is not safe in a JS number (1.9007199254740992 and ...93 would be equal): it cannot be judged, so it is unreadable (Codex, Issue #146).
  if (/\d{16,}/.test(v)) return undefined;
  const m = RE.exec(v.trim().toLowerCase());
  if (!m) return undefined;
  const release = m[2].split(".").map(Number);
  while (release.length > 1 && release[release.length - 1] === 0) release.pop();
  const letter = m[3] === undefined ? undefined : m[3][0] === "a" ? 0 : m[3][0] === "b" ? 1 : 2; // alpha < beta < rc (c, pre and preview are rc)
  const post = m[5] !== undefined ? Number(m[5]) : m[6] !== undefined ? Number(m[7] ?? 0) : undefined;
  return { epoch: m[1] ? Number(m[1]) : 0, release, ...(letter !== undefined ? { pre: [letter, Number(m[4] ?? 0)] as [number, number] } : {}),
    ...(post !== undefined ? { post } : {}), ...(m[8] !== undefined ? { dev: Number(m[9] ?? 0) } : {}),
    ...(m[10] ? { local: m[10].split(/[-_.]/).map((x) => (/^\d+$/.test(x) ? Number(x) : x)) } : {}) };
}

const num = (a: number, b: number): number => (a < b ? -1 : a > b ? 1 : 0);

/** -1, 0 or 1; undefined when either version is not a PEP 440 version. */
export function comparePep440(x: string, y: string): number | undefined {
  const a = parsePep440(x), b = parsePep440(y);
  if (!a || !b) return undefined;
  let c = num(a.epoch, b.epoch);
  if (c) return c;
  for (let i = 0; i < Math.max(a.release.length, b.release.length); i++) { c = num(a.release[i] ?? 0, b.release[i] ?? 0); if (c) return c; }
  // pre: a dev release with no pre and no post sorts below every pre-release; no pre sorts above all pre-releases.
  const preKey = (p: Pep): [number, number] => (!p.pre && p.post === undefined && p.dev !== undefined ? [-1, 0] : p.pre ?? [3, 0]);
  const [pa, pb] = [preKey(a), preKey(b)];
  c = num(pa[0], pb[0]) || num(pa[1], pb[1]);
  if (c) return c;
  c = num(a.post ?? -1, b.post ?? -1);
  if (c) return c;
  c = num(a.dev ?? Infinity, b.dev ?? Infinity);
  if (c) return c;
  if (!a.local && !b.local) return 0;
  if (!a.local) return -1;
  if (!b.local) return 1;
  for (let i = 0; i < Math.max(a.local.length, b.local.length); i++) {
    const [s, t] = [a.local[i], b.local[i]];
    if (s === undefined) return -1;
    if (t === undefined) return 1;
    if (typeof s === typeof t) { c = typeof s === "number" ? num(s, t as number) : s < (t as string) ? -1 : s > (t as string) ? 1 : 0; if (c) return c; }
    else return typeof s === "number" ? 1 : -1; // a number segment is above a text one
  }
  return 0;
}
