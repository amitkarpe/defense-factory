// The feature modules that produce findings. Add a feature: add its folder, then one line here.
import compliance from './compliance/module.ts';
import patching from './patching/module.ts';
import cost from './cost/module.ts';
import monitoring from './monitoring/module.ts';
import type { Finding, mockData } from '../../docs/foundation/proto-kit/mockdata.ts';

export interface Feature {
  id: string; label: string;
  /** MOCK collector: this feature's findings from the sample estate. A LIVE collector (read-only AWS) sits beside it later. */
  collectMock: (data: ReturnType<typeof mockData>) => Finding[];
}
export const FEATURES: Feature[] = [compliance, patching, cost, monitoring];
