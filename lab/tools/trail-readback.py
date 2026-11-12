#!/usr/bin/env python3
"""Goal 15: read AWS's own record back, without the bridge.

    trail-readback.py <session name> <start time, ISO> <event name> [<document name>]

Counts the calls of one kind that CloudTrail event history holds for one session of the role defense-factory-bridge.
It asks by the name of the call, not by the session: a session of a long test has more read-only calls
than one answer of event history holds.
Uses AWS_PROFILE and AWS_REGION from the caller (lab/e2e.sh). Prints names and counts only.
CloudTrail lookups are limited per account: when two labs read at the same moment one is refused. A refusal that says "throttled" is
tried again after a short wait (3 tries, 5 and 15 seconds); any other failure stops at once with AWS's own words (Issue #165, FUTURE row 30).
DF_AWS_COMMAND is the command to run (default aws) and DF_TRAIL_WAIT the first wait in seconds (default 5): the tests use them.
"""
import json, os, subprocess, sys, time

ROLE = "defense-factory-bridge"
TRIES = 3


def lookup(name, start):
    """The raw answer of one lookup. A throttled call is tried again; anything else (or the last try) ends the run with the AWS message."""
    wait = float(os.environ.get("DF_TRAIL_WAIT", "5"))
    cmd = [os.environ.get("DF_AWS_COMMAND") or "aws", "cloudtrail", "lookup-events", "--lookup-attributes", f"AttributeKey=EventName,AttributeValue={name}",
           "--start-time", start, "--max-items", "5000", "--output", "json"]
    for attempt in range(1, TRIES + 1):
        done = subprocess.run(cmd, capture_output=True, text=True)
        if done.returncode == 0:
            return done.stdout
        said = (done.stderr or "").strip()
        if attempt < TRIES and ("Throttl" in said or "Rate exceeded" in said):
            print(f"    CloudTrail refused the lookup (try {attempt} of {TRIES}); waiting {wait:g} s", flush=True)
            time.sleep(wait)
            wait *= 3
            continue
        print(f"    CloudTrail lookup failed (try {attempt} of {TRIES}): {said}", file=sys.stderr)
        sys.exit(2)


def main():
    session, start, name = sys.argv[1:4]
    document = sys.argv[4] if len(sys.argv) > 4 else ""
    out = lookup(name, start)
    events = [json.loads(e["CloudTrailEvent"]) for e in json.loads(out).get("Events", [])]
    mine = [e for e in events if e.get("userIdentity", {}).get("arn", "").endswith(f":assumed-role/{ROLE}/{session}")]
    hits = [e for e in mine if not document or (e.get("requestParameters") or {}).get("documentName") == document]
    print(f"    AWS CloudTrail, session {session} of the role {ROLE}: {len(mine)} {name} calls"
          f"{'; with ' + document + ': ' + str(len(hits)) if document else ''}")
    return len(hits)


if __name__ == "__main__":
    sys.exit(0 if main() >= 1 else 1)
