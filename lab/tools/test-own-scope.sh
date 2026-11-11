#!/bin/bash
# Goal 19 (Issue #73): every AWS call of the lab scripts, the read-back tools and the bridge stays inside its own lab. Part of ./ci.sh.
# Worker1's parallel run found e2e.sh sending a command with --targets Key=tag:project: it reached every lab's servers.
# This scan fails when:
#   1. a --targets names anything but this lab's stack (tag:aws:cloudformation:stack-name), a server of it (tag:Name=$STACK-…),
#      or instance ids;
#   2. a line filters on the project tag alone: it must also name the Lab tag or the stack (the one exception is lab.sh's
#      own_filters, which drops the Lab tag only for the clean-up of the stack from before Goal 19).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
FILES=(lab/*.sh lab/tools/*.py bridge/*.ts)
bad=0

# 1. --targets
while IFS= read -r hit; do
  if ! grep -qE -- '--targets "?Key=(tag:aws:cloudformation:stack-name,Values=\$STACK"?|tag:Name,Values=\$STACK-|InstanceIds,)' <<< "$hit"; then
    echo "FAIL: a --targets that is not this lab's stack: $hit" >&2; bad=1
  fi
done < <(grep -nH -- '--targets' "${FILES[@]}" | grep -v '^lab/tools/test-' || true)

# 2. the project tag alone
while IFS= read -r hit; do
  grep -qE 'tag:Lab|Lab:|stack-name|ownStackFilter|own_filters\(\) \{' <<< "$hit" && continue
  echo "FAIL: a filter on the project tag with no Lab tag or stack: $hit" >&2; bad=1
done < <(grep -nHE "(Key|Name)=tag:project" "${FILES[@]}" | grep -v '^lab/tools/test-' || true)

[ "$bad" = 0 ] || exit 1

# The scan itself: it must catch the line that was found (a self-check, so a broken pattern cannot pass silently).
probe='aws ssm send-command --document-name AWS-RunShellScript --targets Key=tag:project,Values=defense-factory'
if grep -qE -- '--targets "?Key=(tag:aws:cloudformation:stack-name,Values=\$STACK"?|tag:Name,Values=\$STACK-|InstanceIds,)' <<< "$probe"; then
  echo "FAIL: the scan does not catch a project-wide --targets" >&2; exit 1
fi
echo "ok - every --targets and every project-tag filter in lab/, lab/tools/ and bridge/ is scoped to its own lab"
