# Estate server (Goal 39)

Node 24+; Hono and built-in node:sqlite. Run `npm ci` then `npm start` here.
Loopback only: 127.0.0.1:4704. DF_ESTATE_PORT and DF_ESTATE_ORIGIN select the server port and allowed local page origin.
Cache: ~/.config/defense-factory/estate.sqlite (mode 600, outside Git).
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
