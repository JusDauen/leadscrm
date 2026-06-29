import { Router, type IRouter } from "express";
import { eq, inArray, desc } from "drizzle-orm";
import multer from "multer";
import {
  db,
  leadsTable,
  leadActivitiesTable,
  referralsTable,
  communicationsTable,
  contactsTable,
  unmatchedInboundMessagesTable,
  intakeSubmissionsTable,
  emailParserConfigsTable,
} from "@workspace/db";
import { applyParser } from "../lib/emailParser";
import { requireAdmin } from "../middleware/auth";

const router: IRouter = Router();

const multipartFields = multer({ storage: multer.memoryStorage() }).none();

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

/** Parse display name from "First Last <email@example.com>" → { firstName, lastName } */
function parseName(raw: string): { firstName: string | null; lastName: string | null } {
  const nameMatch = raw.match(/^([^<]+)</);
  if (!nameMatch) return { firstName: null, lastName: null };
  const parts = nameMatch[1].trim().split(/\s+/);
  if (parts.length === 0) return { firstName: null, lastName: null };
  const firstName = parts[0] ?? null;
  const lastName = parts.length > 1 ? parts.slice(1).join(" ") : null;
  return { firstName, lastName };
}

// ── Inbound SMS (Twilio webhook) ──────────────────────────────────────────────
// Matched leads/referrals are logged directly. Unrecognised numbers go to queue.

router.post("/webhooks/twilio-inbound", async (req, res): Promise<void> => {
  const from: string = (req.body?.From as string) ?? "";
  const body: string = (req.body?.Body as string) ?? "";

  if (!from || !body.trim()) {
    res.status(200).type("text/xml").send("<Response/>");
    return;
  }

  const normalizedFrom = normalizePhone(from);
  req.log.info({ from, normalizedFrom }, "Inbound SMS received");

  // ── Match against leads ────────────────────────────────────────────────────
  const leads = await db.select().from(leadsTable);
  const matchedLead = leads.find(l => l.phone && normalizePhone(l.phone) === normalizedFrom);

  if (matchedLead) {
    await db.insert(leadActivitiesTable).values({
      leadId: matchedLead.id,
      type: "note",
      content: `Inbound SMS: ${body.trim()}`,
      createdBy: "client",
    });
    req.log.info({ leadId: matchedLead.id }, "Inbound SMS logged to lead");
    res.status(200).type("text/xml").send("<Response/>");
    return;
  }

  // ── Match against referrals ────────────────────────────────────────────────
  const referrals = await db.select().from(referralsTable);
  const matchedReferral = referrals.find(r => r.clientPhone && normalizePhone(r.clientPhone) === normalizedFrom);

  if (matchedReferral) {
    await db.insert(unmatchedInboundMessagesTable).values({
      channel: "sms",
      sender: from,
      body: body.trim(),
      matchType: "client_referral",
      suggestedReferralId: matchedReferral.id,
      status: "pending",
    });
    req.log.info({ referralId: matchedReferral.id }, "Inbound SMS queued — matched to referral");
    res.status(200).type("text/xml").send("<Response/>");
    return;
  }

  // ── No match — send to review queue ───────────────────────────────────────
  await db.insert(unmatchedInboundMessagesTable).values({
    channel: "sms",
    sender: from,
    body: body.trim(),
    matchType: "none",
    status: "pending",
  });
  req.log.warn({ from }, "Inbound SMS queued — no lead or referral matched");
  res.status(200).type("text/xml").send("<Response/>");
});

// ── Inbound Email (SendGrid Inbound Parse webhook) ────────────────────────────

router.post("/webhooks/email-inbound", multipartFields, async (req, res): Promise<void> => {
  const fromRaw: string = (req.body?.from as string) ?? "";
  const toRaw: string = (req.body?.to as string) ?? "";
  const envelopeRaw: string = (req.body?.envelope as string) ?? "";
  const subject: string = (req.body?.subject as string) ?? "";
  const text: string = (req.body?.text as string) ?? (req.body?.html as string) ?? "";

  if (!fromRaw) {
    res.status(200).json({ ok: true });
    return;
  }

  const fromEmail = extractEmail(fromRaw);

  // Prefer the SMTP envelope `to` (most reliable) over the To header.
  // SendGrid sends envelope as JSON: {"to":["addr@domain"],"from":"addr"}
  let toDomain = "";
  try {
    const envelope = envelopeRaw ? (JSON.parse(envelopeRaw) as { to?: string[] }) : null;
    const envelopeTo = envelope?.to?.[0] ?? "";
    toDomain = envelopeTo.split("@")[1]?.toLowerCase() ?? "";
  } catch {
    // fall through to To header
  }
  if (!toDomain) {
    const toEmail = extractEmail(toRaw);
    toDomain = toEmail.split("@")[1]?.toLowerCase() ?? "";
  }

  const snippet = text.slice(0, 2000).trim();

  req.log.info(
    { from: fromEmail, toRaw, envelopeRaw: envelopeRaw.slice(0, 200), toDomain, subject },
    "Inbound email received",
  );

  // ── leads.tomlinsonbd.com → always intake queue ───────────────────────────────
  if (toDomain === "leads.tomlinsonbd.com" || toDomain === "") {
    // Find first matching active parser
    const parsers = await db
      .select()
      .from(emailParserConfigsTable)
      .where(eq(emailParserConfigsTable.isActive, true));

    const matchingParser = parsers.find(p => {
      const domainMatch = !p.matchSenderDomain ||
        fromEmail.endsWith(`@${p.matchSenderDomain.toLowerCase()}`);
      const subjectMatch = !p.matchSubjectContains ||
        subject.toLowerCase().includes(p.matchSubjectContains.toLowerCase());
      return domainMatch && subjectMatch;
    });

    let extracted: Record<string, string> = {};
    if (matchingParser) {
      extracted = applyParser(matchingParser.rules, snippet) as Record<string, string>;
      req.log.info({ parserId: matchingParser.id, extracted }, "Applied email parser");
    }

    const { firstName: parsedFirst, lastName: parsedLast } = parseName(fromRaw);
    await db.insert(intakeSubmissionsTable).values({
      status: "pending",
      clientFirstName: extracted.clientFirstName ?? parsedFirst,
      clientLastName: extracted.clientLastName ?? parsedLast,
      clientEmail: extracted.clientEmail ?? (fromEmail || null),
      clientPhone: extracted.clientPhone ?? null,
      referralSource: extracted.referralSource ?? null,
      comments: extracted.comments ?? null,
      rawEmailFrom: fromRaw,
      rawEmailSubject: subject || null,
      rawEmailBody: snippet,
    });
    req.log.info({ from: fromEmail, parserId: matchingParser?.id ?? null },
      "Inbound email (leads domain) — created intake submission");
    res.status(200).json({ ok: true });
    return;
  }

  // ── reply.tomlinsonbd.com → match against existing records, queue for review ──

  // 1. Match against lead email
  const leads = await db.select().from(leadsTable);
  const matchedLead = leads.find(l => l.email && l.email.toLowerCase() === fromEmail);
  if (matchedLead) {
    await db.insert(unmatchedInboundMessagesTable).values({
      channel: "email",
      sender: fromRaw,
      subject: subject || null,
      body: snippet,
      matchType: "client_lead",
      suggestedLeadId: matchedLead.id,
      status: "pending",
    });
    req.log.info({ leadId: matchedLead.id }, "Inbound reply queued — matched to lead");
    res.status(200).json({ ok: true });
    return;
  }

  // 2. Match against referral clientEmail
  const referrals = await db.select().from(referralsTable);
  const matchedClientReferral = referrals.find(r => r.clientEmail && r.clientEmail.toLowerCase() === fromEmail);
  if (matchedClientReferral) {
    await db.insert(unmatchedInboundMessagesTable).values({
      channel: "email",
      sender: fromRaw,
      subject: subject || null,
      body: snippet,
      matchType: "client_referral",
      suggestedReferralId: matchedClientReferral.id,
      status: "pending",
    });
    req.log.info({ referralId: matchedClientReferral.id }, "Inbound reply queued — matched to referral (client)");
    res.status(200).json({ ok: true });
    return;
  }

  // 3. Match against assigned agent email
  const [matchedContact] = await db
    .select({ id: contactsTable.id })
    .from(contactsTable)
    .where(eq(contactsTable.email, fromEmail));

  if (matchedContact) {
    const agentReferrals = referrals.filter(r => r.agentId === matchedContact.id);

    if (agentReferrals.length === 1) {
      await db.insert(unmatchedInboundMessagesTable).values({
        channel: "email",
        sender: fromRaw,
        subject: subject || null,
        body: snippet,
        matchType: "agent_unambiguous",
        suggestedReferralId: agentReferrals[0].id,
        suggestedContactId: matchedContact.id,
        status: "pending",
      });
      req.log.info({ referralId: agentReferrals[0].id, contactId: matchedContact.id }, "Inbound reply queued — agent, unambiguous referral");
      res.status(200).json({ ok: true });
      return;
    }

    if (agentReferrals.length > 1) {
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
        await db.insert(unmatchedInboundMessagesTable).values({
          channel: "email",
          sender: fromRaw,
          subject: subject || null,
          body: snippet,
          matchType: "agent_subject_match",
          suggestedReferralId: subjectMatch.referralId,
          suggestedContactId: matchedContact.id,
          status: "pending",
        });
        req.log.info({ referralId: subjectMatch.referralId, contactId: matchedContact.id }, "Inbound reply queued — agent, subject-matched referral");
        res.status(200).json({ ok: true });
        return;
      }

      await db.insert(unmatchedInboundMessagesTable).values({
        channel: "email",
        sender: fromRaw,
        subject: subject || null,
        body: snippet,
        matchType: "agent_ambiguous",
        suggestedContactId: matchedContact.id,
        status: "pending",
      });
      req.log.warn({ from: fromEmail, contactId: matchedContact.id, candidateReferralIds: referralIds }, "Inbound reply queued — agent matched, referral ambiguous");
      res.status(200).json({ ok: true });
      return;
    }
  }

  // 4. No match on reply domain — queue as unmatched for manual review
  await db.insert(unmatchedInboundMessagesTable).values({
    channel: "email",
    sender: fromRaw,
    subject: subject || null,
    body: snippet,
    matchType: "none",
    status: "pending",
  });
  req.log.warn({ from: fromEmail }, "Inbound reply queued — no match found");
  res.status(200).json({ ok: true });
});

// ── List pending inbound queue (admin only) ───────────────────────────────────

router.get("/webhooks/unmatched", requireAdmin, async (req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(unmatchedInboundMessagesTable)
    .where(eq(unmatchedInboundMessagesTable.status, "pending"))
    .orderBy(desc(unmatchedInboundMessagesTable.receivedAt));

  if (rows.length === 0) {
    res.json([]);
    return;
  }

  const leadIds = rows.map(r => r.suggestedLeadId).filter((x): x is number => x !== null);
  const referralIds = rows.map(r => r.suggestedReferralId).filter((x): x is number => x !== null);

  const leads = leadIds.length
    ? await db.select({ id: leadsTable.id, firstName: leadsTable.firstName, lastName: leadsTable.lastName })
        .from(leadsTable).where(inArray(leadsTable.id, leadIds))
    : [];
  const referrals = referralIds.length
    ? await db.select({ id: referralsTable.id, clientFirstName: referralsTable.clientFirstName, clientLastName: referralsTable.clientLastName })
        .from(referralsTable).where(inArray(referralsTable.id, referralIds))
    : [];

  const leadMap = Object.fromEntries(leads.map(l => [l.id, `${l.firstName} ${l.lastName}`.trim()]));
  const referralMap = Object.fromEntries(referrals.map(r => [r.id, `${r.clientFirstName} ${r.clientLastName}`.trim()]));

  const enriched = rows.map(r => ({
    ...r,
    suggestedLeadName: r.suggestedLeadId != null ? (leadMap[r.suggestedLeadId] ?? null) : null,
    suggestedReferralName: r.suggestedReferralId != null ? (referralMap[r.suggestedReferralId] ?? null) : null,
  }));

  res.json(enriched);
});

// ── Approve (route to lead or referral) ──────────────────────────────────────

router.post("/webhooks/unmatched/:id/approve", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const { leadId, referralId } = (req.body ?? {}) as { leadId?: number; referralId?: number };

  const [item] = await db
    .select()
    .from(unmatchedInboundMessagesTable)
    .where(eq(unmatchedInboundMessagesTable.id, id));

  if (!item) { res.status(404).json({ error: "Not found" }); return; }

  const resolvedLeadId = leadId ?? item.suggestedLeadId ?? null;
  const resolvedReferralId = referralId ?? item.suggestedReferralId ?? null;

  if (resolvedLeadId) {
    const content = [
      item.subject ? `Subject: ${item.subject}` : null,
      item.body,
    ].filter(Boolean).join("\n");
    await db.insert(leadActivitiesTable).values({
      leadId: resolvedLeadId,
      type: item.channel === "sms" ? "note" : "email",
      content,
      createdBy: item.sender,
    });
    req.log.info({ leadId: resolvedLeadId, queueId: id }, "Inbound message approved → lead activity");
  } else if (resolvedReferralId) {
    await db.insert(communicationsTable).values({
      type: item.channel === "sms" ? "text" : "email",
      referralId: resolvedReferralId,
      contactId: item.suggestedContactId ?? null,
      subject: item.subject || `Inbound ${item.channel.toUpperCase()} from ${item.sender}`,
      body: item.body,
      direction: "inbound",
      status: "received",
      outcome: "",
    });
    req.log.info({ referralId: resolvedReferralId, queueId: id }, "Inbound message approved → communication");
  } else {
    res.status(400).json({ error: "No lead or referral to route to — provide leadId or referralId" });
    return;
  }

  await db.delete(unmatchedInboundMessagesTable).where(eq(unmatchedInboundMessagesTable.id, id));
  res.json({ ok: true });
});

// ── Dismiss (delete from queue) ───────────────────────────────────────────────

router.delete("/webhooks/unmatched/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  await db.delete(unmatchedInboundMessagesTable).where(eq(unmatchedInboundMessagesTable.id, id));
  res.json({ ok: true });
});

export default router;
