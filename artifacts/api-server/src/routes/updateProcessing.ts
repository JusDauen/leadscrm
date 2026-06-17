import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import {
  db,
  agentUpdateQueueTable,
  referralUpdatesTable,
  referralsTable,
  followUpStepsTable,
} from "@workspace/db";
import { requireAdmin } from "../middleware/auth";

const router: IRouter = Router();

const VALID_STAGES = [
  "initial contact", "needs assessment", "showing/meeting scheduled",
  "under contract", "closed won", "closed dead",
];

// ── List pending agent updates ────────────────────────────────────────────────

router.get("/update-processing/agent-updates", requireAdmin, async (req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(agentUpdateQueueTable)
    .where(eq(agentUpdateQueueTable.status, "pending"))
    .orderBy(agentUpdateQueueTable.submittedAt);
  res.json(rows);
});

// ── Approve: apply the update to the referral ─────────────────────────────────

router.post("/update-processing/agent-updates/:id/approve", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [item] = await db
    .select()
    .from(agentUpdateQueueTable)
    .where(eq(agentUpdateQueueTable.id, id));

  if (!item) { res.status(404).json({ error: "Not found" }); return; }
  if (item.status !== "pending") { res.status(409).json({ error: "Already processed" }); return; }

  // Apply follow-up step completions
  if (item.stepCompletions) {
    const stepCompletions = JSON.parse(item.stepCompletions) as { stepId: number; completed: boolean; note?: string }[];
    const now = new Date();
    await Promise.all(stepCompletions.map(async (sc) => {
      if (typeof sc.stepId !== "number") return;
      if (sc.completed) {
        await db.update(followUpStepsTable)
          .set({ status: "completed", completedAt: now, completionNote: sc.note ?? null, updatedAt: now })
          .where(and(eq(followUpStepsTable.id, sc.stepId), eq(followUpStepsTable.status, "pending")));
      } else {
        await db.update(followUpStepsTable)
          .set({ status: "pending", completedAt: null, completionNote: null, updatedAt: now })
          .where(and(eq(followUpStepsTable.id, sc.stepId), eq(followUpStepsTable.status, "completed")));
      }
    }));
  }

  // Apply stage advancement
  if (item.newStage && VALID_STAGES.includes(item.newStage)) {
    await db.update(referralsTable)
      .set({ stage: item.newStage, stageChangedAt: new Date() })
      .where(eq(referralsTable.id, item.referralId));
  }

  // Write the audit record
  await db.insert(referralUpdatesTable).values({
    requestId: item.requestId ?? null,
    referralId: item.referralId,
    agentId: item.agentId,
    currentStatus: item.currentStatus,
    progressNotes: item.progressNotes,
    nextSteps: item.nextSteps ?? null,
    expectedCloseDate: item.expectedCloseDate ?? null,
    blockers: item.blockers ?? null,
    newStage: (item.newStage && VALID_STAGES.includes(item.newStage)) ? item.newStage : null,
    stageAnswers: item.stageAnswers ?? null,
  });

  await db
    .update(agentUpdateQueueTable)
    .set({ status: "approved" })
    .where(eq(agentUpdateQueueTable.id, id));

  req.log.info({ queueId: id, referralId: item.referralId, agentId: item.agentId }, "Agent update approved and applied");
  res.json({ ok: true });
});

// ── Reject: discard without applying ─────────────────────────────────────────

router.post("/update-processing/agent-updates/:id/reject", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [item] = await db
    .select()
    .from(agentUpdateQueueTable)
    .where(eq(agentUpdateQueueTable.id, id));

  if (!item) { res.status(404).json({ error: "Not found" }); return; }
  if (item.status !== "pending") { res.status(409).json({ error: "Already processed" }); return; }

  await db
    .update(agentUpdateQueueTable)
    .set({ status: "rejected" })
    .where(eq(agentUpdateQueueTable.id, id));

  req.log.info({ queueId: id, referralId: item.referralId }, "Agent update rejected");
  res.json({ ok: true });
});

export default router;
