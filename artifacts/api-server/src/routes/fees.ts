import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, feesTable, referralsTable } from "@workspace/db";
import { requireAdmin } from "../middleware/auth";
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

function serializeFee(f: typeof feesTable.$inferSelect, referralTitle: string | null) {
  return {
    ...f,
    amount: parseFloat(f.amount),
    salePrice: f.salePrice != null ? parseFloat(f.salePrice) : null,
    grossCommissionPercent: f.grossCommissionPercent != null ? parseFloat(f.grossCommissionPercent) : null,
    transactionCommissionPercent: f.transactionCommissionPercent != null ? parseFloat(f.transactionCommissionPercent) : null,
    referralFeePercent: f.referralFeePercent != null ? parseFloat(f.referralFeePercent) : null,
    amount2: f.amount2 != null ? parseFloat(f.amount2) : null,
    referralFeePercent2: f.referralFeePercent2 != null ? parseFloat(f.referralFeePercent2) : null,
    amount3: f.amount3 != null ? parseFloat(f.amount3) : null,
    referralFeePercent3: f.referralFeePercent3 != null ? parseFloat(f.referralFeePercent3) : null,
    upchargePercent: f.upchargePercent != null ? parseFloat(f.upchargePercent) : null,
    upchargeAmount: f.upchargeAmount != null ? parseFloat(f.upchargeAmount) : null,
    companyAmount: f.companyAmount != null ? parseFloat(f.companyAmount) : null,
    payToAddress: f.payToAddress,
    payToAddress2: f.payToAddress2,
    payToAddress3: f.payToAddress3,
    referralTitle,
  };
}

function toDbValues(data: Record<string, unknown>): Record<string, unknown> {
  const out = { ...data };
  const numericFields = [
    "amount", "salePrice", "grossCommissionPercent", "transactionCommissionPercent",
    "referralFeePercent", "companyAmount",
    "amount2", "referralFeePercent2",
    "amount3", "referralFeePercent3",
    "upchargePercent", "upchargeAmount",
  ];
  for (const field of numericFields) {
    if (field in out && out[field] != null) out[field] = String(out[field]);
  }
  const dateFields = ["dueDate", "paidAt", "paidAt2"];
  for (const field of dateFields) {
    if (field in out) out[field] = out[field] ? new Date(out[field] as string) : null;
  }
  return out;
}

router.get("/fees", requireAdmin, async (req, res): Promise<void> => {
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
      return serializeFee(f, referral?.title ?? null);
    }),
  );

  res.json(ListFeesResponse.parse(feesWithReferral));
});

router.post("/fees", requireAdmin, async (req, res): Promise<void> => {
  const parsed = CreateFeeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const dbVals = toDbValues({ ...parsed.data });
  const [fee] = await db.insert(feesTable).values(dbVals as never).returning();
  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, fee.referralId));

  res.status(201).json(GetFeeResponse.parse(serializeFee(fee, referral?.title ?? null)));
});

router.get("/fees/:id", requireAdmin, async (req, res): Promise<void> => {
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
  res.json(GetFeeResponse.parse(serializeFee(fee, referral?.title ?? null)));
});

router.patch("/fees/:id", requireAdmin, async (req, res): Promise<void> => {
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

  const dbVals = toDbValues({ ...parsed.data });
  const [fee] = await db
    .update(feesTable)
    .set(dbVals)
    .where(eq(feesTable.id, params.data.id))
    .returning();

  if (!fee) {
    res.status(404).json({ error: "Fee not found" });
    return;
  }

  const [referral] = await db.select().from(referralsTable).where(eq(referralsTable.id, fee.referralId));
  res.json(UpdateFeeResponse.parse(serializeFee(fee, referral?.title ?? null)));
});

router.delete("/fees/:id", requireAdmin, async (req, res): Promise<void> => {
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
