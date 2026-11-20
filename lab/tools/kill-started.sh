#!/bin/bash
# kill-started.sh <hand-trial.log>: lab/hand-trial.sh leaves its console up on a missed readiness deadline and prints "Stop it with: kill <pids>".
# Those are its own children (node, npx/vite). This kills exactly those pids, and only while a pid still is one of them (a node, npx or vite process,
# or a hand-trial.sh), so a reused pid is never touched. Nothing printed in the log: nothing is killed. Codex on PR 529.
log="${1:-}"
[ -r "$log" ] || exit 0
pids="$(sed -n 's/.*Stop it with: kill //p' "$log" | tail -1)"
for pid in $pids; do
  case "$pid" in ""|*[!0-9]*) continue ;; esac
  ps -p "$pid" -o command= 2>/dev/null | grep -qE 'node|npx|vite|hand-trial\.sh' || continue
  kill "$pid" 2>/dev/null || true
done
exit 0
