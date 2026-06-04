import { eq } from "drizzle-orm";
import { db, contactsTable, officesTable } from "@workspace/db";

export interface OfficeContext {
  id: number;
  name: string;
  city: string;
  state: string;
  brand: string;
  email: string | null;
  phone: string | null;
  replyTo: string | null;
}

export async function getOfficeForAgent(agentId: number): Promise<OfficeContext | null> {
  const [agent] = await db
    .select({ officeId: contactsTable.officeId })
    .from(contactsTable)
    .where(eq(contactsTable.id, agentId));

  if (!agent?.officeId) return null;

  const [office] = await db
    .select()
    .from(officesTable)
    .where(eq(officesTable.id, agent.officeId));

  return office ?? null;
}

export function officeSenderName(office: OfficeContext | null): string {
  if (!office) return "Referral CRM";
  return `${office.name} — Referral CRM`;
}

export function officeReplyTo(office: OfficeContext | null): string | undefined {
  if (!office) return undefined;
  return office.replyTo ?? office.email ?? undefined;
}

export function officeFooterHtml(office: OfficeContext | null): string {
  if (!office) return "";
  const lines: string[] = [office.name];
  if (office.city && office.state) lines.push(`${office.city}, ${office.state}`);
  if (office.brand) lines.push(office.brand);
  if (office.phone) lines.push(office.phone);
  if (office.email) lines.push(`<a href="mailto:${office.email}" style="color:#64748b">${office.email}</a>`);

  return `
    <div style="margin-top:32px;padding-top:16px;border-top:1px solid #e2e8f0">
      <p style="margin:0;color:#64748b;font-size:12px;line-height:1.6">
        ${lines.join(" &nbsp;·&nbsp; ")}
      </p>
    </div>
  `;
}

export function officeSmsPrefix(office: OfficeContext | null): string {
  if (!office) return "";
  return `${office.name}: `;
}
