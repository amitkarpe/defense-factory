#!/usr/bin/env python3
"""Lab 2 nightly reaper (Issue #475). The pattern of aws-factory decision 0006 (release/reaper.py), for lab 2 only.

  lab2-reaper.py report            read lab 2's hosts and disks, print the list as JSON
  lab2-reaper.py delete            the same, then delete what is lab 2's: hosts first, then the disks that are left. Each definition is saved first.
  lab2-reaper.py report --raw DIR  read instances.json and volumes.json from DIR (offline test; `delete` never works on saved files)

What it touches: a host or a disk that carries BOTH tags project=defense-factory and Lab=lab2. Everything else in the account (the
existing images, servers and disks) is read-only input: it is never listed, never changed. Never deleted: tag protect, do-not-delete,
TTL=keep or cleanup=do-not-delete (listed as retain-protected). Lab 2 lives one day, so there is no wait after the TTL date: every
other host and unattached disk is a candidate. After the deletes it waits for the hosts, reads lab 2 back, and a candidate left makes the run fail.
Like the aws-factory reaper: one failed delete does not stop the others, and a failed delete is not a green run (exit 1).

It runs on the runner of aws-factory's aws.yml (started by lab/nightly-down.sh through `gh workflow run`). That workflow signs in with OIDC and
signs in to its own account, so this script binds the run to lab 2's account itself (review of #478): it reads the account from STS and
needs DF_LAB2_ACCOUNT_SHA256, the sha256 of lab 2's account number, to match. A missing or different value stops the run before any
read or delete. Only the hash is passed around (it comes from a private file on the Mac, outside Git); no account number is in this script.
Where the definitions go before a delete: DF_LAB2_SAVE (a folder, or an s3:// prefix); by default the evidence bucket of the
caller's own account (the name is built from the account at run time), under defense-factory/lab2/deleted/. When a definition cannot be
saved, that item is not deleted and the run fails. The output has resource ids and names only: no account number, no ARN.
"""
import datetime
import hashlib
import json
import os
import re
import subprocess
import sys

PROJECT, LAB = 'defense-factory', 'lab2'
REGION = os.environ.get('AWS_REGION') or 'ap-southeast-1'
TODAY = datetime.datetime.now(datetime.timezone.utc).date()
# The filters of this lab's own resources: the project tag and Lab=lab2 (both).
OWN = [f'Name=tag:project,Values={PROJECT}', f'Name=tag:Lab,Values={LAB}']
LIVE = 'pending,running,stopping,stopped'
DEFAULT_SAVE_BUCKET = 's3://ami-factory-codebuild-evidence-dev-{account}-{region}'   # the evidence bucket aws-factory's reaper uses; built at run time


def aws(*args):
    out = subprocess.run(['aws', *args, '--region', REGION, '--output', 'json'], check=True, capture_output=True, text=True).stdout
    return json.loads(out) if out.strip() else {}


def clean(text):
    """No account number and no ARN in anything printed (an AWS error can carry both)."""
    return re.sub(r'arn:aws[a-z-]*:\S*', '<arn>', re.sub(r'\d{12}', '<account>', str(text)))


def tags(item):
    return {t['Key']: t['Value'] for t in item.get('Tags', [])}


def owned(t):
    """Belongs to lab 2: both tags. The filters ask for it; this checks the answer again."""
    return t.get('project') == PROJECT and t.get('Lab') == LAB


def protected(t):
    return any(k in t for k in ('protect', 'do-not-delete')) or t.get('TTL') == 'keep' or t.get('cleanup') == 'do-not-delete'


def read():
    """Lab 2's hosts (not terminated) and disks, from AWS."""
    instances = [i for r in aws('ec2', 'describe-instances', '--filters', *OWN, f'Name=instance-state-name,Values={LIVE}')['Reservations'] for i in r['Instances']]
    volumes = aws('ec2', 'describe-volumes', '--filters', *OWN)['Volumes']
    return instances, volumes


def report(instances, volumes):
    rows = []
    for i in instances:
        t = tags(i)
        if i['State']['Name'] == 'terminated' or not owned(t):
            continue
        row = {'kind': 'instance', 'id': i['InstanceId'], 'state': i['State']['Name'], 'name': t.get('Name', '-')}
        rows.append({**row, 'decision': 'retain-protected', 'reason': 'protect, do-not-delete or TTL=keep'} if protected(t)
                    else {**row, 'decision': 'cleanup-candidate', 'reason': 'nightly: lab 2 lives one day'})
    for v in volumes:
        t = tags(v)
        if v['Attachments'] or not owned(t):
            continue   # a disk that a host holds goes with its host, or is a candidate on the next read
        row = {'kind': 'volume', 'id': v['VolumeId'], 'state': v['State'], 'name': t.get('Name', '-'), 'size_gib': v['Size']}
        rows.append({**row, 'decision': 'retain-protected', 'reason': 'protect or do-not-delete'} if protected(t)
                    else {**row, 'decision': 'cleanup-candidate', 'reason': 'nightly: unattached disk of lab 2'})
    return rows


def save(definition, key):
    """The definition goes to DF_LAB2_SAVE first, so a delete can be rebuilt. A folder, or an s3:// prefix."""
    where = os.environ['DF_LAB2_SAVE'].rstrip('/')
    body = json.dumps(definition, default=str, indent=1)
    if where.startswith('s3://'):
        subprocess.run(['aws', 's3', 'cp', '-', f'{where}/{TODAY}/{key}.json', '--only-show-errors', '--region', REGION], input=body, check=True, capture_output=True, text=True)
        return f'{TODAY}/{key}.json'   # the bucket name holds the account number: only the key is printed
    os.makedirs(f'{where}/{TODAY}', exist_ok=True)
    path = f'{where}/{TODAY}/{key}.json'
    with open(path, 'w') as f:
        f.write(body)
    return f'{TODAY}/{key}.json'


def delete(rows):
    """Delete the candidates of lab 2, never a protected one. The item is read again first: the row can be minutes old."""
    done = []
    for r in rows:
        if r['decision'] != 'cleanup-candidate':
            continue
        try:
            if r['kind'] == 'instance':
                before = aws('ec2', 'describe-instances', '--instance-ids', r['id'])
                now = before['Reservations'][0]['Instances'][0]
                if now['State']['Name'] == 'terminated' or protected(tags(now)) or not owned(tags(now)):
                    continue
            else:
                before = aws('ec2', 'describe-volumes', '--volume-ids', r['id'])
                now = before['Volumes'][0]
                if now['Attachments'] or protected(tags(now)) or not owned(tags(now)):
                    continue
            where = save(before, r['id'])
            aws('ec2', 'terminate-instances', '--instance-ids', r['id']) if r['kind'] == 'instance' else aws('ec2', 'delete-volume', '--volume-id', r['id'])
            done.append({'id': r['id'], 'kind': r['kind'], 'name': r['name'], 'definition': where})
        except Exception as e:   # one failure must not stop the others
            why = (e.stderr or '').strip() if isinstance(e, subprocess.CalledProcessError) else str(e)
            done.append({'id': r['id'], 'kind': r['kind'], 'error': clean(why or e)[:200]})
    return done


def wait_gone(done):
    ids = [d['id'] for d in done if d['kind'] == 'instance' and 'error' not in d]
    if ids:
        subprocess.run(['aws', 'ec2', 'wait', 'instance-terminated', '--instance-ids', *ids, '--region', REGION], check=True, capture_output=True)


def main(argv):
    if len(argv) < 2 or argv[1] not in ('report', 'delete'):
        print(__doc__)
        return 2
    if '--raw' in argv:
        if argv[1] == 'delete':
            raise SystemExit('FAILED: delete never works on saved files')
        d = argv[argv.index('--raw') + 1]
        instances = [i for r in json.load(open(f'{d}/instances.json'))['Reservations'] for i in r['Instances']]
        print(json.dumps({'date': str(TODAY), 'lab': LAB, 'rows': report(instances, json.load(open(f'{d}/volumes.json'))['Volumes'])}, indent=1))
        return 0
    # Bind the run to lab 2's account before anything is read or deleted. The number stays in memory.
    want = os.environ.get('DF_LAB2_ACCOUNT_SHA256', '').strip().lower()
    if not re.fullmatch(r'[0-9a-f]{64}', want):
        print('STOP: DF_LAB2_ACCOUNT_SHA256 is not set (the sha256 of the lab 2 account number). Nothing was read or changed.')
        return 1
    who = subprocess.run(['aws', 'sts', 'get-caller-identity', '--query', 'Account', '--output', 'text'], check=True, capture_output=True, text=True).stdout.strip()
    if hashlib.sha256(who.encode()).hexdigest() != want:
        print('STOP: this is not the lab 2 account (the account hash does not match). Nothing was read or changed.')
        return 1
    if argv[1] == 'delete' and not os.environ.get('DF_LAB2_SAVE'):
        os.environ['DF_LAB2_SAVE'] = f'{DEFAULT_SAVE_BUCKET.format(account=who, region=REGION)}/defense-factory/lab2/deleted'   # the number stays in memory
    rows = report(*read())
    deleted = None
    left = None
    if argv[1] == 'delete':
        deleted = delete(rows)                       # hosts and the disks that are free now
        wait_gone(deleted)
        deleted += delete(report(*read()))           # the disks that the hosts held, free now
        left = [r for r in report(*read()) if r['decision'] == 'cleanup-candidate']   # the read-back: nothing of lab 2 should be left
    print(json.dumps({'date': str(TODAY), 'lab': LAB, 'rows': rows, 'deleted': deleted, 'left': left,
                      'summary': {d: sum(1 for r in rows if r['decision'] == d) for d in sorted({r['decision'] for r in rows})}}, indent=1))
    failed = bool(deleted) and any('error' in x for x in deleted)
    return 1 if failed or left else 0   # a failed delete, or something left, is not a green run


if __name__ == '__main__':
    sys.exit(main(sys.argv))
