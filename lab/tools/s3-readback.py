#!/usr/bin/env python3
"""Goal 16: read the S3 sample buckets back from AWS, without the bridge and without Prowler.

    s3-readback.py before <file>    writes the state of every bucket that is NOT a sample bucket of any lab of this project, to compare later
    s3-readback.py after <file>     checks this lab's sample buckets (all three settings on), and that other buckets are as they were
    s3-readback.py gone             checks that this lab has no sample bucket left

Uses AWS_PROFILE and AWS_REGION from the caller (lab/e2e.sh). Prints names of this lab's sample buckets and counts only: nothing of other work. Sample buckets of the other labs of this project are left out: they change when those labs run (Issue #213).
"""
import json, os, subprocess, sys, time

LAB = os.environ.get("DF_LAB_NAME", "worker1")
PREFIX = f"defense-factory-{LAB}-sample-"


def aws(*args, quiet=False):
    r = subprocess.run(["aws", *args, "--output", "json"], capture_output=True, text=True)
    if r.returncode != 0:
        if quiet:
            return {"error": next((w for w in r.stderr.replace("(", " ").replace(")", " ").split() if w[:2] in ("No", "Ac") and w[2:3].isupper()), "error")}
        raise SystemExit(f"STOP: aws {' '.join(args[:2])} failed: {r.stderr.strip()[:200]}")
    return json.loads(r.stdout) if r.stdout.strip() else None


def tags(bucket):
    t = aws("s3api", "get-bucket-tagging", "--bucket", bucket, quiet=True)
    return {x["Key"]: x["Value"] for x in (t or {}).get("TagSet", [])} if isinstance(t, dict) and "TagSet" in t else {}


def is_sample(bucket):
    t = tags(bucket) if bucket.startswith(PREFIX) else {}
    return t.get("project") == "defense-factory" and t.get("Lab") == LAB


def state(bucket):
    """The three settings as AWS shows them: for other work this is its whole 'before' picture. The policy text is not kept: another service of the account (AWS Config, for one) rewrites its own bucket's policy at any time, and a fix of ours can only show as one of these three settings."""
    pab = aws("s3api", "get-public-access-block", "--bucket", bucket, quiet=True)
    ver = aws("s3api", "get-bucket-versioning", "--bucket", bucket, quiet=True)
    pol = aws("s3api", "get-bucket-policy", "--bucket", bucket, quiet=True)
    block = pab.get("PublicAccessBlockConfiguration") if isinstance(pab, dict) else None
    policy = pol.get("Policy") if isinstance(pol, dict) else None
    tls = False
    if policy:
        try:
            tls = any(s.get("Effect") == "Deny" and str(s.get("Condition", {}).get("Bool", {}).get("aws:SecureTransport")).lower() == "false" for s in json.loads(policy).get("Statement", []))
        except ValueError:
            pass
    return {"block": all((block or {}).get(k) is True for k in ("BlockPublicAcls", "IgnorePublicAcls", "BlockPublicPolicy", "RestrictPublicBuckets")) if block else False,
            "block_raw": json.dumps(block, sort_keys=True), "versioning": (ver or {}).get("Status", "Off") if isinstance(ver, dict) else "?", "tls": tls}


def buckets():
    return [b["Name"] for b in aws("s3api", "list-buckets")["Buckets"]]


def other_lab(bucket, tag_of=None):
    """A sample bucket of another worker's lab: a name defense-factory-<lab>-sample-... AND the tags project=defense-factory and a Lab tag that is not this lab's (the same tags that mark a real sample bucket).
    That lab plants, fixes and clears it at any time (parallel labs), so it is not 'other work' to compare. A name alone proves nothing."""
    if not (bucket.startswith("defense-factory-") and "-sample-" in bucket) or bucket.startswith(PREFIX):
        return False
    t = (tag_of or tags)(bucket)
    return t.get("project") == "defense-factory" and bool(t.get("Lab")) and t.get("Lab") != LAB and bucket.startswith(f"defense-factory-{t['Lab']}-sample-")


def others():
    return {b: state(b) for b in buckets() if not is_sample(b) and not other_lab(b)}


def main():
    mode = sys.argv[1]
    if mode == "gone":
        left = [b for b in buckets() if is_sample(b)]
        print(f"    sample buckets of lab {LAB} left: {len(left)}")
        sys.exit(1 if left else 0)
    path = sys.argv[2]
    if mode == "before":
        o = others()
        json.dump(o, open(path, "w"))
        print(f"    other work, before: {len(o)} buckets read")
        return
    ok = True
    mine = sorted(b for b in buckets() if is_sample(b))
    if not mine:
        print("    STOP: no sample bucket of this lab found.")
        sys.exit(1)
    for b in mine:
        s = state(b)
        print(f"    {b[:-7]}-…: Block Public Access {'on' if s['block'] else 'OFF'}, HTTPS-only rule {'in' if s['tls'] else 'MISSING'}, versioning {s['versioning']}")
        ok = ok and s["block"] and s["tls"] and s["versioning"] == "Enabled"
    was = json.load(open(path))

    def differing():
        now = others()
        return now, sorted(b for b in set(was) | set(now) if was.get(b) != now.get(b))
    def show(now, changed, when):  # only names of this project's own buckets are printed; other work is counted, not named
        for b in changed:
            what = sorted(k for k in set(was.get(b) or {}) | set(now.get(b) or {}) if (was.get(b) or {}).get(k) != (now.get(b) or {}).get(k))
            print(f"      differs ({when}): {b if b.startswith('defense-factory-') else '(other work)'}: {', '.join(what) or 'appeared or gone'}")
    now, changed = differing()
    first = len(changed)
    show(now, changed, "first read")
    # A read can differ for a moment (another lab plants or clears its own bucket, or AWS answers late). Read again before saying that other work changed.
    for _ in range(2):
        if not changed:
            break
        time.sleep(10)
        now, changed = differing()
    if first:
        show(now, changed, "read again")
    print(f"    other work, after: {len(now)} buckets read. Buckets that differ from before: {len(changed)}" + (f" (first read {first}, read again {len(changed)})" if first != len(changed) else ""))
    if not ok or changed:
        print("    STOP: a setting is not in place, or a bucket of other work changed.")
        sys.exit(1)


if __name__ == "__main__":
    main()
