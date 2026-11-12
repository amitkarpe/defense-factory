#!/usr/bin/env python3
"""Goal 13: read the Lambda functions back from AWS, without the bridge, Trivy or OSV.

    functions-readback.py before <file>   writes runtime and code hash of every function that is NOT this lab's sample function, to compare later
    functions-readback.py after <file>    checks this lab's two functions (runtime on 3.13, the library function has new code, the runtime function has the same code) and that other functions are as they were
    functions-readback.py gone            checks that this lab has no sample function and no role stack left

Uses AWS_PROFILE and AWS_REGION from the caller (lab/e2e.sh). Prints this lab's names and counts only: nothing of other work.
"""
import json, os, subprocess, sys

LAB = os.environ.get("DF_LAB_NAME", "worker1")
PREFIX = f"defense-factory-{LAB}-fn-"
STACK = f"defense-factory-{LAB}-fn"


def aws(*args, quiet=False):
    r = subprocess.run(["aws", *args, "--output", "json"], capture_output=True, text=True)
    if r.returncode != 0:
        if quiet:
            return None
        raise SystemExit(f"STOP: aws {' '.join(args[:2])} failed: {r.stderr.strip()[:200]}")
    return json.loads(r.stdout) if r.stdout.strip() else None


def functions():
    rows = aws("lambda", "list-functions", "--query", "Functions[].{n:FunctionName,r:Runtime,s:CodeSha256}") or []
    return {x["n"]: (x["r"], x["s"]) for x in rows}


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    if mode == "before":
        mine = functions()
        json.dump({n: v for n, v in mine.items() if not n.startswith(PREFIX)}, open(sys.argv[2], "w"))
        json.dump({n: v for n, v in mine.items() if n.startswith(PREFIX)}, open(sys.argv[2] + ".mine", "w"))
        print(f"    other work, before: {len(mine) - sum(n.startswith(PREFIX) for n in mine)} functions read; this lab's: {sum(n.startswith(PREFIX) for n in mine)}")
    elif mode == "after":
        now = functions()
        old_rt, old_lib = now.get(PREFIX + "old-runtime"), now.get(PREFIX + "old-library")
        if not (old_rt and old_lib):
            raise SystemExit(f"STOP: expected the two sample functions of lab {LAB}, found {sorted(n for n in now if n.startswith(PREFIX))}")
        for name, (runtime, _) in (("old-runtime", old_rt), ("old-library", old_lib)):
            if runtime != "python3.13":
                raise SystemExit(f"STOP: {PREFIX}{name} runs {runtime}, not python3.13.")
        print(f"    {PREFIX}old-runtime and {PREFIX}old-library both run python3.13")
        if os.path.exists(sys.argv[2] + ".mine"):
            was = json.load(open(sys.argv[2] + ".mine"))
            if was[PREFIX + "old-library"][1] == old_lib[1]:
                raise SystemExit("STOP: the library function has the same code as before.")
            if was[PREFIX + "old-runtime"][1] != old_rt[1]:
                raise SystemExit("STOP: the runtime function's code changed. Only its runtime should move.")
            print("    the library function has new code; the runtime function has the same code")
        before = json.load(open(sys.argv[2]))
        other = {n: list(v) for n, v in now.items() if not n.startswith(PREFIX)}
        changed = [n for n in set(before) | set(other) if before.get(n) != other.get(n)]
        print(f"    other work, after: {len(other)} functions read. Functions that differ from before: {len(changed)}")
        if changed:
            raise SystemExit("STOP: a function of other work changed.")
    elif mode == "gone":
        left = [n for n in functions() if n.startswith(PREFIX)]
        stack = aws("cloudformation", "describe-stacks", "--stack-name", STACK, quiet=True)
        role = aws("iam", "get-role", "--role-name", STACK, quiet=True)
        print(f"    sample functions of lab {LAB} left: {len(left)}; role stack: {1 if stack else 0}; role: {1 if role else 0}")
        if left or stack or role:
            raise SystemExit("STOP: the sample functions, the role stack or the role are still there.")
    else:
        raise SystemExit(__doc__)


main()
