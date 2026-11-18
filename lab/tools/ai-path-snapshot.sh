#!/bin/sh
# Goal B2 (#449): "the AI path writes nothing", as two numbers.
#   ai-path-snapshot.sh <ledger file> <aws-audit file> [list]
# Prints "<SHA-256 of the ledger, or none> <count of AWS calls that change something>".
# A call is a read when its name starts with describe-, list-, get-, lookup-, batch-get- or head-
# (or is s3 ls, a DynamoDB query or scan, or taking the bridge role). Every other call counts.
# With "list" it prints those calls instead, so a failed step names them.
ledger="${1:?ledger file}"; audit="${2:?audit file}"
changes() { grep -Ev '^[a-z0-9-]+ (describe-|list-|get-|lookup-|batch-get-|head-)|^(sts assume-role|s3 ls|dynamodb query|dynamodb scan) *$' "$audit" 2>/dev/null; }
if [ "${3:-}" = "list" ]; then changes; exit 0; fi
sha="none"; [ -f "$ledger" ] && sha="$(shasum -a 256 "$ledger" | cut -d' ' -f1)"
echo "$sha $(changes | wc -l | tr -d ' ')"
