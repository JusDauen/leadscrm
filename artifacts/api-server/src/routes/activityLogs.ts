import { Router, type IRouter } from "express";
import { eq, desc } from "drizzle-orm";
import { db, activityLogsTable, referralsTable, contactsTable } from "@workspace/db";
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

router.get("/referrals/:id/activity-logs", async (req, res): Promise<void> => {
  const params = ListActivityLogsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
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

  // Auto-populate loggedByName from the referral's assigned agent
  let loggedByName: string | null = null;
  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, params.data.id));
  if (!referral) {
    res.status(404).json({ error: "Referral not found" });
    return;
  }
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

  const { nextStage, activityLogId, deadReason, deadReasonNote } = body.data as {
    nextStage: string;
    activityLogId: number;
    deadReason?: DeadReason | null;
    deadReasonNote?: string | null;
  };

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

  const [activityLog] = await db
    .select()
    .from(activityLogsTable)
    .where(eq(activityLogsTable.id, activityLogId));
  if (!activityLog || activityLog.referralId !== params.data.id) {
    res.status(400).json({ error: "Activity log not found for this referral" });
    return;
  }

  // Enforce qualifying-timestamp rule: the activity log's loggedAt must be
  // on or after the time of the most recent stage change (or assignment if no stage change yet).
  const stageBaseline: Date | null = referral.stageChangedAt ?? referral.assignedAt ?? referral.createdAt;
  if (stageBaseline && activityLog.loggedAt < stageBaseline) {
    res.status(400).json({
      error: "The selected activity log was recorded before the most recent stage change. Please log a new activity to advance the stage.",
    });
    return;
  }

  const now = new Date();
  const updateData: Record<string, unknown> = {
    stage: nextStage,
    stageChangedAt: now,
    updatedAt: now,
  };

  if (referral.stage === "initial contact" && nextStage !== "initial contact" && !referral.firstContactAt) {
    updateData.firstContactAt = now;
  }

  if (nextStage === "closed dead") {
    if (!referral.deadDate) updateData.deadDate = now;
    updateData.deadReason = deadReason ?? null;
    updateData.deadReasonNote = deadReason === "other" ? (deadReasonNote ?? null) : null;
  }

  if ((nextStage === "closed won" || nextStage === "closed dead") && !referral.closedAt) {
    updateData.closedAt = now;
  }

  const [updated] = await db
    .update(referralsTable)
    .set(updateData)
    .where(eq(referralsTable.id, params.data.id))
    .returning();

  res.json(await enrichReferral(updated));
});

export default router;
