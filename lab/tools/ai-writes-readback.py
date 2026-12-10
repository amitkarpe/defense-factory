#!/usr/bin/env python3
"""Goal B2 (#449): "the AI path writes nothing", read back from AWS's own record (CloudTrail), without the bridge.

    ai-writes-readback.py <window start, ISO> <window end, ISO> <roles file> <run start, ISO> <bridge session name> [<lab name>]

Step 4p saved the window in which the AI read three sample notices. Here, at step 6t, CloudTrail's management-event history is asked for
every call that is not read-only (ReadOnly=false) in that window, and the calls of the AI reader's two roles (named, one per line, in the
roles file that reader-role-denies.sh wrote) and of the bridge role are counted. The rule: 0.
Two kinds of call are left out of that count, and only these (#449, the architect's diagnosis): (1) logs:CreateLogStream by a reader role into a log
group that starts with /aws/bedrock-agentcore/runtimes/ (AgentCore's own logging, one stream per invoke: the runtime writes it, not the model);
(2) ssm:SendCommand by the bridge role whose documentName is exactly defense-factory-lab-<lab name>-<kind>, kind one of check-packages, scan-oss, health
or scan-now (the same rule as ai-path-snapshot.sh: they change no package or setting). CloudTrail marks every SendCommand as a write. Without a lab
name, (2) leaves out nothing. Everything else counts: update-packages, undo-update, another lab's document, any SendCommand by a reader role, a log
stream outside that prefix, any other call. The left-out calls are counted in the answer.
The positive control: the same question over the whole run (from the run start to now) must find a write by THIS lab's bridge session (the
manager's session that made the fix, named in the last argument, as trail-readback.py does): parallel labs share the bridge role, so a write of
another lab's session proves nothing about this one. A question that cannot see this lab's bridge writes proves nothing.
The window check stays strict: every session of the bridge role counts, and the reader's roles.
CloudTrail shows an event some minutes after the call (up to 15). A window that closed less than 15 minutes ago is waited for (DF_TRAIL_LAG, in
seconds, default 900); a "0" read earlier would prove nothing. This wait is its own and is not the throttling retry of lookup().
For the reader roles, 0 rests on the spec: AgentCore invokes are data events, not in CloudTrail.
CloudTrail logs management events only. Writes to S3 objects and DynamoDB items are data events (not logged by default): the policy check
of reader-role-denies.sh covers them. A missing window or roles file ends with exit 3 (the step was not run), never as a pass.
Uses AWS_PROFILE from the caller (lab/e2e.sh); the regions are the fixed list REGIONS, not AWS_REGION. DF_AWS_COMMAND and DF_TRAIL_WAIT as in trail-readback.py. Names and counts only.
"""
import calendar, json, os, re, subprocess, sys, time

BRIDGE = "defense-factory-bridge"
TRIES = 3
# CloudTrail records a global service (IAM, STS) write in us-east-1, not in the lab's own region: both are read, a fixed list of two, no region scan.
REGIONS = ("ap-southeast-1", "us-east-1")


def lookup(start, end):
    """Every management write (ReadOnly=false) between two times, in each of REGIONS (an event seen in both is counted once)."""
    seen = {}
    for region in REGIONS:
        for e in lookup_in(region, start, end):
            seen[e.get("eventID") or id(e)] = e
    return list(seen.values())


def lookup_in(region, start, end):
    """One region's writes. A throttled call is tried again; anything else ends the run with AWS's words."""
    wait = float(os.environ.get("DF_TRAIL_WAIT", "5"))
    cmd = [os.environ.get("DF_AWS_COMMAND") or "aws", "cloudtrail", "lookup-events", "--region", region, "--lookup-attributes", "AttributeKey=ReadOnly,AttributeValue=false",
           "--start-time", start, "--end-time", end, "--max-items", "5000", "--output", "json"]
    for attempt in range(1, TRIES + 1):
        done = subprocess.run(cmd, capture_output=True, text=True)
        if done.returncode == 0:
            return [json.loads(e["CloudTrailEvent"]) for e in json.loads(done.stdout).get("Events", [])]
        said = (done.stderr or "").strip()
        if attempt < TRIES and ("Throttl" in said or "Rate exceeded" in said):
            print(f"    CloudTrail refused the lookup in {region} (try {attempt} of {TRIES}); waiting {wait:g} s", flush=True)
            time.sleep(wait)
            wait *= 3
            continue
        print(f"    CloudTrail lookup failed in {region} (try {attempt} of {TRIES}): {said}", file=sys.stderr)
        sys.exit(2)


def by(events, roles, session=None):
    """The events made by a session of one of these roles (an assumed-role arn ends .../assumed-role/<role>/<session>);
    with a session name, only the events of that one session."""
    arn = lambda e: e.get("userIdentity", {}).get("arn", "")
    return [e for e in events if any(f":assumed-role/{r}/" in arn(e) and (session is None or arn(e).endswith(f"/{session}")) for r in roles)]


CHECK_KINDS = "check-packages|scan-oss|health|scan-now|listeners|libraries|shield-read"
RUNTIME_LOGS = "/aws/bedrock-agentcore/runtimes/"


def left_out(e, readers, lab):
    """True for the two kinds of call that change nothing the AI path could have caused (see the top of this file); False for every other call."""
    arn = e.get("userIdentity", {}).get("arn", "")
    params = e.get("requestParameters") or {}
    name = e.get("eventName")
    if name == "CreateLogStream" and by([e], readers):
        return str(params.get("logGroupName", "")).startswith(RUNTIME_LOGS)
    if name == "SendCommand" and by([e], [BRIDGE]) and re.fullmatch(r"[a-z][a-z0-9]{1,11}", lab or ""):
        return re.fullmatch(f"defense-factory-lab-{lab}-({CHECK_KINDS})", str(params.get("documentName", ""))) is not None
    return False


def settle(end):
    """CloudTrail is up to 15 minutes behind: wait until the window's end plus that lag (own wait, not the throttling retry)."""
    ready = calendar.timegm(time.strptime(end, "%Y-%m-%dT%H:%M:%SZ")) + float(os.environ.get("DF_TRAIL_LAG", "900"))
    left = ready - time.time()
    if left > 0:
        print(f"    CloudTrail shows an event up to 15 minutes late: waiting {left:.0f} s for the window to settle", flush=True)
        time.sleep(left)


def main():
    try:
        start, end, roles_file, run_start, session = sys.argv[1:6]
        lab = sys.argv[6] if len(sys.argv) > 6 else ""
        readers = [r.strip() for r in open(roles_file).read().split() if r.strip()]
    except (ValueError, OSError):
        print("    not run: the window of step 4p, the reader's role names or the bridge session name are missing", file=sys.stderr)
        return 3
    if not readers:
        print("    not run: no reader role name was saved", file=sys.stderr)
        return 3
    try:
        settle(end)
    except ValueError:
        print(f"    not run: the window end '{end}' is not a time", file=sys.stderr)
        return 3
    print(f"    regions read: {', '.join(REGIONS)}", flush=True)
    in_window = by(lookup(start, end), readers + [BRIDGE])
    window = [e for e in in_window if not left_out(e, readers, lab)]
    skipped = len(in_window) - len(window)
    if window:
        names = sorted({e.get("eventName", "?") for e in window})
        who = sorted({e.get("userIdentity", {}).get("arn", "").split("assumed-role/")[-1] for e in window})
        print(f"    AWS CloudTrail, {start} to {end}: {len(window)} calls that change something by the reader's roles or the bridge role: {', '.join(names)} (by {', '.join(who)}); left out as no change: {skipped}", file=sys.stderr)
        return 1
    control = by(lookup(run_start, time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())), [BRIDGE], session)
    if not control:
        print(f"    AWS CloudTrail: no write by the bridge session {session} in the whole run, so the question cannot see this lab's bridge writes: no proof either way", file=sys.stderr)
        return 1
    print(f"    AWS CloudTrail, while the AI read the notices ({start} to {end}): 0 calls that change something by the reader's "
          f"{len(readers)} roles or the bridge role (left out as no change: {skipped}, AgentCore's own log streams and this lab's check commands). The same question over the whole run sees {len(control)} by the bridge session {session} (the fixes): it can see them")
    return 0


if __name__ == "__main__":
    sys.exit(main())
