// Goal 32: where a finished read-only step or a proof tells the bridge that a promoted fix type may start by itself.
// The modules (patching, rules, images) call these after their work is done; server.ts sets them. Nothing here runs a command.

import type { FixType } from "../app/src/core/earned.ts";

export const hooks: {
  /** A weekly patch scan ended with no problem on every server. */
  scanned?: () => Promise<void>;
  /** A weekly patch install wrote its proof, and the job is done. */
  installed?: () => Promise<void>;
  /** A rule check (Prowler, read-only) ended with no problem. */
  checked?: () => Promise<void>;
  /** A run of a fix type wrote its proof: the bridge ends a promotion at once when it did not hold. */
  proved?: (type: FixType) => void;
} = {};
