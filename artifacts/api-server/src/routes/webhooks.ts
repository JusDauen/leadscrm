import { Router, type IRouter } from "express";
import { eq, or } from "drizzle-orm";
import {
  db,
  leadsTable,
  leadActivitiesTable,
  referralsTable,
  communicationsTable,
  unmatchedInboundMessagesTable,
} from "@workspace/db";
import { requireAdmin } from "../middleware/auth";

const router: IRouter = Router();

// ── Helpers ───────────────────────────────────────────────────────────────────

function normalizePhone(raw: string): string {
  return raw.replace(/\D/g, "");
}

function extractEmail(raw: string): string {
  const m = raw.match(/<([^>]+)>/);
  return (m ? m[1] : raw).trim().toLowerCase();
}

// ── Inbound SMS (Twilio webhook) ──────────────────────────────────────────────
// Configure in Twilio: Messaging → Phone Numbers → incoming webhook URL =
// https://<your-domain>/api/webhooks/twilio-inbound
// Method: HTTP POST

router.post("/webhooks/twilio-inbound", async (req, res): Promise<void> => {
  const from: string = (req.body?.From as string) ?? "";
  const body: string = (req.body?.Body as string) ?? "";

  if (!from || !body.trim()) {
    res.status(200).send("<Response/>");
    return;
  }

  const normalizedFrom = normalizePhone(from);

  req.log.info({ from, normalizedFrom }, "Inbound SMS received");

  const leads = await db.select().from(leadsTable);
  const matchedLead = leads.find(l => l.phone && normalizePhone(l.phone) === normalizedFrom);

  if (matchedLead) {
    await db.insert(leadActivitiesTable).values({
      leadId: matchedLead.id,
      type: "note",
      content: `Inbound SMS: ${body.trim()}`,
      createdBy: from,
    });
    req.log.info({ leadId: matchedLead.id }, "Inbound SMS matched to lead");
    res.status(200).type("text/xml").send("<Response/>");
    return;
  }

  const referrals = await db.select().from(referralsTable);
  const matchedReferral = referrals.find(r => r.clientPhone && normalizePhone(r.clientPhone) === normalizedFrom);

  if (matchedReferral) {
    await db.insert(communicationsTable).values({
      type: "text",
      referralId: matchedReferral.id,
      subject: `Inbound SMS from ${from}`,
      body: body.trim(),
      direction: "inbound",
      status: "received",
      outcome: "",
    });
    req.log.info({ referralId: matchedReferral.id }, "Inbound SMS matched to referral");
    res.status(200).type("text/xml").send("<Response/>");
    return;
  }

  req.log.warn({ from }, "Inbound SMS — no lead or referral matched sender phone");
  await db.insert(unmatchedInboundMessagesTable).values({
    channel: "sms",
    sender: from,
    body: body.trim(),
  });

  res.status(200).type("text/xml").send("<Response/>");
});

// ── Inbound Email (SendGrid Inbound Parse webhook) ────────────────────────────
// Configure in SendGrid: Settings → Inbound Parse → add host/URL:
// https://<your-domain>/api/webhooks/email-inbound
// SendGrid sends application/x-www-form-urlencoded

router.post("/webhooks/email-inbound", async (req, res): Promise<void> => {
  const fromRaw: string = (req.body?.from as string) ?? "";
  const subject: string = (req.body?.subject as string) ?? "";
  const text: string = (req.body?.text as string) ?? (req.body?.html as string) ?? "";

  if (!fromRaw) {
    res.status(200).json({ ok: true });
    return;
  }

  const fromEmail = extractEmail(fromRaw);

  req.log.info({ from: fromEmail, subject }, "Inbound email received");

  const leads = await db.select().from(leadsTable);
  const matchedLead = leads.find(l => l.email && l.email.toLowerCase() === fromEmail);

  if (matchedLead) {
    const snippet = text.slice(0, 500).trim();
    await db.insert(leadActivitiesTable).values({
      leadId: matchedLead.id,
      type: "email",
      content: [subject ? `Subject: ${subject}` : null, snippet].filter(Boolean).join("\n"),
      createdBy: fromRaw,
    });
    req.log.info({ leadId: matchedLead.id }, "Inbound email matched to lead");
    res.status(200).json({ ok: true });
    return;
  }

  const referrals = await db.select().from(referralsTable);
  const matchedReferral = referrals.find(r => r.clientEmail && r.clientEmail.toLowerCase() === fromEmail);

  if (matchedReferral) {
    const snippet = text.slice(0, 500).trim();
    await db.insert(communicationsTable).values({
      type: "email",
      referralId: matchedReferral.id,
      subject: subject || `Inbound email from ${fromRaw}`,
      body: snippet,
      direction: "inbound",
      status: "received",
      outcome: "",
    });
    req.log.info({ referralId: matchedReferral.id }, "Inbound email matched to referral");
    res.status(200).json({ ok: true });
    return;
  }

  req.log.warn({ from: fromEmail }, "Inbound email — no lead or referral matched sender email");
  await db.insert(unmatchedInboundMessagesTable).values({
    channel: "email",
    sender: fromRaw,
    subject: subject || null,
    body: text.slice(0, 2000).trim(),
  });

  res.status(200).json({ ok: true });
});

// ── List unmatched inbound messages (admin only) ──────────────────────────────

router.get("/webhooks/unmatched", requireAdmin, async (req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(unmatchedInboundMessagesTable)
    .orderBy(unmatchedInboundMessagesTable.receivedAt);
  res.json(rows);
});

export default router;
