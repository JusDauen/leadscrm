import { Link, useLocation } from "wouter";
import {
  LayoutDashboard,
  Users,
  Share2,
  MessageSquare,
  DollarSign,
  Settings,
  TrendingUp,
  Bell,
  ListChecks,
  BarChart2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useGetNotificationUnreadCount, getGetNotificationUnreadCountQueryKey } from "@workspace/api-client-react";

const navItems = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/referrals", label: "Referrals", icon: Share2 },
  { href: "/communications", label: "Communications", icon: MessageSquare },
  { href: "/reminders", label: "Reminders", icon: Bell },
  { href: "/follow-up-plans", label: "Follow-up Plans", icon: ListChecks },
  { href: "/reports", label: "Reports", icon: BarChart2 },
  { href: "/finances", label: "Finances", icon: DollarSign },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const [location, setLocation] = useLocation();
  const { data: notifCount } = useGetNotificationUnreadCount(
    undefined,
    { query: { queryKey: getGetNotificationUnreadCountQueryKey(), refetchInterval: 30_000 } },
  );
  const pendingCount = notifCount?.count ?? 0;

  return (
    <aside className="flex flex-col w-60 min-h-screen bg-sidebar border-r border-sidebar-border shrink-0">
      <div className="flex items-center gap-2.5 px-5 py-5 border-b border-sidebar-border">
        <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary">
          <TrendingUp className="w-4 h-4 text-primary-foreground" />
        </div>
        <div>
          <p className="text-sm font-bold text-sidebar-foreground tracking-tight">Tomlinson Leads</p>
          <p className="text-xs text-sidebar-foreground/50">Referral CRM</p>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-0.5">
        {navItems.map(({ href, label, icon: Icon }) => {
          const isActive = href === "/" ? location === "/" : location.startsWith(href);
          const showBadge = href === "/referrals" && pendingCount > 0;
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

      <div className="px-5 py-4 border-t border-sidebar-border">
        <p className="text-xs text-sidebar-foreground/40">v1.0.0</p>
      </div>
    </aside>
  );
}
