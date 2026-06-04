import { useState } from "react";
import { Link } from "wouter";
import {
  Users, Share2, DollarSign, TrendingUp, AlertCircle,
  Mail, Phone, MessageCircle, Clock, Building2,
  Activity, Filter, X, Calendar
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend
} from "recharts";
import {
  useGetDashboardSummary,
  useGetFeeSummary,
  useGetReferralPipeline,
  useGetDashboardPipeline,
  useGetDashboardOfficeRollup,
  useGetDashboardActivityFeed,
  useListContacts,
  useListOffices,
} from "@workspace/api-client-react";

const PIPELINE_COLORS: Record<string, string> = {
  pending: "#f59e0b", active: "#3b82f6", closed: "#22c55e", lost: "#ef4444",
};
const STAGE_COLORS: Record<string, string> = {
  "initial contact": "#f59e0b",
  "needs assessment": "#3b82f6",
  "showing/meeting scheduled": "#8b5cf6",
  "under contract": "#06b6d4",
  "closed won": "#22c55e",
  "closed dead": "#ef4444",
};
const FEE_COLORS = ["#f59e0b", "#22c55e", "#ef4444", "#6b7280"];
const BRAND_COLORS: Record<string, string> = { CB: "#003087", C21: "#c8a951", SIR: "#1d1d1b" };

const STAGES = ["initial contact", "needs assessment", "showing/meeting scheduled", "under contract", "closed won", "closed dead"];
const LEAD_SOURCES = ["brand website", "corporate relocation/RMC", "affinity partner", "broker-to-broker referral", "internet/e-commerce"];
const BRANDS = ["CB", "C21", "SIR"];

function StatCard({ title, value, icon: Icon, sub, loading }: {
  title: string; value: string | number; icon: React.ElementType; sub?: string; loading?: boolean;
}) {
  return (
    <Card>
      <CardContent className="pt-5 pb-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{title}</p>
            {loading ? <Skeleton className="h-8 w-24 mt-1" /> : (
              <p className="text-2xl font-bold text-foreground mt-1">{value}</p>
            )}
            {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
          </div>
          <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-primary/10">
            <Icon className="w-4.5 h-4.5 text-primary" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

const CONTACT_ICONS: Record<string, React.ElementType> = { email: Mail, call: Phone, text: MessageCircle };

function staleVariant(days: number | null) {
  if (days === null) return "outline";
  if (days >= 7) return "destructive";
  if (days >= 5) return "secondary";
  return "outline";
}

function fmt(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}

function MultiCheckFilter({
  options, selected, onToggle, onClear, placeholder, icon: Icon,
}: {
  options: string[]; selected: Set<string>; onToggle: (v: string) => void;
  onClear: () => void; placeholder: string; icon?: React.ElementType;
}) {
  const count = selected.size;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 justify-start gap-1.5 text-sm font-normal min-w-[11rem]">
          {Icon && <Icon className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />}
          <span className="truncate flex-1 text-left">
            {count === 0 ? <span className="text-muted-foreground">{placeholder}</span> : count === 1 ? [...selected][0] : `${count} selected`}
          </span>
          {count > 0 && (
            <span
              className="shrink-0 text-muted-foreground hover:text-foreground"
              onClick={e => { e.stopPropagation(); onClear(); }}
            >
              <X className="w-3 h-3" />
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="p-1 w-60" align="start">
        {options.map(opt => (
          <button
            key={opt}
            className="flex items-center gap-2.5 w-full px-2 py-1.5 rounded text-sm hover:bg-muted/60 text-left capitalize"
            onClick={() => onToggle(opt)}
          >
            <Checkbox checked={selected.has(opt)} className="shrink-0 pointer-events-none" />
            <span>{opt}</span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

function PipelineView() {
  const [selectedStages, setSelectedStages] = useState<Set<string>>(new Set());
  const [selectedLeadSources, setSelectedLeadSources] = useState<Set<string>>(new Set());
  const [agentFilter, setAgentFilter] = useState<string>("__all__");
  const [officeFilter, setOfficeFilter] = useState<string>("__all__");
  const [brandFilter, setBrandFilter] = useState<string>("__all__");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");

  const { data: agents } = useListContacts({ type: "agent" });
  const { data: offices } = useListOffices();

  const hasFilters = selectedStages.size > 0 || selectedLeadSources.size > 0 ||
    agentFilter !== "__all__" || officeFilter !== "__all__" || brandFilter !== "__all__" ||
    !!dateFrom || !!dateTo;

  const { data: rawData, isLoading } = useGetDashboardPipeline({
    agentId: agentFilter === "__all__" ? undefined : parseInt(agentFilter),
    officeId: officeFilter === "__all__" ? undefined : parseInt(officeFilter),
    brand: brandFilter === "__all__" ? undefined : brandFilter,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  });

  const data = rawData?.filter(r => {
    if (selectedStages.size > 0 && !selectedStages.has(r.stage)) return false;
    if (selectedLeadSources.size > 0 && (!r.leadSource || !selectedLeadSources.has(r.leadSource))) return false;
    return true;
  });

  const staleCount = data?.filter(r => r.isStale).length ?? 0;
  const overdueCount = data?.filter(r => r.isOverdueAssignment).length ?? 0;
  const nearDeadlineCount = data?.filter(r => r.isNearDeadlineAssignment && !r.isOverdueAssignment).length ?? 0;

  function toggleStage(s: string) {
    setSelectedStages(prev => { const n = new Set(prev); n.has(s) ? n.delete(s) : n.add(s); return n; });
  }
  function toggleLeadSource(s: string) {
    setSelectedLeadSources(prev => { const n = new Set(prev); n.has(s) ? n.delete(s) : n.add(s); return n; });
  }
  function clearFilters() {
    setSelectedStages(new Set());
    setSelectedLeadSources(new Set());
    setAgentFilter("__all__");
    setOfficeFilter("__all__");
    setBrandFilter("__all__");
    setDateFrom("");
    setDateTo("");
  }

  return (
    <div className="space-y-4">
      {/* Alert banners */}
      {!isLoading && (staleCount > 0 || overdueCount > 0 || nearDeadlineCount > 0) && (
        <div className="flex gap-3 flex-wrap">
          {staleCount > 0 && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span><strong>{staleCount}</strong> stale lead{staleCount !== 1 ? "s" : ""} (no activity 7+ days)</span>
            </div>
          )}
          {nearDeadlineCount > 0 && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-orange-50 border border-orange-200 text-orange-800 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span><strong>{nearDeadlineCount}</strong> internet lead{nearDeadlineCount !== 1 ? "s" : ""} approaching 3-day contact deadline</span>
            </div>
          )}
          {overdueCount > 0 && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span><strong>{overdueCount}</strong> overdue internet lead{overdueCount !== 1 ? "s" : ""} (3+ days no contact)</span>
            </div>
          )}
        </div>
      )}

      {/* Filters */}
      <div className="flex gap-2 flex-wrap items-center">
        <MultiCheckFilter
          options={STAGES} selected={selectedStages} onToggle={toggleStage}
          onClear={() => setSelectedStages(new Set())} placeholder="All stages"
          icon={Filter}
        />
        <MultiCheckFilter
          options={LEAD_SOURCES} selected={selectedLeadSources} onToggle={toggleLeadSource}
          onClear={() => setSelectedLeadSources(new Set())} placeholder="All lead sources"
          icon={Filter}
        />
        <Select value={brandFilter} onValueChange={setBrandFilter}>
          <SelectTrigger className="w-36">
            <SelectValue placeholder="All brands" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All brands</SelectItem>
            {BRANDS.map(b => (
              <SelectItem key={b} value={b}>
                <span style={{ color: BRAND_COLORS[b] }} className="font-semibold">{b}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={officeFilter} onValueChange={setOfficeFilter}>
          <SelectTrigger className="w-44">
            <Building2 className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" />
            <SelectValue placeholder="All offices" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All offices</SelectItem>
            {(offices ?? []).map(o => (
              <SelectItem key={String(o.id)} value={String(o.id)}>{o.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={agentFilter} onValueChange={setAgentFilter}>
          <SelectTrigger className="w-44">
            <Users className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" />
            <SelectValue placeholder="All agents" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All agents</SelectItem>
            {(agents ?? []).map(a => (
              <SelectItem key={String(a.id)} value={String(a.id)}>{a.firstName} {a.lastName}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-1 text-sm text-muted-foreground">
          <Calendar className="w-3.5 h-3.5" />
          <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="h-8 w-36 text-sm" />
          <span>–</span>
          <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="h-8 w-36 text-sm" />
        </div>
        {hasFilters && (
          <Button size="sm" variant="ghost" onClick={clearFilters}>
            <X className="w-3.5 h-3.5 mr-1" />Clear
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-2">{[1,2,3,4,5].map(i => <Skeleton key={i} className="h-12 w-full" />)}</div>
      ) : !data?.length ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground text-sm">
            No active referrals found.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Referral</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Stage</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Agent / Office</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Received</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Assigned</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Last Activity</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Stage Age</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Flags</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.map(r => (
                    <tr key={r.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <Link href={`/referrals/${r.id}`}>
                          <span className="font-medium text-primary hover:underline cursor-pointer">{r.title}</span>
                        </Link>
                        {r.leadSource && <p className="text-xs text-muted-foreground mt-0.5">{r.leadSource}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          style={{ backgroundColor: STAGE_COLORS[r.stage] + "22", color: STAGE_COLORS[r.stage], borderColor: STAGE_COLORS[r.stage] + "44" }}
                          variant="outline" className="capitalize text-xs font-medium"
                        >{r.stage}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        {r.agentName ? (
                          <div>
                            <p className="font-medium">{r.agentName}</p>
                            {r.officeName && (
                              <p className="text-xs text-muted-foreground">{r.officeName}
                                {r.brand && <span className="ml-1 font-semibold" style={{ color: BRAND_COLORS[r.brand] ?? "inherit" }}>{r.brand}</span>}
                              </p>
                            )}
                          </div>
                        ) : <span className="text-muted-foreground">Unassigned</span>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {r.receivedAt ? (
                          <span className="text-muted-foreground text-xs">{new Date(r.receivedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                        ) : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {r.daysSinceAssignment !== null ? (
                          <span className="text-muted-foreground">{Math.floor(r.daysSinceAssignment)}d ago</span>
                        ) : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Badge variant={staleVariant(r.daysSinceLastActivity)}>
                          {r.daysSinceLastActivity !== null ? `${Math.floor(r.daysSinceLastActivity)}d` : "—"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {r.daysSinceLastStageChange !== null ? (
                          <span className="text-muted-foreground">{Math.floor(r.daysSinceLastStageChange)}d</span>
                        ) : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex gap-1 flex-wrap">
                          {r.isStale && <Badge variant="secondary" className="bg-amber-100 text-amber-800 border-amber-300 text-xs">Stale</Badge>}
                          {r.isNearDeadlineAssignment && !r.isOverdueAssignment && (
                            <Badge variant="outline" className="border-orange-300 text-orange-700 text-xs">Near Deadline</Badge>
                          )}
                          {r.isOverdueAssignment && <Badge variant="destructive" className="text-xs">Overdue</Badge>}
                          {r.isPastProjectedClose && <Badge variant="outline" className="border-red-300 text-red-700 text-xs">Past Close</Badge>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function OfficeRollup() {
  const { data, isLoading } = useGetDashboardOfficeRollup();
  if (isLoading) return <div className="space-y-2">{[1,2,3].map(i => <Skeleton key={i} className="h-20 w-full" />)}</div>;
  if (!data?.length) return <Card><CardContent className="py-10 text-center text-muted-foreground text-sm">No office data.</CardContent></Card>;
  return (
    <div className="space-y-3">
      {data.map(office => (
        <Card key={office.officeId}>
          <CardContent className="p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-primary/10 shrink-0">
                  <Building2 className="w-4.5 h-4.5 text-primary" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-semibold text-sm truncate">{office.officeName}</p>
                    <span className="text-xs font-bold px-1.5 py-0.5 rounded"
                      style={{ backgroundColor: (BRAND_COLORS[office.brand] ?? "#6b7280") + "22", color: BRAND_COLORS[office.brand] ?? "#6b7280" }}>
                      {office.brand}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{office.state} · {office.activeAgentCount} active agent{office.activeAgentCount !== 1 ? "s" : ""}</p>
                </div>
              </div>
              <div className="flex gap-6 shrink-0 text-right">
                <div><p className="text-xl font-bold">{office.totalLeads}</p><p className="text-xs text-muted-foreground">Total leads</p></div>
                <div><p className="text-xl font-bold">{office.avgDaysToClose !== null ? `${office.avgDaysToClose}d` : "—"}</p><p className="text-xs text-muted-foreground">Avg days to close</p></div>
              </div>
            </div>
            {office.byStage && Object.keys(office.byStage).length > 0 && (
              <div className="flex gap-2 mt-3 flex-wrap">
                {Object.entries(office.byStage as Record<string, number>).map(([stage, cnt]) => (
                  <span key={stage} className="text-xs px-2 py-0.5 rounded-full capitalize font-medium"
                    style={{ backgroundColor: (STAGE_COLORS[stage] ?? "#6b7280") + "22", color: STAGE_COLORS[stage] ?? "#6b7280" }}>
                    {stage}: {cnt}
                  </span>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function ActivityFeed() {
  const { data, isLoading } = useGetDashboardActivityFeed();
  const typeIcon = (t: string) => CONTACT_ICONS[t] ?? MessageCircle;
  if (isLoading) return <div className="space-y-2">{[1,2,3,4,5].map(i => <Skeleton key={i} className="h-16 w-full" />)}</div>;
  if (!data?.length) return <Card><CardContent className="py-10 text-center text-muted-foreground text-sm">No activity yet.</CardContent></Card>;
  return (
    <Card>
      <CardContent className="p-0">
        <ul className="divide-y divide-border">
          {data.map(entry => {
            const Icon = typeIcon(entry.contactType);
            return (
              <li key={entry.id} className="flex items-start gap-3 px-4 py-3 hover:bg-muted/20">
                <div className="flex items-center justify-center w-8 h-8 rounded-full bg-muted shrink-0 mt-0.5">
                  <Icon className="w-3.5 h-3.5 text-muted-foreground" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link href={`/referrals/${entry.referralId}`}>
                      <span className="font-medium text-sm text-primary hover:underline cursor-pointer truncate">{entry.referralTitle}</span>
                    </Link>
                    {entry.stageAtTime && (
                      <span className="text-xs px-1.5 py-0.5 rounded capitalize"
                        style={{ backgroundColor: (STAGE_COLORS[entry.stageAtTime] ?? "#6b7280") + "22", color: STAGE_COLORS[entry.stageAtTime] ?? "#6b7280" }}>
                        {entry.stageAtTime}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-foreground leading-snug mt-0.5">{entry.note}</p>
                  <div className="flex gap-3 mt-1 text-xs text-muted-foreground">
                    {entry.agentName && <span>{entry.agentName}</span>}
                    <span>{new Date(entry.loggedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })} · <span className="capitalize">{entry.outcome}</span></span>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const { data: summary, isLoading: summaryLoading } = useGetDashboardSummary();
  const { data: feeSummary, isLoading: feeLoading } = useGetFeeSummary();
  const { data: pipeline, isLoading: pipelineLoading } = useGetReferralPipeline();

  const feePieData = feeSummary
    ? [
        { name: "Pending", value: feeSummary.pending },
        { name: "Paid", value: feeSummary.paid },
        { name: "Overdue", value: feeSummary.overdue },
        { name: "Waived", value: feeSummary.waived },
      ].filter(d => d.value > 0)
    : [];

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Central office referral command center</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Referrals" value={summary?.totalReferrals ?? 0} icon={Share2} sub={`${summary?.activeReferrals ?? 0} active`} loading={summaryLoading} />
        <StatCard title="Contacts" value={summary?.totalContacts ?? 0} icon={Users} loading={summaryLoading} />
        <StatCard title="Fees Owed" value={summary ? fmt(summary.totalFeesOwed) : "$0"} icon={AlertCircle} sub={summary?.overdueFeesCount ? `${summary.overdueFeesCount} overdue` : undefined} loading={summaryLoading} />
        <StatCard title="Deal Pipeline" value={summary ? fmt(summary.totalDealValue) : "$0"} icon={TrendingUp} sub="Total deal value" loading={summaryLoading} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Referral Pipeline</CardTitle></CardHeader>
          <CardContent>
            {pipelineLoading ? <Skeleton className="h-48 w-full" /> : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={pipeline ?? []} barSize={28}>
                  <XAxis dataKey="status" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12 }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip formatter={(v: number, n: string) => [v, n === "count" ? "Referrals" : "Value"]} contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                    {(pipeline ?? []).map(entry => <Cell key={entry.status} fill={PIPELINE_COLORS[entry.status] ?? "#6b7280"} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Fee Breakdown</CardTitle></CardHeader>
          <CardContent>
            {feeLoading ? <Skeleton className="h-48 w-full" /> : feePieData.length === 0 ? (
              <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">No fees recorded</div>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie data={feePieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70} innerRadius={40}>
                    {feePieData.map((_, i) => <Cell key={i} fill={FEE_COLORS[i % FEE_COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v: number) => fmt(v)} contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="pipeline">
        <TabsList>
          <TabsTrigger value="pipeline"><Share2 className="w-3.5 h-3.5 mr-1.5" />Pipeline View</TabsTrigger>
          <TabsTrigger value="offices"><Building2 className="w-3.5 h-3.5 mr-1.5" />Office Rollup</TabsTrigger>
          <TabsTrigger value="activity-feed"><Activity className="w-3.5 h-3.5 mr-1.5" />Activity Feed</TabsTrigger>
        </TabsList>
        <TabsContent value="pipeline" className="mt-4"><PipelineView /></TabsContent>
        <TabsContent value="offices" className="mt-4"><OfficeRollup /></TabsContent>
        <TabsContent value="activity-feed" className="mt-4"><ActivityFeed /></TabsContent>
      </Tabs>
    </div>
  );
}
