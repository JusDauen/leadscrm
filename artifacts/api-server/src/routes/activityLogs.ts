import { Router, type IRouter } from "express";
import { eq, desc, and } from "drizzle-orm";
import { db, activityLogsTable, referralsTable, contactsTable, followUpPlansTable, followUpStepsTable } from "@workspace/db";
import {
  ListActivityLogsParams,
  CreateActivityLogParams,
  CreateActivityLogBody,
  AdvanceStageParams,
  AdvanceStageBody,
} from "@workspace/api-zod";
import { enrichReferral } from "./referrals";

const router: IRouter = Router();

const DEAD_REASON_ENUM = ["unresponsive", "timeline too long", "price mismatch", "chose another agent", "other"] as const;
type DeadReason = typeof DEAD_REASON_ENUM[number];

const VALID_TRANSITIONS: Record<string, string[]> = {
  "initial contact": ["needs assessment"],
  "needs assessment": ["showing/meeting scheduled"],
  "showing/meeting scheduled": ["under contract"],
  "under contract": ["closed won", "closed dead"],
  "closed won": [],
  "closed dead": [],
};

router.get("/referrals/:id/activity-logs", async (req, res): Promise<void> => {
  const params = ListActivityLogsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  // Agent ownership check
  const session = req.appSession;
  if (session?.role === "agent") {
    const [referral] = await db.select({ agentId: referralsTable.agentId }).from(referralsTable).where(eq(referralsTable.id, params.data.id));
    if (!referral || referral.agentId !== session.contactId) {
      res.status(403).json({ error: "Access denied" });
      return;
    }
  }

  const logs = await db
    .select()
    .from(activityLogsTable)
    .where(eq(activityLogsTable.referralId, params.data.id))
    .orderBy(desc(activityLogsTable.loggedAt));
  res.json(logs);
});

router.post("/referrals/:id/activity-logs", async (req, res): Promise<void> => {
  const params = CreateActivityLogParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const body = CreateActivityLogBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }
  const { contactType, loggedAt, note, outcome, stageAtTime } = body.data;

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, params.data.id));
  if (!referral) {
    res.status(404).json({ error: "Referral not found" });
    return;
  }

  // Agent ownership check
  const actSession = req.appSession;
  if (actSession?.role === "agent" && referral.agentId !== actSession.contactId) {
    res.status(403).json({ error: "Access denied" });
    return;
  }

  let loggedByName: string | null = null;
  if (referral.agentId) {
    const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));
    if (agent) loggedByName = `${agent.firstName} ${agent.lastName}`;
  }

  const [log] = await db
    .insert(activityLogsTable)
    .values({
      referralId: params.data.id,
      contactType,
      loggedAt: new Date(loggedAt),
      note,
      outcome,
      stageAtTime: stageAtTime ?? null,
      loggedByName,
    })
    .returning();
  res.status(201).json(log);
});

router.post("/referrals/:id/advance-stage", async (req, res): Promise<void> => {
  const params = AdvanceStageParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const body = AdvanceStageBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }

  const { nextStage, contactType, loggedAt, note, outcome } = body.data;
  const deadReason = (body.data as { deadReason?: DeadReason | null }).deadReason ?? null;
  const deadReasonNote = (body.data as { deadReasonNote?: string | null }).deadReasonNote ?? null;

  if (nextStage === "closed dead") {
    if (!deadReason || !DEAD_REASON_ENUM.includes(deadReason)) {
      res.status(400).json({ error: "deadReason must be one of: " + DEAD_REASON_ENUM.join(", ") });
      return;
    }
    if (deadReason === "other" && !deadReasonNote?.trim()) {
      res.status(400).json({ error: "deadReasonNote is required when deadReason is 'other'" });
      return;
    }
  }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, params.data.id));
  if (!referral) {
    res.status(404).json({ error: "Referral not found" });
    return;
  }

  // Agent ownership check: agents can only advance stages on their own referrals
  const stgSession = req.appSession;
  if (stgSession?.role === "agent" && referral.agentId !== stgSession.contactId) {
    res.status(403).json({ error: "Access denied" });
    return;
  }

  // Checklist gate: if any active plan has steps tagged to the current stage that are not yet done, block advancement
  const currentStageForCheck = referral.stage ?? "initial contact";
  const activePlans = await db
    .select({ id: followUpPlansTable.id })
    .from(followUpPlansTable)
    .where(and(
      eq(followUpPlansTable.referralId, params.data.id),
      eq(followUpPlansTable.status, "active"),
    ));

  for (const plan of activePlans) {
    const stageSteps = await db
      .select()
      .from(followUpStepsTable)
      .where(and(
        eq(followUpStepsTable.planId, plan.id),
        eq(followUpStepsTable.pipelineStage, currentStageForCheck),
      ));
    const incomplete = stageSteps.filter(s => s.status !== "completed" && s.status !== "skipped");
    if (incomplete.length > 0) {
      res.status(422).json({
        error: "incomplete_checklist",
        message: `Complete all checklist items for the "${currentStageForCheck}" stage before advancing (${incomplete.length} remaining)`,
        incompleteCount: incomplete.length,
      });
      return;
    }
  }

  // Enforce strict stage transition rules — only one step forward
  const currentStage = referral.stage ?? "initial contact";
  const allowedNext = VALID_TRANSITIONS[currentStage] ?? [];
  if (!allowedNext.includes(nextStage!)) {
    res.status(400).json({
      error: `Cannot advance from "${currentStage}" to "${nextStage}". Valid next stage(s): ${allowedNext.length ? allowedNext.join(", ") : "none (terminal stage)"}`,
    });
    return;
  }

  // Validate qualifying-timestamp: the activity loggedAt must be on or after the most recent stage change
  const activityTime = new Date(loggedAt);
  const stageBaseline: Date | null = referral.stageChangedAt ?? referral.assignedAt ?? referral.createdAt;
  if (stageBaseline && activityTime < stageBaseline) {
    res.status(400).json({
      error: "The activity date must be on or after the most recent stage change. Please provide a more recent date.",
    });
    return;
  }

  // Resolve agent name for the activity log
  let loggedByName: string | null = null;
  if (referral.agentId) {
    const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));
    if (agent) loggedByName = `${agent.firstName} ${agent.lastName}`;
  }

  const now = new Date();

  const updateData: Record<string, unknown> = {
    stage: nextStage,
    stageChangedAt: now,
    updatedAt: now,
  };

  if (currentStage === "initial contact" && !referral.firstContactAt) {
    updateData.firstContactAt = now;
  }

  if (nextStage === "closed dead") {
    if (!referral.deadDate) updateData.deadDate = now;
    updateData.deadReason = deadReason;
    updateData.deadReasonNote = deadReason === "other" ? deadReasonNote : null;
  }

  if ((nextStage === "closed won" || nextStage === "closed dead") && !referral.closedAt) {
    updateData.closedAt = now;
  }

  // Atomically create the activity log and advance the stage in a single transaction
  const { log, updated } = await db.transaction(async (tx) => {
    const [log] = await tx
      .insert(activityLogsTable)
      .values({
        referralId: params.data.id,
        contactType,
        loggedAt: activityTime,
        note,
        outcome,
        stageAtTime: currentStage,
        loggedByName,
      })
      .returning();

    const [updated] = await tx
      .update(referralsTable)
      .set(updateData)
      .where(eq(referralsTable.id, params.data.id))
      .returning();

    return { log, updated };
  });

  req.log.info({ activityLogId: log.id, newStage: nextStage }, "Stage advanced atomically");

  // Auto-skip any remaining pending steps tagged to the now-previous stage
  for (const plan of activePlans) {
    await db
      .update(followUpStepsTable)
      .set({ status: "skipped", updatedAt: new Date() })
      .where(and(
        eq(followUpStepsTable.planId, plan.id),
        eq(followUpStepsTable.pipelineStage, currentStage),
        eq(followUpStepsTable.status, "pending"),
      ));
  }

  res.json(await enrichReferral(updated));
});

export default router;
