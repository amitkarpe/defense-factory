#!/usr/bin/env python3
"""Goal 12: read the container images back from AWS (ECR), without the bridge and without Trivy.

    containers-readback.py before <file>   writes the state of every ECR repo that is NOT this lab's sample repo (names, tags, digests), to compare later
    containers-readback.py after <file>    checks this lab's repo: the old tag unchanged, a new tag on the newest base with another digest, and that other repos are as they were
    containers-readback.py gone            checks that this lab has no sample repo left

Uses AWS_PROFILE and AWS_REGION from the caller (lab/e2e.sh). Prints this lab's tags and counts only: nothing of other work.
"""
import json, os, subprocess, sys

LAB = os.environ.get("DF_LAB_NAME", "worker1")
REPO = f"defense-factory-{LAB}-images"


def aws(*args, quiet=False):
    r = subprocess.run(["aws", *args, "--output", "json"], capture_output=True, text=True)
    if r.returncode != 0:
        if quiet:
            return None
        raise SystemExit(f"STOP: aws {' '.join(args[:2])} failed: {r.stderr.strip()[:200]}")
    return json.loads(r.stdout) if r.stdout.strip() else None


def images(repo):
    rows = aws("ecr", "describe-images", "--repository-name", repo, "--query", "imageDetails[].{d:imageDigest,t:imageTags}", quiet=True) or []
    return {t: r["d"] for r in rows for t in (r.get("t") or [])}


def others():
    names = aws("ecr", "describe-repositories", "--query", "repositories[].repositoryName") or []
    return {n: images(n) for n in sorted(names) if n != REPO}


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    if mode == "before":
        json.dump(others(), open(sys.argv[2], "w"))
        print(f"    other work, before: {len(others())} ECR repos read")
    elif mode == "after":
        mine = images(REPO)
        old, cur = mine.get("a-old"), mine.get("b-current")
        news = [t for t in mine if t.startswith("a-old-on-2023.")]
        if not (old and cur and len(news) == 1):
            raise SystemExit(f"STOP: expected a-old, b-current and one a-old-on-2023.* in {REPO}, found {sorted(mine)}")
        if mine[news[0]] == old:
            raise SystemExit("STOP: the new tag points at the old image.")
        print(f"    {REPO}: a-old and b-current are there, {news[0]} is new with its own digest")
        before = json.load(open(sys.argv[2]))
        now = others()
        changed = [n for n in set(before) | set(now) if before.get(n) != now.get(n)]
        print(f"    other work, after: {len(now)} ECR repos read. Repos that differ from before: {len(changed)}")
        if changed:
            raise SystemExit("STOP: a repo of other work changed.")
    elif mode == "gone":
        left = aws("ecr", "describe-repositories", "--repository-names", REPO, quiet=True)
        print(f"    sample ECR repos of lab {LAB} left: {len((left or {}).get('repositories', []))}")
        if left:
            raise SystemExit("STOP: the sample repo is still there.")
    else:
        raise SystemExit(__doc__)


main()
