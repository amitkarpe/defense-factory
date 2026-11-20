#!/bin/bash
# emulator.sh host rules (Goal Linux, Issue #434): Linux is a skip until DF_EMULATOR_LINUX=1; with the flag `up` keeps the Mac rules.
# A fake uname, aws and docker are first on PATH: no Docker and no AWS are needed or called.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
EMU="$HERE/emulator.sh"
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }
T="$(mktemp -d)"
trap '/bin/rm -rf "$T"' EXIT
mkdir -p "$T/bin"
printf '#!/bin/sh\n[ "$1" = -s ] && echo "$FAKE_OS" || echo "$FAKE_OS"\n' > "$T/bin/uname"
printf '#!/bin/sh\necho "$*" >> "%s/aws-calls"\nexit 1\n' "$T" > "$T/bin/aws"
# docker: the image is "there"; `info` fails, so an `up` that passed the host and credential rules ends with "Docker is not running".
printf '#!/bin/sh\n[ "$1 $2" = "image inspect" ] && exit 0\nexit 1\n' > "$T/bin/docker"
chmod +x "$T/bin/uname" "$T/bin/aws" "$T/bin/docker"

# run <os> <args>: fresh state folder, no AWS settings, flag as given in FLAG.
run() {
  local os="$1"; shift
  env -u AWS_PROFILE -u AWS_ACCESS_KEY_ID -u AWS_SECRET_ACCESS_KEY -u AWS_SESSION_TOKEN -u AWS_SECURITY_TOKEN -u AWS_DEFAULT_PROFILE -u AWS_ROLE_ARN \
    -u AWS_WEB_IDENTITY_TOKEN_FILE -u AWS_CONTAINER_CREDENTIALS_RELATIVE_URI -u AWS_CONTAINER_CREDENTIALS_FULL_URI -u DF_EMULATOR_LINUX ${FLAG:+DF_EMULATOR_LINUX=$FLAG} ${EXTRA:+$EXTRA} \
    PATH="$T/bin:$PATH" FAKE_OS="$os" DF_EMULATOR_DIR="$T/state" bash "$EMU" "$@" >"$T/out" 2>&1 && rc=0 || rc=$?
}

FLAG="" EXTRA="" run Linux check
{ [ "$rc" = 3 ] && grep -q '^SKIP' "$T/out" && grep -q partial "$T/out"; } || fail "check on Linux without the flag must skip (rc=$rc): $(cat "$T/out")"
ok "check on Linux without the flag is a skip (partial)"

FLAG=0 EXTRA="" run Linux check
[ "$rc" = 3 ] || fail "check with DF_EMULATOR_LINUX=0 must skip (rc=$rc)"
ok "check with the flag set to 0 is a skip"

FLAG="" EXTRA="" run Linux up
{ [ "$rc" = 1 ] && grep -q '^STOP' "$T/out"; } || fail "up on Linux without the flag must stop (rc=$rc): $(cat "$T/out")"
ok "up on Linux without the flag stops"

FLAG=1 EXTRA="" run Linux check
{ [ "$rc" = 0 ] && grep -q '^emulator: Floci, docker image ' "$T/out"; } || fail "check on Linux with the flag must print the image line (rc=$rc): $(cat "$T/out")"
ok "check on Linux with the flag prints the image line, exit 0"

FLAG=1 EXTRA="" run Linux up
{ [ "$rc" = 1 ] && grep -q 'Docker is not running' "$T/out"; } || fail "up on Linux with the flag must pass the host rule (rc=$rc): $(cat "$T/out")"
ok "up on Linux with the flag passes the host rule"

FLAG=1 EXTRA="AWS_PROFILE=some-real-profile" run Linux up
{ [ "$rc" = 2 ] && grep -q 'real AWS settings' "$T/out"; } || fail "up with a real AWS_PROFILE must stop (rc=$rc): $(cat "$T/out")"
ok "up with a real AWS_PROFILE still stops, flag or not"

FLAG=1 EXTRA="AWS_ACCESS_KEY_ID=AKIAREAL" run Linux up
[ "$rc" = 2 ] || fail "up with a real key must stop (rc=$rc)"
ok "up with real AWS keys still stops"

FLAG=1 EXTRA="" run FreeBSD check
[ "$rc" = 3 ] || fail "check on another OS must skip (rc=$rc)"
FLAG=1 EXTRA="" run FreeBSD up
[ "$rc" = 1 ] || fail "up on another OS must stop (rc=$rc)"
ok "another OS skips and stops, flag or not"

FLAG="" EXTRA="" run Darwin check
[ "$rc" = 0 ] || fail "check on a Mac needs no flag (rc=$rc)"
ok "a Mac needs no flag"

# The port stays on 127.0.0.1 and `down` still removes this script's own containers, network and folder, on every host.
grep -q -- '-p "127.0.0.1:\$PORT:4566"' "$EMU" || fail "the port must be published to 127.0.0.1 only"
grep -q 'docker rm -f \$IDS' "$EMU" && grep -q 'rm -rf "\$DIR"' "$EMU" || fail "down must remove what up started"
ok "port on 127.0.0.1 only; down removes what up started"

[ ! -e "$T/aws-calls" ] || fail "an aws command ran: $(cat "$T/aws-calls")"
ok "no aws command ran"
