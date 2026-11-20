export interface Resource {
  id: string;
  mode: 'MOCK';
  account: string;
  type: string;
  name: string;
  finding: string;
  revision: number;
}
export interface Mapping {
  account: number;
  type: number;
  name: number;
}
export interface Comparison {
  mode: 'MOCK';
  known: number;
  new: number;
  gone: number;
  duplicates: number;
  proposals: Resource[];
  scope: string;
}

/** Goal D (Issue #172): SAMPLE (invented targets, no AWS) or LIVE (the servers and log of each bridge, read-only). */
export interface TargetRun {
  badge: 'SAMPLE' | 'LIVE';
  notice: string;
  rule: string;
  targets: {
    target: string;
    region: string;
    state: 'checked' | 'not-checked';
    reason: string;
    counts: { fail: number; pass: number } | null;
    findings: { key: string; resource: string; status: 'FAIL' | 'PASS' }[];
    audit: string[];
  }[];
}
