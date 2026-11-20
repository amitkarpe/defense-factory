// Goal D (Issue #172), SAMPLE interim: one notice run over several targets (accounts), results kept apart.
// Pure functions, no AWS, no I/O. A target that is unknown or whose fixture fails is "not checked", never zero findings.

export interface Target { alias: string; region: string }
export interface TargetFinding { rule: string; resource: string; status: "FAIL" | "PASS" }
/** A fixture reads one target's findings, or throws when that target cannot be read. */
export type Fixture = () => TargetFinding[];
export interface ScopedFinding extends TargetFinding { key: string; target: string; region: string }
export interface TargetResult {
  target: string;
  region: string;
  state: "checked" | "not-checked";
  /** Why a target was not checked; empty when it was. */
  reason: string;
  findings: ScopedFinding[];
  /** Only for a checked target; a target that was not checked has no counts (they are not zero). */
  counts: { fail: number; pass: number } | null;
  /** The lines of this target only. */
  audit: string[];
}

/** The finding key, with the target alias in front: alias + region + resource + rule. */
export const scopedKey = (target: string, region: string, f: Pick<TargetFinding, "rule" | "resource">): string =>
  [target, region, f.resource, f.rule].join("|");

/** Run one notice (its rule) against the named targets. `known` holds the targets and fixtures by alias. */
export function runTargets(
  rule: string,
  names: readonly string[],
  known: ReadonlyMap<string, { target: Target; fixture: Fixture }>,
): TargetResult[] {
  const seen = new Set<string>();
  const out: TargetResult[] = [];
  for (const name of names) {
    if (seen.has(name)) continue; // a name twice is one target
    seen.add(name);
    const entry = known.get(name);
    if (!entry) {
      out.push({ target: name, region: "", state: "not-checked", reason: "Unknown target", findings: [], counts: null, audit: [`${name}: unknown target, not checked`] });
      continue;
    }
    const { target } = entry;
    try {
      const findings = entry.fixture().filter((f) => f.rule === rule).map((f): ScopedFinding => ({ ...f, key: scopedKey(target.alias, target.region, f), target: target.alias, region: target.region }));
      const counts = { fail: findings.filter((f) => f.status === "FAIL").length, pass: findings.filter((f) => f.status === "PASS").length };
      out.push({ target: target.alias, region: target.region, state: "checked", reason: "", findings, counts, audit: [`${target.alias}: read ${findings.length} resources for ${rule}`, `${target.alias}: ${counts.fail} fail, ${counts.pass} pass`] });
    } catch {
      out.push({ target: target.alias, region: target.region, state: "not-checked", reason: "The fixture could not be read", findings: [], counts: null, audit: [`${target.alias}: the fixture could not be read, not checked`] });
    }
  }
  return out;
}
