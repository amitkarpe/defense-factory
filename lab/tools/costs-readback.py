#!/usr/bin/env python3
"""Goal 10: read the lab account back from AWS, without the bridge.

    costs-readback.py before <file>    writes what belongs to other work, to compare later
    costs-readback.py after <file>     checks that this project's planted leftovers are gone, and that other work is as it was

Uses AWS_PROFILE and AWS_REGION from the caller (lab/e2e.sh). Prints names and counts only.
"""
import json, os, subprocess, sys

# The lab of this run (Goal 19): lab/e2e.sh exports both. Default: the lab worker1.
LAB = os.environ.get("DF_LAB_NAME", "worker1")
TEST = ["Name=tag:project,Values=defense-factory", f"Name=tag:Lab,Values={LAB}", "Name=tag:purpose,Values=tidy-up-test"]


def aws(*args):
    out = subprocess.run(["aws", *args, "--output", "json"], check=True, capture_output=True, text=True).stdout
    return json.loads(out) if out.strip() else None


def ours(tags):
    return any(t["Key"] == "project" and t["Value"] == "defense-factory" for t in tags or [])


def others():
    """What other work owns: its disks, its snapshots, its servers by state, its addresses."""
    disks = [v for v in aws("ec2", "describe-volumes", "--query", "Volumes[].{size:Size,tags:Tags}") if not ours(v["tags"])]
    snaps = [s for s in aws("ec2", "describe-snapshots", "--owner-ids", "self", "--query", "Snapshots[].{size:VolumeSize,tags:Tags}") if not ours(s["tags"])]
    servers = [i for i in aws("ec2", "describe-instances", "--filters", "Name=instance-state-name,Values=running,stopped", "--query", "Reservations[].Instances[].{state:State.Name,tags:Tags}") if not ours(i["tags"])]
    return {"disks": len(disks), "disk GiB": sum(v["size"] for v in disks), "snapshots": len(snaps), "snapshot GiB": sum(s["size"] for s in snaps),
            "servers running": sum(1 for i in servers if i["state"] == "running"), "servers stopped": sum(1 for i in servers if i["state"] == "stopped"),
            "addresses": aws("ec2", "describe-addresses", "--query", "length(Addresses)")}


def planted():
    return (aws("ec2", "describe-volumes", "--filters", *TEST, "--query", "length(Volumes)"), aws("ec2", "describe-snapshots", "--owner-ids", "self", "--filters", *TEST, "--query", "length(Snapshots)"))


def main():
    mode, path = sys.argv[1], sys.argv[2]
    if mode == "before":
        json.dump(others(), open(path, "w"))
        d, s = planted()
        print(f"    other work, before: {json.load(open(path))}")
        print(f"    planted leftovers of this project: {d} disk, {s} snapshot")
        return
    d, s = planted()
    print(f"    planted leftovers of this project now: {d} disks, {s} snapshots")
    was, now = json.load(open(path)), others()
    print(f"    other work, after: {now}. The same as before: {'yes' if was == now else 'NO'}")
    if d or s or was != now:
        print("    STOP: a leftover is still there, or something of other work changed.")
        sys.exit(1)


if __name__ == "__main__":
    main()
