#!/usr/bin/env python3
"""Goal B2 (#449): no S3 bucket policy of this account lets a reader role (or everybody) write. Read only.

The policy simulator cannot see resource policies for a role, so a bucket policy that grants a reader role s3:PutObject
would pass reader-role-denies.sh. This asks each bucket of the account (s3api list-buckets, then get-bucket-policy; a bucket
with no policy is fine) and STOPS if an Allow statement with an action that is not a read (anything but s3:Get*, s3:List*, s3:Describe*, s3:Head*; "s3:*" and "*" count) names one of the reader roles,
"*" or the account root as principal. Deny statements are ignored. Conditions are ignored (a superset is stricter).
A bucket policy that cannot be read for another reason than "no policy" is a STOP too (the claim is "every bucket").
Not covered (said aloud by reader-role-denies.sh): other resource policies (KMS, SQS, SNS, DynamoDB, Lambda), SCPs and permission boundaries.
Usage: reader-bucket-policies.py <reader role ARN>...
"""
import json, re, subprocess, sys

# An allow-list of reads: any action that is not s3:Get*, s3:List*, s3:Describe* or s3:Head* counts as a write (so s3:AbortMultipartUpload, s3:Restore*,
# s3:Replicate*, "s3:*" and "*" all count).
READ = re.compile(r"^s3:(get|list|describe|head)", re.I)


def listed(value):
    return [value] if isinstance(value, str) else list(value or [])


def principals(statement):
    p = statement.get("Principal")
    if p == "*":
        return ["*"]
    if isinstance(p, dict):
        return listed(p.get("AWS"))
    return []


def risky(policy, roles, account):
    """The statements of one bucket policy that allow a write for a reader role, everybody or the account root."""
    names = set(roles) | {"*", f"arn:aws:iam::{account}:root", account}
    found = []
    statements = policy.get("Statement", []) if isinstance(policy, dict) else []
    for st in [statements] if isinstance(statements, dict) else statements:
        if st.get("Effect") != "Allow":
            continue
        # NotAction allows everything but what it names: a write unless it names all writes. Stricter: it counts.
        writes = "NotAction" in st or any(not READ.match(a) for a in listed(st.get("Action")))
        who = [p for p in principals(st) if p in names]
        # NotPrincipal on an Allow grants everybody except the ones it names. Stricter: a reader role not named there is a grant.
        if "NotPrincipal" in st:
            excluded = {a for a in listed((st["NotPrincipal"] if isinstance(st["NotPrincipal"], dict) else {}).get("AWS"))}
            who = [r for r in roles if r not in excluded]
        if writes and who:
            found.append((st.get("Sid") or "(no Sid)", who))
    return found


def aws(*args):
    r = subprocess.run(["aws", *args, "--output", "json"], capture_output=True, text=True)
    return r.returncode, r.stdout, r.stderr


def main(roles):
    account = roles[0].split(":")[4]
    code, out, err = aws("s3api", "list-buckets", "--query", "Buckets[].Name")
    if code:
        raise SystemExit("STOP: the buckets of the account could not be listed.")
    buckets = json.loads(out or "[]")
    bad = []
    for b in buckets:
        code, out, err = aws("s3api", "get-bucket-policy", "--bucket", b)
        if code:
            if "NoSuchBucketPolicy" in err:
                continue
            raise SystemExit(f"STOP: the policy of a bucket could not be read ({b[:12]}...: {err.strip().splitlines()[-1][:80] if err.strip() else 'no answer'}).")
        for sid, who in risky(json.loads(json.loads(out)["Policy"]), roles, account):
            bad.append(f"{b}: statement {sid} allows a write for {', '.join(w.replace(account, '<acct>') for w in who)}")
    if bad:
        print("    bucket policies: NOT CLEAN: " + "; ".join(bad))
        raise SystemExit(1)
    print(f"    bucket policies: none of {len(buckets)} buckets allows a write to a reader role, to everybody (*) or to the account root")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit("usage: reader-bucket-policies.py <reader role ARN>...")
    main(sys.argv[1:])
