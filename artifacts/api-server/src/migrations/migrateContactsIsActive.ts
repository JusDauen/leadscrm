import { isNull, sql } from "drizzle-orm";
import { db, contactsTable } from "@workspace/db";
import { logger } from "../lib/logger";

export async function migrateContactsIsActive(): Promise<void> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(contactsTable)
    .where(isNull(contactsTable.isActive));

  if (row.count === 0) {
    logger.info("contacts.is_active backfill: all rows already set — nothing to do");
    return;
  }

  logger.info({ nullCount: row.count }, "contacts.is_active backfill: setting NULL rows to true");
  await db.execute(sql`UPDATE contacts SET is_active = true WHERE is_active IS NULL`);
  logger.info("contacts.is_active backfill complete");
}
