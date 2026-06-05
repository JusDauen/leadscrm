import { Router, type IRouter } from "express";
import { eq, asc } from "drizzle-orm";
import { randomUUID } from "crypto";
import {
  db,
  formTemplatesTable,
  formFieldsTable,
  formSubmissionsTable,
  formResponsesTable,
  referralsTable,
} from "@workspace/db";

const router: IRouter = Router();

async function getTemplateWithFields(id: number) {
  const [template] = await db
    .select()
    .from(formTemplatesTable)
    .where(eq(formTemplatesTable.id, id));

  if (!template) return null;

  const fields = await db
    .select()
    .from(formFieldsTable)
    .where(eq(formFieldsTable.templateId, id))
    .orderBy(asc(formFieldsTable.sortOrder), asc(formFieldsTable.createdAt));

  return { ...template, fields };
}

// ── Form Templates (authenticated) ──

router.get("/form-templates", async (_req, res): Promise<void> => {
  const templates = await db
    .select()
    .from(formTemplatesTable)
    .orderBy(asc(formTemplatesTable.createdAt));

  const withFields = await Promise.all(templates.map(t => getTemplateWithFields(t.id)));
  res.json(withFields.filter(Boolean));
});

router.post("/form-templates", async (req, res): Promise<void> => {
  const { title, description } = req.body ?? {};
  if (!title || typeof title !== "string" || !title.trim()) {
    res.status(400).json({ error: "title is required" }); return;
  }

  const [template] = await db
    .insert(formTemplatesTable)
    .values({ title: title.trim(), description: description ?? null })
    .returning();

  res.status(201).json({ ...template, fields: [] });
});

router.get("/form-templates/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const result = await getTemplateWithFields(id);
  if (!result) { res.status(404).json({ error: "Not found" }); return; }

  res.json(result);
});

router.patch("/form-templates/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const { title, description } = req.body ?? {};
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (title && typeof title === "string") updates.title = title.trim();
  if (description !== undefined) updates.description = description || null;

  const [template] = await db
    .update(formTemplatesTable)
    .set(updates)
    .where(eq(formTemplatesTable.id, id))
    .returning();

  if (!template) { res.status(404).json({ error: "Not found" }); return; }

  const result = await getTemplateWithFields(id);
  res.json(result);
});

router.delete("/form-templates/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  await db.delete(formTemplatesTable).where(eq(formTemplatesTable.id, id));
  res.status(204).send();
});

// ── Form Fields ──

const VALID_FIELD_TYPES = ["text", "textarea", "date", "number", "select", "checkbox", "email", "phone"] as const;

router.post("/form-templates/:id/fields", async (req, res): Promise<void> => {
  const templateId = parseInt(req.params.id, 10);
  if (isNaN(templateId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [template] = await db.select().from(formTemplatesTable).where(eq(formTemplatesTable.id, templateId));
  if (!template) { res.status(404).json({ error: "Template not found" }); return; }

  const { label, fieldType, options, placeholder, required, sortOrder } = req.body ?? {};

  if (!label || typeof label !== "string" || !label.trim()) {
    res.status(400).json({ error: "label is required" }); return;
  }
  if (!VALID_FIELD_TYPES.includes(fieldType)) {
    res.status(400).json({ error: "Invalid fieldType" }); return;
  }

  const existingFields = await db.select().from(formFieldsTable).where(eq(formFieldsTable.templateId, templateId));
  const nextOrder = typeof sortOrder === "number" ? sortOrder : existingFields.length;

  const [field] = await db
    .insert(formFieldsTable)
    .values({
      templateId,
      label: label.trim(),
      fieldType,
      options: options ?? null,
      placeholder: placeholder ?? null,
      required: required === true,
      sortOrder: nextOrder,
    })
    .returning();

  res.status(201).json(field);
});

router.patch("/form-templates/:id/fields/:fieldId", async (req, res): Promise<void> => {
  const templateId = parseInt(req.params.id, 10);
  const fieldId = parseInt(req.params.fieldId, 10);
  if (isNaN(templateId) || isNaN(fieldId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const { label, fieldType, options, placeholder, required, sortOrder } = req.body ?? {};
  const updates: Record<string, unknown> = {};

  if (label && typeof label === "string") updates.label = label.trim();
  if (fieldType && VALID_FIELD_TYPES.includes(fieldType)) updates.fieldType = fieldType;
  if (options !== undefined) updates.options = options ?? null;
  if (placeholder !== undefined) updates.placeholder = placeholder ?? null;
  if (required !== undefined) updates.required = required === true;
  if (typeof sortOrder === "number") updates.sortOrder = sortOrder;

  const [field] = await db
    .update(formFieldsTable)
    .set(updates)
    .where(eq(formFieldsTable.id, fieldId))
    .returning();

  if (!field) { res.status(404).json({ error: "Field not found" }); return; }
  res.json(field);
});

router.delete("/form-templates/:id/fields/:fieldId", async (req, res): Promise<void> => {
  const fieldId = parseInt(req.params.fieldId, 10);
  if (isNaN(fieldId)) { res.status(400).json({ error: "Invalid id" }); return; }

  await db.delete(formFieldsTable).where(eq(formFieldsTable.id, fieldId));
  res.status(204).send();
});

router.post("/form-templates/:id/reorder-fields", async (req, res): Promise<void> => {
  const templateId = parseInt(req.params.id, 10);
  if (isNaN(templateId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const { fieldIds } = req.body ?? {};
  if (!Array.isArray(fieldIds)) { res.status(400).json({ error: "fieldIds array required" }); return; }

  await Promise.all(
    (fieldIds as number[]).map((id, index) =>
      db.update(formFieldsTable).set({ sortOrder: index }).where(eq(formFieldsTable.id, id))
    )
  );

  const result = await getTemplateWithFields(templateId);
  res.json(result);
});

// ── Form Submissions (authenticated create, public fill) ──

router.get("/referrals/:id/form-submissions", async (req, res): Promise<void> => {
  const referralId = parseInt(req.params.id, 10);
  if (isNaN(referralId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const submissions = await db
    .select()
    .from(formSubmissionsTable)
    .where(eq(formSubmissionsTable.referralId, referralId))
    .orderBy(asc(formSubmissionsTable.createdAt));

  const enriched = await Promise.all(submissions.map(async (s) => {
    const [template] = await db.select().from(formTemplatesTable).where(eq(formTemplatesTable.id, s.templateId));
    const responses = await db.select().from(formResponsesTable).where(eq(formResponsesTable.submissionId, s.id));
    return { ...s, templateTitle: template?.title ?? "", responses };
  }));

  res.json(enriched);
});

router.post("/referrals/:id/form-submissions", async (req, res): Promise<void> => {
  const referralId = parseInt(req.params.id, 10);
  if (isNaN(referralId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, referralId));
  if (!referral) { res.status(404).json({ error: "Referral not found" }); return; }

  const templateId = parseInt(req.body?.templateId, 10);
  if (isNaN(templateId)) { res.status(400).json({ error: "templateId is required" }); return; }

  const [template] = await db.select().from(formTemplatesTable).where(eq(formTemplatesTable.id, templateId));
  if (!template) { res.status(404).json({ error: "Form template not found" }); return; }

  const token = randomUUID();
  const [submission] = await db
    .insert(formSubmissionsTable)
    .values({ templateId, referralId, token })
    .returning();

  res.status(201).json({ ...submission, templateTitle: template.title, responses: [] });
});

// ── Public endpoints (no auth) ──

router.get("/form-submissions/:token", async (req, res): Promise<void> => {
  const { token } = req.params;

  const [submission] = await db
    .select()
    .from(formSubmissionsTable)
    .where(eq(formSubmissionsTable.token, token));

  if (!submission) { res.status(404).json({ error: "Form not found" }); return; }

  const [template] = await db
    .select()
    .from(formTemplatesTable)
    .where(eq(formTemplatesTable.id, submission.templateId));

  const fields = await db
    .select()
    .from(formFieldsTable)
    .where(eq(formFieldsTable.templateId, submission.templateId))
    .orderBy(asc(formFieldsTable.sortOrder), asc(formFieldsTable.createdAt));

  let referralTitle: string | null = null;
  if (submission.referralId) {
    const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, submission.referralId));
    referralTitle = referral?.title ?? null;
  }

  res.json({
    id: submission.id,
    token: submission.token,
    templateTitle: template?.title ?? "",
    templateDescription: template?.description ?? null,
    referralTitle,
    alreadySubmitted: !!submission.submittedAt,
    fields,
  });
});

router.post("/form-submissions/:token/submit", async (req, res): Promise<void> => {
  const { token } = req.params;

  const [submission] = await db
    .select()
    .from(formSubmissionsTable)
    .where(eq(formSubmissionsTable.token, token));

  if (!submission) { res.status(404).json({ error: "Form not found" }); return; }
  if (submission.submittedAt) { res.status(409).json({ error: "Already submitted" }); return; }

  const { responses } = req.body ?? {};
  if (!Array.isArray(responses)) { res.status(400).json({ error: "responses array required" }); return; }

  await Promise.all(
    (responses as { fieldId: number; fieldLabel: string; value?: string }[]).map(r =>
      db.insert(formResponsesTable).values({
        submissionId: submission.id,
        fieldId: r.fieldId,
        fieldLabel: r.fieldLabel,
        value: r.value ?? null,
      })
    )
  );

  await db
    .update(formSubmissionsTable)
    .set({ submittedAt: new Date() })
    .where(eq(formSubmissionsTable.id, submission.id));

  res.status(201).json({ success: true });
});

export default router;
