#!/usr/bin/env python3
"""Goal 9: read the fixed resources back from AWS, without the bridge and without Prowler.

    rules-readback.py before <file>    writes what belongs to other work, to compare later
    rules-readback.py after <file>     checks this project's resources, and that other work is as it was

Uses AWS_PROFILE and AWS_REGION from the caller (lab/e2e.sh). Prints names and counts only.
"""
import json, os, subprocess, sys

# The lab of this run (Goal 19): lab/e2e.sh exports both. Default: the lab worker1.
LAB = os.environ.get("DF_LAB_NAME", "worker1")
STACK = os.environ.get("DF_LAB_STACK", f"defense-factory-lab-{LAB}")


def aws(*args):
    out = subprocess.run(["aws", *args, "--output", "json"], check=True, capture_output=True, text=True).stdout
    return json.loads(out) if out.strip() else None


def ours(tags):
    return any(t["Key"] == "project" and t["Value"] == "defense-factory" for t in tags or [])


def others():
    """What other work owns: inbound rules of its security groups, protection of its stacks, monitoring of its servers."""
    groups = [g for g in aws("ec2", "describe-security-groups", "--query", "SecurityGroups[].{id:GroupId,tags:Tags,rules:length(IpPermissions)}") if not ours(g["tags"])]
    stacks = [s for s in aws("cloudformation", "describe-stacks", "--query", "Stacks[].{name:StackName,tags:Tags,on:EnableTerminationProtection}") if not ours(s["tags"])]
    servers = [i for i in aws("ec2", "describe-instances", "--filters", "Name=instance-state-name,Values=running,stopped",
                              "--query", "Reservations[].Instances[].{tags:Tags,monitoring:Monitoring.State}") if not ours(i["tags"])]
    return {"security groups": len(groups), "their inbound rule entries": sum(g["rules"] for g in groups),
            "stacks": len(stacks), "stacks with termination protection": sum(1 for s in stacks if s["on"]),
            "servers": len(servers), "servers with detailed monitoring": sum(1 for i in servers if i["monitoring"] == "enabled")}


def main():
    mode, path = sys.argv[1], sys.argv[2]
    if mode == "before":
        json.dump(others(), open(path, "w"))
        print(f"    other work, before: {json.load(open(path))}")
        return
    ok = True
    group = aws("cloudformation", "describe-stack-resource", "--stack-name", STACK, "--logical-resource-id", "ServerGroup", "--query", "StackResourceDetail.PhysicalResourceId")
    inbound = aws("ec2", "describe-security-group-rules", "--filters", f"Name=group-id,Values={group}", "--query", "length(SecurityGroupRules[?!IsEgress])")
    print(f"    this project's security group: {inbound} inbound rules")
    ok = ok and inbound == 0
    for s in aws("cloudformation", "describe-stacks", "--query", "Stacks[].{name:StackName,tags:Tags,on:EnableTerminationProtection}"):
        # Only this lab's own stack (Goal 19): the stack of another lab that runs at the same time is not ours to judge.
        if ours(s["tags"]) and s["name"] == STACK:
            print(f"    stack {s['name']}: termination protection {'on' if s['on'] else 'OFF'}")
            ok = ok and s["on"]
    for i in aws("ec2", "describe-instances", "--filters", f"Name=tag:aws:cloudformation:stack-name,Values={STACK}", "Name=instance-state-name,Values=running",
                 "--query", "Reservations[].Instances[].{name:Tags[?Key==`Name`]|[0].Value,monitoring:Monitoring.State}"):
        # The console asks for the two fixes that cost nothing; detailed monitoring (about USD 2 a month) is on offer but
        # not ticked (docs/FUTURE.md rows 41 and 57). So it must still be off: a change here is a fix nobody asked for.
        print(f"    server {i['name']}: detailed monitoring {i['monitoring']} (not asked: it costs money)")
        ok = ok and i["monitoring"] == "disabled"
    was, now = json.load(open(path)), others()
    print(f"    other work, after: {now}. The same as before: {'yes' if was == now else 'NO'}")
    if not ok or was != now:
        print("    STOP: a fix is not in place, or something of other work changed.")
        sys.exit(1)


if __name__ == "__main__":
    main()
