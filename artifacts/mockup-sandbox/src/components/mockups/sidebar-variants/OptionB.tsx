import { useState } from "react";
import {
  LayoutDashboard, Users, Share2, MessageSquare, DollarSign,
  Settings, TrendingUp, Bell, ListChecks, BarChart2,
  FormInput, MailCheck, ChevronDown, ChevronRight, Inbox, LogOut,
} from "lucide-react";

const groups = [
  {
    label: "Work",
    color: "text-emerald-400",
    items: [
      { label: "Intake Queue", icon: Inbox, badge: 3 },
      { label: "Lead Pipeline", icon: TrendingUp },
      { label: "Referrals", icon: Share2 },
      { label: "Contacts", icon: Users },
    ],
  },
  {
    label: "Outreach",
    color: "text-sky-400",
    items: [
      { label: "Communications", icon: MessageSquare },
      { label: "Reminders", icon: Bell },
      { label: "Follow-up Plans", icon: ListChecks },
      { label: "Update Processing", icon: MailCheck, badge: 2 },
    ],
  },
  {
    label: "Tools",
    color: "text-slate-400",
    items: [
      { label: "Form Builder", icon: FormInput },
      { label: "Reports", icon: BarChart2 },
      { label: "Finances", icon: DollarSign },
      { label: "Settings", icon: Settings },
    ],
  },
];

export function OptionB() {
  const [open, setOpen] = useState<Record<string, boolean>>({
    Work: true,
    Outreach: true,
    Tools: false,
  });
  const [active, setActive] = useState("Lead Pipeline");

  return (
    <div className="flex flex-col w-[240px] min-h-screen bg-slate-900 text-white select-none">
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-4 py-4 border-b border-slate-700/60">
        <div className="flex items-center justify-center w-7 h-7 rounded-md bg-blue-500">
          <TrendingUp className="w-3.5 h-3.5 text-white" />
        </div>
        <div>
          <p className="text-sm font-bold tracking-tight leading-none">Tomlinson Leads</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Referral CRM</p>
        </div>
      </div>

      {/* Dashboard — standalone */}
      <div className="px-3 pt-3">
        <button
          onClick={() => setActive("Dashboard")}
          className={`flex items-center gap-2.5 w-full px-3 py-2 rounded-md text-sm font-medium transition-colors ${
            active === "Dashboard"
              ? "bg-blue-600 text-white"
              : "text-slate-300 hover:bg-slate-800 hover:text-white"
          }`}
        >
          <LayoutDashboard className="w-4 h-4 shrink-0" />
          Dashboard
        </button>
      </div>

      {/* Groups */}
      <nav className="flex-1 px-3 py-2 space-y-0.5">
        {groups.map(group => (
          <div key={group.label} className="mt-1.5">
            {/* Group header */}
            <button
              onClick={() => setOpen(o => ({ ...o, [group.label]: !o[group.label] }))}
              className={`flex items-center justify-between w-full px-2 py-1.5 rounded-md text-xs font-semibold uppercase tracking-wider hover:bg-slate-800/60 transition-colors ${group.color}`}
            >
              <span>{group.label}</span>
              {open[group.label]
                ? <ChevronDown className="w-3.5 h-3.5" />
                : <ChevronRight className="w-3.5 h-3.5" />
              }
            </button>

            {/* Items */}
            {open[group.label] && (
              <div className="mt-0.5 space-y-0.5">
                {group.items.map(item => (
                  <button
                    key={item.label}
                    onClick={() => setActive(item.label)}
                    className={`flex items-center gap-2.5 w-full px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                      active === item.label
                        ? "bg-blue-600 text-white"
                        : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <item.icon className="w-4 h-4 shrink-0" />
                    <span className="flex-1 text-left">{item.label}</span>
                    {item.badge && (
                      <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold">
                        {item.badge}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="px-3 pb-4 border-t border-slate-700/60 pt-3">
        <button className="flex items-center gap-2 w-full px-3 py-2 rounded-md text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors">
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );
}
