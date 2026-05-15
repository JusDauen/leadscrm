import { Router, type IRouter } from "express";
import { eq, desc } from "drizzle-orm";
import { db, activityLogsTable, referralsTable } from "@workspace/db";
import {
  ListActivityLogsParams,
  CreateActivityLogParams,
  CreateActivityLogBody,
  AdvanceStageParams,
  AdvanceStageBody,
} from "@workspace/api-zod";
import { enrichReferral } from "./referrals";

const router: IRouter = Router();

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
  const [log] = await db
    .insert(activityLogsTable)
    .values({
      referralId: params.data.id,
      contactType,
      loggedAt: new Date(loggedAt),
      note,
      outcome,
      stageAtTime: stageAtTime ?? null,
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

  const { nextStage, activityLogId, deadReason } = body.data;

  if (nextStage === "closed dead" && !deadReason?.trim()) {
    res.status(400).json({ error: "deadReason is required when closing as dead" });
    return;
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

  const updateData: Record<string, unknown> = {
    stage: nextStage,
    updatedAt: new Date(),
  };

  if (referral.stage === "initial contact" && nextStage !== "initial contact" && !referral.firstContactAt) {
    updateData.firstContactAt = new Date();
  }

  if (nextStage === "closed dead") {
    if (!referral.deadDate) updateData.deadDate = new Date();
    updateData.deadReason = deadReason ?? null;
  }

  if ((nextStage === "closed won" || nextStage === "closed dead") && !referral.closedAt) {
    updateData.closedAt = new Date();
  }

  const [updated] = await db
    .update(referralsTable)
    .set(updateData)
    .where(eq(referralsTable.id, params.data.id))
    .returning();

  res.json(await enrichReferral(updated));
});

export default router;
