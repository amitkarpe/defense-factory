#!/usr/bin/env python3
"""Proves that the memory can move: a second bridge with an empty log imports a memory file,
and then gives the same answers as the first bridge for the same dropped files.

  python3 lab/tools/move-memory.py <memory-export.json> [first bridge port] [second bridge port] [test-people.json]

It only talks to the two local bridges. It prints one line per file and ends with 1 when an answer differs.
A console run starts the first bridge with sign-in on: give the run's test-people.json and the script signs in as its
first test person (the same fake Cognito route the console uses) and sends that session to the first bridge. The
second bridge has no people list, so it needs none. The password is never printed.
"""
import json
import pathlib
import sys
import urllib.request

export, first, second = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 4401, int(sys.argv[3]) if len(sys.argv) > 3 else 4402
people_file = sys.argv[4] if len(sys.argv) > 4 else None
SESSIONS = {}  # port -> the session token of a test person, for a bridge with sign-in on
scenarios = pathlib.Path(__file__).resolve().parents[1] / "scenarios"
# A table (fixes that were handled before) and a notice for a hosted product (confirmed before).
FILES = ["memory/02-ticket-export.csv", "memory/04-hosted-again.txt"]


def post(port, path, body):
    headers = {"content-type": "application/json", "x-defense-factory": "page"}
    if port in SESSIONS:
        headers["x-df-session"] = SESSIONS[port]
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=json.dumps(body).encode(), headers=headers)
    return json.load(urllib.request.urlopen(req, timeout=180))


if people_file:
    person = json.load(open(people_file))["people"][0]
    SESSIONS[first] = post(first, "/api/signin/password", {"email": person["email"], "password": person["password"]})["token"]
    print(f"signed in on the first bridge as the test person {person['name']}")


def answer(port, name):
    """What the memory says about a file: the fixes handled before, and what was confirmed or seen before."""
    path = scenarios / name
    match = post(port, "/api/match", {"files": [{"name": path.name, "text": path.read_text()}]})["match"]
    handled = sorted((h["pkg"], tuple(sorted(h["cves"])), tuple(sorted(h["servers"])), h["at"], h["entryId"]) for h in match.get("handled", []))
    before = sorted((r["outcome"], tuple(sorted(r["cves"])), json.dumps(r.get("before"), sort_keys=True)) for r in match.get("register", []))
    return {"groups": len(match["groups"]), "handled": handled, "before": before}


entries = json.load(open(export))["entries"]
result = post(second, "/api/memory/import", {"file": json.load(open(export))})
print(f"imported into the empty log: {result['added']} of {len(entries)} lines ({result['skipped']} already there, {result['refused']} not usable)")
if result["added"] != len(entries):
    sys.exit("STOP: not every line was imported.")
bad = 0
for name in FILES:
    a, b = answer(first, name), answer(second, name)
    same = a == b
    bad += not same
    print(f"{name}: {'the same answer' if same else 'DIFFERENT answers'} from both logs "
          f"({len(a['handled'])} fixes handled before, {sum(1 for r in a['before'] if r[2] != 'null')} confirmed or seen before, {a['groups']} new fixes)")
    if not a["handled"] and not any(r[2] != "null" for r in a["before"]):
        bad += 1
        print("  STOP: the first log remembered nothing for this file, so the comparison proves nothing.")
sys.exit(1 if bad else 0)
