import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { logger } from "../lib/logger";

export async function migrateOfficesContactFields(): Promise<void> {
  const result = await db.execute(sql`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_name = 'offices'
      AND column_name IN ('email', 'phone', 'reply_to')
  `);

  const existingColumns = new Set((result.rows as { column_name: string }[]).map(r => r.column_name));

  const missing = (["email", "phone", "reply_to"] as const).filter(c => !existingColumns.has(c));

  if (missing.length === 0) {
    logger.info("offices contact fields migration: all columns already present — nothing to do");
    return;
  }

  logger.info({ missing }, "offices contact fields migration: adding missing columns");

  for (const col of missing) {
    await db.execute(sql.raw(`ALTER TABLE offices ADD COLUMN IF NOT EXISTS ${col} TEXT`));
    logger.info({ col }, "offices contact fields migration: column added");
  }

  logger.info("offices contact fields migration complete");
}
