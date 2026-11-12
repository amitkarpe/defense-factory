"""Gateway tool readLabStatus: read-only status of ONE lab (Goal 38, M2).

It reads two things in this account: the lab's stack status and the state of the servers tagged for it.
It never starts, stops or changes anything, and it returns names and states only (no identifiers).
A source that cannot be read is reported as "not checked", never as zero servers.
"""
import boto3

LAB = "worker1"
STACK = f"defense-factory-lab-{LAB}"
PROJECT = "defense-factory"


def _check(lab_arg):
    if lab_arg != LAB:
        return {"error": f"unknown lab; this tool reads only '{LAB}'"}
    out = {"lab": LAB, "stack": "not checked", "servers": "not checked"}
    try:
        stacks = boto3.client("cloudformation").describe_stacks(StackName=STACK)["Stacks"]
        out["stack"] = stacks[0]["StackStatus"] if stacks else "absent"
    except Exception as e:  # a missing stack says "does not exist"; anything else stays "not checked"
        out["stack"] = "absent" if "does not exist" in str(e) else "not checked"
    try:
        rows = boto3.client("ec2").describe_instances(Filters=[
            {"Name": "tag:project", "Values": [PROJECT]},
            {"Name": "tag:Lab", "Values": [LAB]},
        ])["Reservations"]
        servers = []
        for r in rows:
            for i in r["Instances"]:
                name = next((t["Value"] for t in i.get("Tags", []) if t["Key"] == "Name"), "")
                servers.append({"alias": name.rsplit("-", 1)[-1], "state": i["State"]["Name"]})
        out["servers"] = sorted(servers, key=lambda s: s["alias"])
    except Exception:
        pass
    return out


def handler(event, context):
    # The Gateway passes the tool arguments as the event. Exactly one property, "lab", is allowed.
    if not isinstance(event, dict) or set(event) != {"lab"}:
        return {"error": "the only input is lab"}
    return _check(event["lab"])
