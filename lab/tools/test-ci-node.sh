#!/bin/bash
# The lane 1 runtime check (Issue #410). The node on PATH is the one that is checked. No other node is chosen.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
CI="$(dirname "$(dirname "$HERE")")/ci.sh"
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }
T="$(mktemp -d)"
trap '/bin/rm -rf "$T"' EXIT

# No node on PATH. The checks must not start.
if PATH="$T:/usr/bin:/bin" bash "$CI" node-check >"$T/out" 2>"$T/err"; then fail "a missing node was accepted"; fi
grep -q "no node is on PATH" "$T/err" || fail "a missing node was not named: $(cat "$T/err")"
if grep -q "1/7" "$T/out"; then fail "the checks started before Node was accepted"; fi
ok "no node on PATH stops before the checks"

# A node that fails the console's own check is refused, and that sentence is the stop.
cat > "$T/node" <<'EOF'
#!/bin/sh
case "$*" in
  *requireRuntime*)
    echo "The console server cannot start. Node 24 or newer is needed; this is Node 22.0.0." >&2
    exit 1
    ;;
esac
echo "node was called for something other than the runtime check: $*" >&2
exit 2
EOF
chmod +x "$T/node"
if PATH="$T:/usr/bin:/bin" bash "$CI" node-check >"$T/out" 2>"$T/err"; then fail "Node 22 was accepted"; fi
grep -q "this is Node 22.0.0" "$T/err" || fail "Node 22 was not named: $(cat "$T/err")"
if grep -q "1/7" "$T/out"; then fail "the checks started after Node was refused"; fi
ok "a node that fails the console check stops before the checks"

# The node the caller put on PATH is the one that proceeds.
bash "$CI" node-check
ok "the node on PATH is accepted"
