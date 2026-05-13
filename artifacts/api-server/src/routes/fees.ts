import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, feesTable, referralsTable } from "@workspace/db";
import {
  CreateFeeBody,
  UpdateFeeBody,
  GetFeeParams,
  UpdateFeeParams,
  DeleteFeeParams,
  ListFeesQueryParams,
  ListFeesResponse,
  GetFeeResponse,
  UpdateFeeResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/fees", async (req, res): Promise<void> => {
  const query = ListFeesQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const whereConditions = [];
  if (query.data.referralId) whereConditions.push(eq(feesTable.referralId, query.data.referralId));
  if (query.data.status) whereConditions.push(eq(feesTable.status, query.data.status));

  const rawFees = await db
    .select()
    .from(feesTable)
    .where(whereConditions.length > 0 ? and(...whereConditions) : undefined)
    .orderBy(feesTable.createdAt);

  const feesWithReferral = await Promise.all(
    rawFees.map(async (f) => {
      const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, f.referralId));
      return {
        ...f,
        amount: parseFloat(f.amount),
        referralTitle: referral?.title ?? null,
      };
    }),
  );

  res.json(ListFeesResponse.parse(feesWithReferral));
});

router.post("/fees", async (req, res): Promise<void> => {
  const parsed = CreateFeeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [fee] = await db.insert(feesTable).values({
    ...parsed.data,
    amount: String(parsed.data.amount),
    dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : undefined,
  }).returning();

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, fee.referralId));

  res.status(201).json(GetFeeResponse.parse({
    ...fee,
    amount: parseFloat(fee.amount),
    referralTitle: referral?.title ?? null,
  }));
});

router.get("/fees/:id", async (req, res): Promise<void> => {
  const params = GetFeeParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [fee] = await db.select().from(feesTable).where(eq(feesTable.id, params.data.id));

  if (!fee) {
    res.status(404).json({ error: "Fee not found" });
    return;
  }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, fee.referralId));

  res.json(GetFeeResponse.parse({
    ...fee,
    amount: parseFloat(fee.amount),
    referralTitle: referral?.title ?? null,
  }));
});

router.patch("/fees/:id", async (req, res): Promise<void> => {
  const params = UpdateFeeParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateFeeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const updateData: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.amount != null) updateData.amount = String(parsed.data.amount);
  if (parsed.data.dueDate !== undefined) {
    updateData.dueDate = parsed.data.dueDate ? new Date(parsed.data.dueDate) : null;
  }
  if (parsed.data.paidAt !== undefined) {
    updateData.paidAt = parsed.data.paidAt ? new Date(parsed.data.paidAt) : null;
  }

  const [fee] = await db
    .update(feesTable)
    .set(updateData)
    .where(eq(feesTable.id, params.data.id))
    .returning();

  if (!fee) {
    res.status(404).json({ error: "Fee not found" });
    return;
  }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, fee.referralId));

  res.json(UpdateFeeResponse.parse({
    ...fee,
    amount: parseFloat(fee.amount),
    referralTitle: referral?.title ?? null,
  }));
});

router.delete("/fees/:id", async (req, res): Promise<void> => {
  const params = DeleteFeeParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [fee] = await db.delete(feesTable).where(eq(feesTable.id, params.data.id)).returning();

  if (!fee) {
    res.status(404).json({ error: "Fee not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
