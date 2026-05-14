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
  payableToContactId: integer("payable_to_contact_id"),
  dueDate: timestamp("due_date"),
  paidAt: timestamp("paid_at"),
  notes: text("notes"),
  salePrice: numeric("sale_price", { precision: 12, scale: 2 }),
  grossCommissionPercent: numeric("gross_commission_percent", { precision: 6, scale: 3 }),
  transactionCommissionPercent: numeric("transaction_commission_percent", { precision: 6, scale: 3 }),
  referralFeePercent: numeric("referral_fee_percent", { precision: 6, scale: 3 }),
  companyAmount: numeric("company_amount", { precision: 12, scale: 2 }),
  checkNumber: text("check_number"),
  checkDate: timestamp("check_date"),
  purpose: text("purpose"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertFeeSchema = createInsertSchema(feesTable).omit({ id: true, createdAt: true });
export type InsertFee = z.infer<typeof insertFeeSchema>;
export type Fee = typeof feesTable.$inferSelect;
