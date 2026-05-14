import { pgTable, serial, text, timestamp, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const reminderTypeEnum = ["follow_up", "call", "meeting", "task"] as const;
export const reminderStatusEnum = ["pending", "completed", "dismissed"] as const;

export const remindersTable = pgTable("reminders", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  notes: text("notes"),
  dueDate: timestamp("due_date").notNull(),
  referralId: integer("referral_id"),
  contactId: integer("contact_id"),
  type: text("type").notNull().default("follow_up"),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertReminderSchema = createInsertSchema(remindersTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertReminder = z.infer<typeof insertReminderSchema>;
export type Reminder = typeof remindersTable.$inferSelect;
