import { useState } from "react";
import { useLocation } from "wouter";
import {
  ListChecks, Plus, ChevronDown, ChevronUp, CheckCircle2, Circle,
  Trash2, ExternalLink, X, MessageCircle, LayoutTemplate, ClipboardList, CalendarClock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  useListFollowUpPlans,
  getListFollowUpPlansQueryKey,
  useCreateFollowUpPlan,
  useDeleteFollowUpPlan,
  useCompleteFollowUpStep,
  useUncompleteFollowUpStep,
  useListReferrals,
  useListContacts,
  useSendMilestoneReminderSms,
  useListPlanTemplates,
  getListPlanTemplatesQueryKey,
  useCreatePlanTemplate,
  useDeletePlanTemplate,
  useAssignPlanTemplate,
  type PlanTemplateInputStepsItemPipelineStage,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

type MainTab = "plans" | "templates";
type StatusFilter = "all" | "active" | "completed" | "cancelled";

const planSchema = z.object({
  title: z.string().min(1, "Required"),
  description: z.string().optional(),
  referralId: z.string().optional(),
  contactId: z.string().optional(),
});
type PlanFormData = z.infer<typeof planSchema>;

const templateSchema = z.object({
  title: z.string().min(1, "Required"),
  description: z.string().optional(),
});
type TemplateFormData = z.infer<typeof templateSchema>;

const statusConfig: Record<string, { label: string; cls: string }> = {
  active: { label: "Active", cls: "bg-blue-100 text-blue-700" },
  completed: { label: "Completed", cls: "bg-green-100 text-green-700" },
  cancelled: { label: "Cancelled", cls: "bg-gray-100 text-gray-500" },
};

export default function FollowUpPlans() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [mainTab, setMainTab] = useState<MainTab>("templates");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [steps, setSteps] = useState<{ title: string; scheduledSendDate: string }[]>([{ title: "", scheduledSendDate: "" }]);

  // Milestone completion dialog
  const [completeDialog, setCompleteDialog] = useState<{ stepId: number; stepTitle: string } | null>(null);
  const [completionNote, setCompletionNote] = useState("");

  // Template state
  const [createTemplateOpen, setCreateTemplateOpen] = useState(false);
  const [templateSteps, setTemplateSteps] = useState<{ title: string; dayOffset: string; pipelineStage: string }[]>([{ title: "", dayOffset: "0", pipelineStage: "" }]);
  const [assignDialog, setAssignDialog] = useState<{ templateId: number; templateTitle: string } | null>(null);
  const [assignContactId, setAssignContactId] = useState("none");
  const [assignReferralId, setAssignReferralId] = useState("none");
  const [assignStartDate, setAssignStartDate] = useState(() => new Date().toISOString().split("T")[0]);

  const queryParams = statusFilter !== "all" ? { status: statusFilter } : {};
  const qKey = getListFollowUpPlansQueryKey(queryParams);
  const tKey = getListPlanTemplatesQueryKey();

  const { data: plans, isLoading: plansLoading } = useListFollowUpPlans(queryParams);
  const { data: templates, isLoading: templatesLoading } = useListPlanTemplates();
  const { data: referrals } = useListReferrals();
  const { data: contacts } = useListContacts();

  const createPlan = useCreateFollowUpPlan();
  const deletePlan = useDeleteFollowUpPlan();
  const completeStep = useCompleteFollowUpStep();
  const uncompleteStep = useUncompleteFollowUpStep();
  const sendReminder = useSendMilestoneReminderSms();
  const createTemplate = useCreatePlanTemplate();
  const deleteTemplate = useDeletePlanTemplate();
  const assignTemplate = useAssignPlanTemplate();

  const form = useForm<PlanFormData>({
    resolver: zodResolver(planSchema),
    defaultValues: { title: "", description: "", referralId: "", contactId: "" },
  });

  const templateForm = useForm<TemplateFormData>({
    resolver: zodResolver(templateSchema),
    defaultValues: { title: "", description: "" },
  });

  // ── Plans ──
  function toggleExpand(id: number) {
    setExpanded(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function addStep() { setSteps(s => [...s, { title: "", scheduledSendDate: "" }]); }
  function removeStep(i: number) { setSteps(s => s.filter((_, idx) => idx !== i)); }
  function updateStep(i: number, field: "title" | "scheduledSendDate", value: string) {
    setSteps(s => s.map((st, idx) => idx === i ? { ...st, [field]: value } : st));
  }

  function onSubmitPlan(data: PlanFormData) {
    const validSteps = steps.filter(s => s.title.trim().length > 0);
    createPlan.mutate({
      data: {
        title: data.title,
        description: data.description || undefined,
        referralId: data.referralId && data.referralId !== "none" ? parseInt(data.referralId, 10) : undefined,
        contactId: data.contactId && data.contactId !== "none" ? parseInt(data.contactId, 10) : undefined,
        steps: validSteps.map(s => ({
          title: s.title.trim(),
          scheduledSendDate: s.scheduledSendDate || undefined,
        })),
      }
    }, {
      onSuccess: (plan) => {
        queryClient.invalidateQueries({ queryKey: qKey });
        toast({ title: "Follow-up plan created" });
        form.reset();
        setSteps([{ title: "", scheduledSendDate: "" }]);
        setCreateOpen(false);
        setExpanded(prev => new Set([...prev, plan.id]));
      },
      onError: () => toast({ title: "Failed to create plan", variant: "destructive" }),
    });
  }

  function handleDeletePlan(id: number) {
    deletePlan.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: qKey });
        toast({ title: "Plan deleted" });
      },
    });
  }

  function openCompleteDialog(stepId: number, stepTitle: string) {
    setCompleteDialog({ stepId, stepTitle });
    setCompletionNote("");
  }

  function handleComplete() {
    if (!completeDialog) return;
    completeStep.mutate(
      { id: completeDialog.stepId, data: { note: completionNote || undefined } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: qKey });
          queryClient.invalidateQueries({ queryKey: getListFollowUpPlansQueryKey({ status: "active" }) });
          queryClient.invalidateQueries({ queryKey: getListFollowUpPlansQueryKey({ status: "completed" }) });
          setCompleteDialog(null);
          setCompletionNote("");
        },
        onError: () => toast({ title: "Failed to complete milestone", variant: "destructive" }),
      }
    );
  }

  function handleUncomplete(stepId: number) {
    uncompleteStep.mutate({ id: stepId }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: qKey });
        queryClient.invalidateQueries({ queryKey: getListFollowUpPlansQueryKey({ status: "active" }) });
        queryClient.invalidateQueries({ queryKey: getListFollowUpPlansQueryKey({ status: "completed" }) });
      },
    });
  }

  function handleSendReminder(planId: number) {
    const baseUrl = window.location.origin + import.meta.env.BASE_URL.replace(/\/$/, "");
    sendReminder.mutate({ data: { planId, baseUrl } }, {
      onSuccess: (result) => {
        toast({ title: `Reminder texted to ${result.toPhone}` });
      },
      onError: (err: Error) => {
        const msg = err.message?.includes("No agent phone")
          ? "No agent email found — assign an agent to the linked referral first"
          : "Failed to send reminder";
        toast({ title: msg, variant: "destructive" });
      },
    });
  }

  // ── Templates ──
  function addTemplateStep() { setTemplateSteps(s => [...s, { title: "", dayOffset: "0", pipelineStage: "" }]); }
  function removeTemplateStep(i: number) { setTemplateSteps(s => s.filter((_, idx) => idx !== i)); }
  function updateTemplateStep(i: number, field: "title" | "dayOffset" | "pipelineStage", value: string) {
    setTemplateSteps(s => s.map((st, idx) => idx === i ? { ...st, [field]: value } : st));
  }

  function onSubmitTemplate(data: TemplateFormData) {
    const validSteps = templateSteps.filter(s => s.title.trim().length > 0);
    createTemplate.mutate({
      data: {
        title: data.title,
        description: data.description || undefined,
        steps: validSteps.map(s => ({
          title: s.title.trim(),
          dayOffset: parseInt(s.dayOffset, 10) || 0,
          ...(s.pipelineStage ? { pipelineStage: s.pipelineStage as PlanTemplateInputStepsItemPipelineStage } : {}),
        })),
      }
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: tKey });
        toast({ title: "Template created" });
        templateForm.reset();
        setTemplateSteps([{ title: "", dayOffset: "0", pipelineStage: "" }]);
        setCreateTemplateOpen(false);
      },
      onError: () => toast({ title: "Failed to create template", variant: "destructive" }),
    });
  }

  function handleDeleteTemplate(id: number) {
    deleteTemplate.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: tKey });
        toast({ title: "Template deleted" });
      },
    });
  }

  function handleAssign() {
    if (!assignDialog) return;
    assignTemplate.mutate({
      id: assignDialog.templateId,
      data: {
        contactId: assignContactId && assignContactId !== "none" ? parseInt(assignContactId, 10) : undefined,
        referralId: assignReferralId && assignReferralId !== "none" ? parseInt(assignReferralId, 10) : undefined,
        startDate: assignStartDate ? new Date(assignStartDate).toISOString() : undefined,
      }
    }, {
      onSuccess: (plan) => {
        queryClient.invalidateQueries({ queryKey: qKey });
        queryClient.invalidateQueries({ queryKey: getListFollowUpPlansQueryKey({ status: "active" }) });
        toast({ title: `Plan "${plan.title}" created and assigned` });
        setAssignDialog(null);
        setAssignContactId("none");
        setAssignReferralId("none");
        setAssignStartDate(new Date().toISOString().split("T")[0]);
        setMainTab("plans");
        setStatusFilter("all");
      },
      onError: () => toast({ title: "Failed to assign template", variant: "destructive" }),
    });
  }

  const statusTabs: { label: string; value: StatusFilter }[] = [
    { label: "All", value: "all" },
    { label: "Active", value: "active" },
    { label: "Completed", value: "completed" },
    { label: "Cancelled", value: "cancelled" },
  ];

  const activePlans = plans?.filter(p => p.status === "active").length ?? 0;

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <ListChecks className="w-5 h-5 text-primary" /> Follow-up Plans
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {mainTab === "plans"
              ? <>Structured milestone plans for your referrals and contacts{activePlans > 0 && <span className="ml-2 text-primary font-medium">· {activePlans} active</span>}</>
              : "Pre-built reusable templates you can assign in one click"
            }
          </p>
        </div>
        {mainTab === "plans" ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4 mr-1.5" /> New Plan
          </Button>
        ) : (
          <Button onClick={() => setCreateTemplateOpen(true)}>
            <Plus className="w-4 h-4 mr-1.5" /> New Template
          </Button>
        )}
      </div>

      {/* Main tabs: Plans / Templates */}
      <div className="flex gap-1 border-b border-border">
        <button
          onClick={() => setMainTab("plans")}
          className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 transition-colors ${mainTab === "plans" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >
          <ClipboardList className="w-3.5 h-3.5" /> Plans
        </button>
        <button
          onClick={() => setMainTab("templates")}
          className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 transition-colors ${mainTab === "templates" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >
          <LayoutTemplate className="w-3.5 h-3.5" /> Templates
          {templates && templates.length > 0 && (
            <span className="ml-1 text-xs bg-muted text-muted-foreground rounded-full px-1.5 py-0.5 leading-none">{templates.length}</span>
          )}
        </button>
      </div>

      {/* ── TEMPLATES TAB ── */}
      {mainTab === "templates" && (
        <>
          {templatesLoading ? (
            <div className="space-y-3">
              {[1, 2].map(i => <div key={i} className="h-32 bg-muted animate-pulse rounded-lg" />)}
            </div>
          ) : !templates?.length ? (
            <div className="text-center py-16">
              <LayoutTemplate className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm font-medium text-muted-foreground">No templates yet</p>
              <p className="text-xs text-muted-foreground/70 mt-1">Build a reusable template once, then assign it to any contact or referral</p>
              <Button size="sm" className="mt-4" onClick={() => setCreateTemplateOpen(true)}>
                <Plus className="w-3.5 h-3.5 mr-1" /> Create First Template
              </Button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {templates.map(t => (
                <Card key={t.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-foreground truncate">{t.title}</p>
                      {t.description && (
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{t.description}</p>
                      )}
                    </div>
                    <Button
                      size="sm" variant="ghost"
                      className="h-7 w-7 p-0 text-muted-foreground hover:text-red-600 shrink-0"
                      onClick={() => handleDeleteTemplate(t.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>

                  {/* Steps preview */}
                  {t.steps.length > 0 && (
                    <div className="space-y-1">
                      {t.steps.slice(0, 4).map((s, i) => (
                        <div key={s.id} className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground/60 w-4 text-right shrink-0">{i + 1}.</span>
                          <span className="text-xs text-muted-foreground truncate flex-1">{s.title}</span>
                          {s.dayOffset > 0 && (
                            <span className="text-xs text-muted-foreground/50 shrink-0 flex items-center gap-0.5">
                              <CalendarClock className="w-3 h-3" /> Day {s.dayOffset}
                            </span>
                          )}
                        </div>
                      ))}
                      {t.steps.length > 4 && (
                        <p className="text-xs text-muted-foreground/50 pl-6">+{t.steps.length - 4} more steps</p>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <Badge variant="secondary" className="text-xs">
                      {t.steps.length} {t.steps.length === 1 ? "step" : "steps"}
                    </Badge>
                    <Button
                      size="sm"
                      onClick={() => setAssignDialog({ templateId: t.id, templateTitle: t.title })}
                    >
                      Assign
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}

      {/* ── PLANS TAB ── */}
      {mainTab === "plans" && (
        <>
          {/* Status filter sub-tabs */}
          <div className="flex gap-1 border-b border-border/60">
            {statusTabs.map(t => (
              <button
                key={t.value}
                onClick={() => setStatusFilter(t.value)}
                className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors ${
                  statusFilter === t.value
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {plansLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map(i => (
                <div key={i} className="h-24 bg-muted animate-pulse rounded-lg" />
              ))}
            </div>
          ) : !plans?.length ? (
            <div className="text-center py-16">
              <ListChecks className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm font-medium text-muted-foreground">No follow-up plans yet</p>
              <p className="text-xs text-muted-foreground/70 mt-1">
                {templates && templates.length > 0
                  ? "Assign a template or create a custom plan"
                  : "Create a plan or start from a template"}
              </p>
              <div className="flex items-center justify-center gap-2 mt-4">
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus className="w-3.5 h-3.5 mr-1" /> New Plan
                </Button>
                {templates && templates.length > 0 && (
                  <Button size="sm" variant="outline" onClick={() => setMainTab("templates")}>
                    <LayoutTemplate className="w-3.5 h-3.5 mr-1" /> Use Template
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {plans.map(plan => {
                const isExpanded = expanded.has(plan.id);
                const pct = plan.totalSteps > 0 ? Math.round((plan.completedSteps / plan.totalSteps) * 100) : 0;
                const cfg = statusConfig[plan.status] ?? statusConfig.active;

                return (
                  <Card key={plan.id} className="overflow-hidden">
                    <div className="px-5 py-4">
                      <div className="flex items-start gap-3">
                        <button
                          onClick={() => toggleExpand(plan.id)}
                          className="mt-0.5 text-muted-foreground hover:text-foreground shrink-0"
                        >
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className={`text-sm font-semibold ${plan.status === "completed" ? "line-through text-muted-foreground" : "text-foreground"}`}>
                              {plan.title}
                            </h3>
                            <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${cfg.cls}`}>
                              {cfg.label}
                            </span>
                          </div>

                          <div className="flex items-center gap-3 mt-1 flex-wrap">
                            {plan.referralTitle && (
                              <button
                                onClick={() => setLocation(`/referrals/${plan.referralId}`)}
                                className="text-xs text-primary hover:underline flex items-center gap-1"
                              >
                                <ExternalLink className="w-3 h-3" /> {plan.referralTitle}
                              </button>
                            )}
                            {plan.contactName && (
                              <button
                                onClick={() => setLocation(`/contacts/${plan.contactId}`)}
                                className="text-xs text-muted-foreground hover:underline flex items-center gap-1"
                              >
                                <ExternalLink className="w-3 h-3" /> {plan.contactName}
                              </button>
                            )}
                            {!plan.referralTitle && !plan.contactName && (
                              <span className="text-xs text-muted-foreground/60">No referral or contact linked</span>
                            )}
                          </div>

                          {plan.totalSteps > 0 && (
                            <div className="mt-3 flex items-center gap-3">
                              <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${plan.status === "completed" ? "bg-green-500" : "bg-primary"}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="text-xs text-muted-foreground shrink-0 font-medium">
                                {plan.completedSteps}/{plan.totalSteps} milestones
                              </span>
                            </div>
                          )}
                        </div>

                        <Button
                          size="sm" variant="ghost"
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-primary shrink-0"
                          onClick={() => handleSendReminder(plan.id)}
                          disabled={sendReminder.isPending}
                          title="Text milestone reminder to agent"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm" variant="ghost"
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-red-600 shrink-0"
                          onClick={() => handleDeletePlan(plan.id)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>

                      {isExpanded && (
                        <div className="mt-4 pl-7 space-y-1">
                          {plan.description && (
                            <p className="text-xs text-muted-foreground mb-3">{plan.description}</p>
                          )}
                          {plan.steps.length === 0 && (
                            <p className="text-xs text-muted-foreground">No milestones defined</p>
                          )}
                          {plan.steps.map((step, i) => (
                            <div key={step.id} className={`rounded-md px-3 py-2.5 ${step.status === "completed" ? "bg-green-50 border border-green-100" : "bg-muted/40 border border-border"}`}>
                              <div className="flex items-start gap-2.5">
                                <button
                                  className={`mt-0.5 shrink-0 transition-colors ${step.status === "completed" ? "text-green-600 hover:text-muted-foreground" : "text-muted-foreground hover:text-primary"}`}
                                  onClick={() => {
                                    if (step.status === "completed") {
                                      handleUncomplete(step.id);
                                    } else {
                                      openCompleteDialog(step.id, step.title);
                                    }
                                  }}
                                  title={step.status === "completed" ? "Mark as pending" : "Mark as complete"}
                                >
                                  {step.status === "completed"
                                    ? <CheckCircle2 className="w-4 h-4" />
                                    : <Circle className="w-4 h-4" />
                                  }
                                </button>
                                <div className="flex-1 min-w-0">
                                  <p className={`text-sm font-medium ${step.status === "completed" ? "line-through text-muted-foreground" : "text-foreground"}`}>
                                    <span className="text-muted-foreground/60 text-xs font-normal mr-1">{i + 1}.</span>
                                    {step.title}
                                  </p>
                                  {step.notes && (
                                    <p className="text-xs text-muted-foreground mt-0.5">{step.notes}</p>
                                  )}
                                  {step.completionNote && (
                                    <div className="mt-1.5 bg-green-100/70 border border-green-200 rounded px-2 py-1.5">
                                      <p className="text-xs font-medium text-green-800 mb-0.5">Update note</p>
                                      <p className="text-xs text-green-700">{step.completionNote}</p>
                                      {step.completedAt && (
                                        <p className="text-xs text-green-600/70 mt-1">
                                          {new Date(step.completedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                                        </p>
                                      )}
                                    </div>
                                  )}
                                  {step.status === "completed" && !step.completionNote && step.completedAt && (
                                    <p className="text-xs text-muted-foreground/60 mt-0.5">
                                      Completed {new Date(step.completedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                                    </p>
                                  )}
                                  {step.scheduledSendDate && step.status !== "completed" && (
                                    <div className="mt-1.5 flex items-center gap-1.5">
                                      {step.emailSentAt ? (
                                        <>
                                          <CheckCircle2 className="w-3 h-3 text-green-500 shrink-0" />
                                          <span className="text-xs text-green-600">
                                            Email sent {new Date(step.emailSentAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                                          </span>
                                        </>
                                      ) : (
                                        <>
                                          <MessageCircle className="w-3 h-3 text-muted-foreground/60 shrink-0" />
                                          <span className={`text-xs ${new Date(step.scheduledSendDate) <= new Date() ? "text-amber-600 font-medium" : "text-muted-foreground/60"}`}>
                                            Text scheduled {new Date(step.scheduledSendDate).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                                            {new Date(step.scheduledSendDate) <= new Date() ? " (due)" : ""}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ── Milestone completion dialog ── */}
      <Dialog open={!!completeDialog} onOpenChange={open => { if (!open) { setCompleteDialog(null); setCompletionNote(""); }}}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Complete Milestone</DialogTitle></DialogHeader>
          {completeDialog && (
            <div className="space-y-4">
              <div className="bg-muted/50 rounded-md px-3 py-2">
                <p className="text-sm font-medium text-foreground">{completeDialog.stepTitle}</p>
              </div>
              <div>
                <label className="text-sm font-medium">Update note <span className="text-muted-foreground font-normal">(optional)</span></label>
                <Textarea
                  className="mt-1" rows={3}
                  placeholder="What happened at this milestone? Any notes for the record..."
                  value={completionNote}
                  onChange={e => setCompletionNote(e.target.value)}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => { setCompleteDialog(null); setCompletionNote(""); }}>Cancel</Button>
            <Button onClick={handleComplete} disabled={completeStep.isPending}>
              {completeStep.isPending ? "Saving..." : "Mark Complete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Create plan dialog ── */}
      <Dialog open={createOpen} onOpenChange={open => { setCreateOpen(open); if (!open) { form.reset(); setSteps([{ title: "", scheduledSendDate: "" }]); }}}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>New Follow-up Plan</DialogTitle></DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmitPlan)} className="space-y-4">
              <FormField control={form.control} name="title" render={({ field }) => (
                <FormItem><FormLabel>Plan name</FormLabel>
                  <FormControl><Input placeholder="e.g. Web Lead Onboarding" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="description" render={({ field }) => (
                <FormItem><FormLabel>Description <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                  <FormControl><Textarea rows={2} placeholder="What is this plan for?" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />

              <div className="grid grid-cols-2 gap-3">
                <FormField control={form.control} name="referralId" render={({ field }) => (
                  <FormItem><FormLabel>Referral <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger><SelectValue placeholder="Select referral" /></SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        {referrals?.map(r => (
                          <SelectItem key={r.id} value={String(r.id)}>{r.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="contactId" render={({ field }) => (
                  <FormItem><FormLabel>Contact <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger><SelectValue placeholder="Select contact" /></SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        {contacts?.map(c => (
                          <SelectItem key={c.id} value={String(c.id)}>{c.firstName} {c.lastName}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>

              {/* Milestones */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-medium">Milestones</p>
                  <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={addStep}>
                    <Plus className="w-3 h-3 mr-1" /> Add milestone
                  </Button>
                </div>
                <div className="space-y-3">
                  {steps.map((step, i) => (
                    <div key={i} className="border border-border rounded-md p-2.5 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground w-5 shrink-0 text-right">{i + 1}.</span>
                        <Input
                          value={step.title}
                          onChange={e => updateStep(i, "title", e.target.value)}
                          placeholder={`Milestone ${i + 1}`}
                          className="h-8 text-sm flex-1"
                        />
                        {steps.length > 1 && (
                          <Button type="button" size="sm" variant="ghost" className="h-7 w-7 p-0 shrink-0" onClick={() => removeStep(i)}>
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                      <div className="flex items-center gap-2 pl-7">
                        <MessageCircle className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <Input
                          type="date"
                          value={step.scheduledSendDate}
                          onChange={e => updateStep(i, "scheduledSendDate", e.target.value)}
                          className="h-7 text-xs flex-1"
                          title="Date to auto-text this milestone reminder to the agent"
                        />
                        <span className="text-xs text-muted-foreground whitespace-nowrap">Send text on</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createPlan.isPending}>
                  {createPlan.isPending ? "Creating..." : "Create Plan"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* ── Create template dialog ── */}
      <Dialog open={createTemplateOpen} onOpenChange={open => { setCreateTemplateOpen(open); if (!open) { templateForm.reset(); setTemplateSteps([{ title: "", dayOffset: "0", pipelineStage: "" }]); }}}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>New Plan Template</DialogTitle></DialogHeader>
          <Form {...templateForm}>
            <form onSubmit={templateForm.handleSubmit(onSubmitTemplate)} className="space-y-4">
              <FormField control={templateForm.control} name="title" render={({ field }) => (
                <FormItem><FormLabel>Template name</FormLabel>
                  <FormControl><Input placeholder="e.g. Standard Buyer Journey" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={templateForm.control} name="description" render={({ field }) => (
                <FormItem><FormLabel>Description <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                  <FormControl><Textarea rows={2} placeholder="When should this template be used?" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />

              {/* Template steps */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <p className="text-sm font-medium">Steps</p>
                    <p className="text-xs text-muted-foreground">Set how many days after assignment each email goes out</p>
                  </div>
                  <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={addTemplateStep}>
                    <Plus className="w-3 h-3 mr-1" /> Add step
                  </Button>
                </div>
                <div className="space-y-3">
                  {templateSteps.map((step, i) => (
                    <div key={i} className="border border-border rounded-md p-2.5 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground w-5 shrink-0 text-right">{i + 1}.</span>
                        <Input
                          value={step.title}
                          onChange={e => updateTemplateStep(i, "title", e.target.value)}
                          placeholder={`Step ${i + 1} title`}
                          className="h-8 text-sm flex-1"
                        />
                        {templateSteps.length > 1 && (
                          <Button type="button" size="sm" variant="ghost" className="h-7 w-7 p-0 shrink-0" onClick={() => removeTemplateStep(i)}>
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                      <div className="flex items-center gap-2 pl-7">
                        <CalendarClock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <span className="text-xs text-muted-foreground whitespace-nowrap">Email on day</span>
                        <Input
                          type="number"
                          min="0"
                          value={step.dayOffset}
                          onChange={e => updateTemplateStep(i, "dayOffset", e.target.value)}
                          className="h-7 text-xs w-20"
                          placeholder="0"
                        />
                        <span className="text-xs text-muted-foreground/60">after assignment</span>
                      </div>
                      <div className="flex items-center gap-2 pl-7">
                        <span className="text-xs text-muted-foreground whitespace-nowrap">Pipeline stage</span>
                        <Select
                          value={step.pipelineStage || "none"}
                          onValueChange={v => updateTemplateStep(i, "pipelineStage", v === "none" ? "" : v)}
                        >
                          <SelectTrigger className="h-7 text-xs flex-1">
                            <SelectValue placeholder="Any stage" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Any stage</SelectItem>
                            <SelectItem value="initial contact">Initial contact</SelectItem>
                            <SelectItem value="needs assessment">Needs assessment</SelectItem>
                            <SelectItem value="showing/meeting scheduled">Showing / meeting scheduled</SelectItem>
                            <SelectItem value="under contract">Under contract</SelectItem>
                            <SelectItem value="closed won">Closed won</SelectItem>
                            <SelectItem value="closed dead">Closed dead</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setCreateTemplateOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createTemplate.isPending}>
                  {createTemplate.isPending ? "Saving..." : "Save Template"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* ── Assign template dialog ── */}
      <Dialog open={!!assignDialog} onOpenChange={open => { if (!open) { setAssignDialog(null); setAssignContactId("none"); setAssignReferralId("none"); setAssignStartDate(new Date().toISOString().split("T")[0]); }}}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Assign Template</DialogTitle>
          </DialogHeader>
          {assignDialog && (
            <div className="space-y-4">
              <div className="bg-muted/50 rounded-md px-3 py-2">
                <p className="text-xs text-muted-foreground">Template</p>
                <p className="text-sm font-medium">{assignDialog.templateTitle}</p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-sm font-medium">Link to referral <span className="text-muted-foreground font-normal">(optional)</span></label>
                  <Select value={assignReferralId} onValueChange={setAssignReferralId}>
                    <SelectTrigger className="mt-1"><SelectValue placeholder="Select referral" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {referrals?.map(r => (
                        <SelectItem key={r.id} value={String(r.id)}>{r.title}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="text-sm font-medium">Link to contact <span className="text-muted-foreground font-normal">(optional)</span></label>
                  <Select value={assignContactId} onValueChange={setAssignContactId}>
                    <SelectTrigger className="mt-1"><SelectValue placeholder="Select contact" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {contacts?.map(c => (
                        <SelectItem key={c.id} value={String(c.id)}>{c.firstName} {c.lastName}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="text-sm font-medium">Start date</label>
                  <p className="text-xs text-muted-foreground mb-1">Email reminders are scheduled relative to this date</p>
                  <Input
                    type="date"
                    value={assignStartDate}
                    onChange={e => setAssignStartDate(e.target.value)}
                    className="mt-1"
                  />
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignDialog(null)}>Cancel</Button>
            <Button onClick={handleAssign} disabled={assignTemplate.isPending}>
              {assignTemplate.isPending ? "Assigning..." : "Create Plan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
