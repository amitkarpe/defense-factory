#!/usr/bin/env python3
"""Goal 7: read the images and the servers back from AWS, without the bridge, and compare with what the page showed.

    image-readback.py <page.json> replaced|rolled-back

The file holds what the page showed: {"servers": {name: {"image": image name or "base image"}}, "images": [image names]}.
Uses AWS_PROFILE and AWS_REGION from the caller (lab/e2e.sh). Prints names only.
"""
import json, os, subprocess, sys

# The lab of this run (Goal 19): lab/e2e.sh exports both. Default: the lab worker1.
LAB = os.environ.get("DF_LAB_NAME", "worker1")
STACK = os.environ.get("DF_LAB_STACK", f"defense-factory-lab-{LAB}")
OURS = ["Name=tag:project,Values=defense-factory", f"Name=tag:Lab,Values={LAB}", "Name=tag:purpose,Values=monthly-image"]


def aws(*args):
    out = subprocess.run(["aws", *args, "--output", "json"], check=True, capture_output=True, text=True).stdout
    return json.loads(out) if out.strip() else None


def stop(text):
    print(f"    STOP: {text}")
    sys.exit(1)


def main():
    page, phase = json.load(open(sys.argv[1])), sys.argv[2]
    params = {p["ParameterKey"]: p.get("ParameterValue", "") for p in aws("cloudformation", "describe-stacks", "--stack-name", STACK, "--query", "Stacks[0].Parameters")}
    own = aws("ec2", "describe-images", "--owners", "self", "--filters", *OURS, "--query", "Images[].{id:ImageId,name:Name,state:State,snaps:BlockDeviceMappings[].Ebs.SnapshotId}")
    name_of = {i["id"]: i["name"] for i in own}
    name_of[params["ImageId"]] = "base image"
    rows = aws("ec2", "describe-instances", "--filters", f"Name=tag:aws:cloudformation:stack-name,Values={STACK}", "Name=instance-state-name,Values=running",
               "--query", "Reservations[].Instances[].[InstanceId,Tags[?Key==`Name`]|[0].Value,ImageId]")
    if len(rows) != 2:
        stop(f"{len(rows)} servers of the stack are running, not 2.")
    states = {s["InstanceId"]: s for s in aws("ssm", "describe-instance-patch-states", "--instance-ids", *[r[0] for r in rows], "--query", "InstancePatchStates")}
    for iid, name, image in sorted(rows, key=lambda r: r[1]):
        runs = name_of.get(image, "NOT-OURS")
        s = states.get(iid, {})
        same = page["servers"].get(name, {}).get("image") == runs
        print(f"    {name}: runs from {runs}; patch scan: missing {s.get('MissingCount')}, restart pending {s.get('InstalledPendingRebootCount', 0)}, "
              f"failed {s.get('FailedCount', 0)}. The page showed the same image: {'yes' if same else 'NO'}")
        if not same:
            stop("AWS and the page do not agree.")
        if phase == "replaced" and (s.get("MissingCount") != 0 or s.get("InstalledPendingRebootCount", 0) != 0 or s.get("FailedCount", 0) != 0):
            stop("a server from the new image misses patches or waits for a restart.")
    setting = {k: name_of.get(params.get(k, ""), "base image" if params.get(k, "") == "" else "NOT-OURS") for k in ("ImageA", "ImageB")}
    print(f"    the stack: server a is set to {setting['ImageA']}; server b is set to {setting['ImageB']}")
    want = page["images"][-1] if phase == "replaced" else "base image"
    if setting["ImageA"] != want or setting["ImageB"] != want:
        stop("the stack does not name the expected image.")
    snaps = aws("ec2", "describe-snapshots", "--owner-ids", "self", "--filters", *OURS, "--query", "length(Snapshots)")
    listed = sorted(i["name"] for i in own)
    print(f"    images of this project: {len(own)} ({', '.join(listed)}); their snapshots: {snaps}; all available: {'yes' if all(i['state'] == 'available' for i in own) else 'NO'}")
    expect = sorted(page["images"])
    if listed != expect or snaps != len(expect):
        stop("the images in AWS are not the images the page showed.")
    old = aws("ec2", "describe-instances", "--filters", f"Name=tag:aws:cloudformation:stack-name,Values={STACK}", "--query", "Reservations[].Instances[].State.Name")
    print(f"    servers of the stack by state: {', '.join(f'{old.count(s)} {s}' for s in sorted(set(old)))}")
    others = aws("ec2", "describe-images", "--owners", "self", "--query", "length(Images)") - len(own)
    print(f"    images of other work in the account (not touched): {others}")


if __name__ == "__main__":
    main()
