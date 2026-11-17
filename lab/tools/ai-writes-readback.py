#!/usr/bin/env python3
"""Goal B2 (#449): "the AI path writes nothing", read back from AWS's own record (CloudTrail), without the bridge.

    ai-writes-readback.py <window start, ISO> <window end, ISO> <roles file> <run start, ISO>

Step 4p saved the window in which the AI read three sample notices. Here, at step 6t, CloudTrail's management-event history is asked for
every call that is not read-only (ReadOnly=false) in that window, and the calls of the AI reader's two roles (named, one per line, in the
roles file that reader-role-denies.sh wrote) and of the bridge role are counted. The rule: 0.
The positive control: the same question over the whole run (from the run start to now) must find a write by the bridge role: the fix that
step 6t already finds. A question that cannot see the bridge's writes proves nothing.
CloudTrail logs management events only. Writes to S3 objects and DynamoDB items are data events (not logged by default): the policy check
of reader-role-denies.sh covers them. A missing window or roles file ends with exit 3 (the step was not run), never as a pass.
Uses AWS_PROFILE and AWS_REGION from the caller (lab/e2e.sh). DF_AWS_COMMAND and DF_TRAIL_WAIT as in trail-readback.py. Names and counts only.
"""
import json, os, subprocess, sys, time

BRIDGE = "defense-factory-bridge"
TRIES = 3


def lookup(start, end):
    """Every management write (ReadOnly=false) between two times. A throttled call is tried again; anything else ends the run with AWS's words."""
    wait = float(os.environ.get("DF_TRAIL_WAIT", "5"))
    cmd = [os.environ.get("DF_AWS_COMMAND") or "aws", "cloudtrail", "lookup-events", "--lookup-attributes", "AttributeKey=ReadOnly,AttributeValue=false",
           "--start-time", start, "--end-time", end, "--max-items", "5000", "--output", "json"]
    for attempt in range(1, TRIES + 1):
        done = subprocess.run(cmd, capture_output=True, text=True)
        if done.returncode == 0:
            return [json.loads(e["CloudTrailEvent"]) for e in json.loads(done.stdout).get("Events", [])]
        said = (done.stderr or "").strip()
        if attempt < TRIES and ("Throttl" in said or "Rate exceeded" in said):
            print(f"    CloudTrail refused the lookup (try {attempt} of {TRIES}); waiting {wait:g} s", flush=True)
            time.sleep(wait)
            wait *= 3
            continue
        print(f"    CloudTrail lookup failed (try {attempt} of {TRIES}): {said}", file=sys.stderr)
        sys.exit(2)


def by(events, roles):
    """The events made by a session of one of these roles (an assumed-role arn ends .../assumed-role/<role>/<session>)."""
    return [e for e in events if any(f":assumed-role/{r}/" in e.get("userIdentity", {}).get("arn", "") for r in roles)]


def main():
    try:
        start, end, roles_file, run_start = sys.argv[1:5]
        readers = [r.strip() for r in open(roles_file).read().split() if r.strip()]
    except (ValueError, OSError):
        print("    not run: the window of step 4p or the reader's role names are missing", file=sys.stderr)
        return 3
    if not readers:
        print("    not run: no reader role name was saved", file=sys.stderr)
        return 3
    window = by(lookup(start, end), readers + [BRIDGE])
    if window:
        names = sorted({e.get("eventName", "?") for e in window})
        print(f"    AWS CloudTrail, {start} to {end}: {len(window)} calls that change something by the reader's roles or the bridge role: {', '.join(names)}", file=sys.stderr)
        return 1
    control = by(lookup(run_start, time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())), [BRIDGE])
    if not control:
        print("    AWS CloudTrail: no write by the bridge role in the whole run, so the question cannot see the bridge's writes: no proof either way", file=sys.stderr)
        return 1
    print(f"    AWS CloudTrail, while the AI read the notices ({start} to {end}): 0 calls that change something by the reader's "
          f"{len(readers)} roles or the bridge role. The same question over the whole run sees {len(control)} by the bridge role (the fixes): it can see them")
    return 0


if __name__ == "__main__":
    sys.exit(main())
