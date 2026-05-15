import { pgTable, serial, text, timestamp, integer } from "drizzle-orm/pg-core";

export const activityContactTypeEnum = ["call", "email", "text", "in-person"] as const;

export const activityLogsTable = pgTable("activity_logs", {
  id: serial("id").primaryKey(),
  referralId: integer("referral_id").notNull(),
  contactId: integer("contact_id"),
  contactType: text("contact_type").notNull(),
  loggedAt: timestamp("logged_at").notNull(),
  note: text("note").notNull(),
  outcome: text("outcome").notNull(),
  stageAtTime: text("stage_at_time"),
  loggedByName: text("logged_by_name"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type ActivityLog = typeof activityLogsTable.$inferSelect;
