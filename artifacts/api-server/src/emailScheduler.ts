import { and, eq, isNull, lte, isNotNull } from "drizzle-orm";
import {
  db,
  followUpPlansTable,
  followUpStepsTable,
  referralsTable,
  contactsTable,
} from "@workspace/db";
import { getUncachableResendClient } from "./email";
import { getOfficeForAgent, officeSenderName, officeReplyTo, officeFooterHtml } from "./lib/officeContext";
import { logger } from "./lib/logger";

function getBaseUrl(): string {
  const domains = process.env.REPLIT_DOMAINS ?? "";
  const first = domains.split(",")[0]?.trim();
  return first ? `https://${first}` : "";
}

export async function processScheduledEmails(): Promise<void> {
  const now = new Date();
  const baseUrl = getBaseUrl();

  // Find pending steps with a scheduled send date that has arrived and email not yet sent
  const dueStePs = await db
    .select()
    .from(followUpStepsTable)
    .where(
      and(
        isNotNull(followUpStepsTable.scheduledSendDate),
        lte(followUpStepsTable.scheduledSendDate, now),
        isNull(followUpStepsTable.emailSentAt),
        eq(followUpStepsTable.status, "pending")
      )
    );

  if (dueStePs.length === 0) return;

  logger.info({ count: dueStePs.length }, "Processing scheduled follow-up emails");

  // Group by planId so we send one email per plan (covering all due steps)
  const byPlan = new Map<number, typeof dueStePs>();
  for (const step of dueStePs) {
    const existing = byPlan.get(step.planId) ?? [];
    existing.push(step);
    byPlan.set(step.planId, existing);
  }

  for (const [planId, steps] of byPlan) {
    const [plan] = await db.select().from(followUpPlansTable).where(eq(followUpPlansTable.id, planId));
    if (!plan || plan.status !== "active") continue;

    // Resolve agent email from linked referral or contact
    let toEmail: string | null = null;
    let toName = "Agent";
    let contextLabel = "";
    let resolvedAgentId: number | null = null;
    let liveUpdateToken: string | null = null;

    if (plan.referralId) {
      const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, plan.referralId));
      if (referral?.agentId) {
        const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));
        if (agent) {
          toEmail = agent.email;
          toName = `${agent.firstName} ${agent.lastName}`;
          contextLabel = `Referral: ${referral.title}`;
          resolvedAgentId = agent.id;
          liveUpdateToken = referral.liveUpdateToken ?? null;
        }
      }
    } else if (plan.contactId) {
      const [contact] = await db.select().from(contactsTable).where(eq(contactsTable.id, plan.contactId));
      if (contact) {
        toEmail = contact.email;
        toName = `${contact.firstName} ${contact.lastName}`;
        contextLabel = `Contact: ${contact.firstName} ${contact.lastName}`;
        resolvedAgentId = contact.id;
      }
    }

    if (!toEmail) {
      logger.warn({ planId }, "Scheduled email skipped — no agent email found");
      continue;
    }

    const office = resolvedAgentId ? await getOfficeForAgent(resolvedAgentId) : null;
    const senderName = officeSenderName(office);
    const replyTo = officeReplyTo(office);
    const footerHtml = officeFooterHtml(office);

    const actionUrl = liveUpdateToken && baseUrl ? `${baseUrl}/live/${liveUpdateToken}` : null;

    const stepListHtml = steps.map((s, i) => `
      <li style="margin-bottom:8px;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;list-style:none">
        <span style="font-weight:600;color:#1e293b">${i + 1}. ${s.title}</span>
      </li>
    `).join("");

    const actionButtonHtml = actionUrl ? `
      <div style="margin:24px 0">
        <a href="${actionUrl}"
           style="display:inline-block;background:#2563eb;color:#fff;font-weight:600;font-size:15px;padding:12px 24px;border-radius:8px;text-decoration:none">
          Submit update →
        </a>
        <p style="margin:8px 0 0;color:#94a3b8;font-size:11px">Or copy this link: ${actionUrl}</p>
      </div>
    ` : "";

    try {
      const { client, fromEmail } = await getUncachableResendClient();
      const fromAddress = fromEmail.includes("<") ? fromEmail.replace(/^.*<(.+)>.*$/, `${senderName} <$1>`) : `${senderName} <${fromEmail}>`;
      const result = await client.emails.send({
        from: fromAddress,
        to: [toEmail],
        ...(replyTo ? { replyTo } : {}),
        subject: `Follow-up reminder: ${plan.title}`,
        html: `
          <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px">
            <h2 style="color:#1e293b;margin-bottom:8px">Follow-up Reminder</h2>
            <p style="color:#475569;margin-bottom:4px">Hi ${toName},</p>
            <p style="color:#475569;margin-bottom:24px">
              You have action items due today on the following follow-up plan:
            </p>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;margin-bottom:20px">
              <p style="margin:0;font-weight:600;color:#0f172a">${plan.title}</p>
              ${plan.description ? `<p style="margin:6px 0 0;color:#64748b;font-size:14px">${plan.description}</p>` : ""}
              ${contextLabel ? `<p style="margin:6px 0 0;color:#94a3b8;font-size:12px">${contextLabel}</p>` : ""}
            </div>
            <p style="font-weight:600;color:#1e293b;margin-bottom:8px">Due today:</p>
            <ul style="padding:0;margin:0 0 8px">${stepListHtml}</ul>
            ${actionButtonHtml}
            <p style="color:#94a3b8;font-size:12px;margin-top:24px">
              You're receiving this because you're assigned to this follow-up plan.
            </p>
            ${footerHtml}
          </div>
        `,
      });

      if (result.error) {
        logger.error({ planId, resendError: result.error }, "Scheduled email rejected by Resend");
        continue;
      }

      // Mark all steps in this batch as sent
      for (const step of steps) {
        await db
          .update(followUpStepsTable)
          .set({ emailSentAt: now, updatedAt: now })
          .where(eq(followUpStepsTable.id, step.id));
      }

      logger.info({ planId, toEmail, messageId: result.data?.id, stepCount: steps.length }, "Scheduled email sent");
    } catch (err) {
      logger.error({ err, planId }, "Failed to send scheduled email");
    }
  }
}

export function startEmailScheduler(): void {
  // Run once on startup to catch any missed sends
  processScheduledEmails().catch(err => logger.error({ err }, "Email scheduler startup run failed"));

  // Then run every hour
  setInterval(() => {
    processScheduledEmails().catch(err => logger.error({ err }, "Email scheduler interval run failed"));
  }, 60 * 60 * 1000);

  logger.info("Email scheduler started (hourly)");
}
