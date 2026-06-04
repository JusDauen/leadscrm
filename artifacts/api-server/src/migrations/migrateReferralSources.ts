import { eq, inArray, sql } from "drizzle-orm";
import { db, referralSourcesTable, contactsTable, referralsTable } from "@workspace/db";
import { logger } from "../lib/logger";

export async function migrateReferralSources(): Promise<void> {
  const usedRows = await db
    .selectDistinct({ id: referralsTable.referralSourceId })
    .from(referralsTable);

  if (usedRows.length === 0) {
    logger.info("No referrals found — referral source migration not needed");
    return;
  }

  const usedIds = usedRows.map(r => r.id);

  const existingSources = await db
    .select({ id: referralSourcesTable.id })
    .from(referralSourcesTable)
    .where(inArray(referralSourcesTable.id, usedIds));

  const resolvedIds = new Set(existingSources.map(s => s.id));
  const unresolvedIds = usedIds.filter(id => !resolvedIds.has(id));

  if (unresolvedIds.length === 0) {
    logger.info("All referral source IDs already resolve to referral_sources — nothing to migrate");
    return;
  }

  logger.info({ unresolvedIds }, "Found unresolved referral source IDs; looking up legacy contacts");

  const legacyContacts = await db
    .select()
    .from(contactsTable)
    .where(inArray(contactsTable.id, unresolvedIds));

  if (legacyContacts.length === 0) {
    logger.warn({ unresolvedIds }, "Unresolved referral source IDs not found in contacts — orphaned references, no migration possible");
    return;
  }

  await db.transaction(async tx => {
    const idMap = new Map<number, number>();

    for (const contact of legacyContacts) {
      const name = `${contact.firstName} ${contact.lastName}`.trim();
      const [inserted] = await tx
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

    for (const [oldId, newId] of idMap) {
      await tx
        .update(referralsTable)
        .set({ referralSourceId: newId })
        .where(eq(referralsTable.referralSourceId, oldId));
    }
  });

  const [orphanRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(referralsTable)
    .leftJoin(referralSourcesTable, eq(referralsTable.referralSourceId, referralSourcesTable.id))
    .where(sql`${referralSourcesTable.id} IS NULL`);

  if (orphanRow.count > 0) {
    logger.error({ orphanedCount: orphanRow.count }, "Migration complete but orphaned referrals remain — manual inspection required");
  } else {
    logger.info("Referral source migration complete: all references resolved");
  }
}
