import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import {
  db,
  planTemplatesTable,
  planTemplateStepsTable,
  followUpPlansTable,
  followUpStepsTable,
  contactsTable,
  referralsTable,
  leadsTable,
} from "@workspace/db";

const router: IRouter = Router();

async function enrichTemplate(t: typeof planTemplatesTable.$inferSelect) {
  const steps = await db
    .select()
    .from(planTemplateStepsTable)
    .where(eq(planTemplateStepsTable.templateId, t.id))
    .orderBy(planTemplateStepsTable.sortOrder, planTemplateStepsTable.createdAt);
  return { ...t, steps };
}

// List all templates
router.get("/plan-templates", async (_req, res): Promise<void> => {
  const templates = await db
    .select()
    .from(planTemplatesTable)
    .orderBy(planTemplatesTable.createdAt);
  const enriched = await Promise.all(templates.map(enrichTemplate));
  res.json(enriched);
});

// Get one template
router.get("/plan-templates/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [t] = await db.select().from(planTemplatesTable).where(eq(planTemplatesTable.id, id));
  if (!t) { res.status(404).json({ error: "Template not found" }); return; }
  res.json(await enrichTemplate(t));
});

// Create template with steps
router.post("/plan-templates", async (req, res): Promise<void> => {
  const { title, description, steps } = req.body ?? {};
  if (!title || typeof title !== "string") { res.status(400).json({ error: "title required" }); return; }

  const [t] = await db.insert(planTemplatesTable).values({
    title,
    description: description ?? null,
  }).returning();

  if (Array.isArray(steps) && steps.length > 0) {
    await db.insert(planTemplateStepsTable).values(
      steps.map((s: {
        title: string; notes?: string; dayOffset?: number;
        pipelineStage?: string; channel?: string; phase?: string; touchNumber?: number;
      }, i: number) => ({
        templateId: t.id,
        title: s.title,
        notes: s.notes ?? null,
        dayOffset: typeof s.dayOffset === "number" ? s.dayOffset : 0,
        sortOrder: i,
        pipelineStage: s.pipelineStage ?? null,
        channel: s.channel ?? null,
        phase: s.phase ?? null,
        touchNumber: typeof s.touchNumber === "number" ? s.touchNumber : null,
      }))
    );
  }

  res.status(201).json(await enrichTemplate(t));
});

// Delete template (and its steps)
router.delete("/plan-templates/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  await db.delete(planTemplateStepsTable).where(eq(planTemplateStepsTable.templateId, id));
  const [t] = await db.delete(planTemplatesTable).where(eq(planTemplatesTable.id, id)).returning();
  if (!t) { res.status(404).json({ error: "Template not found" }); return; }
  res.sendStatus(204);
});

// Assign template → creates a follow-up plan with scheduled steps
router.post("/plan-templates/:id/assign", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const { contactId, referralId, leadId, startDate } = req.body ?? {};
  const start = startDate ? new Date(startDate) : new Date();
  if (isNaN(start.getTime())) { res.status(400).json({ error: "Invalid startDate" }); return; }

  const [t] = await db.select().from(planTemplatesTable).where(eq(planTemplatesTable.id, id));
  if (!t) { res.status(404).json({ error: "Template not found" }); return; }

  const templateSteps = await db
    .select()
    .from(planTemplateStepsTable)
    .where(eq(planTemplateStepsTable.templateId, id))
    .orderBy(planTemplateStepsTable.sortOrder);

  const [plan] = await db.insert(followUpPlansTable).values({
    title: t.title,
    description: t.description ?? null,
    referralId: referralId ? parseInt(String(referralId), 10) : null,
    contactId: contactId ? parseInt(String(contactId), 10) : null,
    leadId: leadId ? parseInt(String(leadId), 10) : null,
    startDate: start,
    status: "active",
  }).returning();

  if (templateSteps.length > 0) {
    await db.insert(followUpStepsTable).values(
      templateSteps.map((s, i) => {
        const dueDate = new Date(start);
        dueDate.setDate(dueDate.getDate() + s.dayOffset);
        return {
          planId: plan.id,
          title: s.title,
          notes: s.notes ?? null,
          sortOrder: i,
          pipelineStage: s.pipelineStage ?? null,
          channel: s.channel ?? null,
          phase: s.phase ?? null,
          dayOffset: s.dayOffset,
          touchNumber: s.touchNumber ?? null,
          scheduledSendDate: dueDate,
          status: "pending" as const,
        };
      })
    );
  }

  const steps = await db
    .select()
    .from(followUpStepsTable)
    .where(eq(followUpStepsTable.planId, plan.id))
    .orderBy(followUpStepsTable.sortOrder);

  const [contact] = plan.contactId
    ? await db.select().from(contactsTable).where(eq(contactsTable.id, plan.contactId!))
    : [null];
  const [referral] = plan.referralId
    ? await db.select().from(referralsTable).where(eq(referralsTable.id, plan.referralId!))
    : [null];
  const [lead] = plan.leadId
    ? await db.select().from(leadsTable).where(eq(leadsTable.id, plan.leadId!))
    : [null];

  res.status(201).json({
    ...plan,
    steps,
    totalSteps: steps.length,
    completedSteps: 0,
    contactName: contact ? `${contact.firstName} ${contact.lastName}` : null,
    referralTitle: referral?.title ?? null,
    leadName: lead ? [lead.firstName, lead.lastName].filter(Boolean).join(" ") : null,
  });
});

export default router;
