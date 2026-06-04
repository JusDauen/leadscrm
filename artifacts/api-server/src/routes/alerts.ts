import { Router, type IRouter } from "express";
import { db, referralsTable, remindersTable, contactsTable, activityLogsTable } from "@workspace/db";
import { eq, and, lt, isNull, isNotNull, lte, desc } from "drizzle-orm";
import { getSession } from "../lib/session";

const router: IRouter = Router();

interface Alert {
  id: string;
  type: string;
  severity: "info" | "warning" | "critical";
  message: string;
  referralId?: number;
  referralTitle?: string;
  referralStage?: string | null;
}

const MS_PER_DAY = 86_400_000;

router.get("/alerts", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  const now = new Date();
  const agentAlerts: Alert[] = [];
  const adminAlerts: Alert[] = [];

  // ---- AGENT ALERTS ----
  if (session.role === "agent" && session.contactId) {
    const cid = session.contactId;

    // New assignment: assigned to this agent, acceptedAt is null
    const newAssignments = await db
      .select({ id: referralsTable.id, title: referralsTable.title, stage: referralsTable.stage, assignedAt: referralsTable.assignedAt })
      .from(referralsTable)
      .where(and(eq(referralsTable.agentId, cid), isNull(referralsTable.acceptedAt)));
    for (const r of newAssignments) {
      agentAlerts.push({
        id: `new-assign-${r.id}`,
        type: "new_assignment",
        severity: "info",
        message: `New lead assigned: awaiting your acceptance`,
        referralId: r.id,
        referralTitle: r.title,
        referralStage: r.stage,
      });
    }

    // Overdue tasks: reminders for this contact that are pending and past due
    const overdueTasks = await db
      .select({ id: remindersTable.id, title: remindersTable.title, referralId: remindersTable.referralId })
      .from(remindersTable)
      .where(and(
        eq(remindersTable.contactId, cid),
        eq(remindersTable.status, "pending"),
        lt(remindersTable.dueDate, now),
      ));
    for (const t of overdueTasks) {
      agentAlerts.push({
        id: `task-overdue-${t.id}`,
        type: "task_overdue",
        severity: "warning",
        message: `Task overdue: "${t.title}"`,
        referralId: t.referralId ?? undefined,
      });
    }

    // Approaching stale: 5+ days since last activity (2-day warning before 7-day stale)
    const myLeads = await db
      .select({ id: referralsTable.id, title: referralsTable.title, stage: referralsTable.stage, assignedAt: referralsTable.assignedAt })
      .from(referralsTable)
      .where(and(
        eq(referralsTable.agentId, cid),
        isNotNull(referralsTable.assignedAt),
      ));

    if (myLeads.length > 0) {
      const leadIds = myLeads.map(r => r.id);
      const latestActivities = await Promise.all(
        leadIds.map(id =>
          db.select({ loggedAt: activityLogsTable.loggedAt })
            .from(activityLogsTable)
            .where(eq(activityLogsTable.referralId, id))
            .orderBy(desc(activityLogsTable.loggedAt))
            .limit(1)
            .then(rows => ({ id, loggedAt: rows[0]?.loggedAt ?? null }))
        )
      );
      for (const { id, loggedAt } of latestActivities) {
        const lead = myLeads.find(r => r.id === id);
        if (!lead) continue;
        const since = loggedAt ?? lead.assignedAt;
        if (!since) continue;
        const days = (now.getTime() - new Date(since).getTime()) / MS_PER_DAY;
        if (days >= 5 && days < 7) {
          agentAlerts.push({
            id: `approaching-stale-${id}`,
            type: "approaching_stale",
            severity: "warning",
            message: `No activity for ${Math.floor(days)} days — will go stale in ${7 - Math.floor(days)} day${7 - Math.floor(days) !== 1 ? "s" : ""}`,
            referralId: id,
            referralTitle: lead.title,
            referralStage: lead.stage,
          });
        }
      }
    }
  }

  // ---- ADMIN ALERTS ----
  if (session.role === "admin") {
    const oneDayAgo = new Date(now.getTime() - MS_PER_DAY);
    const sevenDaysAgo = new Date(now.getTime() - 7 * MS_PER_DAY);
    const openStages = ["initial contact", "needs assessment", "showing/meeting scheduled", "under contract"];

    // Unaccepted leads: agent assigned, acceptedAt null, assignedAt > 24h ago
    const unaccepted = await db
      .select({ id: referralsTable.id, title: referralsTable.title, stage: referralsTable.stage, assignedAt: referralsTable.assignedAt })
      .from(referralsTable)
      .where(and(
        isNotNull(referralsTable.agentId),
        isNull(referralsTable.acceptedAt),
        lte(referralsTable.assignedAt, oneDayAgo),
      ));
    for (const r of unaccepted) {
      adminAlerts.push({
        id: `unaccepted-${r.id}`,
        type: "unaccepted_lead",
        severity: "warning",
        message: `Agent has not accepted assignment for 24+ hours`,
        referralId: r.id,
        referralTitle: r.title,
        referralStage: r.stage,
      });
    }

    // Stale leads: 7+ days no activity (active leads only)
    const activeReferrals = await db
      .select({ id: referralsTable.id, title: referralsTable.title, stage: referralsTable.stage, assignedAt: referralsTable.assignedAt })
      .from(referralsTable)
      .where(and(
        isNotNull(referralsTable.agentId),
        isNotNull(referralsTable.assignedAt),
      ));

    if (activeReferrals.length > 0) {
      const latestActivities = await Promise.all(
        activeReferrals.map(r =>
          db.select({ loggedAt: activityLogsTable.loggedAt })
            .from(activityLogsTable)
            .where(eq(activityLogsTable.referralId, r.id))
            .orderBy(desc(activityLogsTable.loggedAt))
            .limit(1)
            .then(rows => ({ id: r.id, loggedAt: rows[0]?.loggedAt ?? null }))
        )
      );
      for (const { id, loggedAt } of latestActivities) {
        const ref = activeReferrals.find(r => r.id === id);
        if (!ref) continue;
        const since = loggedAt ?? ref.assignedAt;
        if (!since) continue;
        const days = (now.getTime() - new Date(since).getTime()) / MS_PER_DAY;
        if (days >= 7) {
          adminAlerts.push({
            id: `stale-${id}`,
            type: "stale_lead",
            severity: "warning",
            message: `No activity for ${Math.floor(days)} days`,
            referralId: id,
            referralTitle: ref.title,
            referralStage: ref.stage,
          });
        }
      }
    }

    // Past projected close: stage is open, projectedCloseDate has passed
    const pastClose = await db
      .select({ id: referralsTable.id, title: referralsTable.title, projectedCloseDate: referralsTable.projectedCloseDate, stage: referralsTable.stage })
      .from(referralsTable)
      .where(and(
        isNotNull(referralsTable.projectedCloseDate),
        lte(referralsTable.projectedCloseDate, now),
      ));
    for (const r of pastClose) {
      if (!openStages.includes(r.stage ?? "")) continue;
      adminAlerts.push({
        id: `past-close-${r.id}`,
        type: "past_projected_close",
        severity: "critical",
        message: `Projected close date has passed with no resolution`,
        referralId: r.id,
        referralTitle: r.title,
        referralStage: r.stage,
      });
    }
  }

  res.json({
    agentAlerts,
    adminAlerts,
    total: agentAlerts.length + adminAlerts.length,
  });
});

export default router;
