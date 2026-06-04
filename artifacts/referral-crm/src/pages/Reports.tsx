import { useState } from "react";
import {
  useGetReportsConversion,
  useGetReportsResponseTime,
  useGetReportsStageDropoff,
  useGetReportsDeadLeads,
  useGetReportsFeePipeline,
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Download, TrendingUp, Clock, Filter, AlertCircle, DollarSign, ChevronUp, ChevronDown, ChevronsUpDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend, ReferenceLine
} from "recharts";

type Window = "30d" | "90d" | "12m";
const WINDOW_LABELS: Record<Window, string> = { "30d": "Last 30 days", "90d": "Last 90 days", "12m": "Last 12 months" };
const CHART_COLORS = ["#3b82f6", "#22c55e", "#f59e0b", "#8b5cf6", "#06b6d4", "#ef4444", "#ec4899", "#84cc16"];

function pct(n: number) { return `${n.toFixed(1)}%`; }
function currency(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}
function downloadCsv(type: string, window: Window) {
  const a = document.createElement("a");
  a.href = `/api/reports/export?type=${encodeURIComponent(type)}&window=${window}`;
  a.download = `${type}-report.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

type ConvRow = { label: string; total: number; converted: number; conversionRate: number };
type SortDir = "asc" | "desc";

function useSortState<T extends string>(defaultKey: T, defaultDir: SortDir) {
  const [key, setKey] = useState<T>(defaultKey);
  const [dir, setDir] = useState<SortDir>(defaultDir);
  function toggle(k: T) {
    if (k === key) setDir(d => d === "asc" ? "desc" : "asc");
    else { setKey(k); setDir("desc"); }
  }
  return { key, dir, toggle };
}

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) return <ChevronsUpDown className="w-3 h-3 opacity-40" />;
  return dir === "asc" ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />;
}

function SortableTh({ label, sortKey, active, dir, onSort, right }: {
  label: string; sortKey: string; active: boolean; dir: SortDir;
  onSort: (k: string) => void; right?: boolean;
}) {
  return (
    <th
      className={`py-2 font-medium cursor-pointer hover:text-foreground select-none ${right ? "text-right" : ""}`}
      onClick={() => onSort(sortKey)}
    >
      <span className={`inline-flex items-center gap-1 ${right ? "justify-end w-full" : ""}`}>
        {label}<SortIcon active={active} dir={dir} />
      </span>
    </th>
  );
}

function ConversionTable({ rows, label }: { rows: ConvRow[]; label: string }) {
  const { key, dir, toggle } = useSortState<keyof ConvRow>("total", "desc");
  if (!rows.length) return <p className="text-sm text-muted-foreground py-2">No data.</p>;

  const maxRate = Math.max(...rows.map(r => r.conversionRate), 1);
  const sorted = [...rows].sort((a, b) => {
    const av = a[key] ?? 0; const bv = b[key] ?? 0;
    const cmp = typeof av === "string" ? String(av).localeCompare(String(bv)) : Number(av) - Number(bv);
    return dir === "asc" ? cmp : -cmp;
  });

  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-muted-foreground">
          <SortableTh label={label} sortKey="label" active={key === "label"} dir={dir} onSort={toggle} />
          <SortableTh label="Total" sortKey="total" active={key === "total"} dir={dir} onSort={toggle} right />
          <SortableTh label="Captured" sortKey="converted" active={key === "converted"} dir={dir} onSort={toggle} right />
          <SortableTh label="Rate" sortKey="conversionRate" active={key === "conversionRate"} dir={dir} onSort={toggle} right />
          <th className="py-2 font-medium pl-3 text-left">vs. group</th>
        </tr>
      </thead>
      <tbody>
        {sorted.map(r => (
          <tr key={r.label} className="border-b last:border-0 hover:bg-muted/30">
            <td className="py-2">{r.label}</td>
            <td className="py-2 text-right">{r.total}</td>
            <td className="py-2 text-right">{r.converted}</td>
            <td className="py-2 text-right">
              <Badge variant={r.conversionRate >= 60 ? "default" : r.conversionRate >= 40 ? "secondary" : "outline"}>
                {pct(r.conversionRate)}
              </Badge>
            </td>
            <td className="py-2 pl-3">
              <div className="w-20 h-2.5 rounded-full bg-muted overflow-hidden">
                <div className="h-full rounded-full bg-blue-500" style={{ width: `${(r.conversionRate / maxRate) * 100}%` }} />
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RtTable({ rows, label }: { rows: { label: string; avgDays: number | null; count: number }[]; label: string }) {
  const { key, dir, toggle } = useSortState<"label" | "avgDays" | "count">("avgDays", "asc");
  if (!rows.length) return <p className="text-sm text-muted-foreground py-2">No data.</p>;
  const sorted = [...rows].sort((a, b) => {
    const av = a[key] ?? (dir === "asc" ? Infinity : -Infinity);
    const bv = b[key] ?? (dir === "asc" ? Infinity : -Infinity);
    const cmp = typeof av === "string" ? String(av).localeCompare(String(bv)) : Number(av) - Number(bv);
    return dir === "asc" ? cmp : -cmp;
  });
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-muted-foreground">
          <SortableTh label={label} sortKey="label" active={key === "label"} dir={dir} onSort={toggle} />
          <SortableTh label="Leads" sortKey="count" active={key === "count"} dir={dir} onSort={toggle} right />
          <SortableTh label="Avg Days to Contact" sortKey="avgDays" active={key === "avgDays"} dir={dir} onSort={toggle} right />
        </tr>
      </thead>
      <tbody>
        {sorted.map(r => (
          <tr key={r.label} className="border-b last:border-0 hover:bg-muted/30">
            <td className="py-2">{r.label}</td>
            <td className="py-2 text-right">{r.count}</td>
            <td className="py-2 text-right">
              <Badge variant={r.avgDays === null ? "outline" : r.avgDays <= 1 ? "default" : r.avgDays <= 3 ? "secondary" : "destructive"}>
                {r.avgDays !== null ? `${r.avgDays}d` : "—"}
              </Badge>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Reports() {
  const [window, setWindow] = useState<Window>("30d");

  const { data: conversion, isLoading: convLoading } = useGetReportsConversion({ window });
  const { data: responseTime, isLoading: rtLoading } = useGetReportsResponseTime({ window });
  const { data: dropoff, isLoading: dropoffLoading } = useGetReportsStageDropoff({ window });
  const { data: deadLeads, isLoading: deadLoading } = useGetReportsDeadLeads({ window });
  const { data: feePipeline, isLoading: feeLoading } = useGetReportsFeePipeline({ window });

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Reports</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Analytics and performance insights across all offices</p>
        </div>
        <Select value={window} onValueChange={(v) => setWindow(v as Window)}>
          <SelectTrigger className="w-44">
            <Filter className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.entries(WINDOW_LABELS) as [Window, string][]).map(([v, l]) => (
              <SelectItem key={v} value={v}>{l}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Tabs defaultValue="conversion">
        <TabsList className="mb-4">
          <TabsTrigger value="conversion"><TrendingUp className="w-3.5 h-3.5 mr-1.5" />Conversion</TabsTrigger>
          <TabsTrigger value="response-time"><Clock className="w-3.5 h-3.5 mr-1.5" />Response Time</TabsTrigger>
          <TabsTrigger value="stage-dropoff"><Filter className="w-3.5 h-3.5 mr-1.5" />Stage Funnel</TabsTrigger>
          <TabsTrigger value="dead-leads"><AlertCircle className="w-3.5 h-3.5 mr-1.5" />Dead Leads</TabsTrigger>
          <TabsTrigger value="fee-pipeline"><DollarSign className="w-3.5 h-3.5 mr-1.5" />Fee Pipeline</TabsTrigger>
        </TabsList>

        {/* ---- Conversion ---- */}
        <TabsContent value="conversion">
          <div className="flex justify-end mb-3">
            <Button size="sm" variant="outline" onClick={() => downloadCsv("conversion", window)}>
              <Download className="w-3.5 h-3.5 mr-1.5" />Export CSV
            </Button>
          </div>
          {convLoading ? <p className="text-muted-foreground text-sm">Loading…</p> : conversion ? (
            <div className="grid grid-cols-1 gap-4">
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Overall Capture Rate</CardTitle></CardHeader>
                <CardContent>
                  <div className="flex gap-8 flex-wrap">
                    <div>
                      <p className="text-3xl font-bold">{conversion.overall.total}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Total leads assigned</p>
                    </div>
                    <div>
                      <p className="text-3xl font-bold text-green-600">{conversion.overall.converted}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Captured (closed won + in pipeline)</p>
                    </div>
                    <div>
                      <p className="text-3xl font-bold">{pct(conversion.overall.conversionRate)}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Capture rate (not dead / total)</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {conversion.byLeadSource.length > 0 && (
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Capture Rate by Lead Source</CardTitle></CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart data={conversion.byLeadSource} layout="vertical" margin={{ left: 8, right: 24 }}>
                        <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `${v}%`} />
                        <YAxis type="category" dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={160} />
                        <Tooltip formatter={(v: number) => [`${v}%`, "Capture rate"]} contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                        <Bar dataKey="conversionRate" radius={[0, 4, 4, 0]} fill="#3b82f6" />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">By Lead Source</CardTitle></CardHeader>
                  <CardContent><ConversionTable rows={conversion.byLeadSource} label="Lead Source" /></CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">By Agent</CardTitle></CardHeader>
                  <CardContent><ConversionTable rows={conversion.byAgent} label="Agent" /></CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">By Office</CardTitle></CardHeader>
                  <CardContent><ConversionTable rows={conversion.byOffice} label="Office" /></CardContent>
                </Card>
              </div>
            </div>
          ) : null}
        </TabsContent>

        {/* ---- Response Time ---- */}
        <TabsContent value="response-time">
          <div className="flex justify-end mb-3">
            <Button size="sm" variant="outline" onClick={() => downloadCsv("response-time", window)}>
              <Download className="w-3.5 h-3.5 mr-1.5" />Export CSV
            </Button>
          </div>
          {rtLoading ? <p className="text-muted-foreground text-sm">Loading…</p> : responseTime ? (
            <div className="grid grid-cols-1 gap-4">
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Overall Avg. First Contact</CardTitle></CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">{responseTime.overallAvgDays !== null ? `${responseTime.overallAvgDays}d` : "—"}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Average days from assignment to first contact</p>
                </CardContent>
              </Card>
              {responseTime.byAgent.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold">Days to First Contact by Agent</CardTitle>
                    <p className="text-xs text-muted-foreground">Red line = 3-day internet lead deadline</p>
                  </CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={Math.max(180, responseTime.byAgent.length * 36)}>
                      <BarChart data={responseTime.byAgent} layout="vertical" margin={{ left: 8, right: 40 }}>
                        <XAxis type="number" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `${v}d`} />
                        <YAxis type="category" dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={150} />
                        <Tooltip formatter={(v: number) => [`${v} days`, "Avg response"]} contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                        <ReferenceLine x={3} stroke="#ef4444" strokeDasharray="4 2" label={{ value: "3d", fontSize: 10, fill: "#ef4444" }} />
                        <Bar dataKey="avgDays" radius={[0, 4, 4, 0]} fill="#3b82f6" />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">By Agent</CardTitle></CardHeader>
                  <CardContent><RtTable rows={responseTime.byAgent} label="Agent" /></CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">By Office</CardTitle></CardHeader>
                  <CardContent><RtTable rows={responseTime.byOffice} label="Office" /></CardContent>
                </Card>
              </div>
            </div>
          ) : null}
        </TabsContent>

        {/* ---- Stage Funnel ---- */}
        <TabsContent value="stage-dropoff">
          <div className="flex justify-end mb-3">
            <Button size="sm" variant="outline" onClick={() => downloadCsv("stage-dropoff", window)}>
              <Download className="w-3.5 h-3.5 mr-1.5" />Export CSV
            </Button>
          </div>
          {dropoffLoading ? <p className="text-muted-foreground text-sm">Loading…</p> : dropoff ? (
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Stage Funnel — Leads Entered vs. Advanced</CardTitle></CardHeader>
                <CardContent>
                  {dropoff.every(r => r.entered === 0) ? (
                    <p className="text-sm text-muted-foreground py-4">No leads in this period.</p>
                  ) : (
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart data={dropoff} layout="vertical" margin={{ left: 8, right: 40 }}>
                        <XAxis type="number" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                        <YAxis type="category" dataKey="stage" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={190} />
                        <Tooltip formatter={(v: number, n: string) => [v, n === "entered" ? "Entered" : "Advanced"]} contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                        <Bar dataKey="entered" name="entered" radius={[0, 4, 4, 0]} fill="#3b82f6" />
                        <Bar dataKey="advanced" name="advanced" radius={[0, 4, 4, 0]} fill="#22c55e" />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Drop-off by Stage</CardTitle></CardHeader>
                <CardContent>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="py-2 font-medium">Stage</th>
                        <th className="py-2 font-medium text-right">Entered</th>
                        <th className="py-2 font-medium text-right">Advanced</th>
                        <th className="py-2 font-medium text-right">Drop-off Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dropoff.map(row => (
                        <tr key={row.stage} className="border-b last:border-0 hover:bg-muted/30">
                          <td className="py-2 capitalize">{row.stage}</td>
                          <td className="py-2 text-right">{row.entered}</td>
                          <td className="py-2 text-right">{row.advanced}</td>
                          <td className="py-2 text-right">
                            <Badge variant={row.dropoffRate < 20 ? "default" : row.dropoffRate < 40 ? "secondary" : "destructive"}>
                              {pct(row.dropoffRate)}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </div>
          ) : null}
        </TabsContent>

        {/* ---- Dead Leads ---- */}
        <TabsContent value="dead-leads">
          <div className="flex justify-end mb-3">
            <Button size="sm" variant="outline" onClick={() => downloadCsv("dead-leads", window)}>
              <Download className="w-3.5 h-3.5 mr-1.5" />Export CSV
            </Button>
          </div>
          {deadLoading ? <p className="text-muted-foreground text-sm">Loading…</p> : deadLeads ? (
            deadLeads.length === 0 ? (
              <Card><CardContent className="py-10 text-center text-muted-foreground text-sm">No dead leads in this period.</CardContent></Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-base">Dead Leads by Reason</CardTitle></CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={220}>
                      <PieChart>
                        <Pie data={deadLeads} dataKey="count" nameKey="reason" cx="50%" cy="50%" outerRadius={80} innerRadius={44}>
                          {deadLeads.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                        </Pie>
                        <Tooltip formatter={(v: number) => [v, "Leads"]} contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-base">Breakdown</CardTitle></CardHeader>
                  <CardContent>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-left text-muted-foreground">
                          <th className="py-2 font-medium">Reason</th>
                          <th className="py-2 font-medium text-right">Count</th>
                          <th className="py-2 font-medium text-right">Share</th>
                        </tr>
                      </thead>
                      <tbody>
                        {deadLeads.map((row, i) => (
                          <tr key={row.reason} className="border-b last:border-0 hover:bg-muted/30">
                            <td className="py-2">
                              <span className="inline-flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }} />
                                {row.reason}
                              </span>
                            </td>
                            <td className="py-2 text-right">{row.count}</td>
                            <td className="py-2 text-right">{pct(row.percentage)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              </div>
            )
          ) : null}
        </TabsContent>

        {/* ---- Fee Pipeline ---- */}
        <TabsContent value="fee-pipeline">
          <div className="flex justify-end mb-3">
            <Button size="sm" variant="outline" onClick={() => downloadCsv("fee-pipeline", window)}>
              <Download className="w-3.5 h-3.5 mr-1.5" />Export CSV
            </Button>
          </div>
          {feeLoading ? <p className="text-muted-foreground text-sm">Loading…</p> : feePipeline ? (
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Total Pipeline Value</CardTitle></CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold text-green-700">{currency(feePipeline.totalPipelineValue)}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Estimated referral fees from active leads</p>
                </CardContent>
              </Card>
              {feePipeline.byOffice.length > 0 && (
                <>
                  <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Pipeline Value by Office</CardTitle></CardHeader>
                    <CardContent>
                      <ResponsiveContainer width="100%" height={Math.max(180, feePipeline.byOffice.length * 40)}>
                        <BarChart data={feePipeline.byOffice} layout="vertical" margin={{ left: 8, right: 64 }}>
                          <XAxis type="number" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => currency(v)} />
                          <YAxis type="category" dataKey="officeName" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={160} />
                          <Tooltip formatter={(v: number) => [currency(v), "Pipeline value"]} contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                          <Bar dataKey="pipelineValue" radius={[0, 4, 4, 0]} fill="#22c55e" />
                        </BarChart>
                      </ResponsiveContainer>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">By Office</CardTitle></CardHeader>
                    <CardContent>
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b text-left text-muted-foreground">
                            <th className="py-2 font-medium">Office</th>
                            <th className="py-2 font-medium text-right">Active Leads</th>
                            <th className="py-2 font-medium text-right">Pipeline Value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {feePipeline.byOffice.map(row => (
                            <tr key={row.officeName} className="border-b last:border-0 hover:bg-muted/30">
                              <td className="py-2">{row.officeName}</td>
                              <td className="py-2 text-right">{row.leadCount}</td>
                              <td className="py-2 text-right font-medium">{currency(row.pipelineValue)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </CardContent>
                  </Card>
                </>
              )}
            </div>
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}
