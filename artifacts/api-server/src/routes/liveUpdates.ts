import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import {
  db,
  referralsTable,
  contactsTable,
  feesTable,
  referralSourcesTable,
  followUpPlansTable,
  followUpStepsTable,
  agentUpdateQueueTable,
} from "@workspace/db";

const router: IRouter = Router();

const VALID_STATUSES = ["on_track", "needs_attention", "blocked", "completed", "lost"] as const;
type UpdateStatus = typeof VALID_STATUSES[number];

function isValidStatus(s: unknown): s is UpdateStatus {
  return typeof s === "string" && (VALID_STATUSES as readonly string[]).includes(s);
}

function formatName(c: { firstName: string; lastName: string }) {
  return `${c.firstName} ${c.lastName}`;
}

// GET /live/:token — referral context for the living link form (public)
router.get("/live/:token", async (req, res): Promise<void> => {
  const { token } = req.params;

  const [referral] = await db
    .select()
    .from(referralsTable)
    .where(eq(referralsTable.liveUpdateToken, token));

  if (!referral) { res.status(404).json({ error: "Link not found or not yet active" }); return; }
  if (!referral.agentId) { res.status(400).json({ error: "No agent assigned" }); return; }

  const [[agent], [source], rawFees] = await Promise.all([
    db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId!)),
    db.select().from(referralSourcesTable).where(eq(referralSourcesTable.id, referral.referralSourceId)),
    db.select().from(feesTable).where(eq(feesTable.referralId, referral.id)),
  ]);

  const primaryFee = rawFees.find(f => f.type === "referral_fee") ?? rawFees[0] ?? null;
  const clientName = [referral.clientFirstName, referral.clientLastName].filter(Boolean).join(" ") || null;

  // Load the active follow-up plan (if any)
  let followUpPlan = null;
  const [plan] = await db
    .select()
    .from(followUpPlansTable)
    .where(and(
      eq(followUpPlansTable.referralId, referral.id),
      eq(followUpPlansTable.status, "active"),
    ));

  if (plan) {
    const steps = await db
      .select()
      .from(followUpStepsTable)
      .where(eq(followUpStepsTable.planId, plan.id))
      .orderBy(followUpStepsTable.sortOrder);

    const completedSteps = steps.filter(s => s.status === "completed" || s.status === "skipped").length;
    followUpPlan = { ...plan, steps, totalSteps: steps.length, completedSteps };
  }

  res.json({
    referralId: referral.id,
    referralTitle: referral.title,
    referralDescription: referral.description ?? null,
    referralStatus: referral.status,
    referralStage: referral.stage ?? null,
    agentId: referral.agentId,
    agentName: agent ? formatName(agent) : "",
    agentEmail: agent?.email ?? null,
    clientName,
    clientType: referral.clientType ?? null,
    referralSourceName: source?.name ?? null,
    feeAmount: primaryFee?.amount ? parseFloat(primaryFee.amount) : null,
    feePayableTo: primaryFee?.payableTo ?? null,
    tenureMonths: referral.tenureMonths ?? 24,
    followUpPlan,
  });
});

// POST /live/:token/submit — queue the update for admin review
router.post("/live/:token/submit", async (req, res): Promise<void> => {
  const { token } = req.params;

  const [referral] = await db
    .select()
    .from(referralsTable)
    .where(eq(referralsTable.liveUpdateToken, token));

  if (!referral) { res.status(404).json({ error: "Link not found or not yet active" }); return; }
  if (!referral.agentId) { res.status(400).json({ error: "No agent assigned" }); return; }

  const {
    currentStatus, progressNotes, nextSteps, expectedCloseDate, blockers,
    newStage, stageAnswers, stepCompletions,
  } = req.body ?? {};

  if (!isValidStatus(currentStatus)) {
    res.status(400).json({ error: "Invalid or missing currentStatus" }); return;
  }
  if (!progressNotes || typeof progressNotes !== "string" || progressNotes.trim().length < 1) {
    res.status(400).json({ error: "progressNotes is required" }); return;
  }

  const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId!));

  await db.insert(agentUpdateQueueTable).values({
    referralId: referral.id,
    agentId: referral.agentId!,
    source: "live_update",
    requestId: null,
    referralTitle: referral.title,
    agentName: agent ? formatName(agent) : null,
    currentStatus,
    progressNotes: progressNotes.trim(),
    nextSteps: nextSteps ?? null,
    expectedCloseDate: expectedCloseDate ?? null,
    blockers: blockers ?? null,
    newStage: newStage ?? null,
    stageAnswers: stageAnswers ? JSON.stringify(stageAnswers) : null,
    stepCompletions: stepCompletions ? JSON.stringify(stepCompletions) : null,
    status: "pending",
  });

  req.log.info({ referralId: referral.id, agentId: referral.agentId, newStage: newStage ?? null }, "Live update queued for admin review");

  res.status(201).json({ queued: true, message: "Your update has been received and is pending review." });
});

export default router;
