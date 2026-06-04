import { Router, type IRouter } from "express";
import { eq, count, and, gte, lte, inArray, desc } from "drizzle-orm";
import { db, contactsTable, referralsTable, communicationsTable, feesTable, activityLogsTable, officesTable } from "@workspace/db";
import {
  GetDashboardSummaryResponse,
  GetRecentActivityResponse,
  GetFeeSummaryResponse,
  GetReferralPipelineResponse,
} from "@workspace/api-zod";
import { requireAdmin } from "../middleware/auth";

const router: IRouter = Router();

router.get("/dashboard/summary", async (req, res): Promise<void> => {
  const session = req.appSession!;

  if (session.role === "agent" && session.contactId) {
    // Scoped to agent's own referrals only
    const agentRefs = await db
      .select({ status: referralsTable.status, dealValue: referralsTable.dealValue })
      .from(referralsTable)
      .where(eq(referralsTable.agentId, session.contactId));
    const total = agentRefs.length;
    const active = agentRefs.filter(r => r.status === "active").length;
    const dealValue = agentRefs.reduce((s, r) => s + (r.dealValue ? parseFloat(r.dealValue) : 0), 0);
    res.json(GetDashboardSummaryResponse.parse({ totalReferrals: total, activeReferrals: active, totalContacts: 0, totalFeesOwed: 0, totalFeesPaid: 0, totalDealValue: dealValue, overdueFeesCount: 0 }));
    return;
  }

  const [totalReferrals] = await db.select({ count: count() }).from(referralsTable);
  const [activeReferrals] = await db.select({ count: count() }).from(referralsTable).where(eq(referralsTable.status, "active"));
  const [totalContacts] = await db.select({ count: count() }).from(contactsTable);

  const fees = await db.select({ status: feesTable.status, amount: feesTable.amount }).from(feesTable);

  let totalFeesOwed = 0;
  let totalFeesPaid = 0;
  let overdueFeesCount = 0;

  for (const fee of fees) {
    const amount = parseFloat(fee.amount);
    if (fee.status === "pending") totalFeesOwed += amount;
    if (fee.status === "overdue") { totalFeesOwed += amount; overdueFeesCount++; }
    if (fee.status === "paid") totalFeesPaid += amount;
  }

  const referrals = await db.select({ dealValue: referralsTable.dealValue }).from(referralsTable);
  const totalDealValue = referrals.reduce((sum, r) => sum + (r.dealValue ? parseFloat(r.dealValue) : 0), 0);

  res.json(GetDashboardSummaryResponse.parse({
    totalReferrals: totalReferrals.count,
    activeReferrals: activeReferrals.count,
    totalContacts: totalContacts.count,
    totalFeesOwed,
    totalFeesPaid,
    totalDealValue,
    overdueFeesCount,
  }));
});

router.get("/dashboard/recent-activity", async (req, res): Promise<void> => {
  const session = req.appSession!;
  const agentFilter = (session.role === "agent" && session.contactId)
    ? eq(referralsTable.agentId, session.contactId)
    : undefined;

  const recentReferrals = await db
    .select({ id: referralsTable.id, title: referralsTable.title, status: referralsTable.status, createdAt: referralsTable.createdAt })
    .from(referralsTable)
    .where(agentFilter)
    .orderBy(referralsTable.createdAt)
    .limit(5);

  const recentComms = await db
    .select({ id: communicationsTable.id, type: communicationsTable.type, subject: communicationsTable.subject, createdAt: communicationsTable.createdAt })
    .from(communicationsTable)
    .orderBy(communicationsTable.createdAt)
    .limit(5);

  const recentContacts = await db
    .select({ id: contactsTable.id, firstName: contactsTable.firstName, lastName: contactsTable.lastName, createdAt: contactsTable.createdAt })
    .from(contactsTable)
    .orderBy(contactsTable.createdAt)
    .limit(3);

  const recentFees = await db
    .select({ id: feesTable.id, status: feesTable.status, amount: feesTable.amount, createdAt: feesTable.createdAt })
    .from(feesTable)
    .orderBy(feesTable.createdAt)
    .limit(3);

  const activities = [
    ...recentReferrals.map(r => ({
      id: `referral-${r.id}`,
      type: "referral_created" as const,
      description: `Referral "${r.title}" created`,
      entityId: r.id,
      createdAt: r.createdAt,
    })),
    ...recentComms.map(c => ({
      id: `comm-${c.id}`,
      type: "communication_logged" as const,
      description: `${c.type.charAt(0).toUpperCase() + c.type.slice(1)} logged: "${c.subject}"`,
      entityId: c.id,
      createdAt: c.createdAt,
    })),
    ...recentContacts.map(c => ({
      id: `contact-${c.id}`,
      type: "contact_created" as const,
      description: `Contact ${c.firstName} ${c.lastName} added`,
      entityId: c.id,
      createdAt: c.createdAt,
    })),
    ...recentFees.map(f => ({
      id: `fee-${f.id}`,
      type: f.status === "paid" ? "fee_paid" as const : "fee_created" as const,
      description: f.status === "paid" ? `Fee of $${parseFloat(f.amount).toFixed(2)} marked paid` : `Fee of $${parseFloat(f.amount).toFixed(2)} created`,
      entityId: f.id,
      createdAt: f.createdAt,
    })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 10);

  res.json(GetRecentActivityResponse.parse(activities));
});

router.get("/dashboard/fee-summary", requireAdmin, async (_req, res): Promise<void> => {
  const fees = await db.select({ status: feesTable.status, amount: feesTable.amount }).from(feesTable);

  const summary = { pending: 0, paid: 0, overdue: 0, waived: 0 };
  for (const fee of fees) {
    const amount = parseFloat(fee.amount);
    if (fee.status in summary) summary[fee.status as keyof typeof summary] += amount;
  }

  res.json(GetFeeSummaryResponse.parse(summary));
});

router.get("/dashboard/referral-pipeline", requireAdmin, async (_req, res): Promise<void> => {
  const statuses = ["pending", "active", "closed", "lost"] as const;
  const referrals = await db.select({ status: referralsTable.status, dealValue: referralsTable.dealValue }).from(referralsTable);

  const pipeline = statuses.map(status => {
    const filtered = referrals.filter(r => r.status === status);
    return {
      status,
      count: filtered.length,
      totalValue: filtered.reduce((sum, r) => sum + (r.dealValue ? parseFloat(r.dealValue) : 0), 0),
    };
  });

  res.json(GetReferralPipelineResponse.parse(pipeline));
});

// ---- Pipeline view ----
router.get("/dashboard/pipeline", async (req, res): Promise<void> => {
  const session = req.appSession!;
  const { stage, agentId, officeId, brand, leadSource, dateFrom, dateTo } = req.query;

  // Agents are always scoped to their own referrals
  if (session.role === "agent" && session.contactId) {
    req.query.agentId = String(session.contactId);
  }

  const allReferrals = await db
    .select({
      id: referralsTable.id,
      title: referralsTable.title,
      stage: referralsTable.stage,
      leadSource: referralsTable.leadSource,
      leadType: referralsTable.leadType,
      agentId: referralsTable.agentId,
      assignedAt: referralsTable.assignedAt,
      firstContactAt: referralsTable.firstContactAt,
      projectedCloseDate: referralsTable.projectedCloseDate,
      receivedAt: referralsTable.receivedAt,
      stageChangedAt: referralsTable.stageChangedAt,
    })
    .from(referralsTable);

  const agents = await db
    .select({ id: contactsTable.id, firstName: contactsTable.firstName, lastName: contactsTable.lastName, officeId: contactsTable.officeId })
    .from(contactsTable)
    .where(eq(contactsTable.type, "agent"));

  const offices = await db.select({ id: officesTable.id, name: officesTable.name, brand: officesTable.brand, state: officesTable.state }).from(officesTable);

  // Get latest activity per referral
  const latestActivity = await db
    .select({ referralId: activityLogsTable.referralId, loggedAt: activityLogsTable.loggedAt })
    .from(activityLogsTable)
    .orderBy(desc(activityLogsTable.loggedAt));

  const latestActivityMap = new Map<number, Date>();
  for (const a of latestActivity) {
    if (!latestActivityMap.has(a.referralId)) {
      latestActivityMap.set(a.referralId, new Date(a.loggedAt));
    }
  }

  const agentMap = new Map(agents.map(a => [a.id, a]));
  const officeMap = new Map(offices.map(o => [o.id, o]));
  const now = new Date();
  const msPerDay = 86400_000;

  // Show all stages — pipeline covers the full lifecycle including closed won/dead
  let referrals = [...allReferrals];

  if (stage) referrals = referrals.filter(r => r.stage === stage);
  if (agentId) referrals = referrals.filter(r => r.agentId === parseInt(String(agentId)));
  if (leadSource) referrals = referrals.filter(r => r.leadSource === leadSource);
  if (dateFrom) referrals = referrals.filter(r => r.receivedAt && new Date(r.receivedAt) >= new Date(String(dateFrom)));
  if (dateTo) referrals = referrals.filter(r => r.receivedAt && new Date(r.receivedAt) <= new Date(String(dateTo)));
  if (officeId || brand) {
    referrals = referrals.filter(r => {
      if (!r.agentId) return false;
      const agent = agentMap.get(r.agentId);
      if (!agent?.officeId) return false;
      const office = officeMap.get(agent.officeId);
      if (!office) return false;
      if (officeId && office.id !== parseInt(String(officeId))) return false;
      if (brand && office.brand !== brand) return false;
      return true;
    });
  }

  const result = referrals.map(r => {
    const agent = r.agentId ? agentMap.get(r.agentId) : null;
    const office = agent?.officeId ? officeMap.get(agent.officeId) : null;
    const lastActivityAt = latestActivityMap.get(r.id) ?? null;
    const daysSinceAssignment = r.assignedAt ? (now.getTime() - new Date(r.assignedAt).getTime()) / msPerDay : null;
    const daysSinceLastActivity = lastActivityAt ? (now.getTime() - lastActivityAt.getTime()) / msPerDay : (r.assignedAt ? daysSinceAssignment : null);
    const daysSinceLastStageChange = r.stageChangedAt ? (now.getTime() - new Date(r.stageChangedAt).getTime()) / msPerDay : null;
    const isStale = daysSinceLastActivity !== null && daysSinceLastActivity >= 7;
    const isInternetLead = r.leadSource === "internet/e-commerce";
    const isOverdueAssignment = isInternetLead && !r.firstContactAt && daysSinceAssignment !== null && daysSinceAssignment >= 3;
    const isNearDeadlineAssignment = isInternetLead && !r.firstContactAt && daysSinceAssignment !== null && daysSinceAssignment > 2 && daysSinceAssignment < 3;
    // Only flag past projected close if no activity in 3+ days (avoids flagging actively-worked leads)
    const isPastProjectedClose = r.projectedCloseDate
      ? (now > new Date(r.projectedCloseDate) && (daysSinceLastActivity === null || daysSinceLastActivity >= 3))
      : false;
    return {
      id: r.id,
      title: r.title,
      stage: r.stage,
      leadSource: r.leadSource ?? null,
      leadType: r.leadType ?? null,
      agentId: r.agentId ?? null,
      agentName: agent ? `${agent.firstName} ${agent.lastName}` : null,
      officeId: office?.id ?? null,
      officeName: office?.name ?? null,
      brand: office?.brand ?? null,
      daysSinceAssignment: daysSinceAssignment !== null ? Math.round(daysSinceAssignment * 10) / 10 : null,
      daysSinceLastActivity: daysSinceLastActivity !== null ? Math.round(daysSinceLastActivity * 10) / 10 : null,
      daysSinceLastStageChange: daysSinceLastStageChange !== null ? Math.round(daysSinceLastStageChange * 10) / 10 : null,
      isStale,
      isOverdueAssignment,
      isNearDeadlineAssignment,
      isPastProjectedClose,
      receivedAt: r.receivedAt?.toISOString() ?? null,
      assignedAt: r.assignedAt?.toISOString() ?? null,
      projectedCloseDate: r.projectedCloseDate?.toISOString() ?? null,
      lastActivityAt: lastActivityAt?.toISOString() ?? null,
    };
  });

  res.json(result);
});

// ---- Office rollup ----
router.get("/dashboard/office-rollup", requireAdmin, async (_req, res): Promise<void> => {
  const referrals = await db
    .select({ id: referralsTable.id, stage: referralsTable.stage, agentId: referralsTable.agentId, assignedAt: referralsTable.assignedAt, closedAt: referralsTable.closedAt })
    .from(referralsTable);

  const agents = await db
    .select({ id: contactsTable.id, officeId: contactsTable.officeId })
    .from(contactsTable)
    .where(eq(contactsTable.type, "agent"));

  const offices = await db.select({ id: officesTable.id, name: officesTable.name, brand: officesTable.brand, state: officesTable.state }).from(officesTable);

  const agentOfficeMap = new Map(agents.map(a => [a.id, a.officeId]));
  const officeMap = new Map(offices.map(o => [o.id, o]));
  const msPerDay = 86400_000;

  type OfficeBucket = {
    officeName: string; brand: string; state: string;
    agentIds: Set<number>; totalLeads: number; closeDays: number[];
    byStage: Record<string, number>;
  };
  const buckets = new Map<number, OfficeBucket>();

  for (const r of referrals) {
    const officeId = r.agentId ? agentOfficeMap.get(r.agentId) : null;
    if (!officeId) continue;
    const office = officeMap.get(officeId);
    if (!office) continue;
    if (!buckets.has(officeId)) {
      buckets.set(officeId, { officeName: office.name, brand: office.brand, state: office.state, agentIds: new Set(), totalLeads: 0, closeDays: [], byStage: {} });
    }
    const b = buckets.get(officeId)!;
    b.totalLeads++;
    if (r.agentId) b.agentIds.add(r.agentId);
    b.byStage[r.stage] = (b.byStage[r.stage] ?? 0) + 1;
    if (r.stage === "closed won" && r.assignedAt && r.closedAt) {
      b.closeDays.push((new Date(r.closedAt).getTime() - new Date(r.assignedAt).getTime()) / msPerDay);
    }
  }

  const result = offices
    .filter(o => buckets.has(o.id))
    .map(o => {
      const b = buckets.get(o.id)!;
      return {
        officeId: o.id,
        officeName: b.officeName,
        brand: b.brand,
        state: b.state,
        totalLeads: b.totalLeads,
        activeAgentCount: b.agentIds.size,
        avgDaysToClose: b.closeDays.length > 0 ? Math.round((b.closeDays.reduce((a, v) => a + v, 0) / b.closeDays.length) * 10) / 10 : null,
        byStage: b.byStage,
      };
    })
    .sort((a, b) => b.totalLeads - a.totalLeads);

  res.json(result);
});

// ---- Activity feed ----
router.get("/dashboard/activity-feed", async (req, res): Promise<void> => {
  const session = req.appSession!;

  // If agent, scope to their own referrals
  let allowedReferralIds: number[] | null = null;
  if (session.role === "agent" && session.contactId) {
    const ownRefs = await db
      .select({ id: referralsTable.id })
      .from(referralsTable)
      .where(eq(referralsTable.agentId, session.contactId));
    allowedReferralIds = ownRefs.map(r => r.id);
    if (allowedReferralIds.length === 0) { res.json([]); return; }
  }

  const logs = await db
    .select({
      id: activityLogsTable.id,
      referralId: activityLogsTable.referralId,
      contactType: activityLogsTable.contactType,
      loggedAt: activityLogsTable.loggedAt,
      note: activityLogsTable.note,
      outcome: activityLogsTable.outcome,
      stageAtTime: activityLogsTable.stageAtTime,
      loggedByName: activityLogsTable.loggedByName,
    })
    .from(activityLogsTable)
    .where(allowedReferralIds ? inArray(activityLogsTable.referralId, allowedReferralIds) : undefined)
    .orderBy(desc(activityLogsTable.loggedAt))
    .limit(50);

  if (logs.length === 0) {
    res.json([]);
    return;
  }

  const referralIds = [...new Set(logs.map(l => l.referralId))];
  const referrals = await db
    .select({ id: referralsTable.id, title: referralsTable.title, agentId: referralsTable.agentId })
    .from(referralsTable)
    .where(inArray(referralsTable.id, referralIds));

  const agents = await db
    .select({ id: contactsTable.id, firstName: contactsTable.firstName, lastName: contactsTable.lastName })
    .from(contactsTable)
    .where(eq(contactsTable.type, "agent"));

  const referralMap = new Map(referrals.map(r => [r.id, r]));
  const agentMap = new Map(agents.map(a => [a.id, a]));

  const result = logs.map(l => {
    const referral = referralMap.get(l.referralId);
    const agent = referral?.agentId ? agentMap.get(referral.agentId) : null;
    return {
      id: l.id,
      referralId: l.referralId,
      referralTitle: referral?.title ?? `Referral #${l.referralId}`,
      agentName: agent ? `${agent.firstName} ${agent.lastName}` : (l.loggedByName ?? null),
      contactType: l.contactType,
      loggedAt: new Date(l.loggedAt).toISOString(),
      note: l.note,
      outcome: l.outcome,
      stageAtTime: l.stageAtTime ?? null,
    };
  });

  res.json(result);
});

export default router;
