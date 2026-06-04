import { Router, type IRouter } from "express";
import { isNotNull, eq, and } from "drizzle-orm";
import { db, referralsTable, contactsTable } from "@workspace/db";

const router: IRouter = Router();

function parseAgentIdQuery(query: Record<string, unknown>): number | undefined {
  const raw = query["agentId"];
  if (raw === undefined || raw === null || raw === "") return undefined;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

async function getPendingAssignments(agentId?: number) {
  const condition = agentId
    ? and(isNotNull(referralsTable.agentId), eq(referralsTable.agentId, agentId))
    : isNotNull(referralsTable.agentId);

  const rows = await db.select().from(referralsTable).where(condition);
  return rows.filter(r => r.acceptedAt === null);
}

router.get("/notifications/unread-count", async (req, res): Promise<void> => {
  // Admins see all pending; agents scoped to their own contactId
  const session = req.appSession;
  const agentId = session?.role === "agent" && session.contactId !== null
    ? session.contactId
    : parseAgentIdQuery(req.query as Record<string, unknown>);
  const pending = await getPendingAssignments(agentId);
  res.json({ count: pending.length });
});

router.get("/notifications", async (req, res): Promise<void> => {
  // Agents are always scoped to their own contactId; admins may filter by query param
  const session = req.appSession;
  const agentId = session?.role === "agent" && session.contactId !== null
    ? session.contactId
    : parseAgentIdQuery(req.query as Record<string, unknown>);
  const pending = await getPendingAssignments(agentId);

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
