---
name: Nullable contactId in communications table
description: communications.contact_id was made nullable so client messages can be stored without a CRM contact record
---

The `contact_id` column in the `communications` table is nullable (ALTER TABLE communications ALTER COLUMN contact_id DROP NOT NULL was run).

**Why:** Client leads are stored on the referral (clientEmail, clientPhone) not as separate contact records. Outbound messages to clients needed a communication log entry without requiring a contact_id.

**How to apply:** Any code that calls `eq(contactsTable.id, c.contactId)` must guard: `c.contactId != null ? await db.select()...where(eq(contactsTable.id, c.contactId)) : [undefined]`. The Drizzle insert no longer requires contactId — omit it for client messages.
