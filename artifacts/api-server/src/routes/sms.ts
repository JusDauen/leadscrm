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
import { sendSms } from "../sms";
import { getOfficeForAgent, officeSmsPrefix } from "../lib/officeContext";

const router: IRouter = Router();

// Send update-request link to agent via SMS
router.post("/sms/send-update-request", async (req, res): Promise<void> => {
  const { referralId, baseUrl } = req.body ?? {};
  if (!referralId) { res.status(400).json({ error: "referralId required" }); return; }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, parseInt(referralId, 10)));
  if (!referral) { res.status(404).json({ error: "Referral not found" }); return; }
  if (!referral.agentId) { res.status(400).json({ error: "No agent assigned to this referral" }); return; }

  const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));
  if (!agent) { res.status(404).json({ error: "Agent contact not found" }); return; }
  if (!agent.phone) { res.status(400).json({ error: "Agent has no phone number on file" }); return; }

  const office = await getOfficeForAgent(referral.agentId);
  const officePrefix = officeSmsPrefix(office);

  const token = randomUUID();
  await db.insert(referralUpdateRequestsTable).values({
    referralId: referral.id,
    agentId: referral.agentId,
    token,
    status: "pending",
  });

  const updateUrl = `${baseUrl ?? ""}/update/${token}`;
  const body = `${officePrefix}Hi ${agent.firstName}, a progress update is requested for: ${referral.title}\n\nSubmit your update here: ${updateUrl}`;

  req.log.info({ referralId: referral.id, agentPhone: agent.phone }, "Sending update request SMS");

  try {
    const sid = await sendSms(agent.phone, body);
    req.log.info({ sid, agentPhone: agent.phone }, "Update request SMS sent");
    res.json({ success: true, agentPhone: agent.phone, token, sid });
  } catch (err: any) {
    req.log.error({ err }, "Failed to send update request SMS");
    res.status(500).json({ error: err?.message ?? "Failed to send SMS" });
  }
});

// Send milestone reminder via SMS for a follow-up plan
router.post("/sms/send-milestone-reminder", async (req, res): Promise<void> => {
  const { planId, agentPhone: explicitPhone, agentName, agentId: explicitAgentId, baseUrl } = req.body ?? {};
  if (!planId) { res.status(400).json({ error: "planId required" }); return; }

  const [plan] = await db.select().from(followUpPlansTable).where(eq(followUpPlansTable.id, parseInt(planId, 10)));
  if (!plan) { res.status(404).json({ error: "Plan not found" }); return; }

  const steps = await db
    .select()
    .from(followUpStepsTable)
    .where(eq(followUpStepsTable.planId, plan.id))
    .orderBy(followUpStepsTable.sortOrder);

  const pendingSteps = steps.filter(s => s.status === "pending");

  let toPhone = explicitPhone as string | undefined;
  let toName = (agentName as string | undefined) ?? "Agent";
  let resolvedAgentId: number | null = typeof explicitAgentId === "number" ? explicitAgentId : null;

  if (!toPhone && plan.referralId) {
    const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, plan.referralId));
    if (referral?.agentId) {
      const [ag] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));
      if (ag?.phone) { toPhone = ag.phone; toName = `${ag.firstName} ${ag.lastName}`; resolvedAgentId = ag.id; }
    }
  }

  if (!toPhone) {
    res.status(400).json({ error: "No agent phone number found. Assign an agent with a phone number or pass agentPhone." });
    return;
  }

  // Context label — also resolves contact ID for office lookup when plan is contact-linked
  let contextLabel = "";
  if (plan.referralId) {
    const [ref] = await db.select().from(referralsTable).where(eq(referralsTable.id, plan.referralId));
    if (ref) contextLabel = ref.title;
  } else if (plan.contactId) {
    const [contact] = await db.select().from(contactsTable).where(eq(contactsTable.id, plan.contactId));
    if (contact) {
      contextLabel = `${contact.firstName} ${contact.lastName}`;
      if (!resolvedAgentId) resolvedAgentId = contact.id;
    }
  }

  const office = resolvedAgentId ? await getOfficeForAgent(resolvedAgentId) : null;
  const officePrefix = officeSmsPrefix(office);

  const stepLines = pendingSteps.slice(0, 5).map((s, i) => `${i + 1}. ${s.title}`).join("\n");
  const moreCount = pendingSteps.length > 5 ? ` (+${pendingSteps.length - 5} more)` : "";
  const stepSummary = `${stepLines}${moreCount}`;

  // For referral-linked plans, generate a unique update-request link; otherwise link to dashboard
  let actionUrl = baseUrl ? `${baseUrl}/follow-up-plans` : "";
  if (plan.referralId && resolvedAgentId && pendingSteps.length > 0) {
    const token = randomUUID();
    const formMessage = `Please provide an update on the following due activities:\n${stepSummary}`;
    await db.insert(referralUpdateRequestsTable).values({
      referralId: plan.referralId,
      agentId: resolvedAgentId,
      token,
      status: "pending",
      message: formMessage,
    });
    actionUrl = baseUrl ? `${baseUrl}/update/${token}` : "";
  }

  const body = pendingSteps.length > 0
    ? [
        `${officePrefix}Hi ${toName}, reminder for follow-up plan: ${plan.title}${contextLabel ? ` (${contextLabel})` : ""}`,
        `\nPending:\n${stepSummary}`,
        actionUrl ? `\nSubmit your update: ${actionUrl}` : "",
      ].join("").trim()
    : `${officePrefix}Hi ${toName}, all milestones in "${plan.title}" are complete!`;

  req.log.info({ planId: plan.id, toPhone }, "Sending milestone reminder SMS");

  try {
    const sid = await sendSms(toPhone, body);
    req.log.info({ sid, toPhone }, "Milestone reminder SMS sent");
    res.json({ success: true, toPhone, pendingCount: pendingSteps.length, sid });
  } catch (err: any) {
    req.log.error({ err }, "Failed to send milestone reminder SMS");
    res.status(500).json({ error: err?.message ?? "Failed to send SMS" });
  }
});

// Send a form link to the assigned agent via SMS
router.post("/sms/send-form", async (req, res): Promise<void> => {
  const { referralId, token, baseUrl, templateTitle } = req.body ?? {};
  if (!referralId || !token) { res.status(400).json({ error: "referralId and token required" }); return; }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, parseInt(referralId, 10)));
  if (!referral) { res.status(404).json({ error: "Referral not found" }); return; }
  if (!referral.agentId) { res.status(400).json({ error: "No agent assigned to this referral" }); return; }

  const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));
  if (!agent) { res.status(404).json({ error: "Agent contact not found" }); return; }
  if (!agent.phone) { res.status(400).json({ error: "Agent has no phone number on file" }); return; }

  const office = await getOfficeForAgent(referral.agentId);
  const officePrefix = officeSmsPrefix(office);

  const formUrl = `${baseUrl ?? ""}/form/${token}`;
  const formLabel = templateTitle ? `"${templateTitle}"` : "a form";
  const body = `${officePrefix}Hi ${agent.firstName}, you have been sent ${formLabel} for referral: ${referral.title}\n\nFill it out here: ${formUrl}`;

  req.log.info({ referralId: referral.id, agentPhone: agent.phone }, "Sending form link SMS");

  try {
    const sid = await sendSms(agent.phone, body);
    req.log.info({ sid, agentPhone: agent.phone }, "Form link SMS sent");
    res.json({ success: true, agentPhone: agent.phone, sid });
  } catch (err: any) {
    req.log.error({ err }, "Failed to send form link SMS");
    res.status(500).json({ error: err?.message ?? "Failed to send SMS" });
  }
});

export default router;
