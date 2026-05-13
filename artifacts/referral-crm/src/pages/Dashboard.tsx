import { Link } from "wouter";
import {
  Users, Share2, DollarSign, TrendingUp, AlertCircle,
  ArrowUpRight, Mail, Phone, MessageCircle, Clock
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend
} from "recharts";
import {
  useGetDashboardSummary,
  useGetRecentActivity,
  useGetFeeSummary,
  useGetReferralPipeline,
} from "@workspace/api-client-react";

const PIPELINE_COLORS: Record<string, string> = {
  pending: "#f59e0b",
  active: "#3b82f6",
  closed: "#22c55e",
  lost: "#ef4444",
};

const FEE_COLORS = ["#f59e0b", "#22c55e", "#ef4444", "#6b7280"];

function StatCard({ title, value, icon: Icon, sub, loading }: {
  title: string; value: string | number; icon: React.ElementType; sub?: string; loading?: boolean;
}) {
  return (
    <Card>
      <CardContent className="pt-5 pb-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{title}</p>
            {loading ? (
              <Skeleton className="h-8 w-24 mt-1" />
            ) : (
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

const commIcons: Record<string, React.ElementType> = {
  email: Mail,
  call: Phone,
  text: MessageCircle,
};

function activityIcon(type: string) {
  if (type === "communication_logged") return MessageCircle;
  if (type === "referral_created" || type === "referral_updated") return Share2;
  if (type === "fee_created" || type === "fee_paid") return DollarSign;
  if (type === "contact_created") return Users;
  return Clock;
}

export default function Dashboard() {
  const { data: summary, isLoading: summaryLoading } = useGetDashboardSummary();
  const { data: activity, isLoading: activityLoading } = useGetRecentActivity();
  const { data: feeSummary, isLoading: feeLoading } = useGetFeeSummary();
  const { data: pipeline, isLoading: pipelineLoading } = useGetReferralPipeline();

  const fmt = (n: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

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
        <p className="text-sm text-muted-foreground mt-0.5">Your referral pipeline at a glance</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Referrals"
          value={summary?.totalReferrals ?? 0}
          icon={Share2}
          sub={`${summary?.activeReferrals ?? 0} active`}
          loading={summaryLoading}
        />
        <StatCard
          title="Contacts"
          value={summary?.totalContacts ?? 0}
          icon={Users}
          loading={summaryLoading}
        />
        <StatCard
          title="Fees Owed"
          value={summary ? fmt(summary.totalFeesOwed) : "$0"}
          icon={AlertCircle}
          sub={summary?.overdueFeesCount ? `${summary.overdueFeesCount} overdue` : undefined}
          loading={summaryLoading}
        />
        <StatCard
          title="Deal Pipeline"
          value={summary ? fmt(summary.totalDealValue) : "$0"}
          icon={TrendingUp}
          sub="Total deal value"
          loading={summaryLoading}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pipeline chart */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Referral Pipeline</CardTitle>
          </CardHeader>
          <CardContent>
            {pipelineLoading ? (
              <Skeleton className="h-48 w-full" />
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={pipeline ?? []} barSize={28}>
                  <XAxis dataKey="status" tick={{ fontSize: 12, textTransform: "capitalize" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12 }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    formatter={(value: number, name: string) => [value, name === "count" ? "Referrals" : "Value"]}
                    contentStyle={{ fontSize: 12, borderRadius: 6 }}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                    {(pipeline ?? []).map((entry) => (
                      <Cell key={entry.status} fill={PIPELINE_COLORS[entry.status] ?? "#6b7280"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Fee breakdown */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Fee Breakdown</CardTitle>
          </CardHeader>
          <CardContent>
            {feeLoading ? (
              <Skeleton className="h-48 w-full" />
            ) : feePieData.length === 0 ? (
              <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">No fees recorded</div>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie data={feePieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70} innerRadius={40}>
                    {feePieData.map((_, i) => (
                      <Cell key={i} fill={FEE_COLORS[i % FEE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => fmt(v)} contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity */}
      <Card>
        <CardHeader className="pb-2 flex flex-row items-center justify-between">
          <CardTitle className="text-sm font-semibold">Recent Activity</CardTitle>
          <Link href="/referrals">
            <span className="text-xs text-primary flex items-center gap-1 hover:underline cursor-pointer">
              View all <ArrowUpRight className="w-3 h-3" />
            </span>
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          {activityLoading ? (
            <div className="px-5 py-3 space-y-3">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-10 w-full" />)}
            </div>
          ) : !activity?.length ? (
            <p className="px-5 py-6 text-sm text-muted-foreground">No recent activity</p>
          ) : (
            <ul className="divide-y divide-border">
              {activity.map((item) => {
                const Icon = activityIcon(item.type);
                return (
                  <li key={item.id} className="flex items-start gap-3 px-5 py-3" data-testid={`activity-item-${item.id}`}>
                    <div className="flex items-center justify-center w-7 h-7 rounded-full bg-muted shrink-0 mt-0.5">
                      <Icon className="w-3.5 h-3.5 text-muted-foreground" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-foreground leading-snug">{item.description}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {new Date(item.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
