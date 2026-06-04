---
name: Referral sources migration
description: How legacy referral_source contacts were migrated to the dedicated referral_sources table, and the idempotency contract.
---

## Rule
The startup migration (`artifacts/api-server/src/migrations/migrateReferralSources.ts`) runs every boot but is idempotent: it checks `count(*) from referral_sources` and exits immediately if > 0.

**Why:** Contacts with `type = 'referral_source'` were the original referral source entity. Task #30 replaced them with a dedicated `referral_sources` table. To avoid breaking existing data, a one-shot migration copies those contacts on first boot and re-points `referrals.referral_source_id` to the new IDs.

**How to apply:**
- Do NOT re-run or call the migration manually; it is purely startup-driven.
- If the `referral_sources` table already has rows (normal state after first boot), the migration is a no-op.
- `enrichReferral` and auto-fee generation in `referrals.ts` now query `referralSourcesTable`, never `contactsTable`, for the source entity. `referralSourceName` comes from `source.name`; `referralSourceType` from `source.type`.
- The `referralSourceId` column on `referrals` still points to `referral_sources.id` (after migration). There is no FK constraint in the DB to allow the migration update to succeed without cascading issues.
