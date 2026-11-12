# Estate server (Goal 39)

Node 24+; Hono and built-in node:sqlite. Run `npm ci` then `npm start` here.
Loopback only: 127.0.0.1:4704. DF_ESTATE_PORT and DF_ESTATE_ORIGIN select the server port and allowed local page origin.
Cache: ~/.config/defense-factory/estate-<lab>.sqlite (mode 600, outside Git).
DF_LAB_NAME selects the lab; separate defaults keep inventory, plans and audit isolated.
The earlier global estate.sqlite is kept unchanged; it is not automatically adopted.
DF_ESTATE_DB selects a separate cache; a path inside this checkout is refused, symlinks followed.

GET /estate/facets: the values each filter can take (account, type, finding) and the row count for the mode.
Add a type or a filter in `TYPES` / `FILTERS` in store.ts; see docs/ESTATE_PATTERN.md.

GET /estate/resources: page (1-based), pageSize (1–100), account, type
(S3/SG/IAM/EC2), finding, search, sort, order, mode. MOCK is default;
LIVE stays locked until M5. Results include data and total. Stable identity
tie-break for sorting. Fixed seed: ten accounts, 1,000 S3 and 20 each SG/IAM/EC2
per account. Reopening the cache preserves state.

The Estate tab uses Refine core with the existing Radix/Tailwind appearance.
Start this server alongside `npm run dev` in app/. Other tabs still use their
original bridge and Vite proxy. If the page uses another port, set
DF_ESTATE_ORIGIN to its exact origin. VITE_DF_ESTATE_URL selects the separate
Estate server URL (default http://127.0.0.1:4704).
CI runs Estate on page-port + 6, separately from the sign-in test services.

## Live lab (M5)

`node token.ts` creates ~/.config/defense-factory/estate-token with mode 600;
its value is never printed. The operator reads it locally and pastes it into
Estate's live unlock field. DF_ESTATE_TOKEN_FILE selects another private file.
The token stays only in memory on the page; reload returns to MOCK. Token,
database and sidecars must stay outside Git. Symlink token/cache files are refused.

The default allowed page origins use the selected lab's page port, with both
127.0.0.1 and localhost accepted. An explicit DF_ESTATE_ORIGIN restricts it to that origin.
Start the existing sign-in bridge too. Estate validates its Cognito/passkey
session on every live proposal/approval. A requester (ops) proposes and another
person (manager) approves. Sample identities cannot authorize live work.

Live reads use only profile lab, Singapore. The cache labels each mode and
partitions resources, plans and events. Other inventory is explicitly not
checked. The only live fix is S3 versioning on this worker's sample buckets:
project/worker/name/lifecycle tags and its bucket lock must match. Frozen
revisions and private setting fingerprints must match before apply. A plan
is consumed before AWS writes; an unknown result stops without retry.

Live proof: from the repo root, `DF_ESTATE_LIVE_PROOF=1 bash server/live-e2e.sh`.
It refuses an occupied main lab/port, plants two empty tagged test buckets
through lab/lab.sh under owner g39-estate, runs a real browser with two real
bridge sessions, checks AWS independently, clears the buckets and proves 0.
Only the identity provider is fake (public test credentials); AWS is real.
No Cognito pool, EC2, role or object is created; estimated request cost < USD 0.05.
Private logs and screenshots stay under ~/.AGENTS-temp/defense-factory/g39-live/.
