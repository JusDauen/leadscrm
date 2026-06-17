import { pgTable, serial, text, boolean, jsonb, timestamp } from "drizzle-orm/pg-core";

export type ParserTargetField =
  | "clientFirstName"
  | "clientLastName"
  | "clientPhone"
  | "clientEmail"
  | "comments"
  | "referralSource";

export type ParserExtractType = "after_label" | "regex" | "between";

export type ParserRule = {
  id: string;
  targetField: ParserTargetField;
  extractType: ParserExtractType;
  label?: string;
  pattern?: string;
  betweenStart?: string;
  betweenEnd?: string;
};

export const emailParserConfigsTable = pgTable("email_parser_configs", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  matchSenderDomain: text("match_sender_domain"),
  matchSubjectContains: text("match_subject_contains"),
  isActive: boolean("is_active").notNull().default(true),
  rules: jsonb("rules").$type<ParserRule[]>().notNull().default([]),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type EmailParserConfig = typeof emailParserConfigsTable.$inferSelect;
