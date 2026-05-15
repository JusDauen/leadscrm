import { Router, type IRouter } from "express";
import { isNotNull, eq } from "drizzle-orm";
import { db, referralsTable, contactsTable } from "@workspace/db";

const router: IRouter = Router();

async function getPendingAssignments() {
  const rows = await db
    .select()
    .from(referralsTable)
    .where(isNotNull(referralsTable.agentId));

  return rows.filter(r => r.acceptedAt === null);
}

router.get("/notifications/unread-count", async (_req, res): Promise<void> => {
  const pending = await getPendingAssignments();
  res.json({ count: pending.length });
});

router.get("/notifications", async (_req, res): Promise<void> => {
  const pending = await getPendingAssignments();

  const enriched = await Promise.all(pending.map(async r => {
    let agentName = null;
    if (r.agentId) {
      const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, r.agentId));
      if (agent) agentName = `${agent.firstName} ${agent.lastName}`;
    }
    return {
      id: r.id,
      title: r.title,
      agentId: r.agentId!,
      agentName,
      assignedAt: r.assignedAt,
      leadSource: r.leadSource,
      createdAt: r.createdAt,
    };
  }));

  res.json(enriched);
});

export default router;
