import { Router, type IRouter } from "express";
import { eq, desc, asc } from "drizzle-orm";
import {
  db,
  intakeSubmissionsTable,
  referralsTable,
  referralSourcesTable,
  contactsTable,
  feesTable,
  referralAssignmentHistoryTable,
  leadsTable,
  leadActivitiesTable,
} from "@workspace/db";

const router: IRouter = Router();

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Naive email parser — extracts structured fields from a plain-text email body.
 * The system accepts forwarded emails so the format is loosely structured.
 * Priority: labelled lines ("Client Name: ...") > fallback heuristics.
 */
function parseEmailBody(from: string, subject: string, text: string) {
  const lines = (text ?? "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  function extract(labels: string[]): string | undefined {
    for (const label of labels) {
      const re = new RegExp(`^${label}\\s*[:\\-]\\s*(.+)`, "i");
      for (const line of lines) {
        const m = line.match(re);
        if (m) return m[1].trim();
      }
    }
    return undefined;
  }

  const clientFirstName = extract(["Client First Name", "First Name", "Client First"]);
  const clientLastName = extract(["Client Last Name", "Last Name", "Client Last"]);
  const clientEmail = extract(["Client Email", "Email", "E-mail"]);
  const clientPhone = extract(["Client Phone", "Phone", "Cell", "Mobile"]);
  const referralSource = extract(["Referral Source", "Referring Agent", "Source", "Referred By"]);
  const fileType = extract(["File Type", "Type", "Transaction Type", "Buyer or Seller", "Client Type"]);
  const comments = extract(["Comments", "Notes", "Additional Info", "Details", "Message"]);

  return {
    clientFirstName: clientFirstName ?? null,
    clientLastName: clientLastName ?? null,
    clientEmail: clientEmail ?? null,
    clientPhone: clientPhone ?? null,
    referralSource: referralSource ?? null,
    fileType: fileType ?? null,
    comments: comments ?? null,
    rawEmailFrom: from ?? null,
    rawEmailSubject: subject ?? null,
    rawEmailBody: text ?? null,
  };
}

// ── Webhook (public — no auth required via PUBLIC_PATH_PREFIXES) ──────────────

router.post("/intake/webhook", async (req, res): Promise<void> => {
  const from = (req.body?.from as string) ?? "";
  const subject = (req.body?.subject as string) ?? "";
  const text = (req.body?.text as string) ?? (req.body?.html as string) ?? "";

  const parsed = parseEmailBody(from, subject, text);

  await db.insert(intakeSubmissionsTable).values({
    ...parsed,
    status: "pending",
  });

  res.status(200).json({ ok: true });
});

// ── Admin CRUD (authenticated) ────────────────────────────────────────────────

router.get("/intake", async (req, res): Promise<void> => {
  const statusFilter = req.query.status as string | undefined;
  let query = db.select().from(intakeSubmissionsTable).$dynamic();

  if (statusFilter) {
    query = query.where(eq(intakeSubmissionsTable.status, statusFilter));
  }

  const rows = await query.orderBy(desc(intakeSubmissionsTable.createdAt));
  res.json(rows);
});

router.get("/intake/:id", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [row] = await db.select().from(intakeSubmissionsTable).where(eq(intakeSubmissionsTable.id, id));
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  res.json(row);
});

router.patch("/intake/:id", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [existing] = await db.select().from(intakeSubmissionsTable).where(eq(intakeSubmissionsTable.id, id));
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }

  const {
    status, clientFirstName, clientLastName, clientEmail,
    clientPhone, referralSource, fileType, comments,
  } = req.body as Record<string, string>;

  const [updated] = await db
    .update(intakeSubmissionsTable)
    .set({
      ...(status !== undefined && { status }),
      ...(clientFirstName !== undefined && { clientFirstName }),
      ...(clientLastName !== undefined && { clientLastName }),
      ...(clientEmail !== undefined && { clientEmail }),
      ...(clientPhone !== undefined && { clientPhone }),
      ...(referralSource !== undefined && { referralSource }),
      ...(fileType !== undefined && { fileType }),
      ...(comments !== undefined && { comments }),
      updatedAt: new Date(),
    })
    .where(eq(intakeSubmissionsTable.id, id))
    .returning();

  res.json(updated);
});

router.delete("/intake/:id", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  await db.delete(intakeSubmissionsTable).where(eq(intakeSubmissionsTable.id, id));
  res.status(204).end();
});

// ── Incubate (move to lead pipeline) ─────────────────────────────────────────

router.post("/intake/:id/incubate", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [intake] = await db.select().from(intakeSubmissionsTable).where(eq(intakeSubmissionsTable.id, id));
  if (!intake) { res.status(404).json({ error: "Not found" }); return; }
  if (intake.status === "incubated" || intake.status === "converted") {
    res.status(409).json({ error: "Already incubated or converted" }); return;
  }

  const session = (req as any).session;
  const staffName = session?.firstName
    ? `${session.firstName} ${session.lastName ?? ""}`.trim()
    : "Admin";

  // Create lead from intake data
  const [lead] = await db.insert(leadsTable).values({
    firstName: intake.clientFirstName ?? null,
    lastName: intake.clientLastName ?? null,
    email: intake.clientEmail ?? null,
    phone: intake.clientPhone ?? null,
    fileType: intake.fileType?.toLowerCase().includes("buyer") ? "buyer"
      : intake.fileType?.toLowerCase().includes("seller") ? "seller"
      : "unknown",
    sourceType: "intake",
    sourceId: intake.id,
    notes: [
      intake.comments ?? null,
      intake.referralSource ? `Referral source: ${intake.referralSource}` : null,
      intake.rawEmailSubject ? `From email: ${intake.rawEmailSubject}` : null,
    ].filter(Boolean).join("\n") || null,
    stage: "new",
  }).returning();

  // Log initial activity
  await db.insert(leadActivitiesTable).values({
    leadId: lead.id,
    type: "note",
    content: `Lead created from intake email${intake.rawEmailSubject ? `: "${intake.rawEmailSubject}"` : ""}.`,
    createdBy: staffName,
  });

  // Mark intake as incubated
  await db.update(intakeSubmissionsTable).set({
    status: "incubated",
    reviewedAt: new Date(),
    reviewedBy: staffName,
    updatedAt: new Date(),
  }).where(eq(intakeSubmissionsTable.id, id));

  res.status(201).json({ leadId: lead.id, intakeId: id });
});

// ── Convert to referral ───────────────────────────────────────────────────────

router.post("/intake/:id/convert", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [intake] = await db.select().from(intakeSubmissionsTable).where(eq(intakeSubmissionsTable.id, id));
  if (!intake) { res.status(404).json({ error: "Not found" }); return; }
  if (intake.status === "converted") { res.status(409).json({ error: "Already converted" }); return; }

  const { referralSourceId, agentId, notes } = req.body as {
    referralSourceId: number;
    agentId?: number;
    notes?: string;
  };

  if (!referralSourceId) {
    res.status(400).json({ error: "referralSourceId is required" });
    return;
  }

  // Build the title from client name
  const clientName = [intake.clientFirstName, intake.clientLastName].filter(Boolean).join(" ") || "Unknown Client";
  const fileLabel = intake.fileType ? ` (${intake.fileType})` : "";
  const title = `${clientName}${fileLabel}`;

  // Build notes combining intake comments + any override
  const combinedNotes = [
    intake.comments ? `Comments: ${intake.comments}` : null,
    intake.referralSource ? `Referral source: ${intake.referralSource}` : null,
    intake.rawEmailSubject ? `From email: ${intake.rawEmailSubject}` : null,
    notes ?? null,
  ].filter(Boolean).join("\n");

  const [referral] = await db.insert(referralsTable).values({
    title,
    referralSourceId,
    clientFirstName: intake.clientFirstName ?? undefined,
    clientLastName: intake.clientLastName ?? undefined,
    clientEmail: intake.clientEmail ?? undefined,
    clientPhone: intake.clientPhone ?? undefined,
    clientType: (intake.fileType?.toLowerCase().includes("buyer") ? "buyer"
      : intake.fileType?.toLowerCase().includes("seller") ? "seller"
      : undefined) as string | undefined,
    notes: combinedNotes || undefined,
    agentId: agentId ?? undefined,
    status: "active",
    stage: "initial contact",
  }).returning();

  // Record assignment history if agent provided
  if (agentId) {
    await db.insert(referralAssignmentHistoryTable).values({
      referralId: referral.id,
      agentId,
      action: "assigned",
    });
  }

  // Mark intake as converted
  const session = (req as any).session;
  const reviewerName = session?.firstName
    ? `${session.firstName} ${session.lastName ?? ""}`.trim()
    : "Admin";

  await db.update(intakeSubmissionsTable).set({
    status: "converted",
    convertedReferralId: String(referral.id),
    reviewedAt: new Date(),
    reviewedBy: reviewerName,
    updatedAt: new Date(),
  }).where(eq(intakeSubmissionsTable.id, id));

  res.status(201).json({ referralId: referral.id, intakeId: id });
});

export default router;
