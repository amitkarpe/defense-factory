#!/usr/bin/env python3
"""Goal B5 (#450): after `lab.sh down`, read the lab's servers and disks back from AWS, without the bridge, counted by state.

    teardown-readback.py

Uses AWS_PROFILE and AWS_REGION from the caller (lab/e2e.sh) and the lab of this run (DF_LAB_NAME, DF_LAB_STACK).
Prints the lab name and counts only: no instance id, no volume id, no account number.

A terminated server is a record that AWS keeps for a while: it is listed apart and does not count as left. A server that is
shutting down, and a disk that is "deleting", are going away: the step waits a bounded time (DF_TEARDOWN_WAIT seconds, default
300) and reads again. It fails when a server is not terminated, or a disk is left, after that time.
"""
import json, os, subprocess, sys, time

LAB = os.environ.get("DF_LAB_NAME", "worker1")
STACK = os.environ.get("DF_LAB_STACK", f"defense-factory-lab-{LAB}")
WAIT = int(os.environ.get("DF_TEARDOWN_WAIT", "300"))
# Servers: the ones that the stack made (the stack is gone, the tag stays on the record). Disks: the lab's own tag.
SERVERS = ["Name=tag:aws:cloudformation:stack-name,Values=" + STACK]
DISKS = ["Name=tag:project,Values=defense-factory", f"Name=tag:Lab,Values={LAB}"]
SERVER_STATES = ["running", "stopped", "shutting-down", "terminated"]
DISK_STATES = ["in-use", "available", "deleting"]
GOING = {"shutting-down", "deleting"}


def aws(*args):
    out = subprocess.run(["aws", *args, "--output", "json"], check=True, capture_output=True, text=True).stdout
    return json.loads(out) if out.strip() else None


def read():
    servers = aws("ec2", "describe-instances", "--filters", *SERVERS, "--query", "Reservations[].Instances[].State.Name") or []
    disks = aws("ec2", "describe-volumes", "--filters", *DISKS, "--query", "Volumes[].State") or []
    return servers, disks


def counts(states, wanted):
    # The same words as the image step: "servers of the stack by state: 0 running, ...". A state that AWS says and the list
    # does not know (pending, stopping, creating, error) is shown too, so nothing is hidden.
    names = wanted + sorted(set(states) - set(wanted))
    return ", ".join(f"{states.count(s)} {s}" for s in names)


def left(servers, disks):
    return [s for s in servers if s != "terminated"], disks


def main():
    servers, disks = read()
    deadline = time.time() + WAIT
    while time.time() < deadline and (any(s in GOING for s in servers) or any(d in GOING for d in disks)):
        print(f"    lab {LAB}: still going away ({counts(servers, SERVER_STATES)}; disks {counts(disks, DISK_STATES)}). Reading again in 15 seconds.")
        time.sleep(15)
        servers, disks = read()
    print(f"    servers of the stack by state: {counts(servers, SERVER_STATES)}")
    print(f"    terminated records (listed apart, not counted as left): {servers.count('terminated')}")
    print(f"    disks of lab {LAB} by state: {counts(disks, DISK_STATES)}")
    bad_servers, bad_disks = left(servers, disks)
    if bad_servers or bad_disks:
        print(f"    STOP: lab {LAB} left {len(bad_servers)} servers that are not terminated and {len(bad_disks)} disks after {WAIT} seconds.")
        sys.exit(1)
    print(f"    lab {LAB}: 0 servers left, 0 disks left.")


if __name__ == "__main__":
    main()
