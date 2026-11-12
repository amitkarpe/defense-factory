#!/bin/bash
# AWS Emulator, local (Goal 21, Issue #127). Starts a local fake AWS for the tests, and nothing else.
#
#   emulator.sh up      start one emulator on a free port; prints ONLY the AWS_* lines for this run (eval or source them)
#   emulator.sh env     print the same lines for the run that is up
#   emulator.sh down    stop it and remove its private home
#   emulator.sh status  one line: up (port) / down
#   emulator.sh check   exit 0 when the image (or a binary) exists, else print one SKIP line and exit 3 (ci.sh uses this)
#   emulator.sh build   build the Docker image df-aws-emulator once (about 30 s): the AWS package, its sha256 checked against the pinned one, no compile
#
# It never gets real credentials: it refuses to start while AWS_PROFILE or real keys are set (the one value allowed is the
# sentinel that ./ci.sh sets, "df-ci-no-aws", which names no profile), and it starts in a private HOME so the real ~/.aws is out of reach.
# No lab, no ports 4400/4401, no real AWS call. Telemetry is off ("--telemetry off" and EMULATOR_TELEMETRY=off).
# It runs in plain Docker (no OrbStack-only feature): the port is opened to 127.0.0.1 only, memory is 2 GB, and the container has no host credentials.
# An emulator result is never a source for "safe", "no action" or "not ours", and never lab or Prowler proof. It does not check IAM: no IAM tests.
#
#   DF_EMULATOR_IMAGE the Docker image (default: df-aws-emulator)
#   DF_EMULATOR_BIN   a native binary instead of Docker (only when the image is not there)
#   DF_EMULATOR_DIR   state folder (default: ~/.AGENTS-temp/defense-factory/emulator/<DF_LAB_NAME or main>)
set -euo pipefail

IMAGE="${DF_EMULATOR_IMAGE:-df-aws-emulator}"
TOOLS="$(cd "$(dirname "$0")" && pwd)"
LAB_NAME="${DF_LAB_NAME:-main}"
DIR="${DF_EMULATOR_DIR:-$HOME/.AGENTS-temp/defense-factory/emulator/$LAB_NAME}"
SENTINEL="df-ci-no-aws"
# The reviewed package (aarch64, LTS channel, emulator 1.0.322). `build` refuses any other file, so a newer package is never taken silently.
PINNED_RPM_SHA256_AARCH64="32ff11c5fe88527e6f647cb99c1011ff594f73d75dad7e7e576ea99bf09e1e55"
IDLE_SECONDS=3600   # a leaked emulator stops itself after an hour without a call

# "docker" when the image is there, "bin:<path>" for a native binary, else nothing.
mode() {
  if command -v docker >/dev/null 2>&1 && docker image inspect "$IMAGE" >/dev/null 2>&1; then echo docker; return 0; fi
  if [ -n "${DF_EMULATOR_BIN:-}" ] && [ -x "$DF_EMULATOR_BIN" ]; then echo "bin:$DF_EMULATOR_BIN"; return 0; fi
  return 1
}
SKIP_LINE="SKIP: no AWS Emulator image or binary (run: lab/tools/emulator.sh build; needs docker). The emulator tests did not run."

cmd="${1:-}"

# Is this run's emulator still running (container or process)?
alive() {
  if [ -f "$DIR/name" ]; then [ "$(docker inspect -f '{{.State.Running}}' "$(cat "$DIR/name")" 2>/dev/null)" = "true" ]
  elif [ -f "$DIR/pid" ]; then kill -0 "$(cat "$DIR/pid")" 2>/dev/null
  else return 1; fi
}

refuse_real_credentials() {
  local v bad=""
  for v in AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN AWS_SECURITY_TOKEN AWS_DEFAULT_PROFILE AWS_ROLE_ARN AWS_WEB_IDENTITY_TOKEN_FILE \
           AWS_CONTAINER_CREDENTIALS_RELATIVE_URI AWS_CONTAINER_CREDENTIALS_FULL_URI; do
    [ -z "${!v:-}" ] || bad="$bad $v"
  done
  if [ -n "${AWS_PROFILE:-}" ] && [ "$AWS_PROFILE" != "$SENTINEL" ]; then bad="$bad AWS_PROFILE"; fi
  if [ -n "$bad" ]; then
    echo "STOP: real AWS settings are set in this shell:$bad. The emulator never gets real credentials. Unset them (or use a new shell) and run again." >&2
    exit 2
  fi
}

env_lines() {
  [ -f "$DIR/port" ] || { echo "STOP: no emulator is up (run: emulator.sh up)." >&2; exit 1; }
  local port; port="$(cat "$DIR/port")"
  local cred="$DIR/home/.aws/emulator/$port/emulator_credentials"
  [ -f "$cred" ] || { echo "STOP: the emulator's keys are not there yet." >&2; exit 1; }
  # The key file is the emulator's own (not an AWS account). Only its two values are read.
  local id secret
  id="$(sed -n 's/^[Aa][Ww][Ss]_[Aa][Cc][Cc][Ee][Ss][Ss]_[Kk][Ee][Yy]_[Ii][Dd][ =:]*//p' "$cred" | head -1 | tr -d '"'"'"' \r')"
  secret="$(sed -n 's/^[Aa][Ww][Ss]_[Ss][Ee][Cc][Rr][Ee][Tt]_[Aa][Cc][Cc][Ee][Ss][Ss]_[Kk][Ee][Yy][ =:]*//p' "$cred" | head -1 | tr -d '"'"'"' \r')"
  echo "AWS_ENDPOINT_URL=https://127.0.0.1:$port"
  echo "AWS_CA_BUNDLE=$DIR/home/.aws/emulator/$port/ca.pem"
  echo "AWS_ACCESS_KEY_ID=$id"
  echo "AWS_SECRET_ACCESS_KEY=$secret"
  echo "AWS_REGION=us-east-1"
  echo "AWS_DEFAULT_REGION=us-east-1"
  echo "AWS_EC2_METADATA_DISABLED=true"
  echo "AWS_PAGER="
}

case "$cmd" in
  check)
    # The tests drive the emulator with the aws CLI, so that is needed too.
    if ! sh -c 'command -v aws' >/dev/null 2>&1; then echo "SKIP: no aws CLI on PATH. The emulator tests did not run."; exit 3; fi
    if m="$(mode)"; then echo "emulator: $m"; exit 0; fi
    echo "$SKIP_LINE"; exit 3 ;;
  build)
    command -v docker >/dev/null 2>&1 || { echo "STOP: docker is not on PATH." >&2; exit 1; }
    case "$(uname -m)" in arm64|aarch64) ARCH=aarch64 ;; *) ARCH=x86_64 ;; esac
    B="$HOME/.AGENTS-temp/defense-factory/emulator-image"
    rm -rf "$B"; mkdir -p "$B"
    # The AWS Linux package, the one the AWS docs' Dockerfile installs. It goes in its own empty folder, is hashed, and is only COPYed into the image.
    curl -fsSL -o "$B/aws-emulator.rpm" "https://downloads.aws.com/aws-emulator/packages/aws-emulator/LTS/latest/aws-emulator-$ARCH.rpm"
    SHA="$(shasum -a 256 "$B/aws-emulator.rpm" | cut -d' ' -f1)"
    echo "package sha256: $SHA  size: $(wc -c < "$B/aws-emulator.rpm")"
    PIN=""; [ "$ARCH" != aarch64 ] || PIN="$PINNED_RPM_SHA256_AARCH64"
    if [ "$SHA" != "$PIN" ] && [ "${DF_EMULATOR_ACCEPT_PACKAGE:-}" != "$SHA" ]; then
      echo "STOP: this package is not the reviewed one (pinned: ${PIN:-none for $ARCH}). To build it anyway after you reviewed it: DF_EMULATOR_ACCEPT_PACKAGE=$SHA emulator.sh build, then record the new hash in docs/discovery/aws-emulator.md and PINNED_RPM_SHA256_AARCH64." >&2
      exit 1
    fi
    cp "$TOOLS/emulator.Dockerfile" "$B/Dockerfile"
    ( cd "$B" && docker build -q -t "$IMAGE" . >/dev/null )
    docker run --rm --entrypoint aws-emulator "$IMAGE" --version ;;
  up)
    refuse_real_credentials
    MODE="$(mode)" || { echo "$SKIP_LINE" >&2; exit 3; }
    if [ -f "$DIR/port" ] && [ "$("$0" status)" != "down" ]; then echo "STOP: an emulator for lab $LAB_NAME is already up (port $(cat "$DIR/port")). Run: emulator.sh down" >&2; exit 1; fi
    # The state folder is deleted here and in `down`, so only a folder this script made (it holds the marker) or an empty or missing one is accepted.
    if [ -e "$DIR" ] && [ ! -f "$DIR/.df-emulator" ] && [ -n "$(ls -A "$DIR" 2>/dev/null)" ]; then
      echo "STOP: $DIR exists and is not an emulator folder of this script (no .df-emulator marker). Nothing was deleted. Pick another DF_EMULATOR_DIR." >&2; exit 1
    fi
    rm -rf "$DIR"; mkdir -p "$DIR/home"; : > "$DIR/.df-emulator"
    # A free port, never 4400/4401 and never the emulator's default 9297 (another emulator may hold it).
    PORT="$(node -e 'const s=require("net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')"
    case "$PORT" in 4400|4401|9297) echo "STOP: picked a reserved port ($PORT); run again." >&2; exit 1 ;; esac
    echo "$PORT" > "$DIR/port"
    case "$MODE" in
      docker)
        # The same port on both sides (the emulator writes its port into its files); published to 127.0.0.1 only. The folder is private to this run.
        NAME="df-emulator-$LAB_NAME-$PORT"
        mkdir -p "$DIR/home/.aws/emulator"
        docker run -d --rm --name "$NAME" --memory=2g --memory-swap=2g -p "127.0.0.1:$PORT:$PORT" \
          -e EMULATOR_TELEMETRY=off -v "$DIR/home/.aws/emulator:/home/emulator/.aws/emulator" \
          "$IMAGE" -p "$PORT" --idle-timeout "$IDLE_SECONDS" > "$DIR/container" 2> "$DIR/emulator.log" || { echo "STOP: docker could not start the emulator. See $DIR/emulator.log" >&2; exit 1; }
        echo "$NAME" > "$DIR/name" ;;
      bin:*)
        # A clean environment: only what the emulator needs, and a private HOME.
        nohup env -i HOME="$DIR/home" PATH="/usr/bin:/bin" EMULATOR_TELEMETRY=off \
          "${MODE#bin:}" --telemetry off --port "$PORT" --bind 127.0.0.1 --idle-timeout "$IDLE_SECONDS" > "$DIR/emulator.log" 2>&1 &
        echo $! > "$DIR/pid" ;;
    esac
    for _ in $(seq 1 60); do
      alive || { echo "STOP: the emulator stopped at start. See $DIR/emulator.log" >&2; "$0" down >/dev/null; exit 1; }
      curl -fsk --max-time 2 "https://127.0.0.1:$PORT/__admin/health" >/dev/null 2>&1 && break
      sleep 1
    done
    curl -fsk --max-time 2 "https://127.0.0.1:$PORT/__admin/health" >/dev/null 2>&1 || { echo "STOP: the emulator did not answer its health check. See $DIR/emulator.log" >&2; "$0" down; exit 1; }
    env_lines ;;
  env) env_lines ;;
  down)
    if [ -f "$DIR/name" ]; then
      docker stop -t 3 "$(cat "$DIR/name")" >/dev/null 2>&1 || true
    elif [ -f "$DIR/pid" ]; then
      pid="$(cat "$DIR/pid")"
      # Only a process that is the emulator binary is stopped.
      if kill -0 "$pid" 2>/dev/null && ps -p "$pid" -o command= | grep -q "aws-emulator"; then
        kill "$pid" 2>/dev/null || true
        for _ in $(seq 1 10); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
        kill -0 "$pid" 2>/dev/null && kill -9 "$pid" 2>/dev/null || true
      fi
    fi
    [ ! -d "$DIR" ] || [ -f "$DIR/.df-emulator" ] || { echo "STOP: $DIR is not an emulator folder of this script (no .df-emulator marker). Nothing was deleted." >&2; exit 1; }
    rm -rf "$DIR"
    echo "emulator down" ;;
  status)
    if [ -f "$DIR/port" ] && alive; then echo "up (port $(cat "$DIR/port"))"; else echo "down"; fi ;;
  *) echo "usage: emulator.sh up|env|down|status|check|build" >&2; exit 64 ;;
esac
