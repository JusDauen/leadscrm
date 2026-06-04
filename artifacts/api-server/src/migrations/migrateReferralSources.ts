import { eq, sql } from "drizzle-orm";
import { db, referralSourcesTable, contactsTable, referralsTable } from "@workspace/db";
import { logger } from "../lib/logger";

export async function migrateReferralSources(): Promise<void> {
  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(referralSourcesTable);

  if (countRow.count > 0) {
    logger.info({ count: countRow.count }, "referral_sources already populated — skipping migration");
    return;
  }

  const legacySources = await db
    .select()
    .from(contactsTable)
    .where(eq(contactsTable.type, "referral_source"));

  if (legacySources.length === 0) {
    logger.info("No legacy referral_source contacts found — nothing to migrate");
    return;
  }

  logger.info({ count: legacySources.length }, "Migrating legacy referral_source contacts to referral_sources table");

  const idMap = new Map<number, number>();

  for (const contact of legacySources) {
    const name = `${contact.firstName} ${contact.lastName}`.trim();
    const [inserted] = await db
      .insert(referralSourcesTable)
      .values({
        name,
        type: "brand/office",
        defaultFeePercent: contact.defaultFeePercent ?? undefined,
        notes: contact.notes ?? undefined,
        isActive: true,
      })
      .returning({ id: referralSourcesTable.id });
    idMap.set(contact.id, inserted.id);
    logger.info({ oldId: contact.id, newId: inserted.id, name }, "Migrated referral source contact");
  }

  let updatedCount = 0;
  for (const [oldId, newId] of idMap) {
    const result = await db
      .update(referralsTable)
      .set({ referralSourceId: newId })
      .where(eq(referralsTable.referralSourceId, oldId));
    updatedCount += (result as unknown as { rowCount: number }).rowCount ?? 0;
  }

  logger.info({ updatedCount }, "Migration complete: referral source IDs updated on referrals");
}
