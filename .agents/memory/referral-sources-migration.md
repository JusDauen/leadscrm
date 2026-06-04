---
name: Referral sources migration
description: Idempotent startup migration that promotes legacy contact records to the dedicated referral_sources table.
---

## Rule
A startup migration runs every boot but is idempotent: it checks whether `referral_sources` is empty and exits immediately if it already has rows.

**Why:** The original data model stored referral-sending entities as `contacts` with `type = 'referral_source'`. A dedicated `referral_sources` table was introduced to give them proper named-entity semantics (name, type enum, default fee %, website, active flag). The migration promotes those contacts automatically on first boot so no manual data entry is needed.

**How to apply:**
- The migration is startup-driven only — never call it manually.
- `enrichReferral` and auto-fee generation query `referralSourcesTable`, never `contactsTable`, for the source entity. `referralSourceName` = `source.name`; `referralSourceType` = `source.type`.
- `DELETE /referral-sources/:id` archives (sets `isActive = false`) rather than hard-deleting, preserving referential integrity for existing referrals.
- The `referral_source_id` column on `referrals` has no DB-level FK constraint — this was intentional to allow the migration update to succeed without cascading complications.
