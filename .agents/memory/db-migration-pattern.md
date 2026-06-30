---
name: DB migration pattern
description: How to run schema migrations in this project
---

## Pattern
Always use direct `psql "$DATABASE_URL" << 'SQL' ... SQL` with `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`.
Never use `pnpm --filter @workspace/db run push` — that's dev-only and not always safe.
Always update the Drizzle schema file (`lib/db/src/schema/*.ts`) to match in lockstep.

**Why:** The project has no migration framework (no drizzle-kit migrate); schema changes are applied manually and the Drizzle schema is the source of truth for TypeScript types.

**How to apply:** Any time a new column is needed: (1) ALTER TABLE with IF NOT EXISTS, (2) update schema file, (3) run `pnpm run typecheck:libs` to confirm.
