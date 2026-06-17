import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { randomUUID } from "crypto";
import {
  db,
  referralUpdateRequestsTable,
  referralUpdatesTable,
  referralsTable,
  contactsTable,
  followUpPlansTable,
  followUpStepsTable,
  agentUpdateQueueTable,
} from "@workspace/db";

const router: IRouter = Router();

const VALID_UPDATE_STATUSES = ["on_track", "needs_attention", "blocked", "completed", "lost"] as const;
type UpdateStatus = typeof VALID_UPDATE_STATUSES[number];

function formatName(c: { firstName: string; lastName: string }) {
  return `${c.firstName} ${c.lastName}`;
}

function isValidUpdateStatus(s: unknown): s is UpdateStatus {
  return typeof s === "string" && (VALID_UPDATE_STATUSES as readonly string[]).includes(s);
}

router.get("/referrals/:id/update-requests", async (req, res): Promise<void> => {
  const referralId = parseInt(req.params.id, 10);
  if (isNaN(referralId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const requests = await db
    .select()
    .from(referralUpdateRequestsTable)
    .where(eq(referralUpdateRequestsTable.referralId, referralId))
    .orderBy(referralUpdateRequestsTable.createdAt);

  const withNames = await Promise.all(requests.map(async (r) => {
    const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, r.agentId));
    const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, r.referralId));
    return {
      ...r,
      agentName: agent ? formatName(agent) : null,
      referralTitle: referral?.title ?? null,
    };
  }));

  res.json(withNames);
});

router.post("/referrals/:id/update-requests", async (req, res): Promise<void> => {
  const referralId = parseInt(req.params.id, 10);
  if (isNaN(referralId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, referralId));
  if (!referral) { res.status(404).json({ error: "Referral not found" }); return; }
  if (!referral.agentId) { res.status(400).json({ error: "No agent assigned to this referral" }); return; }

  const message = typeof req.body?.message === "string" ? req.body.message : null;

  const token = randomUUID();
  const [request] = await db.insert(referralUpdateRequestsTable).values({
    referralId,
    agentId: referral.agentId,
    token,
    status: "pending",
    message,
  }).returning();

  const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));

  res.status(201).json({
    ...request,
    agentName: agent ? formatName(agent) : null,
    referralTitle: referral.title,
  });
});

router.get("/referrals/:id/updates", async (req, res): Promise<void> => {
  const referralId = parseInt(req.params.id, 10);
  if (isNaN(referralId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const updates = await db
    .select()
    .from(referralUpdatesTable)
    .where(eq(referralUpdatesTable.referralId, referralId))
    .orderBy(referralUpdatesTable.createdAt);

  const withNames = await Promise.all(updates.map(async (u) => {
    const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, u.agentId));
    return { ...u, agentName: agent ? formatName(agent) : null };
  }));

  res.json(withNames);
});

router.get("/update-requests/:token", async (req, res): Promise<void> => {
  const { token } = req.params;

  const [request] = await db
    .select()
    .from(referralUpdateRequestsTable)
    .where(eq(referralUpdateRequestsTable.token, token));

  if (!request) { res.status(404).json({ error: "Update request not found" }); return; }

  const [[referral], [agent], [existingUpdate], [pendingQueueItem]] = await Promise.all([
    db.select().from(referralsTable).where(eq(referralsTable.id, request.referralId)),
    db.select().from(contactsTable).where(eq(contactsTable.id, request.agentId)),
    db.select().from(referralUpdatesTable).where(eq(referralUpdatesTable.requestId, request.id)),
    db.select().from(agentUpdateQueueTable).where(
      and(
        eq(agentUpdateQueueTable.requestId, request.id),
        eq(agentUpdateQueueTable.status, "pending"),
      )
    ),
  ]);

  // Load the active follow-up plan for this referral (if any)
  let followUpPlan = null;
  if (referral?.id) {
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

      followUpPlan = {
        ...plan,
        steps,
        totalSteps: steps.length,
        completedSteps,
      };
    }
  }

  res.json({
    id: request.id,
    token: request.token,
    status: request.status,
    message: request.message,
    referralId: request.referralId,
    referralTitle: referral?.title ?? "",
    referralDescription: referral?.description ?? null,
    referralStatus: referral?.status ?? "",
    referralStage: referral?.stage ?? null,
    agentId: request.agentId,
    agentName: agent ? formatName(agent) : "",
    agentEmail: agent?.email ?? "",
    alreadySubmitted: !!existingUpdate || !!pendingQueueItem || request.status === "submitted",
    createdAt: request.createdAt,
    followUpPlan,
  });
});

router.post("/update-requests/:token/submit", async (req, res): Promise<void> => {
  const { token } = req.params;

  const [request] = await db
    .select()
    .from(referralUpdateRequestsTable)
    .where(eq(referralUpdateRequestsTable.token, token));

  if (!request) { res.status(404).json({ error: "Update request not found" }); return; }
  if (request.status === "submitted") { res.status(409).json({ error: "Already submitted" }); return; }

  // Check if already in queue (pending review)
  const [existing] = await db
    .select()
    .from(agentUpdateQueueTable)
    .where(and(
      eq(agentUpdateQueueTable.requestId, request.id),
      eq(agentUpdateQueueTable.status, "pending"),
    ));
  if (existing) { res.status(409).json({ error: "Already submitted" }); return; }

  const { currentStatus, progressNotes, nextSteps, expectedCloseDate, blockers, stepCompletions, newStage, stageAnswers } = req.body ?? {};

  if (!isValidUpdateStatus(currentStatus)) {
    res.status(400).json({ error: "Invalid or missing currentStatus" }); return;
  }
  if (!progressNotes || typeof progressNotes !== "string" || progressNotes.trim().length < 1) {
    res.status(400).json({ error: "progressNotes is required" }); return;
  }

  const validStages = [
    "initial contact", "needs assessment", "showing/meeting scheduled",
    "under contract", "closed won", "closed dead",
  ];

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, request.referralId));
  const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, request.agentId));

  // Queue for admin review instead of applying immediately
  await db.insert(agentUpdateQueueTable).values({
    referralId: request.referralId,
    agentId: request.agentId,
    source: "update_request",
    requestId: request.id,
    referralTitle: referral?.title ?? null,
    agentName: agent ? formatName(agent) : null,
    currentStatus,
    progressNotes: progressNotes.trim(),
    nextSteps: nextSteps ?? null,
    expectedCloseDate: expectedCloseDate ?? null,
    blockers: blockers ?? null,
    newStage: (newStage && typeof newStage === "string" && validStages.includes(newStage)) ? newStage : null,
    stageAnswers: stageAnswers && typeof stageAnswers === "object" ? JSON.stringify(stageAnswers) : null,
    stepCompletions: Array.isArray(stepCompletions) && stepCompletions.length > 0
      ? JSON.stringify(stepCompletions)
      : null,
    status: "pending",
  });

  // Mark the request as submitted so the agent can't re-submit
  await db
    .update(referralUpdateRequestsTable)
    .set({ status: "submitted", updatedAt: new Date() })
    .where(eq(referralUpdateRequestsTable.id, request.id));

  req.log.info({ requestId: request.id, referralId: request.referralId }, "Update request queued for admin review");

  res.status(201).json({ queued: true, message: "Your update has been received and is pending review." });
});

export default router;
