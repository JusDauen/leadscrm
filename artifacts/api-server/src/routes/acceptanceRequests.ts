import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { randomUUID } from "crypto";
import PDFDocument from "pdfkit";
import {
  db,
  referralAcceptanceRequestsTable,
  referralsTable,
  contactsTable,
  feesTable,
  referralSourcesTable,
} from "@workspace/db";
import { sendSms } from "../sms";
import { getUncachableResendClient } from "../email";
import { requireAdmin } from "../middleware/auth";
import { getOfficeForAgent, officeSmsPrefix, officeSenderName, officeReplyTo, officeFooterHtml } from "../lib/officeContext";

const router: IRouter = Router();

function formatName(c: { firstName: string; lastName: string }) {
  return `${c.firstName} ${c.lastName}`;
}

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

function fmtDate(d: Date): string {
  return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

function fmtCurrency(n: number | string | null | undefined): string {
  if (n == null) return "";
  const num = typeof n === "string" ? parseFloat(n) : n;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(num);
}

router.post("/referrals/:id/send-acceptance", requireAdmin, async (req, res): Promise<void> => {
  const referralId = parseInt(req.params.id as string, 10);
  if (isNaN(referralId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, referralId));
  if (!referral) { res.status(404).json({ error: "Referral not found" }); return; }
  if (!referral.agentId) { res.status(400).json({ error: "No agent assigned to this referral" }); return; }

  const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));
  if (!agent) { res.status(404).json({ error: "Agent not found" }); return; }

  const { baseUrl, tenureMonths, delivery = "sms" } = req.body ?? {};

  // Validate delivery-specific requirements
  if (delivery === "sms" && !agent.phone) {
    res.status(400).json({ error: "Agent has no phone number on file" }); return;
  }
  if (delivery === "email" && !agent.email) {
    res.status(400).json({ error: "Agent has no email address on file" }); return;
  }

  const tenure = typeof tenureMonths === "number" ? tenureMonths : (referral.tenureMonths ?? 24);
  if (tenure !== (referral.tenureMonths ?? 24)) {
    await db.update(referralsTable).set({ tenureMonths: tenure }).where(eq(referralsTable.id, referralId));
  }

  // Block re-sends if this referral has already been accepted
  const [alreadyAccepted] = await db
    .select()
    .from(referralAcceptanceRequestsTable)
    .where(and(
      eq(referralAcceptanceRequestsTable.referralId, referralId),
      eq(referralAcceptanceRequestsTable.status, "accepted"),
    ));
  if (alreadyAccepted) {
    res.status(409).json({ error: "This referral has already been accepted — no new acceptance request can be sent" });
    return;
  }

  const office = await getOfficeForAgent(referral.agentId);

  const token = randomUUID();
  const [acceptanceReq] = await db.insert(referralAcceptanceRequestsTable).values({
    referralId,
    agentId: referral.agentId,
    token,
    status: "pending",
  }).returning();

  const acceptUrl = `${baseUrl ?? ""}/accept/${token}`;
  const clientName = [referral.clientFirstName, referral.clientLastName].filter(Boolean).join(" ") || "a client";
  const baseResponse = { ...acceptanceReq, agentName: formatName(agent), referralTitle: referral.title, acceptanceUrl: acceptUrl };

  if (delivery === "link") {
    // Just return the URL — no send
    req.log.info({ referralId, token }, "Acceptance link generated (no send)");
    res.status(201).json(baseResponse);
    return;
  }

  if (delivery === "email") {
    const senderName = officeSenderName(office);
    const replyTo = officeReplyTo(office);
    const footerHtml = officeFooterHtml(office);
    req.log.info({ referralId, agentEmail: agent.email }, "Sending acceptance request email");
    try {
      const { client, fromEmail } = await getUncachableResendClient();
      const fromAddress = fromEmail.includes("<") ? fromEmail.replace(/^.*<(.+)>.*$/, `${senderName} <$1>`) : `${senderName} <${fromEmail}>`;
      const result = await client.emails.send({
        from: fromAddress,
        to: [agent.email],
        ...(replyTo ? { replyTo } : {}),
        subject: `New referral assigned to you: ${referral.title}`,
        html: `
          <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px">
            <h2 style="color:#1e293b;margin-bottom:8px">New Referral Assignment</h2>
            <p style="color:#475569;margin-bottom:24px">
              Hi ${agent.firstName}, you have been assigned a new referral for <strong>${clientName}</strong>. Please review the details and accept the referral below.
            </p>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;margin-bottom:24px">
              <p style="margin:0;font-weight:600;color:#0f172a">${referral.title}</p>
              ${referral.description ? `<p style="margin:8px 0 0;color:#64748b;font-size:14px">${referral.description}</p>` : ""}
            </div>
            <a href="${acceptUrl}"
              style="display:inline-block;background:#2563eb;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600">
              Review &amp; Accept Referral
            </a>
            <p style="color:#94a3b8;font-size:12px;margin-top:24px">
              This link is unique to you. If you have questions, please reply to this email.
            </p>
            ${footerHtml}
          </div>
        `,
      });
      if (result.error) {
        req.log.error({ resendError: result.error, agentEmail: agent.email }, "Rejected acceptance request email");
        res.status(500).json({ error: result.error.message ?? "Email rejected", detail: result.error });
        return;
      }
      req.log.info({ messageId: result.data?.id, agentEmail: agent.email }, "Acceptance request email sent");
      res.status(201).json(baseResponse);
    } catch (err: any) {
      req.log.error({ err }, "Failed to send acceptance request email");
      res.status(500).json({ error: err?.message ?? "Failed to send email" });
    }
    return;
  }

  // Default: SMS
  const officePrefix = officeSmsPrefix(office);
  const body = `${officePrefix}Hi ${agent.firstName}, you have been assigned a new referral lead for ${clientName}. Please review the details and accept the referral here:\n\n${acceptUrl}`;
  req.log.info({ referralId, agentPhone: agent.phone }, "Sending acceptance request SMS");
  try {
    const sid = await sendSms(agent.phone!, body);
    req.log.info({ sid, agentPhone: agent.phone }, "Acceptance request SMS sent");
    res.status(201).json(baseResponse);
  } catch (err: any) {
    req.log.error({ err }, "Failed to send acceptance request SMS");
    res.status(500).json({ error: err?.message ?? "Failed to send SMS" });
  }
});

router.get("/acceptance-requests/:token", async (req, res): Promise<void> => {
  const { token } = req.params;

  const [request] = await db
    .select()
    .from(referralAcceptanceRequestsTable)
    .where(eq(referralAcceptanceRequestsTable.token, token));

  if (!request) { res.status(404).json({ error: "Acceptance request not found" }); return; }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, request.referralId));
  const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, request.agentId));

  const [referralSource] = referral
    ? await db.select().from(referralSourcesTable).where(eq(referralSourcesTable.id, referral.referralSourceId))
    : [];

  // Check referral-level acceptance — any token for this referral may have been accepted
  const allRequestsForReferral = await db
    .select()
    .from(referralAcceptanceRequestsTable)
    .where(eq(referralAcceptanceRequestsTable.referralId, request.referralId));
  const referralAlreadyAccepted = allRequestsForReferral.some(r => r.status === "accepted");

  const rawFees = referral ? await db.select().from(feesTable).where(eq(feesTable.referralId, referral.id)) : [];
  const primaryFee = rawFees.find(f => f.type === "referral_fee") ?? rawFees[0] ?? null;
  const feesFormatted = rawFees.map(f => ({
    id: f.id,
    type: f.type ?? "other",
    amount: f.amount ? parseFloat(f.amount) : 0,
    payableTo: f.payableTo ?? null,
  }));
  const feeTotal = feesFormatted.reduce((sum, f) => sum + f.amount, 0) || null;

  const referralFeePercent = primaryFee?.referralFeePercent ? parseFloat(primaryFee.referralFeePercent) : null;
  const referralFeePercent2 = primaryFee?.referralFeePercent2 ? parseFloat(primaryFee.referralFeePercent2) : null;
  const referralFeePercent3 = primaryFee?.referralFeePercent3 ? parseFloat(primaryFee.referralFeePercent3) : null;
  const upchargePercent = primaryFee?.upchargePercent ? parseFloat(primaryFee.upchargePercent) : null;
  const feePercentTotal = [referralFeePercent, referralFeePercent2, referralFeePercent3, upchargePercent]
    .filter((p): p is number => p !== null && p > 0)
    .reduce((sum, p) => sum + p, 0) || null;

  const clientName = referral
    ? [referral.clientFirstName, referral.clientLastName].filter(Boolean).join(" ") || null
    : null;

  res.json({
    id: request.id,
    token: request.token,
    status: request.status,
    referralId: request.referralId,
    referralTitle: referral?.title ?? "",
    agentId: request.agentId,
    agentName: agent ? formatName(agent) : "",
    referralSourceName: referralSource?.name ?? null,
    referralSourceType: referralSource?.type ?? null,
    referralSourceWebsite: referralSource?.website ?? null,
    clientName,
    clientType: referral?.clientType ?? null,
    clientPhone: referral?.clientPhone ?? null,
    clientEmail: referral?.clientEmail ?? null,
    propertyAddress: referral?.propertyAddress ?? null,
    desiredArea: referral?.desiredArea ?? null,
    priceRangeMin: referral?.priceRangeMin ? parseFloat(referral.priceRangeMin) : null,
    priceRangeMax: referral?.priceRangeMax ? parseFloat(referral.priceRangeMax) : null,
    feeAmount: primaryFee?.amount ? parseFloat(primaryFee.amount) : null,
    feeType: primaryFee?.type ?? null,
    fees: feesFormatted,
    feeTotal,
    referralFeePercent,
    referralFeePercent2,
    referralFeePercent3,
    upchargePercent,
    feePercentTotal,
    tenureMonths: referral?.tenureMonths ?? 24,
    alreadyAccepted: referralAlreadyAccepted,
    createdAt: request.createdAt,
  });
});

router.post("/acceptance-requests/:token/accept", async (req, res): Promise<void> => {
  const { token } = req.params;

  const [request] = await db
    .select()
    .from(referralAcceptanceRequestsTable)
    .where(eq(referralAcceptanceRequestsTable.token, token));

  if (!request) { res.status(404).json({ error: "Acceptance request not found" }); return; }
  if (request.status === "accepted") { res.status(409).json({ error: "Already accepted" }); return; }

  // Referral-level check: another token for the same referral may already be accepted
  const [existingAccepted] = await db
    .select()
    .from(referralAcceptanceRequestsTable)
    .where(and(
      eq(referralAcceptanceRequestsTable.referralId, request.referralId),
      eq(referralAcceptanceRequestsTable.status, "accepted"),
    ));
  if (existingAccepted) {
    res.status(409).json({ error: "This referral has already been accepted" });
    return;
  }

  const { agentSignature } = req.body ?? {};
  if (!agentSignature || typeof agentSignature !== "string" || agentSignature.trim().length < 2) {
    res.status(400).json({ error: "agentSignature is required" }); return;
  }

  const acceptedAt = new Date();

  // Generate a permanent live-update token for this referral (idempotent — keep existing if already set)
  const [currentReferral] = await db.select().from(referralsTable).where(eq(referralsTable.id, request.referralId));
  let liveUpdateToken = currentReferral?.liveUpdateToken ?? null;
  if (!liveUpdateToken) {
    const { randomUUID } = await import("crypto");
    liveUpdateToken = randomUUID();
    await db.update(referralsTable).set({ liveUpdateToken }).where(eq(referralsTable.id, request.referralId));
  }

  const [updated] = await db
    .update(referralAcceptanceRequestsTable)
    .set({ status: "accepted", agentSignature: agentSignature.trim(), acceptedAt })
    .where(and(
      eq(referralAcceptanceRequestsTable.id, request.id),
      eq(referralAcceptanceRequestsTable.status, "pending"),
    ))
    .returning();

  if (!updated) {
    res.status(409).json({ error: "This referral has already been accepted" });
    return;
  }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, request.referralId));
  const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, request.agentId));

  if (agent?.phone && referral) {
    const office = await getOfficeForAgent(agent.id);
    const officePrefix = officeSmsPrefix(office);

    const tenureMonths = referral.tenureMonths ?? 24;
    const expiryDate = fmtDate(addMonths(acceptedAt, tenureMonths));
    const clientName = [referral.clientFirstName, referral.clientLastName].filter(Boolean).join(" ") || "your client";
    const priceRange = (referral.priceRangeMin || referral.priceRangeMax)
      ? `${fmtCurrency(referral.priceRangeMin)} – ${fmtCurrency(referral.priceRangeMax)}`
      : null;

    const fees = await db.select().from(feesTable).where(eq(feesTable.referralId, referral.id));
    const primaryFee = fees.find(f => f.type === "referral_fee") ?? fees[0] ?? null;

    const domains = process.env.REPLIT_DOMAINS ?? "";
    const baseUrl = domains.split(",")[0]?.trim() ? `https://${domains.split(",")[0].trim()}` : "";
    const liveLink = liveUpdateToken && baseUrl ? `${baseUrl}/live/${liveUpdateToken}` : null;

    const lines = [
      `${officePrefix}Hi ${agent.firstName}, thank you for accepting the referral for ${clientName}.`,
      "",
      "=== Referral Details ===",
      `Client: ${clientName}`,
      referral.clientType ? `Type: ${referral.clientType === "buyer" ? "Buyer" : "Seller"}` : null,
      referral.clientPhone ? `Phone: ${referral.clientPhone}` : null,
      referral.clientEmail ? `Email: ${referral.clientEmail}` : null,
      referral.propertyAddress ? `Property: ${referral.propertyAddress}` : null,
      referral.desiredArea ? `Area: ${referral.desiredArea}` : null,
      priceRange ? `Price Range: ${priceRange}` : null,
      primaryFee ? `Referral Fee: ${fmtCurrency(primaryFee.amount)} (${primaryFee.type?.replace(/_/g, " ")})` : null,
      `Tenure: ${tenureMonths} months (expires ${expiryDate})`,
      liveLink ? "" : null,
      liveLink ? `=== Your Update Link (use anytime) ===` : null,
      liveLink ? liveLink : null,
    ].filter((l) => l !== null).join("\n");

    try {
      await sendSms(agent.phone, lines);
      req.log.info({ agentPhone: agent.phone, referralId: referral.id }, "Acceptance confirmation SMS sent");
    } catch (err: any) {
      req.log.error({ err }, "Failed to send acceptance confirmation SMS");
    }
  }

  res.json({
    ...updated,
    agentName: agent ? formatName(agent) : null,
    referralTitle: referral?.title ?? null,
  });
});

router.get("/acceptance-requests/:token/pdf", async (req, res): Promise<void> => {
  const { token } = req.params;

  const [request] = await db
    .select()
    .from(referralAcceptanceRequestsTable)
    .where(eq(referralAcceptanceRequestsTable.token, token));

  if (!request) { res.status(404).json({ error: "Acceptance request not found" }); return; }
  if (request.status !== "accepted") { res.status(400).json({ error: "This acceptance request has not been accepted yet" }); return; }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, request.referralId));
  const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, request.agentId));

  const fees = referral ? await db.select().from(feesTable).where(eq(feesTable.referralId, referral.id)) : [];
  const primaryFee = fees.find(f => f.type === "referral_fee") ?? fees[0] ?? null;

  const acceptedAt = request.acceptedAt ? new Date(request.acceptedAt) : new Date();
  const tenureMonths = referral?.tenureMonths ?? 24;
  const expiryDate = addMonths(acceptedAt, tenureMonths);

  const clientName = referral
    ? [referral.clientFirstName, referral.clientLastName].filter(Boolean).join(" ") || "Unknown Client"
    : "Unknown Client";
  const agentName = agent ? formatName(agent) : "Unknown Agent";

  const doc = new PDFDocument({ margin: 60, size: "LETTER" });

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="acceptance-agreement-${token.slice(0, 8)}.pdf"`);
  doc.pipe(res);

  const pageWidth = doc.page.width - 120;

  doc.fontSize(22).font("Helvetica-Bold").text("Referral Acceptance Agreement", { align: "center" });
  doc.moveDown(0.5);
  doc.moveTo(60, doc.y).lineTo(doc.page.width - 60, doc.y).strokeColor("#cccccc").lineWidth(1).stroke();
  doc.moveDown(1);

  doc.fontSize(11).font("Helvetica").fillColor("#555555")
    .text("This document confirms that the agent identified below has accepted the referral described herein and agrees to all terms of tenure and fee arrangements.", { width: pageWidth });
  doc.moveDown(1.5);

  const drawSection = (title: string, rows: Array<[string, string | null | undefined]>) => {
    doc.fontSize(12).font("Helvetica-Bold").fillColor("#111111").text(title);
    doc.moveDown(0.3);
    doc.moveTo(60, doc.y).lineTo(doc.page.width - 60, doc.y).strokeColor("#dddddd").lineWidth(0.5).stroke();
    doc.moveDown(0.4);
    for (const [label, value] of rows) {
      if (!value) continue;
      const labelWidth = 170;
      const valueX = 60 + labelWidth + 10;
      const startY = doc.y;
      doc.fontSize(10).font("Helvetica-Bold").fillColor("#444444").text(label, 60, startY, { width: labelWidth, continued: false });
      doc.fontSize(10).font("Helvetica").fillColor("#111111").text(value, valueX, startY, { width: pageWidth - labelWidth - 10 });
      doc.moveDown(0.15);
    }
    doc.moveDown(0.8);
  };

  drawSection("Client Information", [
    ["Client Name", clientName],
    ["Client Type", referral?.clientType ? (referral.clientType === "buyer" ? "Buyer" : "Seller") : null],
    ["Phone", referral?.clientPhone ?? null],
    ["Email", referral?.clientEmail ?? null],
    ["Property Address", referral?.propertyAddress ?? null],
    ["Desired Area", referral?.desiredArea ?? null],
    ["Price Range", (referral?.priceRangeMin || referral?.priceRangeMax)
      ? `${fmtCurrency(referral?.priceRangeMin)} – ${fmtCurrency(referral?.priceRangeMax)}`
      : null],
  ]);

  drawSection("Fee Arrangement", [
    ["Fee Type", primaryFee?.type?.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()) ?? null],
    ["Fee Amount", primaryFee?.amount ? fmtCurrency(primaryFee.amount) : null],
    ["Payable To", primaryFee?.payableTo ?? null],
  ]);

  drawSection("Tenure Terms", [
    ["Tenure Period", `${tenureMonths} months`],
    ["Start Date", fmtDate(acceptedAt)],
    ["Expiry Date", fmtDate(expiryDate)],
  ]);

  drawSection("Agent & Signature", [
    ["Agent Name", agentName],
    ["Electronic Signature", request.agentSignature ?? null],
    ["Accepted On", fmtDate(acceptedAt)],
    ["Accepted At (UTC)", acceptedAt.toISOString()],
  ]);

  doc.moveDown(1);
  doc.moveTo(60, doc.y).lineTo(doc.page.width - 60, doc.y).strokeColor("#cccccc").lineWidth(1).stroke();
  doc.moveDown(0.8);
  doc.fontSize(9).font("Helvetica").fillColor("#888888")
    .text(`Document generated on ${new Date().toISOString()} · Agreement token: ${token}`, { align: "center", width: pageWidth });

  doc.end();
});

router.get("/referrals/:id/acceptance-requests", async (req, res): Promise<void> => {
  const referralId = parseInt(req.params.id as string, 10);
  if (isNaN(referralId)) { res.status(400).json({ error: "Invalid id" }); return; }

  // Agents may only see acceptance requests for their own referrals
  const session = req.appSession!;
  if (session.role === "agent" && session.contactId) {
    const [ref] = await db.select({ agentId: referralsTable.agentId }).from(referralsTable).where(eq(referralsTable.id, referralId));
    if (!ref || ref.agentId !== session.contactId) {
      res.status(403).json({ error: "Access denied" });
      return;
    }
  }

  const requests = await db
    .select()
    .from(referralAcceptanceRequestsTable)
    .where(eq(referralAcceptanceRequestsTable.referralId, referralId))
    .orderBy(referralAcceptanceRequestsTable.createdAt);

  const withNames = await Promise.all(requests.map(async (r) => {
    const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, r.agentId));
    return { ...r, agentName: agent ? formatName(agent) : null, referralTitle: null };
  }));

  res.json(withNames);
});

export default router;
