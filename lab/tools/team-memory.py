#!/usr/bin/env python3
"""Proves the team memory (Goal 31, Issue #168): what one lab confirmed, another lab (an empty log) is told about.

  python3 lab/tools/team-memory.py <bridge A port> <bridge B port>

Both bridges run with DF_TEAM_MEMORY=1 against the same table, with test approvals and the sample product register.
  1. B is asked about a hosted-product notice: nothing is confirmed anywhere, so no "confirmed before".
  2. A is asked about an earlier notice of the same product and a person (the test approver) confirms "hosted, no action".
  3. B is asked about the notice from step 1 again: it must now say "confirmed before", with who and when, from A's line.
Sample notices, public CVE numbers only. It only talks to the two local bridges. Ends with 1 when the proof fails.
"""
import json
import pathlib
import sys
import time
import urllib.request

a, b = int(sys.argv[1]), int(sys.argv[2])
scenarios = pathlib.Path(__file__).resolve().parents[1] / "scenarios"
EARLIER, LATER = "hosted-product-notice.txt", "memory/04-hosted-again.txt"


def post(port, path, body):
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=json.dumps(body).encode(),
                                 headers={"content-type": "application/json", "x-defense-factory": "page"})
    return json.load(urllib.request.urlopen(req, timeout=180))


def drop(port, name):
    path = scenarios / name
    return post(port, "/api/match", {"files": [{"name": path.name, "text": path.read_text()}]})


def confirmed_before(result):
    return [r["before"] for r in result["match"].get("register", []) if r.get("before") and r["before"].get("confirmedAt")]


first = drop(b, LATER)
control = confirmed_before(first)
print(f"1. lab B, nothing confirmed anywhere: {len(control)} rows 'confirmed before'")
if control:
    sys.exit("STOP: B already remembered something, so the proof would show nothing.")

earlier = drop(a, EARLIER)
rows = [r for r in earlier["match"].get("register", []) if r["outcome"] == "hosted"]
if not rows:
    sys.exit("STOP: lab A found no 'hosted' row in the earlier notice; there is nothing to confirm.")
post(a, "/api/answers", {"matchId": earlier["matchId"], "outcome": "hosted"})
print(f"2. lab A: a person confirmed {len(rows)} hosted row(s) of {pathlib.Path(EARLIER).name}")

deadline, seen = time.time() + 30, []
while time.time() < deadline and not seen:
    time.sleep(3)  # A sends its line about 1.5 s after it is written
    seen = confirmed_before(drop(b, LATER))
print(f"3. lab B, same notice as step 1 again: {len(seen)} rows 'confirmed before'")
for s in seen:
    print(f"   confirmed {s['confirmedAt']} by {s.get('by', '?')}, from the notice {s['file']} of {s['at'][:10]}")
sys.exit(0 if seen else "STOP: B was not told what A confirmed.")
