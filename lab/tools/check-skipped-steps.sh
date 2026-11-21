#!/bin/bash
# Goal 42 slice 5.2 (Issue #416). A console spec the default lab run never calls is still skipped.
# Allowed, each on purpose:
#   signin.spec.ts, signin-password.spec.ts — opt-in; they need one-time codes.
#   lab-source.spec.ts — opt-in; it needs a fresh Amazon feed or Inspector.
#   mailbox.spec.ts — not a step of this run; it needs an AgentMail key.
#   try-proof.spec.ts — not a step of this run; lab/try-proof.sh runs it (the hand trial of Goal B, with its own people).
#   scan-fix.spec.ts — not a step of this run; lab/scan-fix.sh runs it (Goal C M4, one real fix, with its own scan answer).
#   two-accounts.spec.ts — not a step of this run; lab/two-accounts.sh runs it (Goal D M4, two real accounts on one page).
#   goal-e.spec.ts — not a step of this run; it needs Amazon Inspector in the lab account and runs by hand (Goal E M5, #533, with lab/hand-trial.sh).
set -euo pipefail
log="${1:?}"
dir="${2:?}"
allow=" signin.spec.ts signin-password.spec.ts lab-source.spec.ts mailbox.spec.ts try-proof.spec.ts scan-fix.spec.ts two-accounts.spec.ts goal-e.spec.ts "
bad=0
for spec in "$dir"/*.spec.ts; do
  base="$(basename "$spec")"
  case "$allow" in *" $base "*) continue ;; esac
  grep -q "e2e/lab/$base" "$log" && continue
  echo "STOP: step ${base%.spec.ts} has a console spec (e2e/lab/$base) and is still on the skip list" >&2
  bad=1
done
[ "$bad" = 0 ]
