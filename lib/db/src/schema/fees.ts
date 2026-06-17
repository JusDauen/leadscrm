import { pgTable, serial, text, timestamp, integer, numeric } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const feeTypeEnum = ["referral_fee", "commission", "bonus", "other"] as const;
export const feeStatusEnum = ["pending", "paid", "overdue", "waived"] as const;

export const feesTable = pgTable("fees", {
  id: serial("id").primaryKey(),
  referralId: integer("referral_id").notNull(),
  type: text("type").notNull().default("referral_fee"),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  status: text("status").notNull().default("pending"),
  payableTo: text("payable_to").notNull(),
  payToAddress: text("pay_to_address"),
  payableToContactId: integer("payable_to_contact_id"),
  dueDate: timestamp("due_date"),
  paidAt: timestamp("paid_at"),
  notes: text("notes"),
  salePrice: numeric("sale_price", { precision: 12, scale: 2 }),
  grossCommissionPercent: numeric("gross_commission_percent", { precision: 6, scale: 3 }),
  transactionCommissionPercent: numeric("transaction_commission_percent", { precision: 6, scale: 3 }),
  // Referral Fee 1
  referralFeePercent: numeric("referral_fee_percent", { precision: 6, scale: 3 }),
  // Referral Fee 2
  referralFeePercent2: numeric("referral_fee_percent_2", { precision: 6, scale: 3 }),
  amount2: numeric("amount_2", { precision: 12, scale: 2 }),
  payableTo2: text("payable_to_2"),
  payToAddress2: text("pay_to_address_2"),
  paidAt2: timestamp("paid_at_2"),
  // Referral Fee 3
  referralFeePercent3: numeric("referral_fee_percent_3", { precision: 6, scale: 3 }),
  amount3: numeric("amount_3", { precision: 12, scale: 2 }),
  payableTo3: text("payable_to_3"),
  payToAddress3: text("pay_to_address_3"),
  // Upcharge = extra % of trans commission paid to the department
  upchargePercent: numeric("upcharge_percent", { precision: 6, scale: 3 }),
  upchargeAmount: numeric("upcharge_amount", { precision: 12, scale: 2 }),
  // AGCI = TransComm - fee1 - fee2 - fee3 - upcharge
  companyAmount: numeric("company_amount", { precision: 12, scale: 2 }),
  purpose: text("purpose"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertFeeSchema = createInsertSchema(feesTable).omit({ id: true, createdAt: true });
export type InsertFee = z.infer<typeof insertFeeSchema>;
export type Fee = typeof feesTable.$inferSelect;
