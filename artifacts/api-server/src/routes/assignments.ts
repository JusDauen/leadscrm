import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, referralsTable, contactsTable, referralAssignmentHistoryTable } from "@workspace/db";
import { GetReferralParams, AcceptAssignmentBody, DeclineAssignmentBody } from "@workspace/api-zod";
import { enrichReferral } from "./referrals";

const router: IRouter = Router();

router.get("/referrals/:id/assignment-history", async (req, res): Promise<void> => {
  const params = GetReferralParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  // Agent ownership check: agents can only view history for their own referrals
  if (req.appSession?.role === "agent") {
    const [referral] = await db.select({ agentId: referralsTable.agentId }).from(referralsTable).where(eq(referralsTable.id, params.data.id));
    if (!referral || referral.agentId !== req.appSession.contactId) {
      res.status(403).json({ error: "Access denied" });
      return;
    }
  }

  const records = await db
    .select()
    .from(referralAssignmentHistoryTable)
    .where(eq(referralAssignmentHistoryTable.referralId, params.data.id))
    .orderBy(referralAssignmentHistoryTable.createdAt);

  const enriched = await Promise.all(records.map(async r => {
    let agentName = null;
    const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, r.agentId));
    if (agent) agentName = `${agent.firstName} ${agent.lastName}`;

    let assignedByName = null;
    if (r.assignedByContactId) {
      const [by] = await db.select().from(contactsTable).where(eq(contactsTable.id, r.assignedByContactId));
      if (by) assignedByName = `${by.firstName} ${by.lastName}`;
    }

    return {
      id: r.id,
      referralId: r.referralId,
      agentId: r.agentId,
      agentName,
      assignedByContactId: r.assignedByContactId,
      assignedByName,
      action: r.action,
      reason: r.reason,
      createdAt: r.createdAt,
    };
  }));

  res.json(enriched);
});

router.post("/referrals/:id/accept-assignment", async (req, res): Promise<void> => {
  const params = GetReferralParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const bodyParsed = AcceptAssignmentBody.safeParse(req.body);
  if (!bodyParsed.success) {
    res.status(400).json({ error: "agentId is required" });
    return;
  }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, params.data.id));
  if (!referral || !referral.agentId) {
    res.status(404).json({ error: "Referral not found or not assigned" });
    return;
  }

  // For agent sessions, enforce that session.contactId matches the assigned agent
  if (req.appSession?.role === "agent" && req.appSession.contactId !== referral.agentId) {
    res.status(403).json({ error: "Access denied" });
    return;
  }

  if (bodyParsed.data.agentId !== referral.agentId) {
    res.status(403).json({ error: "agentId does not match the assigned agent" });
    return;
  }

  await db.insert(referralAssignmentHistoryTable).values({
    referralId: params.data.id,
    agentId: referral.agentId,
    action: "accepted",
  });

  const [updated] = await db
    .update(referralsTable)
    .set({ acceptedAt: new Date(), updatedAt: new Date() })
    .where(eq(referralsTable.id, params.data.id))
    .returning();

  res.json(await enrichReferral(updated));
});

router.post("/referrals/:id/decline-assignment", async (req, res): Promise<void> => {
  const params = GetReferralParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const bodyParsed = DeclineAssignmentBody.safeParse(req.body);
  if (!bodyParsed.success) {
    res.status(400).json({ error: "agentId and reason are required" });
    return;
  }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, params.data.id));
  if (!referral) {
    res.status(404).json({ error: "Referral not found" });
    return;
  }
  if (!referral.agentId) {
    res.status(400).json({ error: "No agent currently assigned" });
    return;
  }

  // For agent sessions, enforce that session.contactId matches the assigned agent
  if (req.appSession?.role === "agent" && req.appSession.contactId !== referral.agentId) {
    res.status(403).json({ error: "Access denied" });
    return;
  }

  if (bodyParsed.data.agentId !== referral.agentId) {
    res.status(403).json({ error: "agentId does not match the assigned agent" });
    return;
  }

  await db.insert(referralAssignmentHistoryTable).values({
    referralId: params.data.id,
    agentId: referral.agentId,
    action: "declined",
    reason: bodyParsed.data.reason,
  });

  const [updated] = await db
    .update(referralsTable)
    .set({ agentId: null, assignedAt: null, acceptedAt: null, updatedAt: new Date() })
    .where(eq(referralsTable.id, params.data.id))
    .returning();

  res.json(await enrichReferral(updated));
});

export default router;
