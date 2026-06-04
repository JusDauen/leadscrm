import { Router, type IRouter } from "express";
import { and, eq, gte, isNotNull, sql } from "drizzle-orm";
import { db, referralsTable, activityLogsTable, contactsTable, officesTable } from "@workspace/db";

const router: IRouter = Router();

function windowStart(window: string): Date {
  const now = new Date();
  if (window === "90d") return new Date(now.getTime() - 90 * 86400_000);
  if (window === "12m") return new Date(now.getTime() - 365 * 86400_000);
  return new Date(now.getTime() - 30 * 86400_000); // default 30d
}

type ConvGroupRow = { label: string; total: number; converted: number; conversionRate: number };

function conversionRate(total: number, converted: number) {
  return total === 0 ? 0 : Math.round((converted / total) * 1000) / 10;
}

// All reports are admin-only
function requireAdmin(req: import("express").Request, res: import("express").Response, next: import("express").NextFunction): void {
  if (req.appSession?.role === "agent") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }
  next();
}

// ---- Conversion ----
router.get("/reports/conversion", requireAdmin, async (req, res): Promise<void> => {
  const window = String(req.query.window ?? "30d");
  const since = windowStart(window);

  const referrals = await db
    .select({
      id: referralsTable.id,
      stage: referralsTable.stage,
      leadSource: referralsTable.leadSource,
      agentId: referralsTable.agentId,
      assignedAt: referralsTable.assignedAt,
    })
    .from(referralsTable)
    .where(gte(referralsTable.assignedAt, since));

  const agents = await db.select({ id: contactsTable.id, firstName: contactsTable.firstName, lastName: contactsTable.lastName, officeId: contactsTable.officeId }).from(contactsTable).where(eq(contactsTable.type, "agent"));
  const offices = await db.select({ id: officesTable.id, name: officesTable.name }).from(officesTable);

  const agentMap = new Map(agents.map(a => [a.id, a]));
  const officeMap = new Map(offices.map(o => [o.id, o.name]));
  // Conversion = captured (not dead): closed won + still in pipeline / total assigned
  const isConverted = (stage: string) => stage !== "closed dead";

  // Overall
  const total = referrals.length;
  const converted = referrals.filter(r => isConverted(r.stage)).length;

  // By lead source
  const srcMap = new Map<string, { total: number; converted: number }>();
  for (const r of referrals) {
    const src = r.leadSource ?? "Unknown";
    const e = srcMap.get(src) ?? { total: 0, converted: 0 };
    e.total++;
    if (isConverted(r.stage)) e.converted++;
    srcMap.set(src, e);
  }
  const byLeadSource: ConvGroupRow[] = [...srcMap.entries()].map(([label, v]) => ({ label, ...v, conversionRate: conversionRate(v.total, v.converted) })).sort((a, b) => b.total - a.total);

  // By agent
  const agentMapAgg = new Map<number, { label: string; total: number; converted: number }>();
  for (const r of referrals) {
    if (!r.agentId) continue;
    const agent = agentMap.get(r.agentId);
    const label = agent ? `${agent.firstName} ${agent.lastName}` : `Agent #${r.agentId}`;
    const e = agentMapAgg.get(r.agentId) ?? { label, total: 0, converted: 0 };
    e.total++;
    if (isConverted(r.stage)) e.converted++;
    agentMapAgg.set(r.agentId, e);
  }
  const byAgent: ConvGroupRow[] = [...agentMapAgg.values()].map(v => ({ ...v, conversionRate: conversionRate(v.total, v.converted) })).sort((a, b) => b.total - a.total);

  // By office
  const officeMapAgg = new Map<number, { label: string; total: number; converted: number }>();
  for (const r of referrals) {
    if (!r.agentId) continue;
    const agent = agentMap.get(r.agentId);
    if (!agent?.officeId) continue;
    const officeName = officeMap.get(agent.officeId) ?? `Office #${agent.officeId}`;
    const e = officeMapAgg.get(agent.officeId) ?? { label: officeName, total: 0, converted: 0 };
    e.total++;
    if (isConverted(r.stage)) e.converted++;
    officeMapAgg.set(agent.officeId, e);
  }
  const byOffice: ConvGroupRow[] = [...officeMapAgg.values()].map(v => ({ ...v, conversionRate: conversionRate(v.total, v.converted) })).sort((a, b) => b.total - a.total);

  res.json({ overall: { total, converted, conversionRate: conversionRate(total, converted) }, byLeadSource, byAgent, byOffice });
});

// ---- Response Time ----
router.get("/reports/response-time", requireAdmin, async (req, res): Promise<void> => {
  const window = String(req.query.window ?? "30d");
  const since = windowStart(window);

  const referrals = await db
    .select({ id: referralsTable.id, agentId: referralsTable.agentId, assignedAt: referralsTable.assignedAt, firstContactAt: referralsTable.firstContactAt })
    .from(referralsTable)
    .where(and(gte(referralsTable.assignedAt, since), isNotNull(referralsTable.assignedAt), isNotNull(referralsTable.firstContactAt)));

  const agents = await db.select({ id: contactsTable.id, firstName: contactsTable.firstName, lastName: contactsTable.lastName, officeId: contactsTable.officeId }).from(contactsTable).where(eq(contactsTable.type, "agent"));
  const offices = await db.select({ id: officesTable.id, name: officesTable.name }).from(officesTable);
  const agentMap = new Map(agents.map(a => [a.id, a]));
  const officeMap = new Map(offices.map(o => [o.id, o.name]));

  const msPerDay = 86400_000;
  const daysFor = (r: { assignedAt: Date | null; firstContactAt: Date | null }) => {
    if (!r.assignedAt || !r.firstContactAt) return null;
    return Math.max(0, (new Date(r.firstContactAt).getTime() - new Date(r.assignedAt).getTime()) / msPerDay);
  };

  const allDays = referrals.map(daysFor).filter((d): d is number => d !== null);
  const overallAvgDays = allDays.length > 0 ? Math.round((allDays.reduce((a, b) => a + b, 0) / allDays.length) * 10) / 10 : null;

  // By agent
  const agentAgg = new Map<number, { label: string; days: number[] }>();
  for (const r of referrals) {
    if (!r.agentId) continue;
    const d = daysFor(r);
    if (d === null) continue;
    const agent = agentMap.get(r.agentId);
    const label = agent ? `${agent.firstName} ${agent.lastName}` : `Agent #${r.agentId}`;
    const e = agentAgg.get(r.agentId) ?? { label, days: [] };
    e.days.push(d);
    agentAgg.set(r.agentId, e);
  }
  const byAgent = [...agentAgg.values()].map(v => ({
    label: v.label,
    avgDays: v.days.length > 0 ? Math.round((v.days.reduce((a, b) => a + b, 0) / v.days.length) * 10) / 10 : null,
    count: v.days.length,
  })).sort((a, b) => (a.avgDays ?? 999) - (b.avgDays ?? 999));

  // By office
  const officeAgg = new Map<number, { label: string; days: number[] }>();
  for (const r of referrals) {
    if (!r.agentId) continue;
    const d = daysFor(r);
    if (d === null) continue;
    const agent = agentMap.get(r.agentId);
    if (!agent?.officeId) continue;
    const officeName = officeMap.get(agent.officeId) ?? `Office #${agent.officeId}`;
    const e = officeAgg.get(agent.officeId) ?? { label: officeName, days: [] };
    e.days.push(d);
    officeAgg.set(agent.officeId, e);
  }
  const byOffice = [...officeAgg.values()].map(v => ({
    label: v.label,
    avgDays: v.days.length > 0 ? Math.round((v.days.reduce((a, b) => a + b, 0) / v.days.length) * 10) / 10 : null,
    count: v.days.length,
  })).sort((a, b) => (a.avgDays ?? 999) - (b.avgDays ?? 999));

  res.json({ overallAvgDays, byAgent, byOffice });
});

// ---- Stage Drop-off ----
router.get("/reports/stage-dropoff", requireAdmin, async (req, res): Promise<void> => {
  const window = String(req.query.window ?? "30d");
  const since = windowStart(window);

  const STAGE_ORDER = ["initial contact", "needs assessment", "showing/meeting scheduled", "under contract", "closed won"] as const;

  const referrals = await db
    .select({ id: referralsTable.id, stage: referralsTable.stage })
    .from(referralsTable)
    .where(gte(referralsTable.createdAt, since));

  const stageIdx = (stage: string) => STAGE_ORDER.indexOf(stage as typeof STAGE_ORDER[number]);

  const rows = STAGE_ORDER.map((stage, i) => {
    // closed dead leads: entered the pipeline (count at stage 0) but never advanced further
    const entered = referrals.filter(r => {
      if (r.stage === "closed dead") return i === 0;
      return stageIdx(r.stage) >= i;
    }).length;
    const advanced = referrals.filter(r => {
      if (r.stage === "closed dead") return false;
      return stageIdx(r.stage) > i;
    }).length;
    const dropoffRate = entered === 0 ? 0 : Math.round(((entered - advanced) / entered) * 1000) / 10;
    return { stage, entered, advanced, dropoffRate };
  });

  res.json(rows);
});

// ---- Dead Leads ----
router.get("/reports/dead-leads", requireAdmin, async (req, res): Promise<void> => {
  const window = String(req.query.window ?? "30d");
  const since = windowStart(window);

  const dead = await db
    .select({ deadReason: referralsTable.deadReason })
    .from(referralsTable)
    .where(and(eq(referralsTable.stage, "closed dead"), gte(referralsTable.deadDate, since)));

  const counts = new Map<string, number>();
  for (const r of dead) {
    const reason = r.deadReason ?? "Unknown";
    counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  const total = dead.length;
  const rows = [...counts.entries()]
    .map(([reason, count]) => ({ reason, count, percentage: total === 0 ? 0 : Math.round((count / total) * 1000) / 10 }))
    .sort((a, b) => b.count - a.count);

  res.json(rows);
});

// ---- Fee Pipeline ----
router.get("/reports/fee-pipeline", requireAdmin, async (req, res): Promise<void> => {
  const window = String(req.query.window ?? "30d");
  const since = windowStart(window);

  const referrals = await db
    .select({
      agentId: referralsTable.agentId,
      feePercent: referralsTable.feePercent,
      dealValue: referralsTable.dealValue,
      stage: referralsTable.stage,
    })
    .from(referralsTable)
    .where(and(gte(referralsTable.assignedAt, since)));

  const agents = await db.select({ id: contactsTable.id, officeId: contactsTable.officeId }).from(contactsTable).where(eq(contactsTable.type, "agent"));
  const offices = await db.select({ id: officesTable.id, name: officesTable.name }).from(officesTable);
  const agentMap = new Map(agents.map(a => [a.id, a]));
  const officeMap = new Map(offices.map(o => [o.id, o.name]));

  const activeReferrals = referrals.filter(r => r.stage !== "closed dead");
  const feeValue = (r: { feePercent: string | null; dealValue: string | null }) => {
    const fp = r.feePercent ? parseFloat(r.feePercent) / 100 : 0;
    const dv = r.dealValue ? parseFloat(r.dealValue) : 0;
    return fp * dv;
  };

  const totalPipelineValue = activeReferrals.reduce((sum, r) => sum + feeValue(r), 0);

  // By office
  const officeAgg = new Map<number, { officeName: string; pipelineValue: number; leadCount: number }>();
  for (const r of activeReferrals) {
    if (!r.agentId) continue;
    const agent = agentMap.get(r.agentId);
    if (!agent?.officeId) continue;
    const officeName = officeMap.get(agent.officeId) ?? `Office #${agent.officeId}`;
    const e = officeAgg.get(agent.officeId) ?? { officeName, pipelineValue: 0, leadCount: 0 };
    e.pipelineValue += feeValue(r);
    e.leadCount++;
    officeAgg.set(agent.officeId, e);
  }
  const byOffice = [...officeAgg.values()].sort((a, b) => b.pipelineValue - a.pipelineValue);

  res.json({ totalPipelineValue, byOffice });
});

// ---- CSV Export ----
router.get("/reports/export", requireAdmin, async (req, res): Promise<void> => {
  const type = String(req.query.type ?? "");
  const window = String(req.query.window ?? "30d");
  const since = windowStart(window);

  let csvRows: string[][] = [];
  let filename = `${type}-report.csv`;

  if (type === "conversion") {
    const referrals = await db
      .select({ id: referralsTable.id, stage: referralsTable.stage, leadSource: referralsTable.leadSource, agentId: referralsTable.agentId })
      .from(referralsTable)
      .where(gte(referralsTable.assignedAt, since));
    const agents = await db.select({ id: contactsTable.id, firstName: contactsTable.firstName, lastName: contactsTable.lastName }).from(contactsTable).where(eq(contactsTable.type, "agent"));
    const agentMap = new Map(agents.map(a => [a.id, a]));
    csvRows = [["Referral ID", "Stage", "Lead Source", "Agent", "Captured (not dead)"]];
    for (const r of referrals) {
      const agent = r.agentId ? agentMap.get(r.agentId) : null;
      csvRows.push([String(r.id), r.stage, r.leadSource ?? "", agent ? `${agent.firstName} ${agent.lastName}` : "", r.stage !== "closed dead" ? "Yes" : "No"]);
    }
  } else if (type === "response-time") {
    const referrals = await db
      .select({ id: referralsTable.id, agentId: referralsTable.agentId, assignedAt: referralsTable.assignedAt, firstContactAt: referralsTable.firstContactAt })
      .from(referralsTable)
      .where(and(gte(referralsTable.assignedAt, since), isNotNull(referralsTable.firstContactAt)));
    const agents = await db.select({ id: contactsTable.id, firstName: contactsTable.firstName, lastName: contactsTable.lastName }).from(contactsTable).where(eq(contactsTable.type, "agent"));
    const agentMap = new Map(agents.map(a => [a.id, a]));
    csvRows = [["Referral ID", "Agent", "Assigned At", "First Contact At", "Days to First Contact"]];
    for (const r of referrals) {
      const agent = r.agentId ? agentMap.get(r.agentId) : null;
      const days = (r.assignedAt && r.firstContactAt) ? Math.round((new Date(r.firstContactAt).getTime() - new Date(r.assignedAt).getTime()) / 86400_000 * 10) / 10 : "";
      csvRows.push([String(r.id), agent ? `${agent.firstName} ${agent.lastName}` : "", r.assignedAt?.toISOString() ?? "", r.firstContactAt?.toISOString() ?? "", String(days)]);
    }
  } else if (type === "stage-dropoff") {
    const STAGES = ["initial contact", "needs assessment", "showing/meeting scheduled", "under contract", "closed won"];
    const referrals = await db.select({ stage: referralsTable.stage }).from(referralsTable).where(gte(referralsTable.createdAt, since));
    const stageIdx = (s: string) => STAGES.indexOf(s);
    csvRows = [["Stage", "Entered", "Advanced", "Drop-off Rate (%)"]];
    for (let i = 0; i < STAGES.length; i++) {
      const stage = STAGES[i];
      const entered = referrals.filter(r => r.stage === "closed dead" ? i === 0 : stageIdx(r.stage) >= i).length;
      const advanced = referrals.filter(r => r.stage !== "closed dead" && stageIdx(r.stage) > i).length;
      const dropoffRate = entered === 0 ? 0 : Math.round(((entered - advanced) / entered) * 1000) / 10;
      csvRows.push([stage, String(entered), String(advanced), String(dropoffRate)]);
    }
  } else if (type === "dead-leads") {
    const dead = await db
      .select({ id: referralsTable.id, title: referralsTable.title, deadReason: referralsTable.deadReason, deadDate: referralsTable.deadDate })
      .from(referralsTable)
      .where(and(eq(referralsTable.stage, "closed dead"), gte(referralsTable.deadDate, since)));
    csvRows = [["Referral ID", "Title", "Dead Reason", "Dead Date"]];
    for (const r of dead) {
      csvRows.push([String(r.id), r.title, r.deadReason ?? "", r.deadDate?.toISOString() ?? ""]);
    }
  } else if (type === "fee-pipeline") {
    const referrals = await db
      .select({ id: referralsTable.id, title: referralsTable.title, agentId: referralsTable.agentId, feePercent: referralsTable.feePercent, dealValue: referralsTable.dealValue, stage: referralsTable.stage })
      .from(referralsTable)
      .where(and(gte(referralsTable.assignedAt, since)));
    const agents = await db.select({ id: contactsTable.id, firstName: contactsTable.firstName, lastName: contactsTable.lastName, officeId: contactsTable.officeId }).from(contactsTable).where(eq(contactsTable.type, "agent"));
    const offices = await db.select({ id: officesTable.id, name: officesTable.name }).from(officesTable);
    const agentMap = new Map(agents.map(a => [a.id, a]));
    const officeMap = new Map(offices.map(o => [o.id, o.name]));
    csvRows = [["Referral ID", "Title", "Agent", "Office", "Stage", "Deal Value", "Fee %", "Estimated Fee"]];
    for (const r of referrals.filter(x => x.stage !== "closed dead")) {
      const agent = r.agentId ? agentMap.get(r.agentId) : null;
      const officeName = (agent?.officeId) ? (officeMap.get(agent.officeId) ?? "") : "";
      const feeAmt = (r.feePercent && r.dealValue) ? (parseFloat(r.feePercent) / 100) * parseFloat(r.dealValue) : 0;
      csvRows.push([String(r.id), r.title, agent ? `${agent.firstName} ${agent.lastName}` : "", officeName, r.stage, r.dealValue ?? "0", r.feePercent ?? "0", feeAmt.toFixed(2)]);
    }
  } else {
    res.status(400).json({ error: "Unknown report type" });
    return;
  }

  const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const csv = csvRows.map(row => row.map(escape).join(",")).join("\r\n");

  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(csv);
});

export default router;
