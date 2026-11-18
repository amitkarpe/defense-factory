#!/bin/bash
# Defense Factory: lab 2 goes down every night (Issue #475). The reaper pattern of aws-factory (decision 0006), for lab 2 only.
#
#   lab/nightly-down.sh            Deletes what lab 2 holds (hosts, then the disks that are free), saves each definition first,
#                                  reads lab 2 back, and fails if a delete failed or anything is left.
#   lab/nightly-down.sh report     Only lists. Changes nothing.
#
# It is the thin wrapper of lab/tools/lab2-reaper.py: that script touches only a host or a disk with BOTH tags project=defense-factory
# and Lab=lab2. Other images, servers and disks in the account are read-only input. A protect tag keeps an item.
# Lab 2 reaches AWS only through the OIDC step of lab/workflows/lab2-nightly-down.yml (23:00 SGT). No profile, no SSO.
# Needs in the environment: DF_LAB2_ACCOUNT (the account lab 2 may run in; never printed) and, for delete, DF_LAB2_SAVE (a folder or
# an s3:// prefix for the definitions). The output has resource ids and names only: no account number, no ARN.
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
mode="${1:-delete}"
case "$mode" in report | delete) ;; *) echo "STOP: say report or delete (default delete)." >&2; exit 2 ;; esac
echo "$(TZ=Asia/Singapore date +%H:%M:%S) SGT Lab 2 nightly $mode: start."
python3 "$HERE/tools/lab2-reaper.py" "$mode"
rc=$?
if [ "$rc" = 0 ]; then echo "$(TZ=Asia/Singapore date +%H:%M:%S) SGT Lab 2 nightly $mode: done."
else echo "$(TZ=Asia/Singapore date +%H:%M:%S) SGT Lab 2 nightly $mode: FAILED (exit $rc). Look at the list above; a failed delete or something left is not a green run." >&2; fi
exit "$rc"
