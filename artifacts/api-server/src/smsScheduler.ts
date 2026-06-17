import { randomUUID } from "crypto";
import { and, eq, isNull, lte, isNotNull } from "drizzle-orm";
import {
  db,
  followUpPlansTable,
  followUpStepsTable,
  referralsTable,
  contactsTable,
  referralUpdateRequestsTable,
} from "@workspace/db";
import { sendSms } from "./sms";
import { getOfficeForAgent, officeSmsPrefix } from "./lib/officeContext";
import { logger } from "./lib/logger";

function getBaseUrl(): string {
  const domains = process.env.REPLIT_DOMAINS ?? "";
  const first = domains.split(",")[0]?.trim();
  return first ? `https://${first}` : "";
}

export async function processScheduledSms(): Promise<void> {
  const now = new Date();
  const baseUrl = getBaseUrl();

  // Find pending steps with a scheduled send date that has arrived and SMS not yet sent
  const dueSteps = await db
    .select()
    .from(followUpStepsTable)
    .where(
      and(
        isNotNull(followUpStepsTable.scheduledSendDate),
        lte(followUpStepsTable.scheduledSendDate, now),
        isNull(followUpStepsTable.emailSentAt),   // reuse same sent-at flag to avoid double-sending
        eq(followUpStepsTable.status, "pending")
      )
    );

  if (dueSteps.length === 0) return;

  logger.info({ count: dueSteps.length }, "Processing scheduled follow-up SMS");

  // Group by planId — one SMS per plan
  const byPlan = new Map<number, typeof dueSteps>();
  for (const step of dueSteps) {
    const existing = byPlan.get(step.planId) ?? [];
    existing.push(step);
    byPlan.set(step.planId, existing);
  }

  for (const [planId, steps] of byPlan) {
    const [plan] = await db.select().from(followUpPlansTable).where(eq(followUpPlansTable.id, planId));
    if (!plan || plan.status !== "active") continue;

    let toPhone: string | null = null;
    let toName = "Agent";
    let contextLabel = "";
    let resolvedAgentId: number | null = null;
    let referralId: number | null = null;
    let agentId: number | null = null;
    let liveUpdateToken: string | null = null;

    if (plan.referralId) {
      const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, plan.referralId));
      if (referral?.agentId) {
        const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));
        if (agent?.phone) {
          toPhone = agent.phone;
          toName = `${agent.firstName} ${agent.lastName}`;
          contextLabel = referral.title;
          resolvedAgentId = agent.id;
          referralId = referral.id;
          agentId = agent.id;
          liveUpdateToken = referral.liveUpdateToken ?? null;
        }
      }
    } else if (plan.contactId) {
      const [contact] = await db.select().from(contactsTable).where(eq(contactsTable.id, plan.contactId));
      if (contact?.phone) {
        toPhone = contact.phone;
        toName = `${contact.firstName} ${contact.lastName}`;
        contextLabel = `${contact.firstName} ${contact.lastName}`;
        resolvedAgentId = contact.id;
      }
    }

    if (!toPhone) {
      logger.warn({ planId }, "Scheduled SMS skipped — no agent phone number found");
      continue;
    }

    const office = resolvedAgentId ? await getOfficeForAgent(resolvedAgentId) : null;
    const officePrefix = officeSmsPrefix(office);

    const stepLines = steps.slice(0, 5).map((s, i) => `${i + 1}. ${s.title}`).join("\n");
    const moreCount = steps.length > 5 ? ` (+${steps.length - 5} more)` : "";
    const stepSummary = `${stepLines}${moreCount}`;

    // Prefer the permanent live update link; fall back to a one-time update-request token
    let actionUrl = baseUrl ? `${baseUrl}/follow-up-plans` : "";
    if (referralId && agentId) {
      if (liveUpdateToken && baseUrl) {
        actionUrl = `${baseUrl}/live/${liveUpdateToken}`;
      } else {
        const token = randomUUID();
        const formMessage = `Please provide an update on the following due activities:\n${stepSummary}`;
        await db.insert(referralUpdateRequestsTable).values({
          referralId,
          agentId,
          token,
          status: "pending",
          message: formMessage,
        });
        actionUrl = baseUrl ? `${baseUrl}/update/${token}` : "";
      }
    }

    const body = [
      `${officePrefix}Hi ${toName}, follow-up reminder for: ${plan.title}${contextLabel ? ` (${contextLabel})` : ""}`,
      `\nDue today:\n${stepSummary}`,
      actionUrl ? `\nSubmit your update: ${actionUrl}` : "",
    ].join("").trim();

    try {
      const sid = await sendSms(toPhone, body);

      // Mark all steps in this batch as sent
      for (const step of steps) {
        await db
          .update(followUpStepsTable)
          .set({ emailSentAt: now, updatedAt: now })
          .where(eq(followUpStepsTable.id, step.id));
      }

      logger.info({ planId, toPhone, sid, stepCount: steps.length }, "Scheduled SMS sent");
    } catch (err) {
      logger.error({ err, planId }, "Failed to send scheduled SMS");
    }
  }
}

export function startSmsScheduler(): void {
  processScheduledSms().catch(err => logger.error({ err }, "SMS scheduler startup run failed"));

  setInterval(() => {
    processScheduledSms().catch(err => logger.error({ err }, "SMS scheduler interval run failed"));
  }, 60 * 60 * 1000);

  logger.info("SMS scheduler started (hourly)");
}
