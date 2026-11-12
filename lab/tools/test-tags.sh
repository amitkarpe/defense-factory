#!/bin/bash
# Issue #178 (Goal 37): the 7 required tags on every create call (project, owner, environment, purpose, TTL, Name, created). Text only, no AWS.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
node "$HERE/check-tags.ts"
# The check must also fail: a create call without TTL and Name, and one with a lower-case ttl, are both found.
node --input-type=module -e '
import { gaps } from "'"$HERE"'/check-tags.ts";
const one = "aws ecr create-repository --tags Key=project,Value=x Key=owner,Value=a Key=environment,Value=lab Key=purpose,Value=p Key=created,Value=d";
const bad = gaps("fixture.sh", one);
if (bad.length !== 1 || !/TTL, Name/.test(bad[0])) { console.error("the check missed a gap: " + JSON.stringify(bad)); process.exit(1); }
const lower = gaps("fixture.sh", one + " Key=Name,Value=n Key=ttl,Value=t");
if (lower.length !== 1 || !/TTL/.test(lower[0])) { console.error("the check accepted a lower-case ttl: " + JSON.stringify(lower)); process.exit(1); }
const viaVar = gaps("fixture.sh", "tags=\"{Key=project,Value=x},{Key=owner,Value=a},{Key=environment,Value=l},{Key=purpose,Value=p},{Key=TTL,Value=t},{Key=created,Value=c}\"\naws ec2 create-volume --tag-specifications \"ResourceType=volume,Tags=[{Key=Name,Value=n},$tags]\"");
if (viaVar.length) { console.error("a tag list in a variable was not read: " + JSON.stringify(viaVar)); process.exit(1); }
const json = (keys) => "aws resource-groups create-group --name x --tags \"{" + keys.map((k) => "\\\"" + k + "\\\":\\\"v\\\"").join(",") + "}\"";
const all = ["project", "owner", "environment", "purpose", "TTL", "Name", "created"];
if (gaps("fixture.sh", json(all)).length) { console.error("a JSON tag map was not read: " + JSON.stringify(gaps("fixture.sh", json(all)))); process.exit(1); }
const noTtl = gaps("fixture.sh", json(all.filter((k) => k !== "TTL")));
if (noTtl.length !== 1 || !/TTL/.test(noTtl[0])) { console.error("a JSON tag map without TTL was accepted: " + JSON.stringify(noTtl)); process.exit(1); }
console.log("ok - a missing key, a lower-case ttl, a tag list in a variable and a JSON tag map are handled");
'
