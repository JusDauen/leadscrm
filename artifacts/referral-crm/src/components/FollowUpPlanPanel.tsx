import { useState } from "react";
import { Plus, ChevronDown, ChevronUp, CheckCircle2, Circle, Trash2, ListChecks, X, ChevronRight, Lock, LayoutTemplate, CalendarClock, Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
  useCompleteFollowUpPlanStep,
  useUncompleteFollowUpPlanStep,
  useListPlanTemplates,
  useAssignPlanTemplate,
  type FollowUpPlanInputStepsItemPipelineStage,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

interface Props {
  referralId?: number;
  contactId?: number;
  currentStage?: string;
  nextStage?: string | null;
  onAdvanceStage?: (nextStage: string) => void;
}

const STAGE_OPTIONS = [
  "initial contact",
  "needs assessment",
  "showing/meeting scheduled",
  "under contract",
  "closed won",
  "closed dead",
] as const;

const planSchema = z.object({
  title: z.string().min(1, "Required"),
  description: z.string().optional(),
});
type PlanFormData = z.infer<typeof planSchema>;

const statusConfig: Record<string, { label: string; cls: string }> = {
  active: { label: "Active", cls: "bg-blue-100 text-blue-700" },
  completed: { label: "Completed", cls: "bg-green-100 text-green-700" },
  cancelled: { label: "Cancelled", cls: "bg-gray-100 text-gray-500" },
};

export function FollowUpPlanPanel({ referralId, contactId, currentStage, nextStage, onAdvanceStage }: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [customPlanOpen, setCustomPlanOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [steps, setSteps] = useState<{ title: string; pipelineStage: string; scheduledSendDate: string }[]>([{ title: "", pipelineStage: "", scheduledSendDate: "" }]);
  const [plansCollapsed, setPlansCollapsed] = useState(false);

  const queryParams = {
    ...(referralId ? { referralId } : {}),
    ...(contactId ? { contactId } : {}),
  };
  const qKey = getListFollowUpPlansQueryKey(queryParams);

  const { data: plans, isLoading } = useListFollowUpPlans(queryParams);
  const { data: templates, isLoading: templatesLoading } = useListPlanTemplates();
  const createPlan = useCreateFollowUpPlan();
  const deletePlan = useDeleteFollowUpPlan();
  const completeStep = useCompleteFollowUpPlanStep();
  const uncompleteStep = useUncompleteFollowUpPlanStep();
  const assignTemplate = useAssignPlanTemplate();

  const form = useForm<PlanFormData>({
    resolver: zodResolver(planSchema),
    defaultValues: { title: "", description: "" },
  });

  const currentStageIdx = currentStage ? STAGE_OPTIONS.indexOf(currentStage as typeof STAGE_OPTIONS[number]) : -1;

  const stageSteps = (plans ?? [])
    .filter(p => p.status === "active")
    .flatMap(p => p.steps.filter(s => s.pipelineStage === currentStage));

  const completedCount = stageSteps.filter(s => s.status === "completed" || s.status === "skipped").length;
  const allStageStepsDone = stageSteps.length === 0 || completedCount === stageSteps.length;

  const hasAnyStagedSteps = (plans ?? []).some(p => p.steps.some(s => s.pipelineStage));

  const missedSteps = currentStageIdx > 0
    ? (plans ?? [])
      .filter(p => p.status === "active")
      .flatMap(p =>
        p.steps
          .filter(s =>
            s.pipelineStage &&
            STAGE_OPTIONS.indexOf(s.pipelineStage as typeof STAGE_OPTIONS[number]) < currentStageIdx &&
            STAGE_OPTIONS.indexOf(s.pipelineStage as typeof STAGE_OPTIONS[number]) >= 0 &&
            s.status === "pending"
          )
          .map(s => ({ ...s, _planId: p.id }))
      )
    : [];

  function toggleExpand(id: number) {
    setExpanded(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function addStep() { setSteps(s => [...s, { title: "", pipelineStage: "", scheduledSendDate: "" }]); }
  function removeStep(i: number) { setSteps(s => s.filter((_, idx) => idx !== i)); }
  function updateStep(i: number, field: "title" | "pipelineStage" | "scheduledSendDate", value: string) {
    setSteps(s => s.map((st, idx) => idx === i ? { ...st, [field]: value } : st));
  }

  function handleApplyTemplate(templateId: number) {
    assignTemplate.mutate({
      id: templateId,
      data: {
        ...(referralId ? { referralId } : {}),
        ...(contactId ? { contactId } : {}),
        startDate: new Date().toISOString(),
      }
    }, {
      onSuccess: (plan) => {
        queryClient.invalidateQueries({ queryKey: qKey });
        queryClient.invalidateQueries({ queryKey: getListFollowUpPlansQueryKey({ status: "active" }) });
        toast({ title: `Plan "${plan.title}" applied` });
        setTemplatePickerOpen(false);
        setExpanded(prev => new Set([...prev, plan.id]));
      },
      onError: () => toast({ title: "Failed to apply plan", variant: "destructive" }),
    });
  }

  function onSubmit(data: PlanFormData) {
    const validSteps = steps.filter(s => s.title.trim().length > 0);
    createPlan.mutate({
      data: {
        ...data,
        ...(referralId ? { referralId } : {}),
        ...(contactId ? { contactId } : {}),
        steps: validSteps.map(s => ({
          title: s.title.trim(),
          ...(s.pipelineStage ? { pipelineStage: s.pipelineStage as FollowUpPlanInputStepsItemPipelineStage } : {}),
          ...(s.scheduledSendDate ? { scheduledSendDate: new Date(s.scheduledSendDate).toISOString() } : {}),
        })),
      }
    }, {
      onSuccess: (plan) => {
        queryClient.invalidateQueries({ queryKey: qKey });
        toast({ title: "Follow-up plan created" });
        form.reset();
        setSteps([{ title: "", pipelineStage: "", scheduledSendDate: "" }]);
        setCustomPlanOpen(false);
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

  function handleToggleStep(planId: number, stepId: number, currentStatus: string) {
    if (currentStatus === "completed") {
      uncompleteStep.mutate({ planId, stepId }, {
        onSuccess: () => queryClient.invalidateQueries({ queryKey: qKey }),
      });
    } else {
      completeStep.mutate({ planId, stepId, data: {} }, {
        onSuccess: () => queryClient.invalidateQueries({ queryKey: qKey }),
        onError: () => toast({ title: "Failed to complete step", variant: "destructive" }),
      });
    }
  }

  const isTerminalStage = currentStage === "closed won" || currentStage === "closed dead";

  return (
    <Card>
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <ListChecks className="w-4 h-4" />
          Follow-up Plans ({plans?.length ?? 0})
        </CardTitle>
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setTemplatePickerOpen(true)}>
          <LayoutTemplate className="w-3.5 h-3.5 mr-1" /> Apply Plan
        </Button>
      </CardHeader>

      <CardContent className="p-0">
        {isLoading ? (
          <p className="px-5 py-3 text-sm text-muted-foreground">Loading...</p>
        ) : (
          <>
            {/* ── Stage Checklist ── */}
            {currentStage && referralId && !isTerminalStage && stageSteps.length > 0 && (
              <div className="px-5 py-4 border-b border-border bg-muted/30">
                <div className="flex items-center justify-between mb-2.5">
                  <p className="text-xs font-semibold text-foreground uppercase tracking-wide flex items-center gap-1.5">
                    <ListChecks className="w-3.5 h-3.5 text-primary" />
                    Stage checklist
                  </p>
                  <span className={`text-xs font-medium px-1.5 py-0.5 rounded-full ${allStageStepsDone ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"}`}>
                    {completedCount}/{stageSteps.length} done
                  </span>
                </div>
                <ul className="space-y-2 mb-3">
                  {stageSteps.map(step => (
                    <li key={step.id} className="flex items-start gap-2.5">
                      <button
                        className={`mt-0.5 shrink-0 transition-colors ${step.status === "completed" ? "text-green-600 hover:text-green-700" : "text-muted-foreground hover:text-primary"}`}
                        onClick={() => handleToggleStep(step.planId, step.id, step.status)}
                        title={step.status === "completed" ? "Mark incomplete" : "Mark complete"}
                      >
                        {step.status === "completed"
                          ? <CheckCircle2 className="w-4 h-4" />
                          : <Circle className="w-4 h-4" />
                        }
                      </button>
                      <p className={`text-sm leading-tight ${step.status === "completed" ? "line-through text-muted-foreground" : "text-foreground"}`}>
                        {step.title}
                      </p>
                    </li>
                  ))}
                </ul>
                {nextStage && onAdvanceStage && (
                  <Button
                    size="sm"
                    className="w-full gap-1.5"
                    variant={allStageStepsDone ? "default" : "outline"}
                    disabled={!allStageStepsDone}
                    onClick={() => onAdvanceStage(nextStage)}
                  >
                    {allStageStepsDone ? (
                      <>
                        <ChevronRight className="w-3.5 h-3.5" />
                        Advance to &ldquo;{nextStage}&rdquo;
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        {stageSteps.length - completedCount} item{stageSteps.length - completedCount !== 1 ? "s" : ""} left before advancing
                      </>
                    )}
                  </Button>
                )}
              </div>
            )}

            {/* ── Missed prior-stage items ── */}
            {missedSteps.length > 0 && (
              <div className="px-5 py-3 border-b border-border bg-orange-50/50">
                <p className="text-xs font-semibold text-orange-700 flex items-center gap-1.5 mb-2">
                  <X className="w-3.5 h-3.5" />
                  Missed from earlier stages ({missedSteps.length})
                </p>
                <ul className="space-y-1.5">
                  {missedSteps.map(step => (
                    <li key={step.id} className="flex items-start gap-2">
                      <button
                        className="mt-0.5 shrink-0 text-orange-500 hover:text-orange-700"
                        onClick={() => handleToggleStep(step._planId, step.id, step.status)}
                        title="Mark complete"
                      >
                        <Circle className="w-3.5 h-3.5" />
                      </button>
                      <div className="min-w-0">
                        <p className="text-xs text-orange-800">{step.title}</p>
                        <p className="text-[10px] text-orange-500/80">Stage: {step.pipelineStage}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* No checklist items for this stage but plans exist */}
            {currentStage && referralId && !isTerminalStage && stageSteps.length === 0 && hasAnyStagedSteps && nextStage && onAdvanceStage && (
              <div className="px-5 py-3 border-b border-border bg-muted/20">
                <p className="text-xs text-muted-foreground mb-2">No checklist items for &ldquo;{currentStage}&rdquo; — you can advance freely.</p>
                <Button size="sm" variant="outline" className="w-full gap-1.5" onClick={() => onAdvanceStage(nextStage)}>
                  <ChevronRight className="w-3.5 h-3.5" />
                  Advance to &ldquo;{nextStage}&rdquo;
                </Button>
              </div>
            )}

            {/* ── Plan List ── */}
            {(plans?.length ?? 0) > 0 && (
              <div>
                <button
                  className="w-full flex items-center justify-between px-5 py-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
                  onClick={() => setPlansCollapsed(v => !v)}
                >
                  <span className="font-medium">All plans ({plans?.length})</span>
                  {plansCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                </button>
                {!plansCollapsed && (
                  <ul className="divide-y divide-border">
                    {plans?.map(plan => {
                      const isExpanded = expanded.has(plan.id);
                      const pct = plan.totalSteps > 0 ? Math.round((plan.completedSteps / plan.totalSteps) * 100) : 0;
                      const cfg = statusConfig[plan.status] ?? statusConfig.active;

                      return (
                        <li key={plan.id} className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => toggleExpand(plan.id)}
                              className="flex-1 flex items-center gap-2 text-left min-w-0"
                            >
                              {isExpanded
                                ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                                : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                              }
                              <span className={`text-sm font-medium ${plan.status === "completed" ? "line-through text-muted-foreground" : "text-foreground"}`}>
                                {plan.title}
                              </span>
                              <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium shrink-0 ${cfg.cls}`}>
                                {cfg.label}
                              </span>
                            </button>
                            <span className="text-xs text-muted-foreground shrink-0">
                              {plan.completedSteps}/{plan.totalSteps}
                            </span>
                            <Button
                              size="sm" variant="ghost"
                              className="h-6 w-6 p-0 text-muted-foreground hover:text-red-600 shrink-0"
                              onClick={() => handleDeletePlan(plan.id)}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>

                          {plan.totalSteps > 0 && (
                            <div className="mt-2 h-1.5 bg-muted rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${plan.status === "completed" ? "bg-green-500" : "bg-primary"}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}

                          {isExpanded && (
                            <ul className="mt-3 space-y-2">
                              {plan.description && (
                                <p className="text-xs text-muted-foreground mb-2 ml-1">{plan.description}</p>
                              )}
                              {plan.steps.length === 0 && (
                                <p className="text-xs text-muted-foreground ml-1">No steps defined</p>
                              )}
                              {plan.steps.map((step, i) => (
                                <li key={step.id} className="flex items-start gap-2.5">
                                  <button
                                    className={`mt-0.5 shrink-0 transition-colors ${step.status === "completed" ? "text-green-600" : "text-muted-foreground hover:text-primary"}`}
                                    onClick={() => handleToggleStep(plan.id, step.id, step.status)}
                                    title={step.status === "completed" ? "Mark incomplete" : "Mark complete"}
                                  >
                                    {step.status === "completed"
                                      ? <CheckCircle2 className="w-4 h-4" />
                                      : <Circle className="w-4 h-4" />
                                    }
                                  </button>
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-start gap-1.5">
                                      <p className={`text-sm flex-1 ${step.status === "completed" ? "line-through text-muted-foreground" : "text-foreground"}`}>
                                        <span className="text-muted-foreground text-xs mr-1">{i + 1}.</span>
                                        {step.title}
                                      </p>
                                      {step.pipelineStage && (
                                        <Badge variant="outline" className="text-[10px] py-0 h-4 shrink-0">
                                          {step.pipelineStage}
                                        </Badge>
                                      )}
                                    </div>
                                    {step.notes && (
                                      <p className="text-xs text-muted-foreground mt-0.5">{step.notes}</p>
                                    )}
                                    {step.emailSentAt ? (
                                      <p className="text-[10px] text-green-600 flex items-center gap-0.5 mt-0.5">
                                        <CheckCircle2 className="w-2.5 h-2.5" />
                                        Reminder sent {new Date(step.emailSentAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                                      </p>
                                    ) : step.scheduledSendDate && step.status === "pending" ? (
                                      <p className="text-[10px] text-blue-500 flex items-center gap-0.5 mt-0.5">
                                        <Bell className="w-2.5 h-2.5" />
                                        Reminder {new Date(step.scheduledSendDate) <= new Date() ? "due today" : new Date(step.scheduledSendDate).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                                      </p>
                                    ) : null}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {!plans?.length && (
              <div className="px-5 py-6 text-center">
                <LayoutTemplate className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">No plans applied yet</p>
                <p className="text-xs text-muted-foreground/60 mt-0.5">Apply a plan template to track milestones</p>
                <Button size="sm" className="mt-3" onClick={() => setTemplatePickerOpen(true)}>
                  <LayoutTemplate className="w-3.5 h-3.5 mr-1" /> Apply Plan
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>

      {/* ── Template Picker Dialog ── */}
      <Dialog open={templatePickerOpen} onOpenChange={setTemplatePickerOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Apply a Follow-up Plan</DialogTitle>
          </DialogHeader>

          {templatesLoading ? (
            <div className="space-y-2 py-2">
              {[1, 2].map(i => <div key={i} className="h-20 bg-muted animate-pulse rounded-lg" />)}
            </div>
          ) : !templates?.length ? (
            <div className="text-center py-8">
              <LayoutTemplate className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm font-medium text-muted-foreground">No plan templates yet</p>
              <p className="text-xs text-muted-foreground/60 mt-1">
                Go to <span className="font-medium">Follow-up Plans</span> in the sidebar to build reusable templates.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
              {templates.map(t => (
                <button
                  key={t.id}
                  className="w-full text-left border border-border rounded-lg p-3.5 hover:border-primary hover:bg-primary/5 transition-colors group"
                  onClick={() => handleApplyTemplate(t.id)}
                  disabled={assignTemplate.isPending}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm text-foreground group-hover:text-primary transition-colors">{t.title}</p>
                      {t.description && (
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{t.description}</p>
                      )}
                    </div>
                    <Badge variant="secondary" className="text-xs shrink-0">
                      {t.steps.length} {t.steps.length === 1 ? "step" : "steps"}
                    </Badge>
                  </div>
                  {t.steps.length > 0 && (
                    <div className="mt-2 space-y-0.5">
                      {t.steps.slice(0, 3).map((s, i) => (
                        <div key={s.id} className="flex items-center gap-1.5">
                          <span className="text-xs text-muted-foreground/50 w-3 shrink-0">{i + 1}.</span>
                          <span className="text-xs text-muted-foreground truncate flex-1">{s.title}</span>
                          {s.dayOffset > 0 && (
                            <span className="text-[10px] text-muted-foreground/40 shrink-0 flex items-center gap-0.5">
                              <CalendarClock className="w-2.5 h-2.5" /> Day {s.dayOffset}
                            </span>
                          )}
                        </div>
                      ))}
                      {t.steps.length > 3 && (
                        <p className="text-[10px] text-muted-foreground/40 pl-5">+{t.steps.length - 3} more</p>
                      )}
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}

          <DialogFooter className="flex-row items-center justify-between sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={() => { setTemplatePickerOpen(false); setCustomPlanOpen(true); }}
            >
              <Plus className="w-3.5 h-3.5 mr-1" /> Custom plan instead
            </Button>
            <Button variant="outline" onClick={() => setTemplatePickerOpen(false)}>Cancel</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Custom Plan Dialog ── */}
      <Dialog open={customPlanOpen} onOpenChange={open => { setCustomPlanOpen(open); if (!open) { form.reset(); setSteps([{ title: "", pipelineStage: "", scheduledSendDate: "" }]); }}}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>New Custom Plan</DialogTitle></DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField control={form.control} name="title" render={({ field }) => (
                <FormItem><FormLabel>Plan name</FormLabel>
                  <FormControl><Input placeholder="e.g. Onboarding checklist" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="description" render={({ field }) => (
                <FormItem><FormLabel>Description <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                  <FormControl><Textarea rows={2} {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />

              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-medium">Steps</p>
                  <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={addStep}>
                    <Plus className="w-3 h-3 mr-1" /> Add step
                  </Button>
                </div>
                <div className="space-y-2">
                  {steps.map((step, i) => (
                    <div key={i} className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground w-4 shrink-0">{i + 1}.</span>
                        <Input
                          value={step.title}
                          onChange={e => updateStep(i, "title", e.target.value)}
                          placeholder={`Step ${i + 1}`}
                          className="h-8 text-sm flex-1"
                        />
                        {steps.length > 1 && (
                          <Button type="button" size="sm" variant="ghost" className="h-7 w-7 p-0 shrink-0" onClick={() => removeStep(i)}>
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                      <div className="flex items-center gap-2 pl-6">
                        <Select value={step.pipelineStage || "none"} onValueChange={v => updateStep(i, "pipelineStage", v === "none" ? "" : v)}>
                          <SelectTrigger className="h-7 w-36 text-xs shrink-0">
                            <SelectValue placeholder="Any stage" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Any stage</SelectItem>
                            {STAGE_OPTIONS.map(s => (
                              <SelectItem key={s} value={s}>{s}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <div className="flex items-center gap-1 flex-1">
                          <Bell className="w-3 h-3 text-muted-foreground shrink-0" />
                          <Input
                            type="date"
                            value={step.scheduledSendDate}
                            onChange={e => updateStep(i, "scheduledSendDate", e.target.value)}
                            className="h-7 text-xs flex-1"
                            title="Send SMS + email reminder on this date"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setCustomPlanOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createPlan.isPending}>
                  {createPlan.isPending ? "Creating..." : "Create Plan"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
