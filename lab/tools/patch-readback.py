#!/usr/bin/env python3
"""Goal 6: read the patch state back from AWS, without the bridge, and compare it with what the page showed.

    patch-readback.py <patching-page-after.json>

The file holds what the page showed after the install: {server name: {"missing": n, "pending": n}}.
Also reads the weekly scan that the stack owns, and runs it once to show that it works (a scan changes nothing).
Uses AWS_PROFILE and AWS_REGION from the caller (lab/e2e.sh). Prints names only.
"""
import json, os, subprocess, sys, time

# The lab of this run (Goal 19): lab/e2e.sh exports both. Default: the lab worker1.
LAB = os.environ.get("DF_LAB_NAME", "worker1")
STACK = os.environ.get("DF_LAB_STACK", f"defense-factory-lab-{LAB}")
SCHEDULE = f"{STACK}-weekly-patch-scan"


def aws(*args):
    out = subprocess.run(["aws", *args, "--output", "json"], check=True, capture_output=True, text=True).stdout
    return json.loads(out) if out.strip() else None


def main():
    page = json.load(open(sys.argv[1]))
    rows = aws("ec2", "describe-instances", "--filters", f"Name=tag:aws:cloudformation:stack-name,Values={STACK}",
               "Name=instance-state-name,Values=running", "--query", "Reservations[].Instances[].[InstanceId,Tags[?Key==`Name`]|[0].Value]")
    name_of = dict(rows)
    states = aws("ssm", "describe-instance-patch-states", "--instance-ids", *name_of, "--query", "InstancePatchStates")
    ok = len(states) == len(page) > 0
    for s in sorted(states, key=lambda s: name_of[s["InstanceId"]]):
        name = name_of[s["InstanceId"]]
        seen = page.get(name, {})
        same = seen.get("missing") == s.get("MissingCount") and seen.get("pending") == s.get("InstalledPendingRebootCount", 0)
        ok = ok and same and s.get("Operation") == "Install" and s.get("MissingCount") == 0 and s.get("FailedCount", 0) == 0
        print(f"    {name}: last operation {s.get('Operation')}; missing {s.get('MissingCount')}; restart pending {s.get('InstalledPendingRebootCount', 0)}; "
              f"failed {s.get('FailedCount', 0)}. The page showed the same numbers: {'yes' if same else 'NO'}")
    if not ok:
        print("    STOP: AWS and the page do not agree, or patches are still missing.")
        sys.exit(1)

    # The weekly scan: owned by the stack, scan only, for these two servers and nothing else.
    a = aws("ssm", "list-associations", "--association-filter-list", f"key=AssociationName,value={SCHEDULE}", "--query", "Associations[0]")
    if not a:
        print("    STOP: the weekly scan is not there.")
        sys.exit(1)
    d = aws("ssm", "describe-association", "--association-id", a["AssociationId"], "--query", "AssociationDescription")
    targets = sorted(name_of.get(v, "NOT-OURS") for t in d["Targets"] for v in t["Values"])
    scan_only = d.get("Parameters", {}).get("Operation") == ["Scan"]
    print(f"    weekly scan: document {d['Name']}; {d.get('ScheduleExpression')}; operation {d.get('Parameters', {}).get('Operation')}; servers {', '.join(targets)}")
    if d["Name"] != "AWS-RunPatchBaseline" or not scan_only or targets != sorted(name_of.values()):
        print("    STOP: the weekly scan is not scan-only for exactly this project's servers.")
        sys.exit(1)
    # Run it once now, the way the schedule will. It only scans.
    aws("ssm", "start-associations-once", "--association-ids", a["AssociationId"])
    status = ""
    for _ in range(40):
        time.sleep(6)
        runs = aws("ssm", "describe-association-executions", "--association-id", a["AssociationId"], "--query", "AssociationExecutions[0].[Status,DetailedStatus]")
        status = (runs or [""])[0] or ""
        if status in ("Success", "Failed"):
            break
    print(f"    weekly scan, run once now: {status or 'no answer in time'}")
    if status != "Success":
        sys.exit(1)


if __name__ == "__main__":
    main()
