import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  RefreshCw, CheckCircle2, AlertTriangle, XCircle,
  Mail, MessageSquare, ChevronDown, ChevronUp, Check, X, Search,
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

type Override = { leadId?: number; referralId?: number; label: string };

// ── Match type helpers ─────────────────────────────────────────────────────────

const READY_TYPES = new Set(["client_lead", "client_referral", "agent_unambiguous", "agent_subject_match"]);

function matchLabel(item: QueueItem, override?: Override): { text: string; variant: "ready" | "attention" | "none" } {
  if (override) return { text: `→ ${override.label}`, variant: "ready" };
  switch (item.matchType) {
    case "client_lead":      return { text: `Lead: ${item.suggestedLeadName ?? "#" + item.suggestedLeadId}`, variant: "ready" };
    case "client_referral":  return { text: `Referral: ${item.suggestedReferralName ?? "#" + item.suggestedReferralId}`, variant: "ready" };
    case "agent_unambiguous":return { text: `Referral: ${item.suggestedReferralName ?? "#" + item.suggestedReferralId} (agent reply)`, variant: "ready" };
    case "agent_subject_match": return { text: `Referral: ${item.suggestedReferralName ?? "#" + item.suggestedReferralId} (subject matched)`, variant: "ready" };
    case "agent_ambiguous":  return { text: "Agent found — referral unclear", variant: "attention" };
    default:                 return { text: "No match found", variant: "none" };
  }
}

function isReady(item: QueueItem, override?: Override): boolean {
  return !!override || READY_TYPES.has(item.matchType);
}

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

  const [filter, setFilter] = useState<"all" | "ready" | "attention">("all");
  const [expanded, setExpanded] = useState<number | null>(null);
  const [overrides, setOverrides] = useState<Record<number, Override>>({});
  const [matchDialogId, setMatchDialogId] = useState<number | null>(null);
  const [matchTab, setMatchTab] = useState<"leads" | "referrals">("leads");
  const [search, setSearch] = useState("");
  const [pendingOverride, setPendingOverride] = useState<Override | null>(null);

  const { data: items = [], isFetching, refetch } = useQuery<QueueItem[]>({
    queryKey: ["inbound-queue"],
    queryFn: async () => {
      const r = await fetch("/api/webhooks/unmatched");
      if (!r.ok) throw new Error("Failed to load queue");
      return r.json();
    },
    refetchInterval: 30_000,
  });

  const { data: allLeads = [] } = useListLeads();
  const { data: allReferrals = [] } = useListReferrals();

  const approveMutation = useMutation({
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

  const dismissMutation = useMutation({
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

  const readyCount = items.filter(i => isReady(i, overrides[i.id])).length;
  const attentionCount = items.filter(i => !isReady(i, overrides[i.id])).length;

  const visible = items.filter(i => {
    if (filter === "ready") return isReady(i, overrides[i.id]);
    if (filter === "attention") return !isReady(i, overrides[i.id]);
    return true;
  });

  const dialogItem = items.find(i => i.id === matchDialogId) ?? null;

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

  function handleApprove(item: QueueItem) {
    const override = overrides[item.id];
    approveMutation.mutate({
      id: item.id,
      leadId: override?.leadId,
      referralId: override?.referralId,
    });
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Update Processing</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Review inbound SMS and email replies before they are placed on a lead or referral.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} className="shrink-0">
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isFetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-lg border bg-card px-4 py-3">
          <p className="text-xs text-muted-foreground">Total pending</p>
          <p className="text-2xl font-bold mt-0.5">{items.length}</p>
        </div>
        <div className="rounded-lg border bg-card px-4 py-3">
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Ready to approve
          </p>
          <p className="text-2xl font-bold mt-0.5 text-emerald-600">{readyCount}</p>
        </div>
        <div className="rounded-lg border bg-card px-4 py-3">
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <AlertTriangle className="w-3 h-3 text-amber-600" /> Needs attention
          </p>
          <p className="text-2xl font-bold mt-0.5 text-amber-600">{attentionCount}</p>
        </div>
      </div>

      {/* Filter tabs */}
      <Tabs value={filter} onValueChange={v => setFilter(v as typeof filter)}>
        <TabsList>
          <TabsTrigger value="all">All ({items.length})</TabsTrigger>
          <TabsTrigger value="ready">Ready to Approve ({readyCount})</TabsTrigger>
          <TabsTrigger value="attention">Needs Attention ({attentionCount})</TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Queue list */}
      {visible.length === 0 ? (
        <div className="rounded-lg border bg-muted/30 py-16 text-center">
          <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
          <p className="font-medium text-foreground">
            {filter === "all" ? "No pending messages" : filter === "ready" ? "Nothing ready to approve" : "No messages need attention"}
          </p>
          <p className="text-sm text-muted-foreground mt-1">
            {filter === "all" ? "Inbound replies will appear here for review." : "Try switching to another tab."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map(item => {
            const override = overrides[item.id];
            const { text: matchText, variant: matchVariant } = matchLabel(item, override);
            const ready = isReady(item, override);
            const isExpanded = expanded === item.id;
            const approving = approveMutation.isPending && approveMutation.variables?.id === item.id;
            const dismissing = dismissMutation.isPending && dismissMutation.variables === item.id;

            return (
              <div key={item.id} className="rounded-lg border bg-card shadow-sm overflow-hidden">
                <div className="p-4">
                  <div className="flex items-start gap-3">
                    {/* Status dot */}
                    <div className="mt-1 shrink-0">
                      {matchVariant === "ready"
                        ? <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                        : matchVariant === "attention"
                        ? <AlertTriangle className="w-4 h-4 text-amber-500" />
                        : <XCircle className="w-4 h-4 text-red-500" />}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      {/* Top row: channel + sender + subject + time */}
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
                        {item.subject && (
                          <span className="text-sm text-muted-foreground truncate">· {item.subject}</span>
                        )}
                        <span className="ml-auto text-xs text-muted-foreground shrink-0">{timeAgo(item.receivedAt)}</span>
                      </div>

                      {/* Match suggestion */}
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-medium ${
                          matchVariant === "ready" ? "text-emerald-700 dark:text-emerald-400" :
                          matchVariant === "attention" ? "text-amber-700 dark:text-amber-400" :
                          "text-red-700 dark:text-red-400"
                        }`}>
                          {matchText}
                        </span>
                        <button
                          className="text-xs text-primary hover:underline"
                          onClick={() => openMatchDialog(item.id)}
                        >
                          {override || READY_TYPES.has(item.matchType) ? "Change" : "Assign match"}
                        </button>
                      </div>

                      {/* Body */}
                      <div className="text-sm text-muted-foreground">
                        <p className="leading-relaxed">
                          {isExpanded ? item.body : item.body.slice(0, 120)}
                          {item.body.length > 120 && (
                            <button
                              className="ml-1 text-primary hover:underline inline-flex items-center gap-0.5"
                              onClick={() => setExpanded(isExpanded ? null : item.id)}
                            >
                              {isExpanded
                                ? <><ChevronUp className="w-3 h-3" /> less</>
                                : <><ChevronDown className="w-3 h-3" /> more</>}
                            </button>
                          )}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 mt-3 ml-7">
                    <Button
                      size="sm"
                      disabled={!ready || approving}
                      onClick={() => handleApprove(item)}
                      className="h-7 text-xs"
                    >
                      {approving ? "Routing…" : <><Check className="w-3 h-3 mr-1" /> Approve</>}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => openMatchDialog(item.id)}
                    >
                      Change Match
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs text-muted-foreground hover:text-destructive ml-auto"
                      disabled={dismissing}
                      onClick={() => dismissMutation.mutate(item.id)}
                    >
                      <X className="w-3 h-3 mr-1" /> Dismiss
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Match selection dialog */}
      <Dialog open={matchDialogId !== null} onOpenChange={open => { if (!open) setMatchDialogId(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Assign Match</DialogTitle>
          </DialogHeader>
          {dialogItem && (
            <div className="space-y-3">
              <div className="rounded-md bg-muted/50 border px-3 py-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{dialogItem.sender}</span>
                {dialogItem.subject && <> · {dialogItem.subject}</>}
              </div>

              {/* Tab switcher */}
              <div className="flex gap-2">
                <button
                  onClick={() => { setMatchTab("leads"); setSearch(""); }}
                  className={`flex-1 py-1.5 rounded-md text-sm font-medium border transition-colors ${matchTab === "leads" ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted border-border"}`}
                >
                  Leads
                </button>
                <button
                  onClick={() => { setMatchTab("referrals"); setSearch(""); }}
                  className={`flex-1 py-1.5 rounded-md text-sm font-medium border transition-colors ${matchTab === "referrals" ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted border-border"}`}
                >
                  Referrals
                </button>
              </div>

              {/* Search */}
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                <Input
                  className="pl-7 h-8 text-sm"
                  placeholder={matchTab === "leads" ? "Search leads…" : "Search referrals…"}
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>

              {/* List */}
              <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
                {matchTab === "leads" ? (
                  filteredLeads.length === 0
                    ? <p className="text-xs text-muted-foreground text-center py-4">No leads found</p>
                    : filteredLeads.slice(0, 50).map(lead => {
                        const l = lead as { id: number; firstName?: string; lastName?: string; email?: string; phone?: string };
                        const selected = pendingOverride?.leadId === l.id;
                        return (
                          <button
                            key={l.id}
                            onClick={() => setPendingOverride({ leadId: l.id, label: `Lead: ${l.firstName ?? ""} ${l.lastName ?? ""}`.trim() })}
                            className={`w-full text-left rounded-md px-3 py-2 text-sm transition-colors ${selected ? "bg-primary/10 border border-primary/30" : "hover:bg-muted border border-transparent"}`}
                          >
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
                        const r = ref as { id: number; clientFirstName?: string; clientLastName?: string; clientEmail?: string; clientPhone?: string };
                        const selected = pendingOverride?.referralId === r.id;
                        return (
                          <button
                            key={r.id}
                            onClick={() => setPendingOverride({ referralId: r.id, label: `Referral: ${r.clientFirstName ?? ""} ${r.clientLastName ?? ""}`.trim() })}
                            className={`w-full text-left rounded-md px-3 py-2 text-sm transition-colors ${selected ? "bg-primary/10 border border-primary/30" : "hover:bg-muted border border-transparent"}`}
                          >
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
            <Button size="sm" disabled={!pendingOverride} onClick={confirmOverride}>
              <Check className="w-3.5 h-3.5 mr-1" /> Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
