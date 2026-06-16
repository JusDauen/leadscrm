import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import {
  db,
  referralUpdateRequestsTable,
  referralsTable,
  contactsTable,
  followUpPlansTable,
  followUpStepsTable,
  feesTable,
  referralSourcesTable,
  officesTable,
} from "@workspace/db";
import { getUncachableResendClient } from "../email";
import { processScheduledEmails } from "../emailScheduler";
import { getOfficeForAgent, officeSenderName, officeReplyTo, officeFooterHtml } from "../lib/officeContext";

const router: IRouter = Router();

// Send update-request link to agent via email
router.post("/emails/send-update-request", async (req, res): Promise<void> => {
  const { referralId, baseUrl } = req.body ?? {};
  if (!referralId) { res.status(400).json({ error: "referralId required" }); return; }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, parseInt(referralId, 10)));
  if (!referral) { res.status(404).json({ error: "Referral not found" }); return; }
  if (!referral.agentId) { res.status(400).json({ error: "No agent assigned to this referral" }); return; }

  const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));
  if (!agent) { res.status(404).json({ error: "Agent contact not found" }); return; }

  const office = await getOfficeForAgent(referral.agentId);

  // Create an update request token (same shape as the existing flow)
  const token = randomUUID();
  await db.insert(referralUpdateRequestsTable).values({
    referralId: referral.id,
    agentId: referral.agentId,
    token,
    status: "pending",
  });

  const updateUrl = `${baseUrl ?? ""}/update/${token}`;
  const senderName = officeSenderName(office);
  const replyTo = officeReplyTo(office);
  const footerHtml = officeFooterHtml(office);

  req.log.info({ referralId: referral.id, agentEmail: agent.email }, "Sending update request email");

  try {
    const { client, fromEmail } = await getUncachableResendClient();
    const fromAddress = fromEmail.includes("<") ? fromEmail.replace(/^.*<(.+)>.*$/, `${senderName} <$1>`) : `${senderName} <${fromEmail}>`;
    const result = await client.emails.send({
      from: fromAddress,
      to: [agent.email],
      ...(replyTo ? { replyTo } : {}),
      subject: `Progress update requested: ${referral.title}`,
      html: `
        <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px">
          <h2 style="color:#1e293b;margin-bottom:8px">Progress Update Request</h2>
          <p style="color:#475569;margin-bottom:24px">
            Hi ${agent.firstName}, a progress update has been requested for the following referral:
          </p>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;margin-bottom:24px">
            <p style="margin:0;font-weight:600;color:#0f172a">${referral.title}</p>
            ${referral.description ? `<p style="margin:8px 0 0;color:#64748b;font-size:14px">${referral.description}</p>` : ""}
          </div>
          <a href="${updateUrl}"
            style="display:inline-block;background:#2563eb;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600">
            Submit Progress Update
          </a>
          <p style="color:#94a3b8;font-size:12px;margin-top:24px">
            This link is unique to you. If you have questions, please reply to this email.
          </p>
          ${footerHtml}
        </div>
      `,
    });
    if (result.error) {
      req.log.error({ resendError: result.error, agentEmail: agent.email }, "Resend rejected update request email");
      res.status(500).json({ error: result.error.message ?? "Resend rejected the email", detail: result.error });
      return;
    }
    req.log.info({ messageId: result.data?.id, agentEmail: agent.email }, "Update request email sent");
    res.json({ success: true, agentEmail: agent.email, token, messageId: result.data?.id });
  } catch (err: any) {
    req.log.error({ err }, "Failed to send update request email");
    res.status(500).json({ error: err?.message ?? "Failed to send email" });
  }
});

// Send form link to agent via email
router.post("/emails/send-form", async (req, res): Promise<void> => {
  const { referralId, token, baseUrl, templateTitle } = req.body ?? {};
  if (!referralId || !token) { res.status(400).json({ error: "referralId and token required" }); return; }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, parseInt(referralId, 10)));
  if (!referral) { res.status(404).json({ error: "Referral not found" }); return; }
  if (!referral.agentId) { res.status(400).json({ error: "No agent assigned to this referral" }); return; }

  const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));
  if (!agent) { res.status(404).json({ error: "Agent contact not found" }); return; }
  if (!agent.email) { res.status(400).json({ error: "Agent has no email address on file" }); return; }

  const office = await getOfficeForAgent(referral.agentId);
  const senderName = officeSenderName(office);
  const replyTo = officeReplyTo(office);
  const footerHtml = officeFooterHtml(office);

  const formUrl = `${baseUrl ?? ""}/form/${token}`;
  const formLabel = templateTitle ?? "a form";

  req.log.info({ referralId: referral.id, agentEmail: agent.email }, "Sending form link email");

  try {
    const { client, fromEmail } = await getUncachableResendClient();
    const fromAddress = fromEmail.includes("<") ? fromEmail.replace(/^.*<(.+)>.*$/, `${senderName} <$1>`) : `${senderName} <${fromEmail}>`;
    const result = await client.emails.send({
      from: fromAddress,
      to: [agent.email],
      ...(replyTo ? { replyTo } : {}),
      subject: `Form to fill out: ${referral.title}`,
      html: `
        <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px">
          <h2 style="color:#1e293b;margin-bottom:8px">You've been sent a form</h2>
          <p style="color:#475569;margin-bottom:24px">
            Hi ${agent.firstName}, please fill out ${formLabel} related to the following referral:
          </p>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;margin-bottom:24px">
            <p style="margin:0;font-weight:600;color:#0f172a">${referral.title}</p>
            ${referral.description ? `<p style="margin:8px 0 0;color:#64748b;font-size:14px">${referral.description}</p>` : ""}
          </div>
          <a href="${formUrl}"
            style="display:inline-block;background:#2563eb;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600">
            Open Form
          </a>
          <p style="color:#94a3b8;font-size:12px;margin-top:24px">
            This link is unique to you. If you have questions, please reply to this email.
          </p>
          ${footerHtml}
        </div>
      `,
    });
    if (result.error) {
      req.log.error({ resendError: result.error, agentEmail: agent.email }, "Rejected form link email");
      res.status(500).json({ error: result.error.message ?? "Email rejected", detail: result.error });
      return;
    }
    req.log.info({ messageId: result.data?.id, agentEmail: agent.email }, "Form link email sent");
    res.json({ success: true, agentEmail: agent.email, messageId: result.data?.id ?? null });
  } catch (err: any) {
    req.log.error({ err }, "Failed to send form link email");
    res.status(500).json({ error: err?.message ?? "Failed to send email" });
  }
});

// Send milestone reminder email for a follow-up plan
router.post("/emails/send-milestone-reminder", async (req, res): Promise<void> => {
  const { planId, agentEmail, agentName, agentId: explicitAgentId, baseUrl } = req.body ?? {};
  if (!planId) { res.status(400).json({ error: "planId required" }); return; }

  const [plan] = await db.select().from(followUpPlansTable).where(eq(followUpPlansTable.id, parseInt(planId, 10)));
  if (!plan) { res.status(404).json({ error: "Plan not found" }); return; }

  const steps = await db
    .select()
    .from(followUpStepsTable)
    .where(eq(followUpStepsTable.planId, plan.id))
    .orderBy(followUpStepsTable.sortOrder);

  const pendingSteps = steps.filter(s => s.status === "pending");
  const completedSteps = steps.filter(s => s.status === "completed");

  // Resolve recipient: explicit arg, referral agent, or contact
  let toEmail = agentEmail as string | undefined;
  let toName = (agentName as string | undefined) ?? "Agent";
  let resolvedAgentId: number | null = typeof explicitAgentId === "number" ? explicitAgentId : null;

  if (!toEmail && plan.referralId) {
    const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, plan.referralId));
    if (referral?.agentId) {
      const [ag] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));
      if (ag) { toEmail = ag.email; toName = `${ag.firstName} ${ag.lastName}`; resolvedAgentId = ag.id; }
    }
  }
  if (!toEmail) {
    res.status(400).json({ error: "No agent email found. Assign an agent to the linked referral or pass agentEmail." });
    return;
  }

  // Context label — also resolves contact ID for office lookup when plan is contact-linked
  let contextLabel = "";
  if (plan.referralId) {
    const [ref] = await db.select().from(referralsTable).where(eq(referralsTable.id, plan.referralId));
    if (ref) contextLabel = `Referral: ${ref.title}`;
  } else if (plan.contactId) {
    const [contact] = await db.select().from(contactsTable).where(eq(contactsTable.id, plan.contactId));
    if (contact) {
      contextLabel = `Contact: ${contact.firstName} ${contact.lastName}`;
      if (!resolvedAgentId) resolvedAgentId = contact.id;
    }
  }

  const office = resolvedAgentId ? await getOfficeForAgent(resolvedAgentId) : null;
  const senderName = officeSenderName(office);
  const replyTo = officeReplyTo(office);
  const footerHtml = officeFooterHtml(office);

  const stepListHtml = pendingSteps.map((s, i) => `
    <li style="margin-bottom:8px;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;list-style:none">
      <span style="font-weight:600;color:#1e293b">${i + 1}. ${s.title}</span>
      ${s.dueDate ? `<span style="margin-left:8px;color:#94a3b8;font-size:12px">Due ${new Date(s.dueDate).toLocaleDateString()}</span>` : ""}
    </li>
  `).join("");

  const dashboardUrl = baseUrl ? `${baseUrl}/follow-up-plans` : null;

  req.log.info({ planId: plan.id, toEmail }, "Sending milestone reminder email");

  try {
    const { client, fromEmail } = await getUncachableResendClient();
    const fromAddress = fromEmail.includes("<") ? fromEmail.replace(/^.*<(.+)>.*$/, `${senderName} <$1>`) : `${senderName} <${fromEmail}>`;
    const result = await client.emails.send({
      from: fromAddress,
      to: [toEmail],
      ...(replyTo ? { replyTo } : {}),
      subject: `Milestone reminder: ${plan.title}`,
      html: `
        <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px">
          <h2 style="color:#1e293b;margin-bottom:8px">Follow-up Plan Reminder</h2>
          <p style="color:#475569;margin-bottom:4px">Hi ${toName},</p>
          <p style="color:#475569;margin-bottom:24px">
            Here's a reminder about your follow-up plan and its pending milestones:
          </p>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;margin-bottom:20px">
            <p style="margin:0;font-weight:600;color:#0f172a">${plan.title}</p>
            ${plan.description ? `<p style="margin:6px 0 0;color:#64748b;font-size:14px">${plan.description}</p>` : ""}
            ${contextLabel ? `<p style="margin:6px 0 0;color:#94a3b8;font-size:12px">${contextLabel}</p>` : ""}
          </div>
          <div style="margin-bottom:8px">
            <span style="font-size:13px;font-weight:600;color:#64748b">
              ${completedSteps.length}/${steps.length} milestones completed
            </span>
          </div>
          ${pendingSteps.length > 0 ? `
            <p style="font-weight:600;color:#1e293b;margin-bottom:8px">Pending milestones:</p>
            <ul style="padding:0;margin:0 0 24px">${stepListHtml}</ul>
          ` : `<p style="color:#22c55e;font-weight:600;margin-bottom:24px">All milestones completed!</p>`}
          ${dashboardUrl ? `
            <a href="${dashboardUrl}"
              style="display:inline-block;background:#2563eb;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600">
              View Follow-up Plans
            </a>
          ` : ""}
          <p style="color:#94a3b8;font-size:12px;margin-top:24px">
            You're receiving this because you're assigned to this follow-up plan.
          </p>
          ${footerHtml}
        </div>
      `,
    });
    if (result.error) {
      req.log.error({ resendError: result.error, toEmail }, "Resend rejected milestone reminder email");
      res.status(500).json({ error: result.error.message ?? "Resend rejected the email", detail: result.error });
      return;
    }
    req.log.info({ messageId: result.data?.id, toEmail }, "Milestone reminder email sent");
    res.json({ success: true, toEmail, pendingCount: pendingSteps.length, messageId: result.data?.id });
  } catch (err: any) {
    req.log.error({ err }, "Failed to send milestone reminder email");
    res.status(500).json({ error: err?.message ?? "Failed to send email" });
  }
});

// Send accounting sheet email for a referral transaction
router.post("/emails/send-accounting-sheet", async (req, res): Promise<void> => {
  const { referralId, recipients } = req.body ?? {};
  if (!referralId) { res.status(400).json({ error: "referralId required" }); return; }
  if (!Array.isArray(recipients) || recipients.length === 0) {
    res.status(400).json({ error: "recipients must be a non-empty array of email addresses" });
    return;
  }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, parseInt(referralId, 10)));
  if (!referral) { res.status(404).json({ error: "Referral not found" }); return; }

  // Fetch agent and their office
  let agentName = "—";
  let agentEmail = "—";
  let agentOfficeName = "—";
  let office = null;
  if (referral.agentId) {
    const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));
    if (agent) {
      agentName = `${agent.firstName} ${agent.lastName}`;
      agentEmail = agent.email;
      if (agent.officeId) {
        const [off] = await db.select().from(officesTable).where(eq(officesTable.id, agent.officeId));
        if (off) { agentOfficeName = off.name; office = off; }
      }
    }
  }

  // Fetch referral source
  const [source] = await db.select().from(referralSourcesTable).where(eq(referralSourcesTable.id, referral.referralSourceId));

  // Fetch primary fee record
  const [fee] = await db.select().from(feesTable).where(eq(feesTable.referralId, referral.id));

  const senderName = officeSenderName(office);
  const replyTo = officeReplyTo(office);
  const footerHtml = officeFooterHtml(office);

  // Formatting helpers
  const fmt = (n: number | string | null | undefined) => {
    if (n == null || n === "") return "—";
    const num = typeof n === "string" ? parseFloat(n) : n;
    return isNaN(num) ? "—" : `$${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };
  const fmtPct = (n: number | string | null | undefined) => {
    if (n == null || n === "") return "";
    const num = typeof n === "string" ? parseFloat(n) : n;
    return isNaN(num) ? "" : `${num}%`;
  };
  const fmtDate = (d: Date | string | null | undefined) => {
    if (!d) return "—";
    try { return new Date(d).toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" }); }
    catch { return "—"; }
  };

  const todayStr = new Date().toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" });
  const clientName = [referral.clientFirstName, referral.clientLastName].filter(Boolean).join(" ") || "—";

  // Derived financial values
  const salePrice = fee?.salePrice != null ? parseFloat(fee.salePrice) : null;
  const grossPct = fee?.grossCommissionPercent != null ? parseFloat(fee.grossCommissionPercent) : null;
  const transPct = fee?.transactionCommissionPercent != null ? parseFloat(fee.transactionCommissionPercent) : null;
  const grossAmt = salePrice != null && grossPct != null ? salePrice * grossPct / 100 : null;
  const transAmt = salePrice != null && transPct != null ? salePrice * transPct / 100 : null;
  const fee1Pct = fee?.referralFeePercent != null ? parseFloat(fee.referralFeePercent) : null;
  const fee1Amt = fee?.amount != null ? parseFloat(fee.amount) : null;
  const fee2Pct = fee?.referralFeePercent2 != null ? parseFloat(fee.referralFeePercent2) : null;
  const fee2Amt = fee?.amount2 != null ? parseFloat(fee.amount2) : null;
  const fee3Pct = fee?.referralFeePercent3 != null ? parseFloat(fee.referralFeePercent3) : null;
  const fee3Amt = fee?.amount3 != null ? parseFloat(fee.amount3) : null;
  const companyAmt = fee?.companyAmount != null ? parseFloat(fee.companyAmount) : null;

  const row = (label: string, pct: string, amt: string, payee: string, bold = false) => `
    <tr style="border-bottom:1px solid #e2e8f0">
      <td style="padding:5px 8px;font-size:12px;${bold ? "font-weight:600;" : ""}">${label}</td>
      <td style="padding:5px 8px;font-size:12px;text-align:center">${pct}</td>
      <td style="padding:5px 8px;font-size:12px;text-align:right">${amt}</td>
      <td style="padding:5px 8px;font-size:12px;color:#475569">${payee}</td>
    </tr>`;

  const infoRow = (label: string, value: string) => `
    <tr>
      <td style="padding:2px 0;color:#64748b;font-size:12px;white-space:nowrap;padding-right:12px">${label}</td>
      <td style="padding:2px 0;font-size:12px">${value}</td>
    </tr>`;

  const vendorRow = (leftLabel: string, leftVal: string, rightLabel: string, rightVal: string) => `
    <tr>
      <td style="padding:4px 8px;font-size:12px;color:#64748b;width:18%">${leftLabel}</td>
      <td style="padding:4px 8px;font-size:12px;width:32%">${leftVal || "—"}</td>
      <td style="padding:4px 8px;font-size:12px;color:#64748b;width:18%">${rightLabel}</td>
      <td style="padding:4px 8px;font-size:12px;width:32%">${rightVal || "—"}</td>
    </tr>`;

  const html = `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:760px;margin:0 auto;padding:24px;color:#0f172a">

  <!-- Header -->
  <div style="text-align:center;margin-bottom:20px;border-bottom:2px solid #e2e8f0;padding-bottom:14px">
    <h1 style="margin:0 0 4px;font-size:19px;font-weight:700;letter-spacing:-0.3px">Accounting Sheet Details</h1>
    <p style="margin:0 0 6px;font-size:11px;color:#64748b">All figures shown in $.</p>
    <p style="margin:0;font-size:13px">
      Referral Status: <strong style="text-transform:capitalize">${referral.status}</strong>
      &nbsp;&nbsp;&nbsp; Today's Date: <strong>${todayStr}</strong>
    </p>
  </div>

  <!-- Agent + From section -->
  <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
    <tr>
      <td style="width:50%;vertical-align:top;padding-right:20px;border-right:1px solid #e2e8f0">
        <table style="border-collapse:collapse">
          ${infoRow("Assigned Agent:", agentName)}
          ${infoRow("Agent Office:", agentOfficeName)}
          ${infoRow("Email Addr:", agentEmail)}
          ${infoRow("W-9 on File?:", referral.w9OnFile === true ? "Yes" : referral.w9OnFile === false ? "No" : "—")}
          ${infoRow("Referral Source:", source?.name ?? "—")}
          ${infoRow("Source Type:", source?.type ?? "—")}
          ${infoRow("Referral Type:", referral.referralType ?? "—")}
          ${infoRow("File #:", referral.fileNumber ?? "—")}
        </table>
      </td>
      <td style="width:50%;vertical-align:top;padding-left:20px">
        <p style="margin:0 0 6px;font-size:12px;font-weight:700">From:</p>
        <table style="border-collapse:collapse">
          ${infoRow("", office?.name ?? "Tomlinson Family of Companies")}
          ${office?.city && office?.state ? infoRow("", `${office.city}, ${office.state}`) : ""}
          ${office?.phone ? infoRow("Phone:", office.phone) : ""}
          ${office?.email ? infoRow("Email:", office.email) : ""}
        </table>
      </td>
    </tr>
  </table>

  <!-- Client Info -->
  <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:12px 16px;margin-bottom:16px">
    <p style="margin:0 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;color:#475569;letter-spacing:0.5px">Client Information</p>
    <table style="width:100%;border-collapse:collapse">
      <tr>
        <td style="width:50%;vertical-align:top">
          <table style="border-collapse:collapse">
            ${infoRow("Client Name:", clientName)}
            ${referral.partnerName ? infoRow("Spouse/Partner:", referral.partnerName) : ""}
            ${infoRow("Address:", referral.propertyAddress ?? referral.transactionAddress ?? "—")}
            ${infoRow("Email:", referral.clientEmail ?? "—")}
          </table>
        </td>
        <td style="width:50%;vertical-align:top;padding-left:16px">
          <table style="border-collapse:collapse">
            ${infoRow("Phone:", referral.clientPhone ?? "—")}
            ${infoRow("Client Type:", referral.clientType ?? "—")}
            ${infoRow("Lead Source:", referral.leadSource ?? "—")}
            ${infoRow("Lead Type:", referral.leadType ?? "—")}
          </table>
        </td>
      </tr>
    </table>
  </div>

  <!-- Transaction Dates + Financial Table side-by-side -->
  <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
    <tr>
      <td style="width:38%;vertical-align:top;padding-right:16px">
        <table style="border-collapse:collapse;width:100%">
          ${infoRow("Contract Date:", fmtDate(referral.contractDate))}
          ${infoRow("Est. Closing:", fmtDate(referral.estClosingDate))}
          ${infoRow("Closing Date:", fmtDate(referral.closedAt))}
          ${infoRow("Projected Close:", fmtDate(referral.projectedCloseDate))}
          ${infoRow("Date Received:", fmtDate(referral.receivedAt))}
          ${infoRow("List Price:", fmt(referral.listPrice))}
          ${referral.transactionAddress ? infoRow("Transaction Addr:", referral.transactionAddress) : ""}
        </table>
      </td>
      <td style="width:62%;vertical-align:top">
        <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:4px;overflow:hidden">
          <thead>
            <tr style="background:#1e293b;color:#fff">
              <th style="padding:6px 8px;font-size:11px;text-align:left;font-weight:600">ITEM</th>
              <th style="padding:6px 8px;font-size:11px;text-align:center;font-weight:600">PERCENT</th>
              <th style="padding:6px 8px;font-size:11px;text-align:right;font-weight:600">AMOUNT</th>
              <th style="padding:6px 8px;font-size:11px;text-align:left;font-weight:600">Written To</th>
            </tr>
          </thead>
          <tbody>
            ${row("Sale Price", "", fmt(salePrice), "", true)}
            ${row("Gross Comm", fmtPct(grossPct), fmt(grossAmt), "")}
            ${row("Trans Comm", fmtPct(transPct), fmt(transAmt), "")}
            ${row("Co-Broker Comm", "", "—", "")}
            ${row("Referral Fee 1", fmtPct(fee1Pct), fmt(fee1Amt), fee?.payableTo ?? "—", true)}
            ${fee?.payToAddress ? `<tr><td colspan="4" style="padding:1px 8px 4px;font-size:11px;color:#475569">Pay to: ${fee.payToAddress}</td></tr>` : ""}
            ${fee?.purpose ? `<tr><td colspan="4" style="padding:1px 8px 4px;font-size:11px;color:#64748b;font-style:italic">Purpose: ${fee.purpose}</td></tr>` : ""}
            ${row("Referral Fee 2", fmtPct(fee2Pct), fmt(fee2Amt), fee?.payableTo2 ?? "—")}
            ${fee?.payToAddress2 ? `<tr><td colspan="4" style="padding:1px 8px 4px;font-size:11px;color:#475569">Pay to: ${fee.payToAddress2}</td></tr>` : ""}
            ${row("Referral Fee 3", fmtPct(fee3Pct), fmt(fee3Amt), fee?.payableTo3 ?? "—")}
            ${fee?.payToAddress3 ? `<tr><td colspan="4" style="padding:1px 8px 4px;font-size:11px;color:#475569">Pay to: ${fee.payToAddress3}</td></tr>` : ""}
            ${row("Company Amt (AGCI)", "", fmt(companyAmt), "", true)}
          </tbody>
        </table>
      </td>
    </tr>
  </table>

  <!-- Closing Vendors -->
  <div style="margin-bottom:16px">
    <p style="margin:0 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;color:#475569;letter-spacing:0.5px">Service Companies</p>
    <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:4px">
      <thead>
        <tr style="background:#f1f5f9">
          <th style="padding:5px 8px;font-size:11px;text-align:left;color:#64748b;font-weight:600">Preferred</th>
          <th style="padding:5px 8px;font-size:11px;text-align:left;color:#0f172a;font-weight:400">Company</th>
          <th style="padding:5px 8px;font-size:11px;text-align:left;color:#64748b;font-weight:600">Actual</th>
          <th style="padding:5px 8px;font-size:11px;text-align:left;color:#0f172a;font-weight:400">Company</th>
        </tr>
      </thead>
      <tbody>
        ${vendorRow("Mortgage Co:", referral.preferredMortgageCo ?? "—", "Actual Mortgage:", referral.actualMortgageCo ?? "—")}
        ${vendorRow("Title Co:", referral.preferredTitleCo ?? "—", "Actual Title:", referral.actualTitleCo ?? "—")}
        ${vendorRow("Escrow Co:", referral.preferredEscrowCo ?? "—", "Actual Escrow:", referral.actualEscrowCo ?? "—")}
      </tbody>
    </table>
  </div>

  ${referral.specialInstructions ? `
  <!-- Special Instructions -->
  <div style="margin-bottom:16px;padding:12px 16px;background:#fffbeb;border:1px solid #fde68a;border-radius:6px">
    <p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#92400e">Special Instructions</p>
    <p style="margin:0;font-size:13px;color:#0f172a">${referral.specialInstructions}</p>
  </div>` : ""}

  ${footerHtml}
</div>`;

  req.log.info({ referralId: referral.id, recipients }, "Sending accounting sheet email");

  try {
    const { client, fromEmail } = await getUncachableResendClient();
    const fromAddress = fromEmail.includes("<")
      ? fromEmail.replace(/^.*<(.+)>.*$/, `${senderName} <$1>`)
      : `${senderName} <${fromEmail}>`;

    const result = await client.emails.send({
      from: fromAddress,
      to: recipients,
      ...(replyTo ? { replyTo } : {}),
      subject: `Accounting Sheet — ${referral.title}${referral.fileNumber ? ` (File #${referral.fileNumber})` : ""}`,
      html,
    });

    if (result.error) {
      req.log.error({ resendError: result.error, recipients }, "Resend rejected accounting sheet email");
      res.status(500).json({ error: result.error.message ?? "Resend rejected the email", detail: result.error });
      return;
    }
    req.log.info({ messageId: result.data?.id, recipients }, "Accounting sheet email sent");
    res.json({ success: true, sentTo: recipients, messageId: result.data?.id });
  } catch (err: any) {
    req.log.error({ err }, "Failed to send accounting sheet email");
    res.status(500).json({ error: err?.message ?? "Failed to send email" });
  }
});

// Manually trigger scheduled email processing (useful for testing)
router.post("/emails/process-scheduled", async (req, res): Promise<void> => {
  try {
    await processScheduledEmails();
    res.json({ success: true });
  } catch (err: any) {
    req.log.error({ err }, "Failed to process scheduled emails");
    res.status(500).json({ error: err?.message ?? "Failed to process" });
  }
});

export default router;
