import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const intakeStatusEnum = ["pending", "reviewing", "converted", "incubated", "rejected"] as const;

export const intakeSubmissionsTable = pgTable("intake_submissions", {
  id: serial("id").primaryKey(),
  status: text("status").notNull().default("pending"),
  clientFirstName: text("client_first_name"),
  clientLastName: text("client_last_name"),
  clientEmail: text("client_email"),
  clientPhone: text("client_phone"),
  referralSource: text("referral_source"),
  fileType: text("file_type"),
  comments: text("comments"),
  rawEmailFrom: text("raw_email_from"),
  rawEmailSubject: text("raw_email_subject"),
  rawEmailBody: text("raw_email_body"),
  convertedReferralId: text("converted_referral_id"),
  reviewedAt: timestamp("reviewed_at"),
  reviewedBy: text("reviewed_by"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type IntakeSubmission = typeof intakeSubmissionsTable.$inferSelect;
