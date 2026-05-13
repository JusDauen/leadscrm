import { Router, type IRouter } from "express";
import { eq, count, sum } from "drizzle-orm";
import { db, contactsTable, referralsTable, communicationsTable, feesTable } from "@workspace/db";
import {
  GetDashboardSummaryResponse,
  GetRecentActivityResponse,
  GetFeeSummaryResponse,
  GetReferralPipelineResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/dashboard/summary", async (_req, res): Promise<void> => {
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

router.get("/dashboard/recent-activity", async (_req, res): Promise<void> => {
  const recentReferrals = await db
    .select({ id: referralsTable.id, title: referralsTable.title, status: referralsTable.status, createdAt: referralsTable.createdAt })
    .from(referralsTable)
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

router.get("/dashboard/fee-summary", async (_req, res): Promise<void> => {
  const fees = await db.select({ status: feesTable.status, amount: feesTable.amount }).from(feesTable);

  const summary = { pending: 0, paid: 0, overdue: 0, waived: 0 };
  for (const fee of fees) {
    const amount = parseFloat(fee.amount);
    if (fee.status in summary) summary[fee.status as keyof typeof summary] += amount;
  }

  res.json(GetFeeSummaryResponse.parse(summary));
});

router.get("/dashboard/referral-pipeline", async (_req, res): Promise<void> => {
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

export default router;
