# S3 buckets: what we can check and fix (Goal 16, Issue #46)

Read 12 Nov 2026 in the personal lab account, with Prowler (read-only) on 19 buckets. No bucket of other work was changed.

## TL;DR

The Goal 9 rule card already finds S3 problems. Goal 16 adds three fixes for **this project's own two sample buckets**. The other 17 buckets stay **report only**.

## The settings

| Setting | Prowler rule (severity) | In the lab account | Fix here? |
|---|---|---|---|
| Block Public Access on the bucket | `s3_bucket_level_public_access_block` (high) | 2 of 19 fail (one is our sample) | **Yes**: turn all four switches on |
| HTTPS only | `s3_bucket_secure_transport_policy` (medium) | 15 of 19 fail | **Yes**, only on a bucket with no policy yet. A bucket with a policy is left for a person: the bridge does not edit a policy |
| Versioning | `s3_bucket_object_versioning` (medium) | 12 of 19 fail | **Yes**: turn it on (it can be paused later, not removed) |
| Default encryption (SSE-S3) | `s3_bucket_default_encryption` (medium) | 19 of 19 pass | Nothing to fix: AWS turns it on for every new bucket |
| Encryption with a KMS key | `s3_bucket_kms_encryption` (medium) | 18 of 19 fail | **No**: needs a KMS key (new resource, cost). FUTURE row 35 |
| Server access logging | `s3_bucket_server_access_logging_enabled` (medium) | 19 of 19 fail | **No**: needs a log bucket with its own policy. FUTURE row 36 |

The Issue named "encryption" and "logging". Encryption in the plain sense is already on everywhere. Logging and KMS are listed above and stay with a person.

## How the loop works (same as Goal 9)

1. **Check.** Prowler reads the account. A finding is "ours" only when the bucket carries the tag `project=defense-factory` and `Lab=<this lab>`. Prowler gives the tags, so this is known before any write.
2. **Show.** The rule card lists this lab's sample buckets that miss a setting, in plain words. A bucket that has no fix here is listed for a person.
3. **Approve once** for the exact shown list (the list has a fingerprint; a changed list is refused).
4. **Fix**, one call at a time, stop at the first problem. Before each call the bridge reads the bucket's own tags again (not only Prowler's) and the name must start with this lab's sample prefix. After each call it reads the setting back from AWS.
5. **Check again.** Prowler checks the same rules again. A fix is proven only when **both** say so: AWS read-back and Prowler `PASS`. A finding that Prowler no longer lists is not proof.

No new IAM: the bridge role already has `PowerUserAccess`.

## The sample buckets

`lab/lab.sh buckets plant` makes two private buckets in the lab (no object, never public; names `defense-factory-<lab>-sample-a|b-<6 letters from the account>`; tags `project`, `Lab`, `Owner`, `TTL`).

| | Block Public Access | HTTPS only | Versioning |
|---|---|---|---|
| bucket a | off | missing | off |
| bucket b | on | on | off |

"Block Public Access off" does not make the bucket public: no policy and no ACL grants anything. `lab/lab.sh buckets clear`, `lab/lab.sh down` and the janitor delete them (only a bucket with the prefix and both tags) and read back.

## Advisory path

S3 has no CVE style advisory with a "fixed in" version. A notice that names a bucket setting is a rule finding in effect, so it goes through the rule card; a notice alone never closes a row (the notice is one source). Nothing new is needed in the notice flow.

## Milestones (refined after this discovery)

| # | Done when | PR |
|---|---|---|
| 1 | Discovery (this page) and `lab.sh buckets plant/clear` | 1 |
| 2 | The rule card lists this lab's sample buckets that miss a setting; other buckets are report only | 1 |
| 3 | One Approve runs the three bucket fixes, each with a tag check and an AWS read-back | 1 |
| 4 | The proof shows both sources (AWS read-back and Prowler) for each bucket; audit line | 2 |
| 5 | End to end in the lab: plant, check, Approve, fix, check again, other buckets unchanged, delete, read back zero | 2 |
