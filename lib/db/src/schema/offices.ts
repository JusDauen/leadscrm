import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const brandEnum = ["CB", "C21", "SIR"] as const;

export const officesTable = pgTable("offices", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  state: text("state").notNull(),
  brand: text("brand").notNull(),
  email: text("email"),
  phone: text("phone"),
  replyTo: text("reply_to"),
  address: text("address"),
  managerName: text("manager_name"),
  managerEmail: text("manager_email"),
  salesProcessorName: text("sales_processor_name"),
  salesProcessorEmail: text("sales_processor_email"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertOfficeSchema = createInsertSchema(officesTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertOffice = z.infer<typeof insertOfficeSchema>;
export type Office = typeof officesTable.$inferSelect;
