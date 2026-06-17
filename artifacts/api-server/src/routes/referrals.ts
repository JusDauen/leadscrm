import { Router, type IRouter } from "express";
import { eq, and, desc } from "drizzle-orm";
import { z } from "zod";
import { db, referralsTable, referralSourcesTable, contactsTable, feesTable, communicationsTable, referralAcceptanceRequestsTable, referralAssignmentHistoryTable, activityLogsTable, followUpPlansTable, followUpStepsTable } from "@workspace/db";
import { requireAdmin } from "../middleware/auth";
import { getUncachableResendClient } from "../email";
import { sendSms } from "../sms";
import { getOfficeForAgent, officeReplyTo } from "../lib/officeContext";
import {
  CreateReferralBody,
  UpdateReferralBody,
  GetReferralParams,
  UpdateReferralParams,
  DeleteReferralParams,
  ListReferralsQueryParams,
  ListReferralsResponse,
  GetReferralResponse,
  UpdateReferralResponse,
  CloseReferralParams,
  CloseReferralBody,
  GetFeeResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

function businessDaysSince(date: Date): number {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  let count = 0;
  const d = new Date(start);
  while (d < now) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) count++;
    if (count > 365) break;
  }
  return count;
}

export async function enrichReferral(r: typeof referralsTable.$inferSelect) {
  const [source] = await db.select().from(referralSourcesTable).where(eq(referralSourcesTable.id, r.referralSourceId));
  let prospectName = null;
  if (r.prospectId) {
    const [prospect] = await db.select().from(contactsTable).where(eq(contactsTable.id, r.prospectId));
    if (prospect) prospectName = `${prospect.firstName} ${prospect.lastName}`;
  }
  let agentName = null;
  let agentOfficeName = null;
  let agentBrand = null;
  if (r.agentId) {
    const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, r.agentId));
    if (agent) {
      agentName = `${agent.firstName} ${agent.lastName}`;
      agentBrand = agent.brand ?? null;
      if (agent.officeId) {
        const { officesTable } = await import("@workspace/db");
        const [office] = await db.select().from(officesTable).where(eq(officesTable.id, agent.officeId));
        if (office) agentOfficeName = office.name;
      }
    }
  }
  const [latestAcceptance] = await db
    .select({ status: referralAcceptanceRequestsTable.status })
    .from(referralAcceptanceRequestsTable)
    .where(eq(referralAcceptanceRequestsTable.referralId, r.id))
    .orderBy(desc(referralAcceptanceRequestsTable.createdAt))
    .limit(1);

  const assignmentOverdue =
    r.leadSource === "internet/e-commerce" &&
    r.agentId === null &&
    r.receivedAt !== null &&
    businessDaysSince(r.receivedAt) >= 3;

  const [lastActivity] = await db
    .select({ loggedAt: activityLogsTable.loggedAt })
    .from(activityLogsTable)
    .where(eq(activityLogsTable.referralId, r.id))
    .orderBy(desc(activityLogsTable.loggedAt))
    .limit(1);

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const closedStages = ["closed won", "closed dead"];
  const isStale =
    r.agentId !== null &&
    !closedStages.includes(r.stage ?? "") &&
    (lastActivity
      ? lastActivity.loggedAt < sevenDaysAgo
      : r.assignedAt !== null && r.assignedAt < sevenDaysAgo);

  return {
    ...r,
    referralSourceName: source ? source.name : null,
    referralSourceType: source ? source.type : null,
    prospectName,
    agentName,
    agentOfficeName,
    agentBrand,
    dealValue: r.dealValue != null ? parseFloat(r.dealValue) : null,
    listPrice: r.listPrice != null ? parseFloat(r.listPrice) : null,
    priceRangeMin: r.priceRangeMin != null ? parseFloat(r.priceRangeMin) : null,
    priceRangeMax: r.priceRangeMax != null ? parseFloat(r.priceRangeMax) : null,
    feePercent: r.feePercent != null ? parseFloat(r.feePercent) : null,
    acceptanceStatus: latestAcceptance?.status ?? null,
    assignmentOverdue,
    deadReason: r.deadReason ?? null,
    isStale,
  };
}

router.get("/referrals", async (req, res): Promise<void> => {
  const query = ListReferralsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const session = req.appSession;
  const whereConditions = [];

  // Agent scoping: agents only see referrals assigned to them
  if (session?.role === "agent" && session.contactId !== null) {
    whereConditions.push(eq(referralsTable.agentId, session.contactId));
  }

  if (query.data.status) {
    whereConditions.push(eq(referralsTable.status, query.data.status));
  }
  if (query.data.contactId) {
    whereConditions.push(eq(referralsTable.referralSourceId, query.data.contactId));
  }

  const rawReferrals = await db
    .select()
    .from(referralsTable)
    .where(whereConditions.length > 0 ? and(...whereConditions) : undefined)
    .orderBy(referralsTable.createdAt);

  const enriched = await Promise.all(rawReferrals.map(enrichReferral));
  res.json(ListReferralsResponse.parse(enriched));
});

router.post("/referrals", async (req, res): Promise<void> => {
  if (req.appSession?.role === "agent") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const parsed = CreateReferralBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [referral] = await db.insert(referralsTable).values({
    ...parsed.data,
    dealValue: parsed.data.dealValue != null ? String(parsed.data.dealValue) : undefined,
    listPrice: parsed.data.listPrice != null ? String(parsed.data.listPrice) : undefined,
    priceRangeMin: parsed.data.priceRangeMin != null ? String(parsed.data.priceRangeMin) : undefined,
    priceRangeMax: parsed.data.priceRangeMax != null ? String(parsed.data.priceRangeMax) : undefined,
    feePercent: parsed.data.feePercent != null ? String(parsed.data.feePercent) : undefined,
    contractDate: parsed.data.contractDate ? new Date(parsed.data.contractDate) : undefined,
    estClosingDate: parsed.data.estClosingDate ? new Date(parsed.data.estClosingDate) : undefined,
    receivedAt: parsed.data.receivedAt ? new Date(parsed.data.receivedAt) : undefined,
    assignedAt: parsed.data.assignedAt ? new Date(parsed.data.assignedAt) : undefined,
    firstContactAt: parsed.data.firstContactAt ? new Date(parsed.data.firstContactAt) : undefined,
    acceptedAt: parsed.data.acceptedAt ? new Date(parsed.data.acceptedAt) : undefined,
    projectedCloseDate: parsed.data.projectedCloseDate ? new Date(parsed.data.projectedCloseDate) : undefined,
    deadDate: parsed.data.deadDate ? new Date(parsed.data.deadDate) : undefined,
  }).returning();

  if (parsed.data.agentId) {
    await db.insert(referralAssignmentHistoryTable).values({
      referralId: referral.id,
      agentId: parsed.data.agentId,
      action: "assigned",
    });
  }

  if (referral.dealValue && referral.referralSourceId) {
    const [source] = await db.select().from(referralSourcesTable).where(eq(referralSourcesTable.id, referral.referralSourceId));
    if (source?.defaultFeePercent) {
      const dealVal = parseFloat(referral.dealValue);
      const feePercent = parseFloat(source.defaultFeePercent);
      const feeAmount = (dealVal * feePercent) / 100;
      await db.insert(feesTable).values({
        referralId: referral.id,
        type: "referral_fee",
        amount: String(feeAmount.toFixed(2)),
        currency: "USD",
        status: "pending",
        payableTo: source.name,
        referralFeePercent: String(feePercent),
        notes: `Auto-created: ${feePercent}% of $${dealVal.toLocaleString()} deal value`,
      });
    }
  }

  res.status(201).json(GetReferralResponse.parse(await enrichReferral(referral)));
});

router.get("/referrals/:id", async (req, res): Promise<void> => {
  const params = GetReferralParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, params.data.id));
  if (!referral) {
    res.status(404).json({ error: "Referral not found" });
    return;
  }

  // Agent scoping: agents can only view referrals assigned to them
  const session = req.appSession;
  if (session?.role === "agent" && referral.agentId !== session.contactId) {
    res.status(403).json({ error: "Access denied" });
    return;
  }

  res.json(GetReferralResponse.parse(await enrichReferral(referral)));
});

router.patch("/referrals/:id", async (req, res): Promise<void> => {
  const params = UpdateReferralParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateReferralBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  // Agents cannot reassign — only admins can change agentId
  if (req.appSession?.role === "agent" && "agentId" in parsed.data) {
    res.status(403).json({ error: "Only admins can change agent assignment" });
    return;
  }

  // Stage can only be changed via POST /referrals/:id/advance-stage
  if ("stage" in parsed.data && parsed.data.stage != null) {
    res.status(400).json({ error: "Stage transitions must be performed via POST /referrals/:id/advance-stage, not PATCH." });
    return;
  }

  const [existing] = await db.select().from(referralsTable).where(eq(referralsTable.id, params.data.id));
  if (!existing) {
    res.status(404).json({ error: "Referral not found" });
    return;
  }

  // Agent ownership check: agents can only update their own referrals
  if (req.appSession?.role === "agent" && existing.agentId !== req.appSession.contactId) {
    res.status(403).json({ error: "Access denied" });
    return;
  }

  const agentChanging = "agentId" in parsed.data && parsed.data.agentId !== existing.agentId;
  const newAgentId = agentChanging ? (parsed.data.agentId ?? null) : existing.agentId;

  const { managerId, ...restData } = parsed.data;
  const updateData: Record<string, unknown> = { ...restData, updatedAt: new Date() };
  if (updateData.stage === null) delete updateData.stage;
  if (parsed.data.dealValue != null) updateData.dealValue = String(parsed.data.dealValue);
  if (parsed.data.listPrice != null) updateData.listPrice = String(parsed.data.listPrice);
  if ("priceRangeMin" in parsed.data) updateData.priceRangeMin = parsed.data.priceRangeMin != null ? String(parsed.data.priceRangeMin) : null;
  if ("priceRangeMax" in parsed.data) updateData.priceRangeMax = parsed.data.priceRangeMax != null ? String(parsed.data.priceRangeMax) : null;
  if ("feePercent" in parsed.data) updateData.feePercent = parsed.data.feePercent != null ? String(parsed.data.feePercent) : null;
  if ("closedAt" in parsed.data) updateData.closedAt = parsed.data.closedAt ? new Date(parsed.data.closedAt) : null;
  if ("contractDate" in parsed.data) updateData.contractDate = parsed.data.contractDate ? new Date(parsed.data.contractDate) : null;
  if ("estClosingDate" in parsed.data) updateData.estClosingDate = parsed.data.estClosingDate ? new Date(parsed.data.estClosingDate) : null;
  if ("receivedAt" in parsed.data) updateData.receivedAt = parsed.data.receivedAt ? new Date(parsed.data.receivedAt) : null;
  if ("firstContactAt" in parsed.data) updateData.firstContactAt = parsed.data.firstContactAt ? new Date(parsed.data.firstContactAt) : null;
  if ("acceptedAt" in parsed.data) updateData.acceptedAt = parsed.data.acceptedAt ? new Date(parsed.data.acceptedAt) : null;
  if ("projectedCloseDate" in parsed.data) updateData.projectedCloseDate = parsed.data.projectedCloseDate ? new Date(parsed.data.projectedCloseDate) : null;
  if ("deadDate" in parsed.data) updateData.deadDate = parsed.data.deadDate ? new Date(parsed.data.deadDate) : null;
  if ("deadReason" in parsed.data) updateData.deadReason = parsed.data.deadReason ?? null;

  if (agentChanging) {
    if (newAgentId !== null) {
      updateData.assignedAt = new Date();
      updateData.acceptedAt = null;
    } else {
      updateData.assignedAt = null;
      updateData.acceptedAt = null;
    }
    if ("assignedAt" in parsed.data && parsed.data.assignedAt !== undefined) {
      updateData.assignedAt = parsed.data.assignedAt ? new Date(parsed.data.assignedAt) : null;
    }
  } else {
    if ("assignedAt" in parsed.data) updateData.assignedAt = parsed.data.assignedAt ? new Date(parsed.data.assignedAt) : null;
  }

  const [referral] = await db
    .update(referralsTable)
    .set(updateData)
    .where(eq(referralsTable.id, params.data.id))
    .returning();

  if (!referral) {
    res.status(404).json({ error: "Referral not found" });
    return;
  }

  if (agentChanging) {
    const prevAgent = existing.agentId;
    const nextAgent = newAgentId;
    const assignedBy = managerId ?? null;
    if (prevAgent && nextAgent) {
      await db.insert(referralAssignmentHistoryTable).values([
        { referralId: params.data.id, agentId: prevAgent, action: "reassigned", assignedByContactId: assignedBy },
        { referralId: params.data.id, agentId: nextAgent, action: "assigned", assignedByContactId: assignedBy },
      ]);
    } else if (!prevAgent && nextAgent) {
      await db.insert(referralAssignmentHistoryTable).values({
        referralId: params.data.id,
        agentId: nextAgent,
        action: "assigned",
        assignedByContactId: assignedBy,
      });
    }

    if (nextAgent !== null) {
      const existingPlans = await db
        .select({ id: followUpPlansTable.id })
        .from(followUpPlansTable)
        .where(and(
          eq(followUpPlansTable.referralId, params.data.id),
          eq(followUpPlansTable.contactId, nextAgent),
        ));

      if (existingPlans.length === 0) {
        const baseDate = referral.assignedAt ?? new Date();
        const ms = (days: number) => days * 24 * 60 * 60 * 1000;
        const [plan] = await db
          .insert(followUpPlansTable)
          .values({
            title: "Assignment follow-up",
            referralId: params.data.id,
            contactId: nextAgent,
            status: "active",
          })
          .returning();
        await db.insert(followUpStepsTable).values([
          { planId: plan.id, title: "Day 1 — Initial outreach: introduce yourself and confirm client details", sortOrder: 1, dueDate: new Date(baseDate.getTime() + ms(1)) },
          { planId: plan.id, title: "Day 3 — Follow-up contact: check if client has questions or needs", sortOrder: 2, dueDate: new Date(baseDate.getTime() + ms(3)) },
          { planId: plan.id, title: "Day 7 — Check-in call: confirm showing/meeting scheduled or next steps", sortOrder: 3, dueDate: new Date(baseDate.getTime() + ms(7)) },
          { planId: plan.id, title: "Day 14 — Status update: confirm progress and report back to the office", sortOrder: 4, dueDate: new Date(baseDate.getTime() + ms(14)) },
        ]);
      }
    }
  }

  res.json(UpdateReferralResponse.parse(await enrichReferral(referral)));
});

router.post("/referrals/:id/close", requireAdmin, async (req, res): Promise<void> => {
  const params = CloseReferralParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const parsed = CloseReferralBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [existing] = await db.select().from(referralsTable).where(eq(referralsTable.id, params.data.id));
  if (!existing) {
    res.status(404).json({ error: "Referral not found" });
    return;
  }

  const {
    salePrice, grossCommissionPercent, transactionCommissionPercent,
    referralFeePercent, payableTo, payToAddress,
    referralFeePercent2, payableTo2, payToAddress2,
    upchargePercent,
    advanceStage, confirmRecalculate,
  } = parsed.data;

  // Formula:
  //   transCommAmt = salePrice × transCommPct/100
  //   fee1 = transCommAmt × refFeePct/100
  //   fee2 = transCommAmt × refFeePct2/100  (if provided)
  //   upcharge = transCommAmt × upchargePct/100  (if provided)
  //   AGCI = transCommAmt − fee1 − fee2 − upcharge
  const transCommAmt = (salePrice * transactionCommissionPercent) / 100;
  const feeAmt = (transCommAmt * referralFeePercent) / 100;
  const fee2Amt = (referralFeePercent2 != null && referralFeePercent2 > 0)
    ? (transCommAmt * referralFeePercent2) / 100 : 0;
  const upchargeAmt = (upchargePercent != null && upchargePercent > 0)
    ? (transCommAmt * upchargePercent) / 100 : 0;
  const agciAmt = transCommAmt - feeAmt - fee2Amt - upchargeAmt;

  const feeData = {
    salePrice: String(salePrice),
    grossCommissionPercent: String(grossCommissionPercent),
    transactionCommissionPercent: String(transactionCommissionPercent),
    referralFeePercent: String(referralFeePercent),
    amount: String(feeAmt.toFixed(2)),
    payableTo,
    payToAddress: payToAddress ?? null,
    referralFeePercent2: referralFeePercent2 != null ? String(referralFeePercent2) : null,
    amount2: fee2Amt > 0 ? String(fee2Amt.toFixed(2)) : null,
    payableTo2: payableTo2 ?? null,
    payToAddress2: payToAddress2 ?? null,
    upchargePercent: upchargePercent != null ? String(upchargePercent) : null,
    upchargeAmount: upchargeAmt > 0 ? String(upchargeAmt.toFixed(2)) : null,
    companyAmount: String(agciAmt.toFixed(2)),
    type: "referral_fee" as const,
    status: "pending" as const,
  };

  const [existingFee] = await db
    .select()
    .from(feesTable)
    .where(eq(feesTable.referralId, params.data.id))
    .orderBy(feesTable.createdAt)
    .limit(1);

  // Guard: if a non-zero fee already exists the caller must explicitly confirm overwrite
  const existingAmount = existingFee ? parseFloat(existingFee.amount ?? "0") : 0;
  if (existingFee && existingAmount > 0 && !confirmRecalculate) {
    res.status(409).json({
      error: "existing_fee",
      message: `A fee of $${existingAmount.toFixed(2)} already exists for this referral. Confirm to recalculate.`,
      existingAmount: existingAmount,
    });
    return;
  }

  let fee;
  if (existingFee) {
    [fee] = await db.update(feesTable).set(feeData).where(eq(feesTable.id, existingFee.id)).returning();
  } else {
    [fee] = await db.insert(feesTable).values({ ...feeData, referralId: params.data.id }).returning();
  }

  if (advanceStage && existing.stage !== "closed won") {
    await db.update(referralsTable).set({
      stage: "closed won",
      status: "closed",
      closedAt: new Date(),
      dealValue: String(salePrice),
      stageChangedAt: new Date(),
    }).where(eq(referralsTable.id, params.data.id));
  }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, params.data.id));

  const serialized = {
    ...fee,
    amount: parseFloat(fee.amount),
    salePrice: fee.salePrice != null ? parseFloat(fee.salePrice) : null,
    grossCommissionPercent: fee.grossCommissionPercent != null ? parseFloat(fee.grossCommissionPercent) : null,
    transactionCommissionPercent: fee.transactionCommissionPercent != null ? parseFloat(fee.transactionCommissionPercent) : null,
    referralFeePercent: fee.referralFeePercent != null ? parseFloat(fee.referralFeePercent) : null,
    amount2: fee.amount2 != null ? parseFloat(fee.amount2) : null,
    referralFeePercent2: fee.referralFeePercent2 != null ? parseFloat(fee.referralFeePercent2) : null,
    amount3: fee.amount3 != null ? parseFloat(fee.amount3) : null,
    referralFeePercent3: fee.referralFeePercent3 != null ? parseFloat(fee.referralFeePercent3) : null,
    upchargePercent: fee.upchargePercent != null ? parseFloat(fee.upchargePercent) : null,
    upchargeAmount: fee.upchargeAmount != null ? parseFloat(fee.upchargeAmount) : null,
    companyAmount: fee.companyAmount != null ? parseFloat(fee.companyAmount) : null,
    payToAddress: fee.payToAddress,
    payToAddress2: fee.payToAddress2,
    payToAddress3: fee.payToAddress3,
    referralTitle: referral?.title ?? null,
  };

  res.json(GetFeeResponse.parse(serialized));
});

const SendMessageBody = z.object({
  channel: z.enum(["email", "sms"]),
  subject: z.string().optional(),
  body: z.string().min(1, "Message body required"),
});

router.post("/referrals/:id/send-message", requireAdmin, async (req, res): Promise<void> => {
  const params = z.object({ id: z.coerce.number() }).safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Invalid id" }); return; }

  const body = SendMessageBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, params.data.id));
  if (!referral) { res.status(404).json({ error: "Referral not found" }); return; }

  const { channel, subject, body: msgBody } = body.data;

  if (channel === "email") {
    if (!referral.clientEmail) { res.status(400).json({ error: "No client email on file for this referral" }); return; }
    const { client, fromEmail } = await getUncachableResendClient();
    const office = referral.agentId ? await getOfficeForAgent(referral.agentId) : null;
    const replyTo = officeReplyTo(office);
    const result = await client.emails.send({
      from: fromEmail,
      to: [referral.clientEmail],
      ...(replyTo ? { replyTo } : {}),
      subject: subject ?? "(no subject)",
      html: `<p style="font-family:sans-serif;line-height:1.6">${(msgBody).replace(/\n/g, "<br>")}</p>`,
    });
    if (result.error) {
      req.log.error({ emailError: result.error }, "Failed to send client message email");
      res.status(500).json({ error: "Failed to send email" }); return;
    }
  } else {
    if (!referral.clientPhone) { res.status(400).json({ error: "No client phone on file for this referral" }); return; }
    await sendSms(referral.clientPhone, msgBody);
  }

  const [comm] = await db.insert(communicationsTable).values({
    type: channel === "email" ? "email" : "text",
    referralId: referral.id,
    subject: subject ?? msgBody.slice(0, 80),
    body: msgBody,
    direction: "outbound",
    status: "sent",
    outcome: "",
  }).returning();

  res.json(comm);
});

router.delete("/referrals/:id", async (req, res): Promise<void> => {
  if (req.appSession?.role === "agent") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  const params = DeleteReferralParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [referral] = await db.delete(referralsTable).where(eq(referralsTable.id, params.data.id)).returning();
  if (!referral) {
    res.status(404).json({ error: "Referral not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
