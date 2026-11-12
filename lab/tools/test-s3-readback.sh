#!/bin/bash
# Issue #213: the S3 e2e readback compares "other work" before and after. The sample buckets of the other labs of this project
# change when those labs run (parallel labs), so they are not other work. No AWS call. Part of ./ci.sh.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DF_LAB_NAME=fixer python3 -I - "$HERE/s3-readback.py" <<'PY'
import importlib.util, sys
spec = importlib.util.spec_from_file_location("rb", sys.argv[1]); rb = importlib.util.module_from_spec(spec); spec.loader.exec_module(rb)
assert rb.other_lab("defense-factory-validator-sample-a-1234567"), "a sample bucket of another lab is not other work"
assert rb.other_lab("defense-factory-worker1-sample-b-1234567")
assert not rb.other_lab("defense-factory-fixer-sample-a-1234567"), "this lab's own bucket is handled by is_sample, not here"
assert not rb.other_lab("awsops-logs-1234"), "a bucket of other work is still compared"
assert not rb.other_lab("defense-factory-evidence"), "a bucket of this project that is no sample bucket is still compared"
PY
echo "ok - the readback leaves out the sample buckets of other labs, and still compares buckets of other work"
