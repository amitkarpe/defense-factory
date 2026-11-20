#!/bin/bash
# Floci, a local fake AWS (Goal 22, Issue #138; it replaces the AWS Emulator of Goal 21). Starts it for the tests, and nothing else.
#
#   emulator.sh up      start one Floci on a free port; prints ONLY the AWS_* lines for this run (eval or source them)
#   emulator.sh env     print the same lines for the run that is up
#   emulator.sh down    stop it, remove every container it started and its private network, remove its state folder
#   emulator.sh status  one line: up (port) / down
#   emulator.sh check   exit 0 when the image and the aws CLI are there, else print one SKIP line and exit 3 (ci.sh uses this)
#   emulator.sh pull    pull the pinned Floci image once (about 370 MB)
#
# THIS MAC ONLY, unless DF_EMULATOR_LINUX=1 (Goal Linux, Issue #434; off by default, set it only on your own Linux box). Floci starts real Lambda and EC2 containers, so it needs the Docker socket (-v /var/run/docker.sock). A process with the socket
# controls Docker on the host. `up` therefore refuses on anything but macOS (or Linux with the flag), and this script must never be used on an office host.
# It never gets real credentials: it refuses to start while AWS_PROFILE or real keys are set (the one value allowed is the sentinel that ./ci.sh sets,
# "df-ci-no-aws", which names no profile). The keys it hands out are Floci's public fake ones (test/test, which Floci maps to account 000000000000).
# No lab, no ports 4400/4401, no real AWS call. Plain Docker (no OrbStack-only feature): the port is opened to 127.0.0.1 only, memory is 2 GB.
# IAM is checked (FLOCI_SERVICES_IAM_ENFORCEMENT_ENABLED=true). Floci has no telemetry setting.
# An emulator result is never a source for "safe", "no action" or "not ours", and never lab or Prowler proof. CIS, patching and scanning stay on real AWS.
#
#   DF_EMULATOR_DIR   state folder (default: ~/.AGENTS-temp/defense-factory/emulator/<DF_LAB_NAME or main>)
set -euo pipefail
# A shell start file (BASH_ENV, ENV) can put real AWS settings back into every bash: nothing started from here inherits it.
unset BASH_ENV ENV

# The reviewed image, Floci 2.4.0 (MIT), pinned by digest. A newer one needs a reviewed PR that changes this line and docs/discovery/aws-emulator.md.
IMAGE="floci/floci@sha256:5ee85db604c4aa74ac76e07ea5cc83086f37bb472bf3dbb97e34019e48efae9c"
LAB_NAME="${DF_LAB_NAME:-main}"
DIR="${DF_EMULATOR_DIR:-$HOME/.AGENTS-temp/defense-factory/emulator/$LAB_NAME}"
SENTINEL="df-ci-no-aws"
# The path inside the Docker engine (its VM), not a file on this Mac: Docker Desktop and OrbStack both keep the socket there.
SOCK=/var/run/docker.sock

# macOS always; Linux only when the owner set DF_EMULATOR_LINUX=1 (the Docker socket can control the host, so it is off by default).
host_ok() { [ "$(uname -s)" = Darwin ] || { [ "$(uname -s)" = Linux ] && [ "${DF_EMULATOR_LINUX:-}" = 1 ]; }; }
have_image() { command -v docker >/dev/null 2>&1 && docker image inspect "$IMAGE" >/dev/null 2>&1; }
SKIP_LINE="SKIP: no Floci image (run: lab/tools/emulator.sh pull; needs docker). The emulator tests did not run."

cmd="${1:-}"

# Is this run's Floci still running (container)?
alive() {
  [ -f "$DIR/name" ] && [ "$(docker inspect -f '{{.State.Running}}' "$(cat "$DIR/name")" 2>/dev/null)" = "true" ]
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
  echo "AWS_ENDPOINT_URL=http://127.0.0.1:$(cat "$DIR/port")"
  echo "AWS_ACCESS_KEY_ID=test"
  echo "AWS_SECRET_ACCESS_KEY=test"
  echo "AWS_REGION=us-east-1"
  echo "AWS_DEFAULT_REGION=us-east-1"
  echo "AWS_EC2_METADATA_DISABLED=true"
  echo "AWS_PAGER="
}

case "$cmd" in
  check)
    host_ok || { echo "SKIP: this host is $(uname -s); the emulator runs on the owner's Mac, or on Linux with DF_EMULATOR_LINUX=1. The emulator tests did not run (partial)."; exit 3; }
    # The tests drive Floci with the aws CLI, so that is needed too.
    if ! sh -c 'command -v aws' >/dev/null 2>&1; then echo "SKIP: no aws CLI on PATH. The emulator tests did not run."; exit 3; fi
    if have_image; then echo "emulator: Floci, docker image $IMAGE"; exit 0; fi
    echo "$SKIP_LINE"; exit 3 ;;
  pull)
    command -v docker >/dev/null 2>&1 || { echo "STOP: docker is not on PATH." >&2; exit 1; }
    docker pull "$IMAGE" >/dev/null && echo "pulled $IMAGE" ;;
  up)
    refuse_real_credentials
    host_ok || { echo "STOP: the emulator mounts the Docker socket and runs on the owner's Mac only (or Linux with DF_EMULATOR_LINUX=1), never on another host (this one is $(uname -s))." >&2; exit 1; }
    have_image || { echo "$SKIP_LINE" >&2; exit 3; }
    docker info >/dev/null 2>&1 || { echo "STOP: Docker is not running. Start it and run again." >&2; exit 1; }
    if [ -f "$DIR/port" ] && [ "$("$0" status)" != "down" ]; then echo "STOP: an emulator for lab $LAB_NAME is already up (port $(cat "$DIR/port")). Run: emulator.sh down" >&2; exit 1; fi
    # The state folder is deleted here and in `down`, so only a folder this script made (it holds the marker) or an empty or missing one is accepted.
    if [ -e "$DIR" ] && [ ! -f "$DIR/.df-emulator" ] && [ -n "$(ls -A "$DIR" 2>/dev/null)" ]; then
      echo "STOP: $DIR exists and is not an emulator folder of this script (no .df-emulator marker). Nothing was deleted. Pick another DF_EMULATOR_DIR." >&2; exit 1
    fi
    # A folder left by a crashed run still names its containers and network: clean those first.
    [ ! -f "$DIR/.df-emulator" ] || "$0" down >/dev/null
    mkdir -p "$DIR"; : > "$DIR/.df-emulator"
    # A free port, never 4400/4401 and never Floci's default 4566 (another emulator may hold it).
    PORT="$(node -e 'const s=require("net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')"
    case "$PORT" in 4400|4401|4566) echo "STOP: picked a reserved port ($PORT); run again." >&2; exit 1 ;; esac
    echo "$PORT" > "$DIR/port"
    NAME="df-emulator-$LAB_NAME-$PORT"
    # One private network per run: every container Floci starts (Lambda, EC2, the ECR registry) joins it, so `down` finds them all, and Floci can reach its registry.
    echo "$NAME" > "$DIR/name"
    docker network create "$NAME" >/dev/null || { echo "STOP: docker could not create the network $NAME." >&2; "$0" down >/dev/null; exit 1; }
    # Published to 127.0.0.1 only. FLOCI_BASE_URL makes the URLs Floci returns (queue URLs) name the port of this run.
    # ECR repository URIs are path style: Docker 29 treats a *.localhost registry name as HTTPS, which Floci does not serve.
    docker run -d --rm --name "$NAME" --network "$NAME" --memory=2g --memory-swap=2g -p "127.0.0.1:$PORT:4566" \
      -e "FLOCI_BASE_URL=http://localhost:$PORT" -e "FLOCI_SERVICES_DOCKER_NETWORK=$NAME" \
      -e FLOCI_SERVICES_IAM_ENFORCEMENT_ENABLED=true -e FLOCI_SERVICES_ECR_URI_STYLE=path -e FLOCI_SERVICES_ECR_KEEP_RUNNING_ON_SHUTDOWN=false \
      -v "$SOCK:/var/run/docker.sock" "$IMAGE" > "$DIR/container" 2> "$DIR/emulator.log" || { echo "STOP: docker could not start the emulator. See $DIR/emulator.log" >&2; "$0" down >/dev/null; exit 1; }
    for _ in $(seq 1 60); do
      alive || { echo "STOP: the emulator stopped at start. See $DIR/emulator.log" >&2; "$0" down >/dev/null; exit 1; }
      curl -fs --max-time 2 "http://127.0.0.1:$PORT/_floci/health" >/dev/null 2>&1 && break
      sleep 1
    done
    curl -fs --max-time 2 "http://127.0.0.1:$PORT/_floci/health" >/dev/null 2>&1 || { echo "STOP: the emulator did not answer its health check." >&2; "$0" down >/dev/null; exit 1; }
    env_lines ;;
  env) env_lines ;;
  down)
    [ ! -d "$DIR" ] || [ -f "$DIR/.df-emulator" ] || { echo "STOP: $DIR is not an emulator folder of this script (no .df-emulator marker). Nothing was deleted." >&2; exit 1; }
    if [ -f "$DIR/name" ]; then
      NAME="$(cat "$DIR/name")"
      docker stop -t 3 "$NAME" >/dev/null 2>&1 || true
      # Everything Floci started is on this run's network and only there.
      IDS="$(docker ps -aq --filter "network=$NAME" 2>/dev/null || true)"
      [ -z "$IDS" ] || docker rm -f $IDS >/dev/null 2>&1 || true
      docker network rm "$NAME" >/dev/null 2>&1 || true
      # Floci keeps EC2 disks in a Docker volume and the default VPC in a Docker network, both with fixed names (floci-aws-...).
      # They go with the last emulator of this script (none of another lab is up).
      if [ -z "$(docker ps -q --filter name=df-emulator- 2>/dev/null)" ]; then
        VOLS="$(docker volume ls -q --filter name=floci-aws- 2>/dev/null || true)"
        [ -z "$VOLS" ] || docker volume rm $VOLS >/dev/null 2>&1 || true
        NETS="$(docker network ls -q --filter name=floci-aws- 2>/dev/null || true)"
        [ -z "$NETS" ] || docker network rm $NETS >/dev/null 2>&1 || true
      fi
    fi
    rm -rf "$DIR"
    echo "emulator down" ;;
  status)
    if [ -f "$DIR/port" ] && alive; then echo "up (port $(cat "$DIR/port"))"; else echo "down"; fi ;;
  *) echo "usage: emulator.sh up|env|down|status|check|pull" >&2; exit 64 ;;
esac
