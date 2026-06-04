---
name: Referral sources migration
description: Why referral_sources was introduced and the idempotency contract for promoting legacy data.
---

## Rule
The startup migration is **keyed by unresolved foreign keys**, not by table emptiness. It checks which `referrals.referralSourceId` values have no matching row in `referral_sources`, looks those IDs up in the contacts table, and migrates only the missing entries — wrapped in a single DB transaction. It runs to completion **before** the HTTP server accepts traffic.

**Why:** An empty-table guard fails if migration partially runs (some rows inserted, then crash) — subsequent boots see a non-empty table and skip, leaving some referrals with broken source resolution. The FK-resolution approach is safe to re-run at any time.

**How to apply:**
- Enrichment and auto-fee generation query `referralSourcesTable` exclusively for source entity data.
- `DELETE /referral-sources/:id` archives (sets `isActive = false`) instead of hard-deleting, so existing referrals retain a resolvable source reference.
- No DB-level FK constraint on `referrals.referral_source_id` — intentional to allow the migration to update IDs without cascading complications.
