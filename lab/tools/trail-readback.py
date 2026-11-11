#!/usr/bin/env python3
"""Goal 15: read AWS's own record back, without the bridge.

    trail-readback.py <session name> <start time, ISO> <event name> [<document name>]

Counts the calls of one kind that CloudTrail event history holds for one session of the role defense-factory-bridge.
It asks by the name of the call, not by the session: a session of a long test has more read-only calls
than one answer of event history holds.
Uses AWS_PROFILE and AWS_REGION from the caller (lab/e2e.sh). Prints names and counts only.
"""
import json, subprocess, sys

ROLE = "defense-factory-bridge"


def main():
    session, start, name = sys.argv[1:4]
    document = sys.argv[4] if len(sys.argv) > 4 else ""
    out = subprocess.run(["aws", "cloudtrail", "lookup-events", "--lookup-attributes", f"AttributeKey=EventName,AttributeValue={name}",
                          "--start-time", start, "--max-items", "5000", "--output", "json"], check=True, capture_output=True, text=True).stdout
    events = [json.loads(e["CloudTrailEvent"]) for e in json.loads(out).get("Events", [])]
    mine = [e for e in events if e.get("userIdentity", {}).get("arn", "").endswith(f":assumed-role/{ROLE}/{session}")]
    hits = [e for e in mine if not document or (e.get("requestParameters") or {}).get("documentName") == document]
    print(f"    AWS CloudTrail, session {session} of the role {ROLE}: {len(mine)} {name} calls"
          f"{'; with ' + document + ': ' + str(len(hits)) if document else ''}")
    return len(hits)


if __name__ == "__main__":
    sys.exit(0 if main() >= 1 else 1)
