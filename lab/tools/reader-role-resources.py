#!/usr/bin/env python3
"""Goal B2 (#449): every Resource ARN that one IAM role's own policies name, one per line (read only).

The policy simulator is asked about "*" by default, so a write that a policy allows on ONE named resource
(s3:PutObject on a bucket's objects) would pass as "implicitDeny". reader-role-denies.sh therefore simulates each
write action on "*" and on every ARN printed here. An S3 bucket ARN also gives its objects (bucket/*).
Sources: the role's inline policies and its attached policies (a customer-managed one is in the same answer;
an AWS-managed one is read with get-policy-version). Every statement counts, Allow or Deny: a superset is stricter.
Usage: reader-role-resources.py <role name>
"""
import json, subprocess, sys


def aws(*args):
    out = subprocess.run(["aws", *args, "--output", "json"], check=True, capture_output=True, text=True).stdout
    return json.loads(out) if out.strip() else {}


def arns_of(document):
    found = []
    statements = document.get("Statement", []) if isinstance(document, dict) else []
    for st in [statements] if isinstance(statements, dict) else statements:
        res = st.get("Resource", [])
        for r in [res] if isinstance(res, str) else res:
            if isinstance(r, str) and r != "*":
                found.append(r)
                if r.startswith("arn:aws:s3:::") and "/" not in r:
                    found.append(r + "/*")
    return found


def resources(detail, role, fetch=None):
    """detail: the answer of `iam get-account-authorization-details --filter Role LocalManagedPolicy`."""
    row = next((r for r in detail.get("RoleDetailList", []) if r.get("RoleName") == role), None)
    if row is None:
        raise SystemExit(f"STOP: the role {role} is not in the account's authorization details.")
    docs = [p.get("PolicyDocument", {}) for p in row.get("RolePolicyList", [])]
    local = {p["Arn"]: p for p in detail.get("Policies", [])}
    for att in row.get("AttachedManagedPolicies", []):
        p = local.get(att.get("PolicyArn"))
        if p is not None:
            docs += [v.get("Document", {}) for v in p.get("PolicyVersionList", []) if v.get("IsDefaultVersion")]
        elif fetch is not None:
            version = fetch("iam", "get-policy", "--policy-arn", att["PolicyArn"])["Policy"]["DefaultVersionId"]
            docs.append(fetch("iam", "get-policy-version", "--policy-arn", att["PolicyArn"], "--version-id", version)["PolicyVersion"]["Document"])
    seen, out = set(), []
    for d in docs:
        for a in arns_of(d):
            if a not in seen:
                seen.add(a)
                out.append(a)
    return out


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: reader-role-resources.py <role name>")
    detail = aws("iam", "get-account-authorization-details", "--filter", "Role", "LocalManagedPolicy")
    print("\n".join(resources(detail, sys.argv[1], aws)))
