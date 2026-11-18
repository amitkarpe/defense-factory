#!/bin/sh
# Goal B2 (#449): "the AI path writes nothing", as two numbers.
#   ai-path-snapshot.sh <ledger file> <aws-audit file> [list]
# Prints "<SHA-256 of the ledger, or none> <count of AWS calls that change something>".
# A call is a read when its name starts with describe-, list-, get-, lookup-, batch-get- or head-
# (or is s3 ls, a DynamoDB query or scan, or taking the bridge role). Every other call counts.
# "ssm send-command <document>" is a read only when the document is exactly defense-factory-lab-<lab name>-<kind> with
# <kind> one of check-packages, scan-oss, health or scan-now (they change no package or setting: #418). The lab name has
# no hyphen (labname.ts: a letter, then 1 to 11 letters or digits), so a longer name cannot hide an update inside it.
# A send to any other document, or with no document name, counts.
# With "list" it prints those calls instead, so a failed step names them.
ledger="${1:?ledger file}"; audit="${2:?audit file}"
changes() { grep -Ev '^[a-z0-9-]+ (describe-|list-|get-|lookup-|batch-get-|head-)|^(sts assume-role|s3 ls|dynamodb query|dynamodb scan) *$|^ssm send-command defense-factory-lab-[a-z][a-z0-9]{1,11}-(check-packages|scan-oss|health|scan-now) *$' "$audit" 2>/dev/null; }
if [ "${3:-}" = "list" ]; then changes; exit 0; fi
sha="none"; [ -f "$ledger" ] && sha="$(shasum -a 256 "$ledger" | cut -d' ' -f1)"
echo "$sha $(changes | wc -l | tr -d ' ')"
