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
