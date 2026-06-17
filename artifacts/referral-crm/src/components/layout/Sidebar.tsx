import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard, Users, Share2, MessageSquare, DollarSign,
  Settings, TrendingUp, Bell, ListChecks, BarChart2,
  AlertCircle, CheckCircle, AlertTriangle, LogOut, ChevronRight, FormInput, Inbox, MailCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useGetNotificationUnreadCount, getGetNotificationUnreadCountQueryKey,
  useGetAlerts, getGetAlertsQueryKey,
  useDeleteSession,
} from "@workspace/api-client-react";
import { useSession } from "@/context/SessionContext";
import { Link as WouterLink } from "wouter";

const adminNavItems = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/intake", label: "Intake Queue", icon: Inbox },
  { href: "/leads", label: "Lead Pipeline", icon: TrendingUp },
  { href: "/referrals", label: "Referrals", icon: Share2 },
  { href: "/communications", label: "Communications", icon: MessageSquare },
  { href: "/reminders", label: "Reminders", icon: Bell },
  { href: "/follow-up-plans", label: "Follow-up Plans", icon: ListChecks },
  { href: "/form-builder", label: "Form Builder", icon: FormInput },
  { href: "/update-processing", label: "Update Processing", icon: MailCheck },
  { href: "/reports", label: "Reports", icon: BarChart2 },
  { href: "/finances", label: "Finances", icon: DollarSign },
  { href: "/settings", label: "Settings", icon: Settings },
];

const agentNavItems = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/referrals", label: "Referrals", icon: Share2 },
  { href: "/reminders", label: "Reminders", icon: Bell },
  { href: "/communications", label: "Communications", icon: MessageSquare },
];

const SEVERITY_ICON: Record<string, React.ElementType> = {
  info: CheckCircle,
  warning: AlertTriangle,
  critical: AlertCircle,
};
const SEVERITY_COLOR: Record<string, string> = {
  info: "text-blue-600",
  warning: "text-amber-600",
  critical: "text-red-600",
};
const SEVERITY_BG: Record<string, string> = {
  info: "bg-blue-50 border-blue-200",
  warning: "bg-amber-50 border-amber-200",
  critical: "bg-red-50 border-red-200",
};

interface Alert {
  id: string;
  type: string;
  severity: string;
  message: string;
  referralId?: number | null;
  referralTitle?: string | null;
}

function AlertItem({ alert, onNavigate }: { alert: Alert; onNavigate: () => void }) {
  const Icon = SEVERITY_ICON[alert.severity] ?? AlertCircle;
  const colorClass = SEVERITY_COLOR[alert.severity] ?? "text-muted-foreground";
  const bgClass = SEVERITY_BG[alert.severity] ?? "bg-muted border-border";
  return (
    <div className={`rounded-lg border px-3 py-2.5 text-sm ${bgClass}`}>
      <div className="flex items-start gap-2">
        <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${colorClass}`} />
        <div className="flex-1 min-w-0">
          {alert.referralTitle && (
            <p className="font-medium text-foreground truncate">{alert.referralTitle}</p>
          )}
          <p className={`text-xs ${alert.referralTitle ? "text-muted-foreground mt-0.5" : colorClass}`}>
            {alert.message}
          </p>
          {alert.referralId && (
            <WouterLink href={`/referrals/${alert.referralId}`}>
              <button
                className="text-xs text-primary hover:underline mt-1 flex items-center gap-0.5"
                onClick={onNavigate}
              >
                View referral <ChevronRight className="w-3 h-3" />
              </button>
            </WouterLink>
          )}
        </div>
      </div>
    </div>
  );
}

export function Sidebar() {
  const [location, setLocation] = useLocation();
  const { session } = useSession();
  const [bellOpen, setBellOpen] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => {
    try {
      const stored = sessionStorage.getItem("dismissedAlertIds");
      return stored ? new Set<string>(JSON.parse(stored) as string[]) : new Set<string>();
    } catch { return new Set<string>(); }
  });

  const { data: notifCount } = useGetNotificationUnreadCount(
    undefined,
    { query: { queryKey: getGetNotificationUnreadCountQueryKey(), refetchInterval: 30_000 } },
  );
  const { data: alerts, isLoading: alertsLoading } = useGetAlerts({
    query: { queryKey: getGetAlertsQueryKey(), refetchInterval: 120_000, retry: false },
  });

  const isAdmin = !session || session.role === "admin";

  const { data: queueItems = [] } = useQuery<{ id: number }[]>({
    queryKey: ["inbound-queue"],
    queryFn: async () => {
      const r = await fetch("/api/webhooks/unmatched");
      if (!r.ok) return [];
      return r.json();
    },
    enabled: isAdmin,
    refetchInterval: 60_000,
  });
  const queueCount = queueItems.length;

  const deleteSession = useDeleteSession();

  const navItems = isAdmin ? adminNavItems : agentNavItems;
  const pendingCount = notifCount?.count ?? 0;

  const agentAlerts = (alerts?.agentAlerts ?? []).filter(a => !dismissedIds.has(a.id));
  const adminAlerts = (alerts?.adminAlerts ?? []).filter(a => !dismissedIds.has(a.id));
  const totalAlertCount = agentAlerts.length + adminAlerts.length;
  const totalBadge = pendingCount + totalAlertCount;

  function dismiss(id: string) {
    setDismissedIds(prev => {
      const next = new Set([...prev, id]);
      try { sessionStorage.setItem("dismissedAlertIds", JSON.stringify([...next])); } catch { /* ignore */ }
      return next;
    });
  }

  function logout() {
    deleteSession.mutate(undefined, {
      onSuccess: () => {
        window.location.href = import.meta.env.BASE_URL + "login";
      },
    });
  }

  return (
    <>
      <aside className="flex flex-col w-60 min-h-screen bg-sidebar border-r border-sidebar-border shrink-0">
        <div className="flex items-center gap-2.5 px-5 py-5 border-b border-sidebar-border">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary">
            <TrendingUp className="w-4 h-4 text-primary-foreground" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-sidebar-foreground tracking-tight">Tomlinson Leads</p>
            <p className="text-xs text-sidebar-foreground/50">Referral CRM</p>
          </div>
          <button
            className="relative flex items-center justify-center w-8 h-8 rounded-md hover:bg-sidebar-accent transition-colors"
            onClick={() => setBellOpen(true)}
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4 text-sidebar-foreground/60" />
            {totalBadge > 0 && (
              <span className="absolute -top-0.5 -right-0.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-bold leading-none">
                {totalBadge > 99 ? "99+" : totalBadge}
              </span>
            )}
          </button>
        </div>

        {session && (
          <div className="px-4 py-2 border-b border-sidebar-border bg-sidebar-accent/30">
            <p className="text-xs text-sidebar-foreground/60">
              {session.role === "admin" ? "Signed in as Admin" : "Signed in as Agent"}
            </p>
          </div>
        )}

        <nav className="flex-1 px-3 py-4 space-y-0.5">
          {navItems.map(({ href, label, icon: Icon }) => {
            const isActive = href === "/" ? location === "/" : location.startsWith(href);
            const showBadge = (href === "/referrals" && pendingCount > 0) || (href === "/update-processing" && queueCount > 0);
            return (
              <Link key={href} href={href}>
                <div
                  data-testid={`nav-${label.toLowerCase()}`}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors cursor-pointer",
                    isActive
                      ? "bg-sidebar-primary text-sidebar-primary-foreground"
                      : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  )}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="flex-1">{label}</span>
                  {showBadge && (
                    <button
                      type="button"
                      className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-none hover:bg-red-600 transition-colors"
                      onClick={e => { e.preventDefault(); e.stopPropagation(); setLocation("/notifications"); }}
                    >
                      {pendingCount > 99 ? "99+" : pendingCount}
                    </button>
                  )}
                </div>
              </Link>
            );
          })}
        </nav>

        <div className="px-3 py-3 border-t border-sidebar-border">
          <button
            className="flex items-center gap-2 w-full px-3 py-2 rounded-md text-xs text-sidebar-foreground/50 hover:bg-sidebar-accent hover:text-sidebar-foreground/80 transition-colors"
            onClick={logout}
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Alert Bell Sheet */}
      <Sheet open={bellOpen} onOpenChange={setBellOpen}>
        <SheetContent side="right" className="w-full sm:max-w-sm flex flex-col">
          <SheetHeader className="pb-3 border-b">
            <SheetTitle className="flex items-center gap-2">
              <Bell className="w-4 h-4" />
              Notifications
              {totalBadge > 0 && (
                <Badge variant="destructive" className="ml-1 text-xs">{totalBadge}</Badge>
              )}
            </SheetTitle>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto py-4 space-y-5">
            {alertsLoading ? (
              <div className="space-y-2">
                {[1,2,3].map(i => <Skeleton key={i} className="h-16 w-full" />)}
              </div>
            ) : (
              <>
                {/* Agent alerts */}
                {agentAlerts.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Your Alerts</p>
                    {agentAlerts.map(alert => (
                      <div key={alert.id} className="relative">
                        <AlertItem alert={alert} onNavigate={() => setBellOpen(false)} />
                        <button
                          className="absolute top-2 right-2 text-muted-foreground hover:text-foreground text-xs"
                          onClick={() => dismiss(alert.id)}
                          aria-label="Dismiss"
                        >✕</button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Pending assignment count */}
                {pendingCount > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Assignments</p>
                    <div className="rounded-lg border px-3 py-2.5 text-sm bg-blue-50 border-blue-200">
                      <div className="flex items-center gap-2">
                        <Share2 className="w-4 h-4 text-blue-600 shrink-0" />
                        <p className="text-blue-800">
                          <strong>{pendingCount}</strong> pending assignment{pendingCount !== 1 ? "s" : ""} awaiting review
                        </p>
                      </div>
                      <Link href="/notifications">
                        <button
                          className="text-xs text-primary hover:underline mt-1 flex items-center gap-0.5"
                          onClick={() => setBellOpen(false)}
                        >
                          View all <ChevronRight className="w-3 h-3" />
                        </button>
                      </Link>
                    </div>
                  </div>
                )}

                {/* Admin alerts */}
                {isAdmin && adminAlerts.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Admin Alerts</p>
                    {adminAlerts.map(alert => (
                      <div key={alert.id} className="relative">
                        <AlertItem alert={alert} onNavigate={() => setBellOpen(false)} />
                        <button
                          className="absolute top-2 right-2 text-muted-foreground hover:text-foreground text-xs"
                          onClick={() => dismiss(alert.id)}
                          aria-label="Dismiss"
                        >✕</button>
                      </div>
                    ))}
                  </div>
                )}

                {agentAlerts.length === 0 && adminAlerts.length === 0 && pendingCount === 0 && (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <CheckCircle className="w-8 h-8 text-green-500 mb-3" />
                    <p className="text-sm font-medium text-foreground">All caught up!</p>
                    <p className="text-xs text-muted-foreground mt-1">No alerts right now.</p>
                  </div>
                )}
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
