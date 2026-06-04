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
import { Download, TrendingUp, Clock, Filter, AlertCircle, DollarSign } from "lucide-react";
import { Badge } from "@/components/ui/badge";

type Window = "30d" | "90d" | "12m";
const WINDOW_LABELS: Record<Window, string> = { "30d": "Last 30 days", "90d": "Last 90 days", "12m": "Last 12 months" };

function pct(n: number) {
  return `${n.toFixed(1)}%`;
}

function currency(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}

function downloadCsv(type: string, window: Window) {
  const url = `/api/reports/export?type=${encodeURIComponent(type)}&window=${window}`;
  const a = document.createElement("a");
  a.href = url;
  a.download = `${type}-report.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function GroupTable({ rows, label }: { rows: { label: string; total: number; converted: number; conversionRate: number }[]; label: string }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground py-2">No data.</p>;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-left text-muted-foreground">
          <th className="py-2 font-medium">{label}</th>
          <th className="py-2 font-medium text-right">Total</th>
          <th className="py-2 font-medium text-right">Converted</th>
          <th className="py-2 font-medium text-right">Rate</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.label} className="border-b last:border-0 hover:bg-muted/30">
            <td className="py-2">{r.label}</td>
            <td className="py-2 text-right">{r.total}</td>
            <td className="py-2 text-right">{r.converted}</td>
            <td className="py-2 text-right">
              <Badge variant={r.conversionRate >= 30 ? "default" : r.conversionRate >= 15 ? "secondary" : "outline"}>
                {pct(r.conversionRate)}
              </Badge>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RtTable({ rows, label }: { rows: { label: string; avgDays: number | null; count: number }[]; label: string }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground py-2">No data.</p>;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-left text-muted-foreground">
          <th className="py-2 font-medium">{label}</th>
          <th className="py-2 font-medium text-right">Leads</th>
          <th className="py-2 font-medium text-right">Avg Days to Contact</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(r => (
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
        <div className="flex items-center gap-2">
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
          {convLoading ? (
            <p className="text-muted-foreground text-sm">Loading…</p>
          ) : conversion ? (
            <div className="grid grid-cols-1 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Overall Conversion</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex gap-8">
                    <div>
                      <p className="text-3xl font-bold">{conversion.overall.total}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Total leads assigned</p>
                    </div>
                    <div>
                      <p className="text-3xl font-bold text-green-600">{conversion.overall.converted}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Converted (closed won)</p>
                    </div>
                    <div>
                      <p className="text-3xl font-bold">{pct(conversion.overall.conversionRate)}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Conversion rate</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">By Lead Source</CardTitle></CardHeader>
                  <CardContent><GroupTable rows={conversion.byLeadSource} label="Lead Source" /></CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">By Agent</CardTitle></CardHeader>
                  <CardContent><GroupTable rows={conversion.byAgent} label="Agent" /></CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">By Office</CardTitle></CardHeader>
                  <CardContent><GroupTable rows={conversion.byOffice} label="Office" /></CardContent>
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
          {rtLoading ? (
            <p className="text-muted-foreground text-sm">Loading…</p>
          ) : responseTime ? (
            <div className="grid grid-cols-1 gap-4">
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Overall Avg. First Contact</CardTitle></CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">
                    {responseTime.overallAvgDays !== null ? `${responseTime.overallAvgDays}d` : "—"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">Average days from assignment to first contact</p>
                </CardContent>
              </Card>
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
          {dropoffLoading ? (
            <p className="text-muted-foreground text-sm">Loading…</p>
          ) : dropoff ? (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Stage Funnel</CardTitle></CardHeader>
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
                    {dropoff.map((row) => (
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
          ) : null}
        </TabsContent>

        {/* ---- Dead Leads ---- */}
        <TabsContent value="dead-leads">
          <div className="flex justify-end mb-3">
            <Button size="sm" variant="outline" onClick={() => downloadCsv("dead-leads", window)}>
              <Download className="w-3.5 h-3.5 mr-1.5" />Export CSV
            </Button>
          </div>
          {deadLoading ? (
            <p className="text-muted-foreground text-sm">Loading…</p>
          ) : deadLeads ? (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Dead Lead Breakdown</CardTitle></CardHeader>
              <CardContent>
                {deadLeads.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No dead leads in this period.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="py-2 font-medium">Reason</th>
                        <th className="py-2 font-medium text-right">Count</th>
                        <th className="py-2 font-medium text-right">Share</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deadLeads.map((row) => (
                        <tr key={row.reason} className="border-b last:border-0 hover:bg-muted/30">
                          <td className="py-2">{row.reason}</td>
                          <td className="py-2 text-right">{row.count}</td>
                          <td className="py-2 text-right">{pct(row.percentage)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>

        {/* ---- Fee Pipeline ---- */}
        <TabsContent value="fee-pipeline">
          <div className="flex justify-end mb-3">
            <Button size="sm" variant="outline" onClick={() => downloadCsv("fee-pipeline", window)}>
              <Download className="w-3.5 h-3.5 mr-1.5" />Export CSV
            </Button>
          </div>
          {feeLoading ? (
            <p className="text-muted-foreground text-sm">Loading…</p>
          ) : feePipeline ? (
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Total Pipeline Value</CardTitle></CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold text-green-700">{currency(feePipeline.totalPipelineValue)}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Estimated referral fees from active leads</p>
                </CardContent>
              </Card>
              {feePipeline.byOffice.length > 0 && (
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
                        {feePipeline.byOffice.map((row) => (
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
              )}
            </div>
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}
