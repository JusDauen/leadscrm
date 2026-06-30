import { useState } from "react";
import {
  Phone, Mail, User, MessageSquare, Calendar, ArrowRight,
  Plus, Search, Edit, Trash2, CheckCircle2, Clock, XCircle,
  PhoneCall, PhoneOutgoing, CalendarCheck, StickyNote, TrendingUp,
  ChevronRight, Send, ListChecks, CheckCheck, RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  useListLeads,
  getListLeadsQueryKey,
  useGetLead,
  getGetLeadQueryKey,
  useCreateLead,
  useUpdateLead,
  useDeleteLead,
  useAddLeadActivity,
  useConvertLeadToReferral,
  useListReferralSources,
  useListContacts,
  useSendMessageToLead,
  useListPlanTemplates,
  useAssignPlanTemplate,
  useListFollowUpPlans,
  getListFollowUpPlansQueryKey,
  useCompleteFollowUpStep,
  useUncompleteFollowUpStep,
  type Lead,
  type FollowUpPlan,
  type FollowUpStep,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";
import { useSession } from "@/context/SessionContext";
import { format, parseISO } from "date-fns";

// ── Stage config ──────────────────────────────────────────────────────────────

const STAGES = [
  { key: "new",             label: "New",             color: "bg-slate-100 text-slate-700 border-slate-200" },
  { key: "contacted",       label: "Contacted",       color: "bg-blue-100 text-blue-700 border-blue-200" },
  { key: "qualifying",      label: "Qualifying",      color: "bg-violet-100 text-violet-700 border-violet-200" },
  { key: "appointment_set", label: "Appt. Set",       color: "bg-amber-100 text-amber-700 border-amber-200" },
  { key: "ready",           label: "Ready",           color: "bg-green-100 text-green-700 border-green-200" },
  { key: "converted",       label: "Converted",       color: "bg-emerald-100 text-emerald-700 border-emerald-200" },
  { key: "lost",            label: "Lost",            color: "bg-red-100 text-red-700 border-red-200" },
] as const;

type StageKey = typeof STAGES[number]["key"];
type FilterStage = StageKey | "all";

const STAGE_MAP = Object.fromEntries(STAGES.map(s => [s.key, s])) as Record<StageKey, typeof STAGES[number]>;

const ACTIVITY_ICONS: Record<string, React.ElementType> = {
  note: StickyNote,
  call: PhoneCall,
  email: Mail,
  appointment: CalendarCheck,
  stage_change: TrendingUp,
};

const FILE_TYPES = ["unknown", "buyer", "seller", "buyer & seller"];

const ACTIVITY_TYPES = [
  { value: "note",        label: "Note" },
  { value: "call",        label: "Call" },
  { value: "email",       label: "Email" },
  { value: "appointment", label: "Appointment" },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function fullName(lead: Lead) {
  return [lead.firstName, lead.lastName].filter(Boolean).join(" ") || "Unknown";
}

function initials(lead: Lead) {
  const f = lead.firstName?.[0] ?? "";
  const l = lead.lastName?.[0] ?? "";
  return (f + l).toUpperCase() || "?";
}

function StageBadge({ stage }: { stage: string }) {
  const cfg = STAGE_MAP[stage as StageKey];
  if (!cfg) return <Badge variant="outline">{stage}</Badge>;
  return <Badge variant="outline" className={cfg.color}>{cfg.label}</Badge>;
}

// ── Message templates ─────────────────────────────────────────────────────────

const LEAD_MESSAGE_TEMPLATES = [
  {
    label: "Initial Outreach",
    subject: "Connecting with you about your real estate needs",
    body: "Hi {leadName},\n\nI wanted to reach out and introduce myself. I'm here to help guide you through your real estate journey. When would be a good time to connect for a quick call?\n\nLooking forward to hearing from you!",
  },
  {
    label: "Follow-up Check-in",
    subject: "Checking in — any questions?",
    body: "Hi {leadName},\n\nI just wanted to follow up and see if you have any questions or if there's anything I can help you with. The market has been active and I'd love to keep you informed.\n\nFeel free to reach out anytime!",
  },
  {
    label: "Market Update",
    subject: "Quick market update for you",
    body: "Hi {leadName},\n\nI wanted to share a quick update on the local real estate market. There are some great opportunities available right now that might interest you.\n\nWould you like to schedule a time to chat about what's out there?",
  },
  {
    label: "Ready to Move Forward?",
    subject: "Ready to take the next step?",
    body: "Hi {leadName},\n\nI've been thinking about your situation and wanted to check in — are you ready to take the next step toward buying or selling? I'd love to help make the process as smooth as possible for you.\n\nLet me know how I can help!",
  },
  { label: "Custom message…", subject: "", body: "" },
];

// ── Main component ────────────────────────────────────────────────────────────

export default function LeadPipeline() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const { session } = useSession();
  const isAdmin = session?.role === "admin";

  const [filterStage, setFilterStage] = useState<FilterStage>("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  // dialogs
  const [showCreate, setShowCreate] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showConvert, setShowConvert] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [activityType, setActivityType] = useState("note");
  const [activityContent, setActivityContent] = useState("");

  // send message dialog
  const [showSendMsg, setShowSendMsg] = useState(false);
  const [msgChannel, setMsgChannel] = useState<"email" | "sms">("email");
  const [msgTemplateIdx, setMsgTemplateIdx] = useState(0);
  const [msgSubject, setMsgSubject] = useState("");
  const [msgBody, setMsgBody] = useState("");

  // cadence state
  const [showAssignCadence, setShowAssignCadence] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");

  const stageParam = filterStage !== "all" ? { stage: filterStage } : undefined;
  const { data: leads = [], isLoading } = useListLeads(stageParam);
  const { data: detail, refetch: refetchDetail } = useGetLead(selectedId ?? 0, {
    query: { enabled: selectedId !== null, queryKey: getGetLeadQueryKey(selectedId ?? 0) },
  });
  const { data: referralSources = [] } = useListReferralSources();
  const { data: allContacts = [] } = useListContacts();

  const createLead = useCreateLead();
  const updateLead = useUpdateLead();
  const deleteLead = useDeleteLead();
  const addActivity = useAddLeadActivity();
  const convertLead = useConvertLeadToReferral();
  const sendMessage = useSendMessageToLead();

  // cadence queries & mutations
  const { data: planTemplates = [] } = useListPlanTemplates();
  const leadPlansParams = selectedId ? { leadId: selectedId } : {};
  const { data: leadPlans = [], refetch: refetchPlans } = useListFollowUpPlans(
    leadPlansParams,
    { query: { enabled: selectedId !== null, queryKey: getListFollowUpPlansQueryKey(leadPlansParams) } }
  );
  const activePlan: FollowUpPlan | undefined = (leadPlans as FollowUpPlan[]).find(
    (p: FollowUpPlan) => p.status === "active"
  ) ?? (leadPlans as FollowUpPlan[])[0];

  const assignTemplate = useAssignPlanTemplate();
  const completeStep = useCompleteFollowUpStep();
  const uncompleteStep = useUncompleteFollowUpStep();

  const agents = allContacts.filter((c: any) => c.type === "agent");

  // ── Form state ──────────────────────────────────────────────────────────────

  const blankForm = {
    firstName: "", lastName: "", email: "", phone: "",
    fileType: "unknown", assignedStaff: "", nextFollowUpAt: "", notes: "", stage: "new" as StageKey,
  };
  const [form, setForm] = useState(blankForm);

  const blankConvert = { referralSourceId: "", agentId: "", notes: "" };
  const [convertForm, setConvertForm] = useState(blankConvert);

  // ── Invalidation ────────────────────────────────────────────────────────────

  function invalidateAll() {
    qc.invalidateQueries({ queryKey: getListLeadsQueryKey() });
    qc.invalidateQueries({ queryKey: getListLeadsQueryKey(stageParam) });
    if (selectedId) qc.invalidateQueries({ queryKey: getGetLeadQueryKey(selectedId) });
  }

  // ── Filtered list ───────────────────────────────────────────────────────────

  const filtered = leads.filter((l: Lead) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      fullName(l).toLowerCase().includes(q) ||
      (l.email ?? "").toLowerCase().includes(q) ||
      (l.phone ?? "").toLowerCase().includes(q) ||
      (l.assignedStaff ?? "").toLowerCase().includes(q)
    );
  });

  // ── Handlers ────────────────────────────────────────────────────────────────

  function openCreate() { setForm(blankForm); setShowCreate(true); }

  function openEdit() {
    if (!detail) return;
    setForm({
      firstName: detail.firstName ?? "",
      lastName: detail.lastName ?? "",
      email: detail.email ?? "",
      phone: detail.phone ?? "",
      fileType: detail.fileType ?? "unknown",
      assignedStaff: detail.assignedStaff ?? "",
      nextFollowUpAt: detail.nextFollowUpAt
        ? detail.nextFollowUpAt.slice(0, 16)
        : "",
      notes: detail.notes ?? "",
      stage: (detail.stage as StageKey) ?? "new",
    });
    setShowEdit(true);
  }

  async function handleCreate() {
    await createLead.mutateAsync({
      data: {
        ...form,
        nextFollowUpAt: form.nextFollowUpAt || undefined,
      },
    });
    setShowCreate(false);
    invalidateAll();
    toast({ title: "Lead created" });
  }

  async function handleEdit() {
    if (!selectedId) return;
    await updateLead.mutateAsync({
      id: selectedId,
      data: {
        ...form,
        nextFollowUpAt: form.nextFollowUpAt || undefined,
      },
    });
    setShowEdit(false);
    invalidateAll();
    toast({ title: "Lead updated" });
  }

  async function handleStageChange(id: number, stage: StageKey) {
    await updateLead.mutateAsync({ id, data: { stage } });
    invalidateAll();
    toast({ title: `Stage → ${STAGE_MAP[stage]?.label ?? stage}` });
  }

  async function handleDelete() {
    if (!deleteId) return;
    await deleteLead.mutateAsync({ id: deleteId });
    if (selectedId === deleteId) setSelectedId(null);
    setDeleteId(null);
    invalidateAll();
    toast({ title: "Lead deleted" });
  }

  async function handleAddActivity() {
    if (!selectedId || !activityContent.trim()) return;
    await addActivity.mutateAsync({
      id: selectedId,
      data: { type: activityType as any, content: activityContent.trim() },
    });
    setActivityContent("");
    setActivityType("note");
    invalidateAll();
    refetchDetail();
  }

  function openSendMsg() {
    const idx = 0;
    const tpl = LEAD_MESSAGE_TEMPLATES[idx];
    const name = detail ? fullName(detail) : "there";
    setMsgTemplateIdx(idx);
    setMsgChannel("email");
    setMsgSubject(tpl.subject);
    setMsgBody(tpl.body.replace(/\{leadName\}/g, name));
    setShowSendMsg(true);
  }

  function applyTemplate(idx: number) {
    const tpl = LEAD_MESSAGE_TEMPLATES[idx];
    const name = detail ? fullName(detail) : "there";
    setMsgTemplateIdx(idx);
    if (tpl.subject || idx < LEAD_MESSAGE_TEMPLATES.length - 1) setMsgSubject(tpl.subject);
    if (tpl.body) setMsgBody(tpl.body.replace(/\{leadName\}/g, name));
    else if (idx === LEAD_MESSAGE_TEMPLATES.length - 1) { setMsgSubject(""); setMsgBody(""); }
  }

  // ── Cadence handlers ────────────────────────────────────────────────────────

  async function handleAssignCadence() {
    if (!selectedId || !selectedTemplateId) return;
    try {
      await assignTemplate.mutateAsync({
        id: Number(selectedTemplateId),
        data: { leadId: selectedId, startDate: new Date().toISOString() },
      });
      setShowAssignCadence(false);
      setSelectedTemplateId("");
      refetchPlans();
      toast({ title: "Cadence assigned" });
    } catch {
      toast({ title: "Failed to assign cadence", variant: "destructive" });
    }
  }

  async function handleCompleteStep(stepId: number) {
    try {
      await completeStep.mutateAsync({ id: stepId, data: {} });
      refetchPlans();
      toast({ title: "Step marked complete" });
    } catch {
      toast({ title: "Failed to complete step", variant: "destructive" });
    }
  }

  async function handleUncompleteStep(stepId: number) {
    try {
      await uncompleteStep.mutateAsync({ id: stepId });
      refetchPlans();
    } catch {
      toast({ title: "Failed to undo step", variant: "destructive" });
    }
  }

  async function handleSendMsg() {
    if (!selectedId || !msgBody.trim()) return;
    try {
      await sendMessage.mutateAsync({
        id: selectedId,
        data: { channel: msgChannel, subject: msgChannel === "email" ? msgSubject : undefined, body: msgBody },
      });
      setShowSendMsg(false);
      invalidateAll();
      refetchDetail();
      toast({ title: `${msgChannel === "email" ? "Email" : "SMS"} sent` });
    } catch {
      toast({ title: "Failed to send message", variant: "destructive" });
    }
  }

  async function handleConvert() {
    if (!selectedId || !convertForm.referralSourceId) return;
    const result = await convertLead.mutateAsync({
      id: selectedId,
      data: {
        referralSourceId: Number(convertForm.referralSourceId),
        agentId: convertForm.agentId ? Number(convertForm.agentId) : undefined,
        notes: convertForm.notes || undefined,
      },
    });
    setShowConvert(false);
    invalidateAll();
    toast({ title: "Converted to referral!", description: "Opening referral…" });
    setTimeout(() => navigate(`/referrals/${result.referralId}`), 500);
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="flex h-full overflow-hidden">
      {/* ── Left panel: list ── */}
      <div className="w-80 flex flex-col border-r bg-white shrink-0">
        {/* Header */}
        <div className="p-4 border-b space-y-3">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-semibold">Lead Pipeline</h1>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4 mr-1" /> Add Lead
            </Button>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search leads…"
              className="pl-9 h-8 text-sm"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        {/* Stage filter tabs */}
        <div className="flex gap-1 px-3 py-2 border-b overflow-x-auto">
          {(["all", ...STAGES.map(s => s.key)] as FilterStage[]).map(s => (
            <button
              key={s}
              onClick={() => setFilterStage(s)}
              className={`px-2 py-1 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                filterStage === s
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              {s === "all" ? "All" : STAGE_MAP[s as StageKey]?.label}
            </button>
          ))}
        </div>

        {/* Lead list */}
        <div className="flex-1 overflow-y-auto">
          {isLoading && (
            <div className="p-4 text-sm text-muted-foreground">Loading…</div>
          )}
          {!isLoading && filtered.length === 0 && (
            <div className="p-6 text-center text-sm text-muted-foreground">
              No leads found.
            </div>
          )}
          {filtered.map((lead: Lead) => (
            <button
              key={lead.id}
              onClick={() => setSelectedId(lead.id)}
              className={`w-full text-left px-4 py-3 border-b hover:bg-muted/50 transition-colors ${
                selectedId === lead.id ? "bg-muted" : ""
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-primary/10 text-primary text-xs font-semibold flex items-center justify-center shrink-0">
                  {initials(lead)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm truncate">{fullName(lead)}</div>
                  <div className="flex items-center gap-1 mt-0.5">
                    <StageBadge stage={lead.stage} />
                    {lead.fileType && lead.fileType !== "unknown" && (
                      <span className="text-xs text-muted-foreground capitalize">{lead.fileType}</span>
                    )}
                  </div>
                </div>
              </div>
              {lead.assignedStaff && (
                <div className="mt-1 text-xs text-muted-foreground pl-11">
                  Staff: {lead.assignedStaff}
                </div>
              )}
              {lead.nextFollowUpAt && (
                <div className="mt-0.5 text-xs text-amber-600 pl-11 flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  Follow-up: {format(parseISO(lead.nextFollowUpAt), "MMM d")}
                </div>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ── Right panel: detail ── */}
      <div className="flex-1 overflow-y-auto bg-gray-50">
        {!selectedId ? (
          <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
            Select a lead to view details
          </div>
        ) : !detail ? (
          <div className="p-6 text-muted-foreground text-sm">Loading…</div>
        ) : (
          <div className="max-w-2xl mx-auto p-6 space-y-5">
            {/* ── Lead header ── */}
            <Card>
              <CardContent className="pt-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-primary/10 text-primary text-lg font-bold flex items-center justify-center">
                      {initials(detail)}
                    </div>
                    <div>
                      <h2 className="text-xl font-semibold">{fullName(detail)}</h2>
                      <StageBadge stage={detail.stage} />
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0 flex-wrap">
                    <Button size="sm" variant="outline" onClick={openEdit}>
                      <Edit className="h-4 w-4 mr-1" /> Edit
                    </Button>
                    {isAdmin && (
                      <Button size="sm" variant="outline" onClick={openSendMsg}>
                        <Send className="h-4 w-4 mr-1" /> Message
                      </Button>
                    )}
                    {detail.stage !== "converted" && (
                      <Button size="sm" onClick={() => { setConvertForm(blankConvert); setShowConvert(true); }}>
                        <ArrowRight className="h-4 w-4 mr-1" /> Convert
                      </Button>
                    )}
                    {detail.stage === "converted" && detail.convertedReferralId && (
                      <Button size="sm" variant="outline" onClick={() => navigate(`/referrals/${detail.convertedReferralId}`)}>
                        <ChevronRight className="h-4 w-4 mr-1" /> View Referral
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDeleteId(detail.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Contact info */}
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  {detail.email && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Mail className="h-4 w-4 shrink-0" />
                      <a href={`mailto:${detail.email}`} className="truncate hover:text-foreground">{detail.email}</a>
                    </div>
                  )}
                  {detail.phone && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Phone className="h-4 w-4 shrink-0" />
                      <a href={`tel:${detail.phone}`} className="hover:text-foreground">{detail.phone}</a>
                    </div>
                  )}
                  {detail.fileType && detail.fileType !== "unknown" && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <TrendingUp className="h-4 w-4 shrink-0" />
                      <span className="capitalize">{detail.fileType}</span>
                    </div>
                  )}
                  {detail.assignedStaff && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <User className="h-4 w-4 shrink-0" />
                      <span>{detail.assignedStaff}</span>
                    </div>
                  )}
                  {detail.nextFollowUpAt && (
                    <div className="flex items-center gap-2 text-amber-600">
                      <Calendar className="h-4 w-4 shrink-0" />
                      <span>Follow-up: {format(parseISO(detail.nextFollowUpAt), "MMM d, yyyy h:mm a")}</span>
                    </div>
                  )}
                </div>

                {detail.notes && (
                  <div className="mt-3 p-3 bg-muted rounded text-sm">
                    <div className="font-medium mb-1 text-xs uppercase tracking-wide text-muted-foreground">Notes</div>
                    <p className="whitespace-pre-wrap">{detail.notes}</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* ── Stage advancement ── */}
            {detail.stage !== "converted" && detail.stage !== "lost" && (
              <Card>
                <CardContent className="pt-4 pb-4">
                  <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-3">Move Stage</div>
                  <div className="flex flex-wrap gap-2">
                    {STAGES.filter(s => s.key !== detail.stage && s.key !== "converted").map(s => (
                      <button
                        key={s.key}
                        onClick={() => handleStageChange(detail.id, s.key)}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors hover:opacity-80 ${s.color}`}
                      >
                        → {s.label}
                      </button>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* ── Log activity ── */}
            <Card>
              <CardContent className="pt-4">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-3">Log Activity</div>
                <div className="flex gap-2 mb-2">
                  {ACTIVITY_TYPES.map(t => (
                    <button
                      key={t.value}
                      onClick={() => setActivityType(t.value)}
                      className={`px-3 py-1 rounded text-xs font-medium border transition-colors ${
                        activityType === t.value
                          ? "bg-primary text-primary-foreground border-primary"
                          : "border-border hover:bg-muted"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <Textarea
                  placeholder={`Add ${activityType} note…`}
                  rows={2}
                  value={activityContent}
                  onChange={e => setActivityContent(e.target.value)}
                  className="text-sm"
                />
                <Button
                  size="sm"
                  className="mt-2"
                  disabled={!activityContent.trim() || addActivity.isPending}
                  onClick={handleAddActivity}
                >
                  <Plus className="h-4 w-4 mr-1" /> Log
                </Button>
              </CardContent>
            </Card>

            {/* ── Follow-up cadence ── */}
            <Card>
              <CardContent className="pt-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <ListChecks className="h-4 w-4 text-muted-foreground" />
                    <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Follow-up Cadence</span>
                  </div>
                  {isAdmin && !activePlan && (
                    <Button size="sm" variant="outline" onClick={() => { setSelectedTemplateId(""); setShowAssignCadence(true); }}>
                      <Plus className="h-3.5 w-3.5 mr-1" /> Assign Cadence
                    </Button>
                  )}
                  {isAdmin && activePlan && (
                    <Button size="sm" variant="ghost" onClick={() => { setSelectedTemplateId(""); setShowAssignCadence(true); }}>
                      <Plus className="h-3.5 w-3.5 mr-1" /> Reassign
                    </Button>
                  )}
                </div>

                {!activePlan ? (
                  <p className="text-sm text-muted-foreground italic">
                    No cadence assigned yet.{isAdmin ? ' Use "Assign Cadence" to start a follow-up plan.' : ""}
                  </p>
                ) : (
                  <div>
                    {/* Plan header */}
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <div className="font-medium text-sm">{activePlan.title}</div>
                        <div className="text-xs text-muted-foreground mt-0.5">
                          {activePlan.completedSteps} of {activePlan.totalSteps} steps complete
                          {activePlan.startDate && (
                            <> · started {format(new Date(activePlan.startDate), "MMM d")}</>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {activePlan.status === "completed" ? (
                          <Badge variant="outline" className="bg-green-100 text-green-700 border-green-200">
                            <CheckCheck className="h-3 w-3 mr-1" /> Complete
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="bg-blue-100 text-blue-700 border-blue-200">
                            Active
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div className="w-full bg-muted rounded-full h-1.5 mb-4">
                      <div
                        className="bg-primary rounded-full h-1.5 transition-all"
                        style={{ width: `${activePlan.totalSteps > 0 ? (activePlan.completedSteps / activePlan.totalSteps) * 100 : 0}%` }}
                      />
                    </div>

                    {/* Steps grouped by phase */}
                    {(() => {
                      const steps = activePlan.steps as FollowUpStep[];
                      const phases: Record<string, FollowUpStep[]> = {};
                      for (const step of steps) {
                        const phase = step.phase ?? "Steps";
                        if (!phases[phase]) phases[phase] = [];
                        phases[phase].push(step);
                      }
                      return Object.entries(phases).map(([phase, phaseSteps]) => (
                        <div key={phase} className="mb-4">
                          <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-primary/40 inline-block" />
                            {phase}
                          </div>
                          <div className="space-y-1.5">
                            {phaseSteps.map((step: FollowUpStep) => {
                              const done = step.status === "completed";
                              return (
                                <div
                                  key={step.id}
                                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border transition-colors ${
                                    done ? "bg-muted/40 border-muted" : "bg-white border-border hover:border-primary/30"
                                  }`}
                                >
                                  <button
                                    onClick={() => done ? handleUncompleteStep(step.id) : handleCompleteStep(step.id)}
                                    disabled={completeStep.isPending || uncompleteStep.isPending}
                                    className={`mt-0.5 shrink-0 w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center transition-colors ${
                                      done
                                        ? "border-green-500 bg-green-500 text-white"
                                        : "border-muted-foreground/40 hover:border-primary"
                                    }`}
                                    style={{ width: 18, height: 18 }}
                                    title={done ? "Mark incomplete" : "Mark complete"}
                                  >
                                    {done && <CheckCheck className="h-2.5 w-2.5" />}
                                  </button>
                                  <div className="flex-1 min-w-0">
                                    <div className={`text-sm leading-snug ${done ? "line-through text-muted-foreground" : ""}`}>
                                      {step.touchNumber && (
                                        <span className="text-xs font-semibold text-muted-foreground mr-1">#{step.touchNumber}</span>
                                      )}
                                      {step.title}
                                    </div>
                                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                      {step.channel && (
                                        <span className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{step.channel}</span>
                                      )}
                                      {step.scheduledSendDate && (
                                        <span className="text-xs text-muted-foreground">
                                          Day {step.dayOffset}
                                          {" · "}
                                          {format(new Date(step.scheduledSendDate), "MMM d")}
                                        </span>
                                      )}
                                      {done && step.completedByName && (
                                        <span className="text-xs text-green-700">✓ {step.completedByName}</span>
                                      )}
                                    </div>
                                    {step.notes && !done && (
                                      <p className="text-xs text-muted-foreground mt-1 italic">{step.notes}</p>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* ── Activity timeline ── */}
            {detail.activities && detail.activities.length > 0 && (
              <Card>
                <CardContent className="pt-4">
                  <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-3">Activity Timeline</div>
                  <div className="space-y-3">
                    {detail.activities.map((a: any) => {
                      const Icon = ACTIVITY_ICONS[a.type] ?? StickyNote;
                      return (
                        <div key={a.id} className="flex gap-3">
                          <div className="mt-0.5 w-7 h-7 rounded-full bg-muted flex items-center justify-center shrink-0">
                            <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                          </div>
                          <div className="flex-1">
                            <div className="text-sm">{a.content}</div>
                            <div className="text-xs text-muted-foreground mt-0.5">
                              {a.createdBy && <span>{a.createdBy} · </span>}
                              {format(parseISO(a.createdAt), "MMM d, h:mm a")}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>

      {/* ── Create Lead Dialog ── */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add New Lead</DialogTitle>
          </DialogHeader>
          <LeadForm form={form} setForm={setForm} agents={agents} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={createLead.isPending}>Create Lead</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Edit Lead Dialog ── */}
      <Dialog open={showEdit} onOpenChange={setShowEdit}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Lead</DialogTitle>
          </DialogHeader>
          <LeadForm form={form} setForm={setForm} agents={agents} showStage />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEdit(false)}>Cancel</Button>
            <Button onClick={handleEdit} disabled={updateLead.isPending}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Convert Dialog ── */}
      <Dialog open={showConvert} onOpenChange={setShowConvert}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Convert to Referral</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label>Referral Source <span className="text-destructive">*</span></Label>
              <Select value={convertForm.referralSourceId} onValueChange={v => setConvertForm(f => ({ ...f, referralSourceId: v }))}>
                <SelectTrigger><SelectValue placeholder="Select source…" /></SelectTrigger>
                <SelectContent>
                  {referralSources.map((s: any) => (
                    <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Assign Agent (optional)</Label>
              <Select value={convertForm.agentId} onValueChange={v => setConvertForm(f => ({ ...f, agentId: v }))}>
                <SelectTrigger><SelectValue placeholder="No agent yet…" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No agent yet</SelectItem>
                  {agents.map((a: any) => (
                    <SelectItem key={a.id} value={String(a.id)}>
                      {a.firstName} {a.lastName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Notes (optional)</Label>
              <Textarea
                placeholder="Any notes for the referral…"
                rows={2}
                value={convertForm.notes}
                onChange={e => setConvertForm(f => ({ ...f, notes: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowConvert(false)}>Cancel</Button>
            <Button
              onClick={handleConvert}
              disabled={!convertForm.referralSourceId || convertForm.referralSourceId === "none" || convertLead.isPending}
            >
              <ArrowRight className="h-4 w-4 mr-1" /> Convert
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Send Message Dialog ── */}
      <Dialog open={showSendMsg} onOpenChange={setShowSendMsg}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Send Message to {detail ? fullName(detail) : "Lead"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {/* Channel picker */}
            <div className="flex gap-2">
              {(["email", "sms"] as const).map(ch => (
                <button
                  key={ch}
                  onClick={() => setMsgChannel(ch)}
                  className={`px-4 py-1.5 rounded text-sm font-medium border transition-colors ${
                    msgChannel === ch
                      ? "bg-primary text-primary-foreground border-primary"
                      : "border-border hover:bg-muted"
                  }`}
                >
                  {ch === "email" ? "📧 Email" : "💬 SMS / Text"}
                </button>
              ))}
            </div>
            {/* Contact info warning */}
            {msgChannel === "email" && detail && !detail.email && (
              <p className="text-xs text-destructive bg-destructive/10 px-3 py-2 rounded">
                No email address on file for this lead. Add one by editing the lead first.
              </p>
            )}
            {msgChannel === "sms" && detail && !detail.phone && (
              <p className="text-xs text-destructive bg-destructive/10 px-3 py-2 rounded">
                No phone number on file for this lead. Add one by editing the lead first.
              </p>
            )}
            {/* Template selector */}
            <div className="space-y-1">
              <Label>Template</Label>
              <Select
                value={String(msgTemplateIdx)}
                onValueChange={v => applyTemplate(Number(v))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LEAD_MESSAGE_TEMPLATES.map((t, i) => (
                    <SelectItem key={i} value={String(i)}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {/* Subject (email only) */}
            {msgChannel === "email" && (
              <div className="space-y-1">
                <Label>Subject</Label>
                <Input
                  value={msgSubject}
                  onChange={e => setMsgSubject(e.target.value)}
                  placeholder="Subject line…"
                />
              </div>
            )}
            {/* Body */}
            <div className="space-y-1">
              <Label>Message</Label>
              <Textarea
                rows={6}
                value={msgBody}
                onChange={e => setMsgBody(e.target.value)}
                placeholder="Write your message…"
                className="text-sm"
              />
              {msgChannel === "sms" && (
                <p className={`text-xs text-right ${msgBody.length > 160 ? "text-amber-600" : "text-muted-foreground"}`}>
                  {msgBody.length} chars {msgBody.length > 160 ? `(${Math.ceil(msgBody.length / 160)} segments)` : ""}
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSendMsg(false)}>Cancel</Button>
            <Button
              onClick={handleSendMsg}
              disabled={
                !msgBody.trim() ||
                sendMessage.isPending ||
                (msgChannel === "email" && !detail?.email) ||
                (msgChannel === "sms" && !detail?.phone)
              }
            >
              <Send className="h-4 w-4 mr-1" />
              {sendMessage.isPending ? "Sending…" : `Send ${msgChannel === "email" ? "Email" : "SMS"}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Assign Cadence Dialog ── */}
      <Dialog open={showAssignCadence} onOpenChange={setShowAssignCadence}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Assign Follow-up Cadence</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label>Cadence Template <span className="text-destructive">*</span></Label>
              <Select value={selectedTemplateId} onValueChange={setSelectedTemplateId}>
                <SelectTrigger><SelectValue placeholder="Select a cadence…" /></SelectTrigger>
                <SelectContent>
                  {(planTemplates as any[]).map((t: any) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      {t.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedTemplateId && (
                <p className="text-xs text-muted-foreground mt-1">
                  {(planTemplates as any[]).find((t: any) => String(t.id) === selectedTemplateId)?.description}
                </p>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              The cadence starts today. Steps will be scheduled based on day offsets from the start date.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAssignCadence(false)}>Cancel</Button>
            <Button
              onClick={handleAssignCadence}
              disabled={!selectedTemplateId || assignTemplate.isPending}
            >
              <ListChecks className="h-4 w-4 mr-1" />
              {assignTemplate.isPending ? "Assigning…" : "Assign Cadence"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete Alert ── */}
      <AlertDialog open={deleteId !== null} onOpenChange={o => { if (!o) setDeleteId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Lead?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the lead and all its activity history. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ── Lead form (shared between create/edit) ────────────────────────────────────

interface LeadFormProps {
  form: {
    firstName: string; lastName: string; email: string; phone: string;
    fileType: string; assignedStaff: string; nextFollowUpAt: string;
    notes: string; stage: string;
  };
  setForm: React.Dispatch<React.SetStateAction<any>>;
  agents: any[];
  showStage?: boolean;
}

function LeadForm({ form, setForm, agents, showStage }: LeadFormProps) {
  function set(field: string) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f: any) => ({ ...f, [field]: e.target.value }));
  }

  return (
    <div className="space-y-3 py-2">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>First Name</Label>
          <Input value={form.firstName} onChange={set("firstName")} placeholder="Jane" />
        </div>
        <div className="space-y-1">
          <Label>Last Name</Label>
          <Input value={form.lastName} onChange={set("lastName")} placeholder="Smith" />
        </div>
      </div>
      <div className="space-y-1">
        <Label>Email</Label>
        <Input type="email" value={form.email} onChange={set("email")} placeholder="jane@example.com" />
      </div>
      <div className="space-y-1">
        <Label>Phone</Label>
        <Input value={form.phone} onChange={set("phone")} placeholder="(208) 555-0100" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>File Type</Label>
          <Select value={form.fileType} onValueChange={v => setForm((f: any) => ({ ...f, fileType: v }))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {FILE_TYPES.map(t => <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {showStage && (
          <div className="space-y-1">
            <Label>Stage</Label>
            <Select value={form.stage} onValueChange={v => setForm((f: any) => ({ ...f, stage: v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {STAGES.map(s => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      <div className="space-y-1">
        <Label>Assigned Staff</Label>
        <Select value={form.assignedStaff || "none"} onValueChange={v => setForm((f: any) => ({ ...f, assignedStaff: v === "none" ? "" : v }))}>
          <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Unassigned</SelectItem>
            {agents.map((a: any) => (
              <SelectItem key={a.id} value={`${a.firstName} ${a.lastName}`}>
                {a.firstName} {a.lastName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label>Next Follow-up</Label>
        <Input type="datetime-local" value={form.nextFollowUpAt} onChange={set("nextFollowUpAt")} />
      </div>
      <div className="space-y-1">
        <Label>Notes</Label>
        <Textarea rows={2} value={form.notes} onChange={set("notes")} placeholder="Any notes about this lead…" />
      </div>
    </div>
  );
}
