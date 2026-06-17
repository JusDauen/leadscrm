import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  RefreshCw, CheckCircle2, AlertTriangle, XCircle,
  Mail, MessageSquare, ChevronDown, ChevronUp, Check, X, Search,
  User, TrendingUp, Clock, FileText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useListLeads, useListReferrals } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";

// ── Types ──────────────────────────────────────────────────────────────────────

type QueueItem = {
  id: number;
  channel: string;
  sender: string;
  subject: string | null;
  body: string;
  matchType: string;
  suggestedLeadId: number | null;
  suggestedReferralId: number | null;
  suggestedContactId: number | null;
  suggestedLeadName: string | null;
  suggestedReferralName: string | null;
  status: string;
  receivedAt: string;
};

type AgentUpdate = {
  id: number;
  referralId: number;
  agentId: number;
  source: string;
  requestId: number | null;
  referralTitle: string | null;
  agentName: string | null;
  currentStatus: string;
  progressNotes: string;
  nextSteps: string | null;
  expectedCloseDate: string | null;
  blockers: string | null;
  newStage: string | null;
  stageAnswers: string | null;
  stepCompletions: string | null;
  status: string;
  submittedAt: string;
};

type Override = { leadId?: number; referralId?: number; label: string };

// ── Helpers ────────────────────────────────────────────────────────────────────

const READY_MATCH_TYPES = new Set(["client_lead", "client_referral", "agent_unambiguous", "agent_subject_match"]);

function matchLabel(item: QueueItem, override?: Override): { text: string; variant: "ready" | "attention" | "none" } {
  if (override) return { text: `→ ${override.label}`, variant: "ready" };
  switch (item.matchType) {
    case "client_lead":         return { text: `Lead: ${item.suggestedLeadName ?? "#" + item.suggestedLeadId}`, variant: "ready" };
    case "client_referral":     return { text: `Referral: ${item.suggestedReferralName ?? "#" + item.suggestedReferralId}`, variant: "ready" };
    case "agent_unambiguous":   return { text: `Referral: ${item.suggestedReferralName ?? "#" + item.suggestedReferralId} (agent reply)`, variant: "ready" };
    case "agent_subject_match": return { text: `Referral: ${item.suggestedReferralName ?? "#" + item.suggestedReferralId} (subject matched)`, variant: "ready" };
    case "agent_ambiguous":     return { text: "Agent found — referral unclear", variant: "attention" };
    default:                    return { text: "No match found", variant: "none" };
  }
}

function isMessageReady(item: QueueItem, override?: Override): boolean {
  return !!override || READY_MATCH_TYPES.has(item.matchType);
}

const STATUS_LABELS: Record<string, string> = {
  on_track: "On Track", needs_attention: "Needs Attention",
  blocked: "Blocked", completed: "Completed", lost: "Lost",
};

const STATUS_COLORS: Record<string, string> = {
  on_track: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300",
  needs_attention: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  blocked: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300",
  completed: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  lost: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
};

function timeAgo(iso: string): string {
  const secs = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (secs < 60) return "just now";
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  return `${Math.floor(secs / 86400)}d ago`;
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function ReplyProcessing() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Top-level tab: messages vs agent updates
  const [section, setSection] = useState<"messages" | "agent-updates">("messages");

  // Message queue state
  const [msgFilter, setMsgFilter] = useState<"all" | "ready" | "attention">("all");
  const [msgExpanded, setMsgExpanded] = useState<number | null>(null);
  const [overrides, setOverrides] = useState<Record<number, Override>>({});
  const [matchDialogId, setMatchDialogId] = useState<number | null>(null);
  const [matchTab, setMatchTab] = useState<"leads" | "referrals">("leads");
  const [search, setSearch] = useState("");
  const [pendingOverride, setPendingOverride] = useState<Override | null>(null);

  // Agent update state
  const [updateExpanded, setUpdateExpanded] = useState<number | null>(null);
  const [rejectDialogId, setRejectDialogId] = useState<number | null>(null);

  // ── Queries ──────────────────────────────────────────────────────────────────

  const { data: messages = [], isFetching: msgFetching, refetch: refetchMessages } = useQuery<QueueItem[]>({
    queryKey: ["inbound-queue"],
    queryFn: async () => {
      const r = await fetch("/api/webhooks/unmatched");
      if (!r.ok) throw new Error("Failed to load queue");
      return r.json();
    },
    refetchInterval: 30_000,
  });

  const { data: agentUpdates = [], isFetching: updateFetching, refetch: refetchUpdates } = useQuery<AgentUpdate[]>({
    queryKey: ["agent-update-queue"],
    queryFn: async () => {
      const r = await fetch("/api/update-processing/agent-updates");
      if (!r.ok) throw new Error("Failed to load agent updates");
      return r.json();
    },
    refetchInterval: 30_000,
  });

  const { data: allLeads = [] } = useListLeads();
  const { data: allReferrals = [] } = useListReferrals();

  // ── Message mutations ────────────────────────────────────────────────────────

  const approveMsgMutation = useMutation({
    mutationFn: async ({ id, leadId, referralId }: { id: number; leadId?: number; referralId?: number }) => {
      const r = await fetch(`/api/webhooks/unmatched/${id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId, referralId }),
      });
      if (!r.ok) {
        const err = await r.json().catch(() => ({ error: "Unknown error" })) as { error?: string };
        throw new Error(err.error ?? "Failed");
      }
    },
    onSuccess: (_, { id }) => {
      setOverrides(prev => { const n = { ...prev }; delete n[id]; return n; });
      queryClient.invalidateQueries({ queryKey: ["inbound-queue"] });
      toast({ title: "Message routed successfully" });
    },
    onError: (e: Error) => toast({ title: "Could not route message", description: e.message, variant: "destructive" }),
  });

  const dismissMsgMutation = useMutation({
    mutationFn: async (id: number) => {
      const r = await fetch(`/api/webhooks/unmatched/${id}`, { method: "DELETE" });
      if (!r.ok) throw new Error("Failed");
    },
    onSuccess: (_, id) => {
      setOverrides(prev => { const n = { ...prev }; delete n[id]; return n; });
      queryClient.invalidateQueries({ queryKey: ["inbound-queue"] });
    },
    onError: () => toast({ title: "Could not dismiss message", variant: "destructive" }),
  });

  // ── Agent update mutations ───────────────────────────────────────────────────

  const approveUpdateMutation = useMutation({
    mutationFn: async (id: number) => {
      const r = await fetch(`/api/update-processing/agent-updates/${id}/approve`, { method: "POST" });
      if (!r.ok) {
        const err = await r.json().catch(() => ({ error: "Unknown error" })) as { error?: string };
        throw new Error(err.error ?? "Failed");
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agent-update-queue"] });
      toast({ title: "Update approved and applied to referral" });
    },
    onError: (e: Error) => toast({ title: "Could not approve update", description: e.message, variant: "destructive" }),
  });

  const rejectUpdateMutation = useMutation({
    mutationFn: async (id: number) => {
      const r = await fetch(`/api/update-processing/agent-updates/${id}/reject`, { method: "POST" });
      if (!r.ok) throw new Error("Failed");
    },
    onSuccess: () => {
      setRejectDialogId(null);
      queryClient.invalidateQueries({ queryKey: ["agent-update-queue"] });
      toast({ title: "Update rejected" });
    },
    onError: () => toast({ title: "Could not reject update", variant: "destructive" }),
  });

  // ── Message queue derived values ─────────────────────────────────────────────

  const readyCount = messages.filter(i => isMessageReady(i, overrides[i.id])).length;
  const attentionCount = messages.filter(i => !isMessageReady(i, overrides[i.id])).length;

  const visibleMessages = messages.filter(i => {
    if (msgFilter === "ready") return isMessageReady(i, overrides[i.id]);
    if (msgFilter === "attention") return !isMessageReady(i, overrides[i.id]);
    return true;
  });

  const dialogItem = messages.find(i => i.id === matchDialogId) ?? null;

  const filteredLeads = allLeads.filter(l => {
    const q = search.toLowerCase();
    if (!q) return true;
    const name = `${(l as { firstName?: string }).firstName ?? ""} ${(l as { lastName?: string }).lastName ?? ""}`.toLowerCase();
    const email = ((l as { email?: string }).email ?? "").toLowerCase();
    const phone = ((l as { phone?: string }).phone ?? "").toLowerCase();
    return name.includes(q) || email.includes(q) || phone.includes(q);
  });

  const filteredReferrals = allReferrals.filter(r => {
    const q = search.toLowerCase();
    if (!q) return true;
    const name = `${(r as { clientFirstName?: string }).clientFirstName ?? ""} ${(r as { clientLastName?: string }).clientLastName ?? ""}`.toLowerCase();
    const email = ((r as { clientEmail?: string }).clientEmail ?? "").toLowerCase();
    return name.includes(q) || email.includes(q);
  });

  function openMatchDialog(id: number) {
    setMatchDialogId(id);
    setSearch("");
    setPendingOverride(overrides[id] ?? null);
    setMatchTab("leads");
  }

  function confirmOverride() {
    if (!matchDialogId || !pendingOverride) return;
    setOverrides(prev => ({ ...prev, [matchDialogId]: pendingOverride }));
    setMatchDialogId(null);
  }

  const isFetching = section === "messages" ? msgFetching : updateFetching;

  function handleRefresh() {
    if (section === "messages") refetchMessages();
    else refetchUpdates();
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Update Processing</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Review inbound replies and agent-submitted updates before they are applied.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleRefresh} disabled={isFetching} className="shrink-0">
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isFetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => setSection("messages")}
          className={`rounded-lg border px-4 py-3 text-left transition-colors ${section === "messages" ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/50"}`}
        >
          <div className="flex items-center gap-2 mb-1">
            <MessageSquare className="w-4 h-4 text-muted-foreground" />
            <p className="text-xs font-medium text-muted-foreground">Inbound Messages</p>
          </div>
          <p className="text-2xl font-bold">{messages.length}</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {readyCount} ready · {attentionCount} need attention
          </p>
        </button>
        <button
          onClick={() => setSection("agent-updates")}
          className={`rounded-lg border px-4 py-3 text-left transition-colors ${section === "agent-updates" ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/50"}`}
        >
          <div className="flex items-center gap-2 mb-1">
            <User className="w-4 h-4 text-muted-foreground" />
            <p className="text-xs font-medium text-muted-foreground">Agent Updates</p>
          </div>
          <p className="text-2xl font-bold">{agentUpdates.length}</p>
          <p className="text-xs text-muted-foreground mt-0.5">pending admin approval</p>
        </button>
      </div>

      {/* ── INBOUND MESSAGES SECTION ─────────────────────────────────────────── */}
      {section === "messages" && (
        <>
          <Tabs value={msgFilter} onValueChange={v => setMsgFilter(v as typeof msgFilter)}>
            <TabsList>
              <TabsTrigger value="all">All ({messages.length})</TabsTrigger>
              <TabsTrigger value="ready">Ready to Approve ({readyCount})</TabsTrigger>
              <TabsTrigger value="attention">Needs Attention ({attentionCount})</TabsTrigger>
            </TabsList>
          </Tabs>

          {visibleMessages.length === 0 ? (
            <div className="rounded-lg border bg-muted/30 py-16 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
              <p className="font-medium text-foreground">
                {msgFilter === "all" ? "No pending messages" : msgFilter === "ready" ? "Nothing ready to approve" : "No messages need attention"}
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                {msgFilter === "all" ? "Inbound replies will appear here for review." : "Try switching to another tab."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleMessages.map(item => {
                const override = overrides[item.id];
                const { text: matchText, variant: matchVariant } = matchLabel(item, override);
                const ready = isMessageReady(item, override);
                const isExpanded = msgExpanded === item.id;
                const approving = approveMsgMutation.isPending && approveMsgMutation.variables?.id === item.id;
                const dismissing = dismissMsgMutation.isPending && dismissMsgMutation.variables === item.id;

                return (
                  <div key={item.id} className="rounded-lg border bg-card shadow-sm">
                    <div className="p-4">
                      <div className="flex items-start gap-3">
                        <div className="mt-1 shrink-0">
                          {matchVariant === "ready"
                            ? <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                            : matchVariant === "attention"
                            ? <AlertTriangle className="w-4 h-4 text-amber-500" />
                            : <XCircle className="w-4 h-4 text-red-500" />}
                        </div>
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            {item.channel === "sms"
                              ? <Badge variant="secondary" className="bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300 text-[10px] px-1.5 py-0.5 gap-1">
                                  <MessageSquare className="w-2.5 h-2.5" /> SMS
                                </Badge>
                              : <Badge variant="secondary" className="bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300 text-[10px] px-1.5 py-0.5 gap-1">
                                  <Mail className="w-2.5 h-2.5" /> Email
                                </Badge>
                            }
                            <span className="text-sm font-medium truncate">{item.sender}</span>
                            {item.subject && <span className="text-sm text-muted-foreground truncate">· {item.subject}</span>}
                            <span className="ml-auto text-xs text-muted-foreground shrink-0">{timeAgo(item.receivedAt)}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`text-xs font-medium ${
                              matchVariant === "ready" ? "text-emerald-700 dark:text-emerald-400" :
                              matchVariant === "attention" ? "text-amber-700 dark:text-amber-400" :
                              "text-red-700 dark:text-red-400"
                            }`}>{matchText}</span>
                            <button className="text-xs text-primary hover:underline" onClick={() => openMatchDialog(item.id)}>
                              {override || READY_MATCH_TYPES.has(item.matchType) ? "Change" : "Assign match"}
                            </button>
                          </div>
                          <div className="text-sm text-muted-foreground">
                            <p className="leading-relaxed">
                              {isExpanded ? item.body : item.body.slice(0, 120)}
                              {item.body.length > 120 && (
                                <button className="ml-1 text-primary hover:underline inline-flex items-center gap-0.5" onClick={() => setMsgExpanded(isExpanded ? null : item.id)}>
                                  {isExpanded ? <><ChevronUp className="w-3 h-3" /> less</> : <><ChevronDown className="w-3 h-3" /> more</>}
                                </button>
                              )}
                            </p>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 mt-3 ml-7">
                        <Button size="sm" disabled={!ready || approving} onClick={() => {
                          const ov = overrides[item.id];
                          approveMsgMutation.mutate({ id: item.id, leadId: ov?.leadId, referralId: ov?.referralId });
                        }} className="h-7 text-xs">
                          {approving ? "Routing…" : <><Check className="w-3 h-3 mr-1" /> Approve</>}
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => openMatchDialog(item.id)}>
                          Change Match
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground hover:text-destructive ml-auto" disabled={dismissing} onClick={() => dismissMsgMutation.mutate(item.id)}>
                          <X className="w-3 h-3 mr-1" /> Dismiss
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ── AGENT UPDATES SECTION ────────────────────────────────────────────── */}
      {section === "agent-updates" && (
        <>
          {agentUpdates.length === 0 ? (
            <div className="rounded-lg border bg-muted/30 py-16 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
              <p className="font-medium text-foreground">No pending agent updates</p>
              <p className="text-sm text-muted-foreground mt-1">Agent-submitted updates will appear here for review before being applied to referrals.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {agentUpdates.map(upd => {
                const isExpanded = updateExpanded === upd.id;
                const approving = approveUpdateMutation.isPending && approveUpdateMutation.variables === upd.id;
                const rejecting = rejectUpdateMutation.isPending && rejectUpdateMutation.variables === upd.id;

                let stepCompletions: { stepId: number; completed: boolean; note?: string }[] = [];
                try { if (upd.stepCompletions) stepCompletions = JSON.parse(upd.stepCompletions); } catch { /* ignore */ }
                const completedSteps = stepCompletions.filter(s => s.completed).length;

                return (
                  <div key={upd.id} className="rounded-lg border bg-card shadow-sm">
                    <div className="p-4 space-y-3">
                      {/* Header row */}
                      <div className="flex items-start gap-3">
                        <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
                          <User className="w-4 h-4 text-muted-foreground" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium text-sm">{upd.agentName ?? `Agent #${upd.agentId}`}</span>
                            <Badge variant="secondary" className={`text-[10px] px-1.5 py-0.5 ${upd.source === "update_request" ? "bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300" : "bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300"}`}>
                              {upd.source === "update_request" ? "Requested Update" : "Live Update"}
                            </Badge>
                            <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${STATUS_COLORS[upd.currentStatus] ?? "bg-muted text-muted-foreground"}`}>
                              {STATUS_LABELS[upd.currentStatus] ?? upd.currentStatus}
                            </span>
                            <span className="ml-auto text-xs text-muted-foreground shrink-0 flex items-center gap-1">
                              <Clock className="w-3 h-3" />{timeAgo(upd.submittedAt)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <TrendingUp className="w-3 h-3 text-muted-foreground" />
                            <span className="text-xs text-muted-foreground">
                              {upd.referralTitle ?? `Referral #${upd.referralId}`}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Progress notes */}
                      <div className="ml-11 space-y-2">
                        <div>
                          <p className="text-xs font-medium text-foreground mb-0.5">Progress Notes</p>
                          <p className="text-sm text-muted-foreground leading-relaxed">
                            {isExpanded ? upd.progressNotes : upd.progressNotes.slice(0, 160)}
                            {upd.progressNotes.length > 160 && (
                              <button className="ml-1 text-primary hover:underline inline-flex items-center gap-0.5" onClick={() => setUpdateExpanded(isExpanded ? null : upd.id)}>
                                {isExpanded ? <><ChevronUp className="w-3 h-3" /> less</> : <><ChevronDown className="w-3 h-3" /> more</>}
                              </button>
                            )}
                          </p>
                        </div>

                        {isExpanded && (
                          <div className="space-y-2 text-sm">
                            {upd.nextSteps && (
                              <div>
                                <p className="text-xs font-medium text-foreground">Next Steps</p>
                                <p className="text-muted-foreground">{upd.nextSteps}</p>
                              </div>
                            )}
                            {upd.blockers && (
                              <div>
                                <p className="text-xs font-medium text-foreground">Blockers</p>
                                <p className="text-muted-foreground">{upd.blockers}</p>
                              </div>
                            )}
                            {upd.expectedCloseDate && (
                              <div>
                                <p className="text-xs font-medium text-foreground">Expected Close</p>
                                <p className="text-muted-foreground">{upd.expectedCloseDate}</p>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Changes summary */}
                        <div className="flex flex-wrap gap-2 pt-1">
                          {upd.newStage && (
                            <span className="inline-flex items-center gap-1 text-xs bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded px-2 py-0.5">
                              <TrendingUp className="w-3 h-3" /> Stage → {upd.newStage}
                            </span>
                          )}
                          {stepCompletions.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-xs bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded px-2 py-0.5">
                              <FileText className="w-3 h-3" /> {completedSteps}/{stepCompletions.length} checklist steps
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2 ml-11 pt-1 border-t">
                        <Button size="sm" disabled={approving} onClick={() => approveUpdateMutation.mutate(upd.id)} className="h-7 text-xs mt-2">
                          {approving ? "Applying…" : <><Check className="w-3 h-3 mr-1" /> Approve & Apply</>}
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 text-xs mt-2 text-destructive hover:text-destructive hover:border-destructive" disabled={rejecting} onClick={() => setRejectDialogId(upd.id)}>
                          <X className="w-3 h-3 mr-1" /> Reject
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Match selection dialog */}
      <Dialog open={matchDialogId !== null} onOpenChange={open => { if (!open) setMatchDialogId(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Assign Match</DialogTitle></DialogHeader>
          {dialogItem && (
            <div className="space-y-3">
              <div className="rounded-md bg-muted/50 border px-3 py-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{dialogItem.sender}</span>
                {dialogItem.subject && <> · {dialogItem.subject}</>}
              </div>
              <div className="flex gap-2">
                <button onClick={() => { setMatchTab("leads"); setSearch(""); }} className={`flex-1 py-1.5 rounded-md text-sm font-medium border transition-colors ${matchTab === "leads" ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted border-border"}`}>Leads</button>
                <button onClick={() => { setMatchTab("referrals"); setSearch(""); }} className={`flex-1 py-1.5 rounded-md text-sm font-medium border transition-colors ${matchTab === "referrals" ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted border-border"}`}>Referrals</button>
              </div>
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                <Input className="pl-7 h-8 text-sm" placeholder={matchTab === "leads" ? "Search leads…" : "Search referrals…"} value={search} onChange={e => setSearch(e.target.value)} />
              </div>
              <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
                {matchTab === "leads" ? (
                  filteredLeads.length === 0
                    ? <p className="text-xs text-muted-foreground text-center py-4">No leads found</p>
                    : filteredLeads.slice(0, 50).map(lead => {
                        const l = lead as { id: number; firstName?: string; lastName?: string; email?: string; phone?: string };
                        const selected = pendingOverride?.leadId === l.id;
                        return (
                          <button key={l.id} onClick={() => setPendingOverride({ leadId: l.id, label: `Lead: ${l.firstName ?? ""} ${l.lastName ?? ""}`.trim() })} className={`w-full text-left rounded-md px-3 py-2 text-sm transition-colors ${selected ? "bg-primary/10 border border-primary/30" : "hover:bg-muted border border-transparent"}`}>
                            <div className="flex items-center justify-between">
                              <span className="font-medium">{l.firstName} {l.lastName}</span>
                              {selected && <Check className="w-3.5 h-3.5 text-primary" />}
                            </div>
                            {l.email && <p className="text-xs text-muted-foreground">{l.email}</p>}
                            {l.phone && <p className="text-xs text-muted-foreground">{l.phone}</p>}
                          </button>
                        );
                      })
                ) : (
                  filteredReferrals.length === 0
                    ? <p className="text-xs text-muted-foreground text-center py-4">No referrals found</p>
                    : filteredReferrals.slice(0, 50).map(ref => {
                        const r = ref as { id: number; clientFirstName?: string; clientLastName?: string; clientEmail?: string };
                        const selected = pendingOverride?.referralId === r.id;
                        return (
                          <button key={r.id} onClick={() => setPendingOverride({ referralId: r.id, label: `Referral: ${r.clientFirstName ?? ""} ${r.clientLastName ?? ""}`.trim() })} className={`w-full text-left rounded-md px-3 py-2 text-sm transition-colors ${selected ? "bg-primary/10 border border-primary/30" : "hover:bg-muted border border-transparent"}`}>
                            <div className="flex items-center justify-between">
                              <span className="font-medium">{r.clientFirstName} {r.clientLastName}</span>
                              {selected && <Check className="w-3.5 h-3.5 text-primary" />}
                            </div>
                            {r.clientEmail && <p className="text-xs text-muted-foreground">{r.clientEmail}</p>}
                          </button>
                        );
                      })
                )}
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setMatchDialogId(null)}>Cancel</Button>
            <Button size="sm" disabled={!pendingOverride} onClick={confirmOverride}><Check className="w-3.5 h-3.5 mr-1" /> Confirm</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject confirmation dialog */}
      <Dialog open={rejectDialogId !== null} onOpenChange={open => { if (!open) setRejectDialogId(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Reject Update?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            This update will be discarded and <strong>will not</strong> be applied to the referral. The agent will not be notified automatically.
          </p>
          <DialogFooter className="gap-2 mt-2">
            <Button variant="outline" size="sm" onClick={() => setRejectDialogId(null)}>Cancel</Button>
            <Button size="sm" variant="destructive" disabled={rejectUpdateMutation.isPending} onClick={() => rejectDialogId !== null && rejectUpdateMutation.mutate(rejectDialogId)}>
              {rejectUpdateMutation.isPending ? "Rejecting…" : "Reject Update"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
