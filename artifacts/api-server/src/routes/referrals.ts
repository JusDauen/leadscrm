import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, referralsTable, contactsTable } from "@workspace/db";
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
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/referrals", async (req, res): Promise<void> => {
  const query = ListReferralsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const conditions: Parameters<typeof db.select>[] = [];
  const whereConditions = [];

  if (query.data.status) {
    whereConditions.push(eq(referralsTable.status, query.data.status));
  }
  if (query.data.contactId) {
    whereConditions.push(eq(referralsTable.referrerId, query.data.contactId));
  }

  const rawReferrals = await db
    .select()
    .from(referralsTable)
    .where(whereConditions.length > 0 ? and(...whereConditions) : undefined)
    .orderBy(referralsTable.createdAt);

  const referralsWithNames = await Promise.all(
    rawReferrals.map(async (r) => {
      const [referrer] = await db.select().from(contactsTable).where(eq(contactsTable.id, r.referrerId));
      let prospectName = null;
      if (r.prospectId) {
        const [prospect] = await db.select().from(contactsTable).where(eq(contactsTable.id, r.prospectId));
        if (prospect) prospectName = `${prospect.firstName} ${prospect.lastName}`;
      }
      let agentName = null;
      if (r.agentId) {
        const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, r.agentId));
        if (agent) agentName = `${agent.firstName} ${agent.lastName}`;
      }
      return {
        ...r,
        referrerName: referrer ? `${referrer.firstName} ${referrer.lastName}` : null,
        prospectName,
        agentName,
        dealValue: r.dealValue ? parseFloat(r.dealValue) : null,
      };
    }),
  );

  res.json(ListReferralsResponse.parse(referralsWithNames));
});

router.post("/referrals", async (req, res): Promise<void> => {
  const parsed = CreateReferralBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [referral] = await db.insert(referralsTable).values({
    ...parsed.data,
    dealValue: parsed.data.dealValue != null ? String(parsed.data.dealValue) : undefined,
  }).returning();

  const [referrer] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.referrerId));
  let prospectName = null;
  if (referral.prospectId) {
    const [prospect] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.prospectId));
    if (prospect) prospectName = `${prospect.firstName} ${prospect.lastName}`;
  }
  let agentName = null;
  if (referral.agentId) {
    const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));
    if (agent) agentName = `${agent.firstName} ${agent.lastName}`;
  }

  res.status(201).json(GetReferralResponse.parse({
    ...referral,
    referrerName: referrer ? `${referrer.firstName} ${referrer.lastName}` : null,
    prospectName,
    agentName,
    dealValue: referral.dealValue ? parseFloat(referral.dealValue) : null,
  }));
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

  const [referrer] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.referrerId));
  let prospectName = null;
  if (referral.prospectId) {
    const [prospect] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.prospectId));
    if (prospect) prospectName = `${prospect.firstName} ${prospect.lastName}`;
  }
  let agentName = null;
  if (referral.agentId) {
    const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));
    if (agent) agentName = `${agent.firstName} ${agent.lastName}`;
  }

  res.json(GetReferralResponse.parse({
    ...referral,
    referrerName: referrer ? `${referrer.firstName} ${referrer.lastName}` : null,
    prospectName,
    agentName,
    dealValue: referral.dealValue ? parseFloat(referral.dealValue) : null,
  }));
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

  const updateData: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
  if (parsed.data.dealValue != null) {
    updateData.dealValue = String(parsed.data.dealValue);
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

  const [referrer] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.referrerId));
  let prospectName = null;
  if (referral.prospectId) {
    const [prospect] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.prospectId));
    if (prospect) prospectName = `${prospect.firstName} ${prospect.lastName}`;
  }
  let agentName = null;
  if (referral.agentId) {
    const [agent] = await db.select().from(contactsTable).where(eq(contactsTable.id, referral.agentId));
    if (agent) agentName = `${agent.firstName} ${agent.lastName}`;
  }

  res.json(UpdateReferralResponse.parse({
    ...referral,
    referrerName: referrer ? `${referrer.firstName} ${referrer.lastName}` : null,
    prospectName,
    agentName,
    dealValue: referral.dealValue ? parseFloat(referral.dealValue) : null,
  }));
});

router.delete("/referrals/:id", async (req, res): Promise<void> => {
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
