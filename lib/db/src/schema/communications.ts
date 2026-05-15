import { pgTable, serial, text, timestamp, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const communicationTypeEnum = ["email", "call", "text", "in-person"] as const;
export const communicationDirectionEnum = ["inbound", "outbound"] as const;
export const communicationStatusEnum = ["sent", "received", "missed", "draft"] as const;

export const communicationsTable = pgTable("communications", {
  id: serial("id").primaryKey(),
  type: text("type").notNull(),
  contactId: integer("contact_id").notNull(),
  referralId: integer("referral_id"),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  direction: text("direction").notNull(),
  duration: integer("duration"),
  status: text("status").notNull().default("sent"),
  outcome: text("outcome").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertCommunicationSchema = createInsertSchema(communicationsTable).omit({ id: true, createdAt: true });
export type InsertCommunication = z.infer<typeof insertCommunicationSchema>;
export type Communication = typeof communicationsTable.$inferSelect;
