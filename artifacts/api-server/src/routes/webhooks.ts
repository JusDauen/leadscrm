import { Router, type IRouter } from "express";
import { eq, inArray, desc } from "drizzle-orm";
import {
  db,
  leadsTable,
  leadActivitiesTable,
  referralsTable,
  communicationsTable,
  contactsTable,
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

/** Strip reply/forward prefixes so "Re: Re: Fwd: Hello" → "Hello" */
function stripRePrefix(subject: string): string {
  return subject.replace(/^(re|fwd?|fw):\s*/gi, "").trim().toLowerCase();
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

  const snippet = text.slice(0, 500).trim();

  // ── 1. Match against lead email ──────────────────────────────────────────────
  const leads = await db.select().from(leadsTable);
  const matchedLead = leads.find(l => l.email && l.email.toLowerCase() === fromEmail);
  if (matchedLead) {
    await db.insert(leadActivitiesTable).values({
      leadId: matchedLead.id,
      type: "email",
      content: [subject ? `Subject: ${subject}` : null, snippet].filter(Boolean).join("\n"),
      createdBy: fromRaw,
    });
    req.log.info({ leadId: matchedLead.id }, "Inbound email matched to lead (client)");
    res.status(200).json({ ok: true });
    return;
  }

  // ── 2. Match against referral clientEmail ────────────────────────────────────
  const referrals = await db.select().from(referralsTable);
  const matchedClientReferral = referrals.find(r => r.clientEmail && r.clientEmail.toLowerCase() === fromEmail);
  if (matchedClientReferral) {
    await db.insert(communicationsTable).values({
      type: "email",
      referralId: matchedClientReferral.id,
      subject: subject || `Inbound email from ${fromRaw}`,
      body: snippet,
      direction: "inbound",
      status: "received",
      outcome: "",
    });
    req.log.info({ referralId: matchedClientReferral.id }, "Inbound email matched to referral (client)");
    res.status(200).json({ ok: true });
    return;
  }

  // ── 3. Match against assigned agent email ────────────────────────────────────
  // An agent can be assigned to multiple referrals, so we use the subject line
  // to disambiguate: strip Re:/Fwd: and match against outbound communications
  // for that agent's referrals.
  const [matchedContact] = await db
    .select({ id: contactsTable.id })
    .from(contactsTable)
    .where(eq(contactsTable.email, fromEmail));

  if (matchedContact) {
    const agentReferrals = referrals.filter(r => r.agentId === matchedContact.id);

    if (agentReferrals.length === 1) {
      // Unambiguous — only one referral for this agent
      await db.insert(communicationsTable).values({
        type: "email",
        referralId: agentReferrals[0].id,
        contactId: matchedContact.id,
        subject: subject || `Inbound email from ${fromRaw}`,
        body: snippet,
        direction: "inbound",
        status: "received",
        outcome: "",
      });
      req.log.info({ referralId: agentReferrals[0].id, contactId: matchedContact.id }, "Inbound email matched to referral (assigned agent, unambiguous)");
      res.status(200).json({ ok: true });
      return;
    }

    if (agentReferrals.length > 1) {
      // Multiple referrals — try to narrow down by subject line
      const referralIds = agentReferrals.map(r => r.id);
      const recentComms = await db
        .select({ referralId: communicationsTable.referralId, subject: communicationsTable.subject })
        .from(communicationsTable)
        .where(inArray(communicationsTable.referralId, referralIds));

      const incomingBase = stripRePrefix(subject);
      const subjectMatch = incomingBase
        ? recentComms.find(c => c.subject && stripRePrefix(c.subject) === incomingBase)
        : null;

      if (subjectMatch?.referralId) {
        await db.insert(communicationsTable).values({
          type: "email",
          referralId: subjectMatch.referralId,
          contactId: matchedContact.id,
          subject: subject || `Inbound email from ${fromRaw}`,
          body: snippet,
          direction: "inbound",
          status: "received",
          outcome: "",
        });
        req.log.info({ referralId: subjectMatch.referralId, contactId: matchedContact.id }, "Inbound email matched to referral (assigned agent, subject match)");
        res.status(200).json({ ok: true });
        return;
      }

      // Agent matched but referral is ambiguous — store as unmatched with context
      req.log.warn({ from: fromEmail, contactId: matchedContact.id, candidateReferralIds: referralIds }, "Inbound email — agent matched but referral ambiguous (multiple referrals, subject did not match)");
      await db.insert(unmatchedInboundMessagesTable).values({
        channel: "email",
        sender: fromRaw,
        subject: subject || null,
        body: `[Agent contact #${matchedContact.id}, candidate referrals: ${referralIds.join(", ")}]\n\n${text.slice(0, 2000).trim()}`,
      });
      res.status(200).json({ ok: true });
      return;
    }
  }

  // ── 4. No match found ────────────────────────────────────────────────────────
  req.log.warn({ from: fromEmail }, "Inbound email — no match found");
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

// ── Dismiss (delete) an unmatched message ────────────────────────────────────

router.delete("/webhooks/unmatched/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  await db.delete(unmatchedInboundMessagesTable).where(eq(unmatchedInboundMessagesTable.id, id));
  res.json({ ok: true });
});

export default router;
