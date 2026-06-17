import { useState } from "react";
import { MessageCircle, Bell, ListChecks } from "lucide-react";
import RemindersPage from "@/pages/Reminders";
import FollowUpPlansPage from "@/pages/FollowUpPlans";
import MessagesTab from "@/components/communications/MessagesTab";

type Tab = "messages" | "reminders" | "plans";

function tabCls(active: boolean) {
  return `flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
    active
      ? "border-primary text-primary"
      : "border-transparent text-muted-foreground hover:text-foreground"
  }`;
}

export default function Communications() {
  const [tab, setTab] = useState<Tab>("messages");

  return (
    <div className="flex flex-col min-h-0">
      <div className="px-6 pt-5 border-b border-border shrink-0">
        <div className="flex gap-1">
          <button className={tabCls(tab === "messages")} onClick={() => setTab("messages")}>
            <MessageCircle className="w-3.5 h-3.5" />
            Messages
          </button>
          <button className={tabCls(tab === "reminders")} onClick={() => setTab("reminders")}>
            <Bell className="w-3.5 h-3.5" />
            Reminders
          </button>
          <button className={tabCls(tab === "plans")} onClick={() => setTab("plans")}>
            <ListChecks className="w-3.5 h-3.5" />
            Follow-up Plans
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0">
        {tab === "messages" && <MessagesTab />}
        {tab === "reminders" && <RemindersPage />}
        {tab === "plans" && <FollowUpPlansPage />}
      </div>
    </div>
  );
}
