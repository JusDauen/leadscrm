import { Router, type IRouter } from "express";
import { eq, desc, and } from "drizzle-orm";
import { z } from "zod";
import {
  db,
  leadsTable,
  leadActivitiesTable,
  referralsTable,
  referralSourcesTable,
  referralAssignmentHistoryTable,
} from "@workspace/db";
import { requireAdmin } from "../middleware/auth";
import { getUncachableResendClient } from "../email";
import { sendSms } from "../sms";

const router: IRouter = Router();

// ── List leads ────────────────────────────────────────────────────────────────

router.get("/leads", async (req, res): Promise<void> => {
  const stageFilter = req.query.stage as string | undefined;
  let query = db.select().from(leadsTable).$dynamic();
  if (stageFilter) {
    query = query.where(eq(leadsTable.stage, stageFilter));
  }
  const rows = await query.orderBy(desc(leadsTable.updatedAt));
  res.json(rows);
});

// ── Create lead ───────────────────────────────────────────────────────────────

router.post("/leads", async (req, res): Promise<void> => {
  const {
    firstName, lastName, email, phone, fileType, sourceType, sourceId,
    assignedStaff, nextFollowUpAt, notes, stage,
  } = req.body as Record<string, any>;

  const [lead] = await db.insert(leadsTable).values({
    firstName: firstName ?? null,
    lastName: lastName ?? null,
    email: email ?? null,
    phone: phone ?? null,
    fileType: fileType ?? "unknown",
    sourceType: sourceType ?? "manual",
    sourceId: sourceId ?? null,
    assignedStaff: assignedStaff ?? null,
    nextFollowUpAt: nextFollowUpAt ? new Date(nextFollowUpAt) : null,
    notes: notes ?? null,
    stage: stage ?? "new",
  }).returning();

  // Auto-log creation activity
  await db.insert(leadActivitiesTable).values({
    leadId: lead.id,
    type: "note",
    content: "Lead created.",
    createdBy: getSessionName(req),
  });

  res.status(201).json(lead);
});

// ── Single lead (with activities) ─────────────────────────────────────────────

router.get("/leads/:id", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [lead] = await db.select().from(leadsTable).where(eq(leadsTable.id, id));
  if (!lead) { res.status(404).json({ error: "Not found" }); return; }

  const activities = await db
    .select()
    .from(leadActivitiesTable)
    .where(eq(leadActivitiesTable.leadId, id))
    .orderBy(desc(leadActivitiesTable.createdAt));

  res.json({ ...lead, activities });
});

// ── Update lead ───────────────────────────────────────────────────────────────

router.patch("/leads/:id", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [existing] = await db.select().from(leadsTable).where(eq(leadsTable.id, id));
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }

  const {
    firstName, lastName, email, phone, fileType, assignedStaff,
    nextFollowUpAt, notes, stage,
  } = req.body as Record<string, any>;

  const patch: Record<string, any> = { updatedAt: new Date() };
  if (firstName !== undefined) patch.firstName = firstName;
  if (lastName !== undefined) patch.lastName = lastName;
  if (email !== undefined) patch.email = email;
  if (phone !== undefined) patch.phone = phone;
  if (fileType !== undefined) patch.fileType = fileType;
  if (assignedStaff !== undefined) patch.assignedStaff = assignedStaff;
  if (nextFollowUpAt !== undefined) patch.nextFollowUpAt = nextFollowUpAt ? new Date(nextFollowUpAt) : null;
  if (notes !== undefined) patch.notes = notes;

  // Log stage change
  if (stage !== undefined && stage !== existing.stage) {
    patch.stage = stage;
    await db.insert(leadActivitiesTable).values({
      leadId: id,
      type: "stage_change",
      content: `Stage changed from "${existing.stage}" to "${stage}".`,
      createdBy: getSessionName(req),
    });
  }

  const [updated] = await db.update(leadsTable).set(patch).where(eq(leadsTable.id, id)).returning();
  res.json(updated);
});

// ── Delete lead ───────────────────────────────────────────────────────────────

router.delete("/leads/:id", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  await db.delete(leadsTable).where(eq(leadsTable.id, id));
  res.status(204).end();
});

// ── Add activity ──────────────────────────────────────────────────────────────

router.post("/leads/:id/activities", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [lead] = await db.select().from(leadsTable).where(eq(leadsTable.id, id));
  if (!lead) { res.status(404).json({ error: "Not found" }); return; }

  const { type, content } = req.body as { type?: string; content: string };
  if (!content?.trim()) { res.status(400).json({ error: "content is required" }); return; }

  const [activity] = await db.insert(leadActivitiesTable).values({
    leadId: id,
    type: type ?? "note",
    content: content.trim(),
    createdBy: getSessionName(req),
  }).returning();

  // Also bump the lead's updatedAt
  await db.update(leadsTable).set({ updatedAt: new Date() }).where(eq(leadsTable.id, id));

  res.status(201).json(activity);
});

// ── Convert to referral ───────────────────────────────────────────────────────

router.post("/leads/:id/convert", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [lead] = await db.select().from(leadsTable).where(eq(leadsTable.id, id));
  if (!lead) { res.status(404).json({ error: "Not found" }); return; }
  if (lead.stage === "converted") { res.status(409).json({ error: "Already converted" }); return; }

  const { referralSourceId, agentId, notes } = req.body as {
    referralSourceId: number;
    agentId?: number;
    notes?: string;
  };

  if (!referralSourceId) {
    res.status(400).json({ error: "referralSourceId is required" });
    return;
  }

  const clientName = [lead.firstName, lead.lastName].filter(Boolean).join(" ") || "Unknown Client";
  const fileLabel = lead.fileType && lead.fileType !== "unknown" ? ` (${lead.fileType})` : "";
  const title = `${clientName}${fileLabel}`;

  const combinedNotes = [
    lead.notes ?? null,
    notes ?? null,
  ].filter(Boolean).join("\n");

  const [referral] = await db.insert(referralsTable).values({
    title,
    referralSourceId,
    clientFirstName: lead.firstName ?? undefined,
    clientLastName: lead.lastName ?? undefined,
    clientEmail: lead.email ?? undefined,
    clientPhone: lead.phone ?? undefined,
    clientType: (lead.fileType?.toLowerCase().includes("buyer") ? "buyer"
      : lead.fileType?.toLowerCase().includes("seller") ? "seller"
      : undefined) as string | undefined,
    notes: combinedNotes || undefined,
    agentId: agentId ?? undefined,
    status: "active",
    stage: "initial contact",
  }).returning();

  if (agentId) {
    await db.insert(referralAssignmentHistoryTable).values({
      referralId: referral.id,
      agentId,
      action: "assigned",
    });
  }

  // Mark lead as converted
  await db.update(leadsTable).set({
    stage: "converted",
    convertedReferralId: referral.id,
    updatedAt: new Date(),
  }).where(eq(leadsTable.id, id));

  // Log the conversion
  await db.insert(leadActivitiesTable).values({
    leadId: id,
    type: "stage_change",
    content: `Converted to referral #${referral.id} — ${title}.`,
    createdBy: getSessionName(req),
  });

  res.status(201).json({ referralId: referral.id, leadId: id });
});

// ── Send message to lead ──────────────────────────────────────────────────────

const SendLeadMessageBody = z.object({
  channel: z.enum(["email", "sms"]),
  subject: z.string().optional(),
  body: z.string().min(1, "Message body required"),
});

router.post("/leads/:id/send-message", requireAdmin, async (req, res): Promise<void> => {
  const params = z.object({ id: z.coerce.number() }).safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Invalid id" }); return; }

  const body = SendLeadMessageBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }

  const [lead] = await db.select().from(leadsTable).where(eq(leadsTable.id, params.data.id));
  if (!lead) { res.status(404).json({ error: "Lead not found" }); return; }

  const { channel, subject, body: msgBody } = body.data;

  if (channel === "email") {
    if (!lead.email) { res.status(400).json({ error: "No email on file for this lead" }); return; }
    const { client, fromEmail } = await getUncachableResendClient();
    const result = await client.emails.send({
      from: fromEmail,
      to: [lead.email],
      subject: subject ?? "(no subject)",
      html: `<p style="font-family:sans-serif;line-height:1.6">${msgBody.replace(/\n/g, "<br>")}</p>`,
    });
    // Note: leads have no direct agent FK so reply-to falls back to undefined
    if (result.error) {
      req.log.error({ emailError: result.error }, "Failed to send lead message email");
      res.status(500).json({ error: "Failed to send email" }); return;
    }
  } else {
    if (!lead.phone) { res.status(400).json({ error: "No phone on file for this lead" }); return; }
    await sendSms(lead.phone, msgBody);
  }

  await db.insert(leadActivitiesTable).values({
    leadId: lead.id,
    type: channel === "email" ? "email" : "call",
    content: `Sent ${channel === "email" ? "email" : "SMS"}: ${subject ? `"${subject}" — ` : ""}${msgBody.slice(0, 120)}${msgBody.length > 120 ? "…" : ""}`,
    createdBy: getSessionName(req),
  });

  res.json({ ok: true });
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function getSessionName(req: any): string {
  const s = req.session;
  if (!s) return "Staff";
  return s.firstName ? `${s.firstName} ${s.lastName ?? ""}`.trim() : "Staff";
}

export default router;
