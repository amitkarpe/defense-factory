#!/bin/bash
# Issue #213: the S3 e2e readback compares "other work" before and after. The sample buckets of the other labs of this project
# change when those labs run (parallel labs), so they are not other work. No AWS call. Part of ./ci.sh.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DF_LAB_NAME=fixer python3 -I - "$HERE/s3-readback.py" <<'PY'
import importlib.util, sys
spec = importlib.util.spec_from_file_location("rb", sys.argv[1]); rb = importlib.util.module_from_spec(spec); spec.loader.exec_module(rb)
def t(**k): return lambda b: k
mine = {"project": "defense-factory", "Lab": "validator"}
assert rb.other_lab("defense-factory-validator-sample-a-1234567", t(**mine)), "a sample bucket of another lab (name and tags) is not other work"
assert not rb.other_lab("defense-factory-validator-sample-a-1234567", t()), "no tags: a name alone proves nothing, so it is still compared"
assert not rb.other_lab("defense-factory-validator-sample-a-1234567", t(project="defense-factory", Lab="fixer")), "tagged as this lab's but named as another's: still compared"
assert not rb.other_lab("defense-factory-validator-sample-a-1234567", t(project="someone-else", Lab="validator")), "another project's tag: still compared"
assert not rb.other_lab("defense-factory-evidence-sample-archive", t()), "an unrelated bucket with -sample- in its name is still compared"
assert not rb.other_lab("defense-factory-fixer-sample-a-1234567", t(**mine)), "this lab's own bucket is handled by is_sample, not here"
assert not rb.other_lab("awsops-logs-1234", t(**mine)), "a bucket of other work is still compared"
# Another service rewrites its own bucket's policy at any time (G41 M3 run 10, an AWS Config bucket): the text is not compared; the three settings are.
import json
def fake(policy):
    def aws(*a, **k):
        return {"get-public-access-block": {"PublicAccessBlockConfiguration": {"BlockPublicAcls": True, "IgnorePublicAcls": True, "BlockPublicPolicy": True, "RestrictPublicBuckets": True}},
                "get-bucket-versioning": {}, "get-bucket-policy": {"Policy": json.dumps(policy)}}[a[1]]
    return aws
other = {"Statement": [{"Effect": "Allow", "Action": "s3:GetBucketAcl"}]}
rb.aws = fake(other); a = rb.state("x")
rb.aws = fake({"Statement": [{"Effect": "Allow", "Action": "s3:PutObject"}]}); b = rb.state("x")
assert a == b, "a changed policy text with the same three settings is not a change by us"
rb.aws = fake({"Statement": [{"Effect": "Deny", "Action": "s3:*", "Condition": {"Bool": {"aws:SecureTransport": "false"}}}]}); c = rb.state("x")
assert c != a and c["tls"], "an HTTPS-only rule added to another bucket is still a change"
PY
echo "ok - the readback leaves out the sample buckets of other labs, and still compares buckets of other work"
