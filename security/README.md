# Security PoCs

Proof-of-concept scripts for the findings in [`../SECURITY-REVIEW.md`](../SECURITY-REVIEW.md).

> ⚠️ Run these **only against a disposable test Supabase project** you own — never against
> production. They use the public `anon` key, exactly like any anonymous visitor.

## Setup

```bash
cd security
export SUPABASE_URL="https://YOUR-PROJECT.supabase.co"
export SUPABASE_ANON_KEY="sb_publishable_..."     # the public anon key, NOT service_role
npm init -y && npm install xlsx@0.18.5             # only 02 needs xlsx
```

Seed the test project first by running `../supabase/reviews.sql` then
`../supabase/admin-schema.sql` in the Supabase SQL Editor.

## Scripts

| Script | Demonstrates | Run before/after the fix |
|--------|--------------|--------------------------|
| `01-attack-v1.cjs` | V1 — price tampering, no-validation, order forgery/flood | **before** `security-fixes.sql` |
| `02-csv-injection.cjs` | V2 — formula injection in the Excel export (offline) | any time |
| `03-verify-fixes.cjs` | V1 closed — direct insert revoked, `place_order` recomputes | **after** `security-fixes.sql` |

```bash
node 01-attack-v1.cjs        # expect: tampered + forged orders ACCEPTED (201)
# ... apply supabase/security-fixes.sql in the dashboard ...
node 03-verify-fixes.cjs     # expect: direct insert 401, place_order discards client total
```
