import { pgTable, serial, text, timestamp, numeric, integer, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { officesTable } from "./offices";

export const contactTypeEnum = ["referral_source", "prospect", "client", "partner", "agent"] as const;

export const contactsTable = pgTable("contacts", {
  id: serial("id").primaryKey(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  company: text("company"),
  type: text("type").notNull().default("referral_source"),
  notes: text("notes"),
  paymentMethod: text("payment_method"),
  paymentDetails: text("payment_details"),
  defaultFeePercent: numeric("default_fee_percent", { precision: 5, scale: 2 }),
  officeId: integer("office_id").references(() => officesTable.id, { onDelete: "set null" }),
  brand: text("brand"),
  role: text("role"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertContactSchema = createInsertSchema(contactsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertContact = z.infer<typeof insertContactSchema>;
export type Contact = typeof contactsTable.$inferSelect;
