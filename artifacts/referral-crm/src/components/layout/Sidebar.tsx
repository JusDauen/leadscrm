import { useState, useMemo } from "react";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard, Users, Share2, MessageSquare, DollarSign,
  Settings, TrendingUp, Bell, ListChecks, BarChart2,
  AlertCircle, CheckCircle, AlertTriangle, LogOut, ChevronRight,
  FormInput, Inbox, MailCheck, ChevronDown, ScanText,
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

// ── Types ────────────────────────────────────────────────────────────────────

interface NavItem {
  href: string;
  label: string;
  icon: React.ElementType;
  badgeCount?: number;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

// ── Alert helpers ─────────────────────────────────────────────────────────────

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

// ── Nav item component ────────────────────────────────────────────────────────

function NavLink({ item, isActive }: { item: NavItem; isActive: boolean }) {
  return (
    <Link href={item.href}>
      <div
        data-testid={`nav-${item.label.toLowerCase()}`}
        className={cn(
          "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors cursor-pointer",
          isActive
            ? "bg-sidebar-primary text-sidebar-primary-foreground"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )}
      >
        <item.icon className="w-4 h-4 shrink-0" />
        <span className="flex-1">{item.label}</span>
        {(item.badgeCount ?? 0) > 0 && (
          <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-none">
            {(item.badgeCount ?? 0) > 99 ? "99+" : item.badgeCount}
          </span>
        )}
      </div>
    </Link>
  );
}

// ── Collapsible group ─────────────────────────────────────────────────────────

function NavGroupSection({
  group,
  location,
  defaultOpen,
}: {
  group: NavGroup;
  location: string;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const groupBadgeTotal = group.items.reduce((sum, i) => sum + (i.badgeCount ?? 0), 0);
  const hasActive = group.items.some(i =>
    i.href === "/" ? location === "/" : location.startsWith(i.href)
  );

  return (
    <div className="mt-1">
      <button
        onClick={() => setOpen(v => !v)}
        className={cn(
          "flex items-center justify-between w-full px-3 py-1.5 rounded-md text-xs font-semibold uppercase tracking-wider transition-colors",
          hasActive && !open
            ? "text-sidebar-foreground/90 bg-sidebar-accent/60"
            : "text-sidebar-foreground/40 hover:text-sidebar-foreground/70 hover:bg-sidebar-accent/40"
        )}
      >
        <span>{group.label}</span>
        <span className="flex items-center gap-1.5">
          {!open && groupBadgeTotal > 0 && (
            <span className="inline-flex items-center justify-center min-w-[16px] h-[16px] px-1 rounded-full bg-red-500 text-white text-[9px] font-bold leading-none">
              {groupBadgeTotal > 99 ? "99+" : groupBadgeTotal}
            </span>
          )}
          {open
            ? <ChevronDown className="w-3.5 h-3.5" />
            : <ChevronRight className="w-3.5 h-3.5" />
          }
        </span>
      </button>

      {open && (
        <div className="mt-0.5 space-y-0.5">
          {group.items.map(item => {
            const isActive = item.href === "/" ? location === "/" : location.startsWith(item.href);
            return <NavLink key={item.href} item={item} isActive={isActive} />;
          })}
        </div>
      )}
    </div>
  );
}

// ── Main Sidebar ──────────────────────────────────────────────────────────────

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

  const { data: inboundItems = [] } = useQuery<{ id: number }[]>({
    queryKey: ["inbound-queue"],
    queryFn: async () => {
      const r = await fetch("/api/webhooks/unmatched");
      if (!r.ok) return [];
      return r.json();
    },
    enabled: isAdmin,
    refetchInterval: 60_000,
  });

  const { data: agentUpdateItems = [] } = useQuery<{ id: number }[]>({
    queryKey: ["agent-update-queue"],
    queryFn: async () => {
      const r = await fetch("/api/update-processing/agent-updates");
      if (!r.ok) return [];
      return r.json();
    },
    enabled: isAdmin,
    refetchInterval: 60_000,
  });

  const deleteSession = useDeleteSession();

  const pendingCount = notifCount?.count ?? 0;
  const updateProcessingCount = inboundItems.length + agentUpdateItems.length;

  const agentAlerts = (alerts?.agentAlerts ?? []).filter(a => !dismissedIds.has(a.id));
  const adminAlerts = (alerts?.adminAlerts ?? []).filter(a => !dismissedIds.has(a.id));
  const totalAlertCount = agentAlerts.length + adminAlerts.length;
  const totalBadge = pendingCount + totalAlertCount;

  // ── Admin grouped nav ──────────────────────────────────────────────────────
  const adminGroups: NavGroup[] = useMemo(() => [
    {
      label: "Pipeline",
      items: [
        { href: "/intake", label: "Intake Queue", icon: Inbox },
        { href: "/leads", label: "Lead Pipeline", icon: TrendingUp },
        { href: "/referrals", label: "Referrals", icon: Share2, badgeCount: pendingCount },
        { href: "/update-processing", label: "Update Processing", icon: MailCheck, badgeCount: updateProcessingCount },
      ],
    },
    {
      label: "Admin",
      items: [
        { href: "/contacts", label: "Contacts", icon: Users },
        { href: "/form-builder", label: "Form Builder", icon: FormInput },
        { href: "/email-parsers", label: "Email Parsers", icon: ScanText },
        { href: "/reports", label: "Reports", icon: BarChart2 },
        { href: "/finances", label: "Finances", icon: DollarSign },
        { href: "/settings", label: "Settings", icon: Settings },
      ],
    },
  ], [pendingCount, updateProcessingCount]);

  const agentNavItems: NavItem[] = [
    { href: "/", label: "Dashboard", icon: LayoutDashboard },
    { href: "/referrals", label: "Referrals", icon: Share2 },
    { href: "/reminders", label: "Reminders", icon: Bell },
    { href: "/communications", label: "Communications", icon: MessageSquare },
  ];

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

  // Determine which group contains the current route (for default-open logic)
  function groupContainsLocation(group: NavGroup) {
    return group.items.some(i =>
      i.href === "/" ? location === "/" : location.startsWith(i.href)
    );
  }

  return (
    <>
      <aside className="flex flex-col w-60 min-h-screen bg-sidebar border-r border-sidebar-border shrink-0">
        {/* Logo */}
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

        {/* Session label */}
        {session && (
          <div className="px-4 py-2 border-b border-sidebar-border bg-sidebar-accent/30">
            <p className="text-xs text-sidebar-foreground/60">
              {session.role === "admin" ? "Signed in as Admin" : "Signed in as Agent"}
            </p>
          </div>
        )}

        {/* Nav */}
        {isAdmin ? (
          <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
            {/* Dashboard — always visible, ungrouped */}
            <Link href="/">
              <div
                data-testid="nav-dashboard"
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors cursor-pointer",
                  location === "/"
                    ? "bg-sidebar-primary text-sidebar-primary-foreground"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                )}
              >
                <LayoutDashboard className="w-4 h-4 shrink-0" />
                Dashboard
              </div>
            </Link>

            {/* Communications — ungrouped standalone link */}
            <Link href="/communications">
              <div
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors cursor-pointer",
                  location.startsWith("/communications") || location.startsWith("/reminders") || location.startsWith("/follow-up-plans")
                    ? "bg-sidebar-primary text-sidebar-primary-foreground"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                )}
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                Communications
              </div>
            </Link>

            {/* Collapsible groups */}
            {adminGroups.map(group => (
              <NavGroupSection
                key={group.label}
                group={group}
                location={location}
                defaultOpen={groupContainsLocation(group) || group.label === "Pipeline"}
              />
            ))}
          </nav>
        ) : (
          <nav className="flex-1 px-3 py-4 space-y-0.5">
            {agentNavItems.map(item => {
              const isActive = item.href === "/" ? location === "/" : location.startsWith(item.href);
              return <NavLink key={item.href} item={item} isActive={isActive} />;
            })}
          </nav>
        )}

        {/* Footer */}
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
