---
name: Cadence system schema
description: New columns added to follow-up tables for the lead cadence feature
---

## follow_up_plans (new columns)
- `lead_id integer` — links a plan to a lead (nullable; parallel to referral_id / contact_id)
- `start_date timestamptz` — cadence start date; day_offset steps are scheduled relative to this

## follow_up_steps (new columns)
- `channel text` — communication channel: Phone, Text, Email, System, Phone/Text
- `phase text` — cadence phase label, e.g. "Phase 1: Speed to Lead"
- `day_offset integer NOT NULL DEFAULT 0` — days from start_date this step fires
- `touch_number integer` — sequential touch number within the cadence (1-based)
- `completed_by_name text` — resolved display name stored at completion time (denormalized)

## plan_template_steps (new columns)
- `channel text`, `phase text`, `touch_number integer` — same semantics as above; copied to follow_up_steps on assign

## Seeded templates
- "Internet Lead Cadence" — 17 steps / 14 days, 4 phases
- "Incubated Lead Handoff Cadence" — 12 steps / 10 days, 4 phases

**Why:** These columns enable phase-grouped display, channel badges, scheduled dates, and audit trail on the LeadPipeline cadence panel.
