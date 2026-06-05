import { pgTable, serial, text, timestamp, integer, boolean } from "drizzle-orm/pg-core";

export const formFieldTypeEnum = ["text", "textarea", "date", "number", "select", "checkbox", "email", "phone"] as const;

export const formTemplatesTable = pgTable("form_templates", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const formFieldsTable = pgTable("form_fields", {
  id: serial("id").primaryKey(),
  templateId: integer("template_id").notNull(),
  label: text("label").notNull(),
  fieldType: text("field_type").notNull(),
  options: text("options"),
  placeholder: text("placeholder"),
  required: boolean("required").default(false).notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const formSubmissionsTable = pgTable("form_submissions", {
  id: serial("id").primaryKey(),
  templateId: integer("template_id").notNull(),
  referralId: integer("referral_id"),
  token: text("token").notNull().unique(),
  submittedAt: timestamp("submitted_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const formResponsesTable = pgTable("form_responses", {
  id: serial("id").primaryKey(),
  submissionId: integer("submission_id").notNull(),
  fieldId: integer("field_id").notNull(),
  fieldLabel: text("field_label").notNull(),
  value: text("value"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type FormTemplate = typeof formTemplatesTable.$inferSelect;
export type FormField = typeof formFieldsTable.$inferSelect;
export type FormSubmission = typeof formSubmissionsTable.$inferSelect;
export type FormResponse = typeof formResponsesTable.$inferSelect;
