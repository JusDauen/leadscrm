import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, followUpPlansTable, followUpStepsTable, contactsTable, referralsTable } from "@workspace/db";

const router: IRouter = Router();

async function enrichPlan(plan: typeof followUpPlansTable.$inferSelect) {
  const steps = await db
    .select()
    .from(followUpStepsTable)
    .where(eq(followUpStepsTable.planId, plan.id))
    .orderBy(followUpStepsTable.sortOrder, followUpStepsTable.createdAt);

  const [contact] = plan.contactId
    ? await db.select().from(contactsTable).where(eq(contactsTable.id, plan.contactId))
    : [null];
  const [referral] = plan.referralId
    ? await db.select().from(referralsTable).where(eq(referralsTable.id, plan.referralId))
    : [null];

  const completed = steps.filter(s => s.status === "completed").length;
  return {
    ...plan,
    steps,
    totalSteps: steps.length,
    completedSteps: completed,
    contactName: contact ? `${contact.firstName} ${contact.lastName}` : null,
    referralTitle: referral?.title ?? null,
  };
}

// List plans
router.get("/follow-up-plans", async (req, res): Promise<void> => {
  const { referralId, contactId, status } = req.query as Record<string, string>;
  const conditions = [];
  if (referralId) conditions.push(eq(followUpPlansTable.referralId, parseInt(referralId, 10)));
  if (contactId) conditions.push(eq(followUpPlansTable.contactId, parseInt(contactId, 10)));
  if (status) conditions.push(eq(followUpPlansTable.status, status));

  const plans = await db
    .select()
    .from(followUpPlansTable)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(followUpPlansTable.createdAt);

  const enriched = await Promise.all(plans.map(enrichPlan));
  res.json(enriched);
});

// Get one plan
router.get("/follow-up-plans/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [plan] = await db.select().from(followUpPlansTable).where(eq(followUpPlansTable.id, id));
  if (!plan) { res.status(404).json({ error: "Plan not found" }); return; }
  res.json(await enrichPlan(plan));
});

// Create plan (with steps)
router.post("/follow-up-plans", async (req, res): Promise<void> => {
  const { title, description, referralId, contactId, steps } = req.body ?? {};
  if (!title || typeof title !== "string") { res.status(400).json({ error: "title required" }); return; }

  const [plan] = await db.insert(followUpPlansTable).values({
    title,
    description: description ?? null,
    referralId: referralId ? parseInt(referralId, 10) : null,
    contactId: contactId ? parseInt(contactId, 10) : null,
    status: "active",
  }).returning();

  if (Array.isArray(steps) && steps.length > 0) {
    await db.insert(followUpStepsTable).values(
      steps.map((s: { title: string; notes?: string; dueDate?: string; scheduledSendDate?: string }, i: number) => ({
        planId: plan.id,
        title: s.title,
        notes: s.notes ?? null,
        sortOrder: i,
        dueDate: s.dueDate ? new Date(s.dueDate) : null,
        scheduledSendDate: s.scheduledSendDate ? new Date(s.scheduledSendDate) : null,
        status: "pending",
      }))
    );
  }

  res.status(201).json(await enrichPlan(plan));
});

// Update plan
router.patch("/follow-up-plans/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const { title, description, status } = req.body ?? {};
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (title !== undefined) updates.title = title;
  if (description !== undefined) updates.description = description;
  if (status !== undefined) updates.status = status;
  const [plan] = await db.update(followUpPlansTable).set(updates).where(eq(followUpPlansTable.id, id)).returning();
  if (!plan) { res.status(404).json({ error: "Plan not found" }); return; }
  res.json(await enrichPlan(plan));
});

// Delete plan (cascades steps)
router.delete("/follow-up-plans/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  await db.delete(followUpStepsTable).where(eq(followUpStepsTable.planId, id));
  const [plan] = await db.delete(followUpPlansTable).where(eq(followUpPlansTable.id, id)).returning();
  if (!plan) { res.status(404).json({ error: "Plan not found" }); return; }
  res.sendStatus(204);
});

// Complete a step
router.patch("/follow-up-steps/:id/complete", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const { note } = req.body ?? {};
  const [step] = await db
    .update(followUpStepsTable)
    .set({ status: "completed", completedAt: new Date(), updatedAt: new Date(), completionNote: note ?? null })
    .where(eq(followUpStepsTable.id, id))
    .returning();
  if (!step) { res.status(404).json({ error: "Step not found" }); return; }

  // Auto-complete plan if all steps done
  const allSteps = await db.select().from(followUpStepsTable).where(eq(followUpStepsTable.planId, step.planId));
  const allDone = allSteps.every(s => s.status === "completed" || s.status === "skipped");
  if (allDone) {
    await db.update(followUpPlansTable)
      .set({ status: "completed", updatedAt: new Date() })
      .where(eq(followUpPlansTable.id, step.planId));
  }

  res.json(step);
});

// Uncomplete a step
router.patch("/follow-up-steps/:id/uncomplete", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [step] = await db
    .update(followUpStepsTable)
    .set({ status: "pending", completedAt: null, updatedAt: new Date() })
    .where(eq(followUpStepsTable.id, id))
    .returning();
  if (!step) { res.status(404).json({ error: "Step not found" }); return; }

  // Reopen plan if it was completed
  await db.update(followUpPlansTable)
    .set({ status: "active", updatedAt: new Date() })
    .where(eq(followUpPlansTable.id, step.planId));

  res.json(step);
});

export default router;
