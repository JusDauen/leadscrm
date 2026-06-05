import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";
import { officesTable } from "./offices";

export const officeStaffTable = pgTable("office_staff", {
  id: serial("id").primaryKey(),
  officeId: integer("office_id").notNull().references(() => officesTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  email: text("email"),
  role: text("role").notNull(),
  sortOrder: integer("sort_order").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type OfficeStaff = typeof officeStaffTable.$inferSelect;
