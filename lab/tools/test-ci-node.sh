#!/bin/bash
# The lane 1 runtime check (Issue #410). The node on PATH is the one that is checked. No other node is chosen.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
CI="$(dirname "$(dirname "$HERE")")/ci.sh"
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }
T="$(mktemp -d)"
trap '/bin/rm -rf "$T"' EXIT

# The check's whole PATH. bash, dirname and grep only: a distro node at /usr/bin/node is not on it.
tools="$T/tools"
mkdir -p "$tools"
for cmd in bash dirname grep; do
  ln -s "$(command -v "$cmd")" "$tools/$cmd"
done
if PATH="$tools" command -v node >/dev/null 2>&1; then fail "node is on the PATH that should have none"; fi

# A start-up file (BASH_ENV / ENV) that wipes PATH. The short-PATH checks must not source it.
# The last check keeps the caller's own start-up, which is how ./ci.sh itself is started.
caller_bash_env=${BASH_ENV-}
caller_env=${ENV-}
printf '%s\n' 'echo STARTUP-RAN >&2' 'PATH="$(awk '\''BEGIN{print "/usr/bin:/bin"}'\'')"' > "$T/startup.sh"
export BASH_ENV="$T/startup.sh" ENV="$T/startup.sh"

# node-check with this PATH, and no shell start-up file.
run_check() {
  env -u BASH_ENV -u ENV PATH="$1" bash "$CI" node-check >"$T/out" 2>"$T/err" && rc=0 || rc=$?
  if grep -q STARTUP-RAN "$T/out" "$T/err"; then fail "the check sourced the shell start-up file"; fi
  return "$rc"
}

# A node that exits 0 stands in for that distro node. On a PATH, it is accepted. Off the PATH, it is absent.
mkdir -p "$T/distro"
printf '%s\n' '#!/bin/sh' 'exit 0' > "$T/distro/node"
chmod +x "$T/distro/node"
if ! run_check "$tools:$T/distro"; then
  fail "a node on PATH was not accepted, so hiding it proves nothing: $(cat "$T/err")"
fi

# No node on PATH. The checks must not start.
if run_check "$tools"; then fail "a missing node was accepted"; fi
grep -q "no node is on PATH" "$T/err" || fail "a missing node was not named: $(cat "$T/err")"
if grep -q "1/7" "$T/out"; then fail "the checks started before Node was accepted"; fi
ok "no node on PATH stops before the checks"

# A node that fails the console's own check is refused, and that sentence is the stop.
# This directory is ahead of the tools, so the stand-in distro node is not the one that runs.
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
if run_check "$T:$tools"; then fail "Node 22 was accepted"; fi
grep -q "this is Node 22.0.0" "$T/err" || fail "Node 22 was not named: $(cat "$T/err")"
if grep -q "1/7" "$T/out"; then fail "the checks started after Node was refused"; fi
ok "a node that fails the console check stops before the checks"

# The node the caller put on PATH is the one that proceeds, with the caller's own start-up file.
if [ -n "$caller_bash_env" ]; then export BASH_ENV="$caller_bash_env"; else unset BASH_ENV; fi
if [ -n "$caller_env" ]; then export ENV="$caller_env"; else unset ENV; fi
bash "$CI" node-check
ok "the node on PATH is accepted"
