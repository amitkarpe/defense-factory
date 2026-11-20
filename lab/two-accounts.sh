#!/bin/bash
# Defense Factory: Goal D, milestone 4 (#172). The same notice (the Trivy scan fix of Goal C) is matched and fixed in TWO accounts, and one page reads both.
#
#   lab/two-accounts.sh --pkg curl-minimal           Prints the plan and starts nothing (exit 0).
#   lab/two-accounts.sh --pkg curl-minimal --run     The real run: account `lab` (row main, profile lab), then account `amit` (row amit, profile amit). Serial, never overlapping.
#     --out DIR   Where the evidence goes: a new folder (default ~/.AGENTS-temp/defense-factory/d-m4/<time SGT>/).
#
# Steps: 1 lab/scan-fix.sh --lab main --keep -> 2 the same for --lab amit (profile amit, its own account file; refused when it is the lab account) ->
# 3 the main lab's console with DF_TARGETS="lab=main,amit=amit" (one page, LIVE): console/web/e2e/lab/two-accounts.spec.ts reads both cards, light and dark,
# then three negative cases (unknown target, a change for amit, the amit console stopped) -> 4 the window of the run and the read-only CloudTrail commands
# (printed, not run: CloudTrail is about 15 minutes late) -> 5 teardown in both accounts, ALWAYS (also when a step fails): lab/scan-fix.sh --teardown per lab.
# In amit that is `lab.sh down` only (no janitor, no bridge-role up or down); the readback: this run's stack NONE, 0 instances, 0 volumes, and the 2 old snapshots
# of ~/.AGENTS-temp/defense-factory/d-m34/BASELINE-amit.md (by id) still there and no other. Each change is approved in that account's own console: the console of
# the main lab refuses a change for amit (409). Evidence: STEPS.txt, lab/ and amit/ (scan-fix evidence), REAL-D-accounts-*.png, negative-cases.txt, window.txt, cloudtrail-commands.txt.
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
die() { echo "STOP: $*" >&2; exit 2; }
sgt() { TZ=Asia/Singapore date +%H:%M:%S; }
say() { echo "$(sgt) SGT $*"; }

PKG=""; RUN=""; OUT=""
while [ $# -gt 0 ]; do
  case "$1" in
    --pkg) [ $# -ge 2 ] || die "--pkg needs a package name."; PKG="$2"; shift 2 ;;
    --run) RUN=1; shift ;;
    --out) [ $# -ge 2 ] || die "--out needs a folder."; OUT="$2"; shift 2 ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) die "unknown option $1. Use --pkg <package> [--run] [--out DIR]." ;;
  esac
done
[ -n "$PKG" ] || die "name the package whose group is fixed in both accounts: --pkg curl-minimal."
case "$PKG" in *[!A-Za-z0-9._+-]*) die "$PKG is not a package name." ;; esac

AMIT_FILE="${DF_AMIT_ACCOUNT_FILE:-$HOME/.config/defense-factory/amit-account}" # the file of lab/README.md; the earlier name lab-account-amit still works
[ -f "$AMIT_FILE" ] || { [ -f "$HOME/.config/defense-factory/lab-account-amit" ] && AMIT_FILE="$HOME/.config/defense-factory/lab-account-amit"; }
BASELINE="${DF_AMIT_BASELINE:-$HOME/.AGENTS-temp/defense-factory/d-m34/BASELINE-amit.md}"
REGION="ap-southeast-1"

if [ -z "$RUN" ]; then
  cat <<PLAN
Plan (nothing was started). Package: $PKG. Serial, one account at a time:
  1  lab   : lab/scan-fix.sh --lab main --pkg $PKG --run --keep   (profile lab, default account file)
  2  amit  : lab/scan-fix.sh --lab amit --pkg $PKG --run --keep   (profile amit, account file $AMIT_FILE; refused when it is the lab account)
  3  page  : the main lab's console with DF_TARGETS="lab=main,amit=amit"; browser test: both cards checked and fixed, light and dark,
            then three negative cases (target nope -> 400; a change for amit -> refused, its own console; amit console stopped -> Not checked)
  4  trail : the window of the run, and the read-only CloudTrail commands per profile (printed, not run)
  5  down  : lab/scan-fix.sh --teardown in both accounts (always); amit: lab.sh down only, readback = its 2 old snapshots, by id (from $BASELINE)
Add --run to do it.
PLAN
  exit 0
fi

[ -r "$AMIT_FILE" ] || die "no account file for amit ($AMIT_FILE). Nothing was run."
[ -r "$BASELINE" ] || die "no baseline of amit ($BASELINE). Nothing was run."
SNAPS="$(grep -o 'snap-[0-9a-f]\{8,\}' "$BASELINE" | sort -u | tr '\n' ' ')"
[ "$(wc -w <<< "$SNAPS" | tr -d ' ')" = 2 ] || die "$BASELINE must name exactly 2 snapshot ids. Nothing was run."
# The two accounts must differ. Numbers are compared, never printed.
caller() { AWS_PROFILE="$1" AWS_REGION="$REGION" AWS_PAGER="" aws sts get-caller-identity --query Account --output text 2>/dev/null; }
LAB_ACCT="$(caller lab)" && [ -n "$LAB_ACCT" ] || die "could not read the identity of profile lab. Nothing was run."
AMIT_ACCT="$(caller amit)" && [ -n "$AMIT_ACCT" ] || die "could not read the identity of profile amit. Nothing was run."
[ "$LAB_ACCT" != "$AMIT_ACCT" ] || die "profile amit is the lab account: two accounts are needed. Nothing was run."
[ "$AMIT_ACCT" = "$(tr -d '[:space:]' < "$AMIT_FILE")" ] || die "profile amit is not the account on file ($AMIT_FILE). Nothing was run."
unset LAB_ACCT AMIT_ACCT

EV="${OUT:-$HOME/.AGENTS-temp/defense-factory/d-m4/$(TZ=Asia/Singapore date +%Y%m%d-%H%M%S)}"
mkdir -p "$(dirname "$EV")" && mkdir "$EV" 2>/dev/null || die "$EV already exists or cannot be made. Use a new folder."
mkdir "$EV/page"
amit_env() { DF_LAB_PROFILE=amit DF_LAB_ACCOUNT_FILE="$AMIT_FILE" DF_LAB_VPC_NAME=amit-lab DF_LAB_SUBNET_NAME=public DF_LAB_INSTANCE_PROFILE=AmazonSSMRoleForInstancesQuickSetup "$@"; }
# Step 0, before anything is made: the read-only preflight of both accounts, all gaps at once (lab/preflight.sh). Each account must have no stack of its own yet.
export DF_PREFLIGHT_NEW_STACK=1
pf_lab=0; pf_amit=0
DF_LAB_NAME=main "$HERE/preflight.sh" > "$EV/preflight-lab.txt" 2>&1 || pf_lab=1
amit_env env DF_LAB_NAME=amit "$HERE/preflight.sh" > "$EV/preflight-amit.txt" 2>&1 || pf_amit=1
if [ "$pf_lab$pf_amit" != "00" ]; then
  cat "$EV/preflight-lab.txt" "$EV/preflight-amit.txt" | sed 's/^/    /'
  die "the preflight found a gap (the list above; $EV/preflight-*.txt). Nothing was made."
fi
say "0 preflight: no gap in either account (preflight-lab.txt, preflight-amit.txt)"
STEPS_FILE="$EV/STEPS.txt"
: > "$EV/negative-cases.txt"
BAD=0
step() { # step <label> <command...>: one line in STEPS.txt, OK or FAIL
  local label="$1"; shift
  say "$label"
  if "$@"; then echo "$(sgt) SGT OK   $label" >> "$STEPS_FILE"; else echo "$(sgt) SGT FAIL $label" >> "$STEPS_FILE"; BAD=1; return 1; fi
}
kept() { sed -n "s/^$2=//p" "$EV/$1/kept.txt" 2>/dev/null; }
# Stops a console that a scan-fix run kept up, only when its pid still is a hand-trial.sh.
stop_console() { # stop_console <pid>
  case "$1" in ""|*[!0-9]*) return 0 ;; esac
  ps -p "$1" -o command= 2>/dev/null | grep -q 'hand-trial.sh' || return 0
  kill "$1" 2>/dev/null || true
  for _ in $(seq 1 30); do kill -0 "$1" 2>/dev/null || return 0; sleep 1; done
  return 1
}
to() { local f="$1"; shift; "$@" > "$f" 2>&1; } # to <file> <command...>: the command's output goes to a log
# amit has no default network and no base stack: its own VPC "amit-lab", subnet "public" and the existing SSM instance profile of its
# Quick Setup (names, not ids; the profile only has AmazonSSMManagedInstanceCore, like our own base) carry the lab servers. No IAM change in amit.
PAGE_HT=""

# What amit must look like afterwards: this run's stack NONE, no instance, no volume, exactly the 2 old snapshots (by id), nothing else.
amit_readback() {
  mkdir -p "$EV/amit"
  local v aws_amit=(env AWS_PROFILE=amit AWS_REGION="$REGION" AWS_PAGER="" aws) st n got
  # NONE only when CloudFormation says the stack does not exist; any other error (a permission, a network) fails the readback.
  st="$("${aws_amit[@]}" cloudformation describe-stacks --stack-name defense-factory-lab-amit --query 'Stacks[0].StackStatus' --output text 2>&1)" || {
    case "$st" in *"does not exist"*) st=NONE ;; *) echo "amit readback: the stack could not be read: $st" | tee -a "$EV/amit/readback.txt"; return 1 ;; esac; }
  n="$("${aws_amit[@]}" ec2 describe-instances --filters 'Name=instance-state-name,Values=pending,running,stopping,stopped,shutting-down' --query 'length(Reservations[].Instances[])' --output text)" || return 1
  v="$("${aws_amit[@]}" ec2 describe-volumes --query 'length(Volumes[])' --output text)" || return 1
  got="$("${aws_amit[@]}" ec2 describe-snapshots --owner-ids self --query 'Snapshots[].SnapshotId' --output text | tr '\t' '\n' | sort -u | tr '\n' ' ')" || return 1
  echo "amit readback: stack $st | $n instances | $v volumes | snapshots: $(wc -w <<< "$got" | tr -d ' ') (expected $(wc -w <<< "$SNAPS" | tr -d ' '))" | tee -a "$EV/amit/readback.txt"
  [ "$st" = NONE ] && [ "$n" = 0 ] && [ "$v" = 0 ] || return 1
  # By id: the same two, none gone, none new.
  [ "$(tr ' ' '\n' <<< "$got" | sed '/^$/d')" = "$(tr ' ' '\n' <<< "$SNAPS" | sed '/^$/d')" ] || { echo "amit readback: the snapshots are not exactly the 2 of the baseline" | tee -a "$EV/amit/readback.txt"; return 1; }
}

# Always runs: the page console, then both labs, then the amit readback. Only what this run made (kept.txt of each) is deleted.
teardown_all() {
  stop_console "$PAGE_HT" || echo "the page console did not stop: kill $PAGE_HT" >&2
  # A page_up that missed its deadline leaves its four children on the lab ports: stop the ones its log names (own pids only).
  "$HERE/tools/kill-started.sh" "$EV/page/hand-trial.log"
  if [ -f "$EV/lab/kept.txt" ]; then step "5a teardown lab (main)" to "$EV/lab-teardown.log" "$HERE/scan-fix.sh" --lab main --teardown --out "$EV/lab"; fi
  if [ -f "$EV/amit/kept.txt" ]; then step "5b teardown amit (lab.sh down only, no janitor)" to "$EV/amit-teardown.log" amit_env "$HERE/scan-fix.sh" --lab amit --teardown --out "$EV/amit"; fi
  step "5c amit readback (stack NONE, 0 instances, 0 volumes, the 2 old snapshots by id)" amit_readback
}
final() {
  rc=$?; trap - EXIT
  teardown_all
  if [ "$BAD" = 0 ] && [ "$rc" = 0 ]; then
    echo "one page reads both accounts; each change is approved in that account's own console" >> "$STEPS_FILE"; say "PASS. Evidence: $EV"; exit 0
  fi
  echo "NOT PROVEN: a step failed (see the FAIL lines above)" >> "$STEPS_FILE"; say "FAIL. Evidence: $EV"; exit 1
}
trap final EXIT
trap 'exit 130' INT TERM

START="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
step "1 lab account: scan, fix and re-scan in its own console (kept up)" to "$EV/lab.log" "$HERE/scan-fix.sh" --lab main --pkg "$PKG" --run --keep --out "$EV/lab"
[ "$BAD" != 0 ] || step "2 amit account: scan, fix and re-scan in its own console (kept up)" to "$EV/amit.log" amit_env "$HERE/scan-fix.sh" --lab amit --pkg "$PKG" --run --keep --out "$EV/amit"

# The one page: the main lab's console again, now with both targets. Its own console of the first step is stopped first (the same ports).
eval "$(DF_LAB_NAME=main node "$HERE/tools/lab-name.ts" shell)"; MAIN_PAGE="$PAGE_PORT"
page_up() {
  stop_console "$(kept lab hand_trial_pid)" || return 1
  DF_LAB_NAME=main DF_TARGETS="lab=main,amit=amit" DF_LEDGER_SEED="$(kept lab logs)/ledger.jsonl" "$HERE/hand-trial.sh" > "$EV/page/hand-trial.log" 2>&1 &
  PAGE_HT=$!
  for _ in $(seq 1 150); do
    grep -q 'ready: 2 servers online' "$EV/page/hand-trial.log" 2>/dev/null && return 0
    kill -0 "$PAGE_HT" 2>/dev/null || break
    sleep 10
  done
  return 1
}
browser() { # browser <phase>
  local people; people="$(sed -n 's/^  Logs and the people file: //p' "$EV/page/hand-trial.log" | head -1)/test-people.json"
  (cd "$ROOT/console/web" && DF_E2E_LAB=1 DF_TWOACC=1 DF_TWOACC_OUT="$EV" DF_TWOACC_PHASE="$1" DF_LAB_NAME=main \
    DF_CONSOLE_PORT="$MAIN_PAGE" DF_E2E_PEOPLE="$people" DF_E2E_OUT="$EV/page/playwright-$1" \
    npx playwright test -c playwright.lab.config.ts e2e/lab/two-accounts.spec.ts) > "$EV/page/browser-$1.log" 2>&1
}
amit_stop() { stop_console "$(kept amit hand_trial_pid)"; }
if [ "$BAD" = 0 ]; then
  step "3a the main lab's console with both targets (lab, amit)" page_up
  step "3b one page: both cards checked and fixed, light and dark; unknown target 400; a change for amit refused" browser read
  # Negative case (c): stop only the console that the amit run left up (its own pid), then read the page again.
  step "3c amit's console stopped: the amit card says Not checked, the lab card stays checked" amit_stop && step "3d the page after the stop" browser down
fi

# The window of the run, and the read-only CloudTrail commands (the manager runs them after CloudTrail's delay of about 15 minutes).
END="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
{ echo "start $START"; echo "end $END"; } > "$EV/window.txt"
for acct in "lab main" "amit amit"; do
  set -- $acct
  echo "aws cloudtrail lookup-events --profile $1 --region $REGION --lookup-attributes AttributeKey=EventName,AttributeValue=SendCommand --start-time $START --end-time $END --query \"Events[?contains(Username, 'test-agent') && contains(Username, '@$2')].{time:EventTime,who:Username,event:EventName}\" --output table"
done > "$EV/cloudtrail-commands.txt"
say "CloudTrail window $START .. $END (SGT $(TZ=Asia/Singapore date +%H:%M)). Read-only commands to run after about 15 minutes: $EV/cloudtrail-commands.txt"
step "4 window and CloudTrail commands written" test -s "$EV/cloudtrail-commands.txt"
exit 0
