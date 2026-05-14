import { useState } from "react";
import { useLocation } from "wouter";
import {
  ListChecks, Plus, ChevronDown, ChevronUp, CheckCircle2, Circle,
  Trash2, ExternalLink, X, Filter, Mail,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
  useSendMilestoneReminderEmail,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

type StatusFilter = "all" | "active" | "completed" | "cancelled";

const planSchema = z.object({
  title: z.string().min(1, "Required"),
  description: z.string().optional(),
  referralId: z.string().optional(),
  contactId: z.string().optional(),
});
type PlanFormData = z.infer<typeof planSchema>;

const statusConfig: Record<string, { label: string; cls: string }> = {
  active: { label: "Active", cls: "bg-blue-100 text-blue-700" },
  completed: { label: "Completed", cls: "bg-green-100 text-green-700" },
  cancelled: { label: "Cancelled", cls: "bg-gray-100 text-gray-500" },
};

export default function FollowUpPlans() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [steps, setSteps] = useState<{ title: string; scheduledSendDate: string }[]>([{ title: "", scheduledSendDate: "" }]);

  // Milestone completion dialog
  const [completeDialog, setCompleteDialog] = useState<{ stepId: number; stepTitle: string } | null>(null);
  const [completionNote, setCompletionNote] = useState("");

  const queryParams = statusFilter !== "all" ? { status: statusFilter } : {};
  const qKey = getListFollowUpPlansQueryKey(queryParams);

  const { data: plans, isLoading } = useListFollowUpPlans(queryParams);
  const { data: referrals } = useListReferrals();
  const { data: contacts } = useListContacts();

  const createPlan = useCreateFollowUpPlan();
  const deletePlan = useDeleteFollowUpPlan();
  const completeStep = useCompleteFollowUpStep();
  const uncompleteStep = useUncompleteFollowUpStep();
  const sendReminder = useSendMilestoneReminderEmail();

  const form = useForm<PlanFormData>({
    resolver: zodResolver(planSchema),
    defaultValues: { title: "", description: "", referralId: "", contactId: "" },
  });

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

  function onSubmit(data: PlanFormData) {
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
          // Also invalidate all plan queries since status might change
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
        toast({ title: `Reminder sent to ${result.toEmail}` });
      },
      onError: (err: Error) => {
        const msg = err.message?.includes("No agent email")
          ? "No agent email found — assign an agent to the linked referral first"
          : "Failed to send reminder";
        toast({ title: msg, variant: "destructive" });
      },
    });
  }

  const tabs: { label: string; value: StatusFilter }[] = [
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
            Structured milestone plans for your referrals and contacts
            {activePlans > 0 && <span className="ml-2 text-primary font-medium">· {activePlans} active</span>}
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="w-4 h-4 mr-1.5" /> New Plan
        </Button>
      </div>

      {/* Status tabs */}
      <div className="flex gap-1 border-b border-border">
        {tabs.map(t => (
          <button
            key={t.value}
            onClick={() => setStatusFilter(t.value)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              statusFilter === t.value
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Plans list */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => (
            <div key={i} className="h-24 bg-muted animate-pulse rounded-lg" />
          ))}
        </div>
      ) : !plans?.length ? (
        <div className="text-center py-16">
          <ListChecks className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-sm font-medium text-muted-foreground">No follow-up plans yet</p>
          <p className="text-xs text-muted-foreground/70 mt-1">Create a plan to structure your agent's workflow</p>
          <Button size="sm" className="mt-4" onClick={() => setCreateOpen(true)}>
            <Plus className="w-3.5 h-3.5 mr-1" /> Create First Plan
          </Button>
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
                  {/* Plan top row */}
                  <div className="flex items-start gap-3">
                    <button
                      onClick={() => toggleExpand(plan.id)}
                      className="mt-0.5 text-muted-foreground hover:text-foreground shrink-0"
                    >
                      {isExpanded
                        ? <ChevronUp className="w-4 h-4" />
                        : <ChevronDown className="w-4 h-4" />
                      }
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

                      {/* Links to referral / contact */}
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

                      {/* Progress */}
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
                      title="Email milestone reminder to agent"
                    >
                      <Mail className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      size="sm" variant="ghost"
                      className="h-7 w-7 p-0 text-muted-foreground hover:text-red-600 shrink-0"
                      onClick={() => handleDeletePlan(plan.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>

                  {/* Expanded milestone list */}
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
                              {/* Scheduled email status */}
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
                                      <Mail className="w-3 h-3 text-muted-foreground/60 shrink-0" />
                                      <span className={`text-xs ${new Date(step.scheduledSendDate) <= new Date() ? "text-amber-600 font-medium" : "text-muted-foreground/60"}`}>
                                        Email scheduled {new Date(step.scheduledSendDate).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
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

      {/* Milestone completion dialog */}
      <Dialog open={!!completeDialog} onOpenChange={open => { if (!open) { setCompleteDialog(null); setCompletionNote(""); }}}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Complete Milestone</DialogTitle>
          </DialogHeader>
          {completeDialog && (
            <div className="space-y-4">
              <div className="bg-muted/50 rounded-md px-3 py-2">
                <p className="text-sm font-medium text-foreground">{completeDialog.stepTitle}</p>
              </div>
              <div>
                <label className="text-sm font-medium">Update note <span className="text-muted-foreground font-normal">(optional)</span></label>
                <Textarea
                  className="mt-1"
                  rows={3}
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

      {/* Create plan dialog */}
      <Dialog open={createOpen} onOpenChange={open => { setCreateOpen(open); if (!open) { form.reset(); setSteps([{ title: "", scheduledSendDate: "" }]); }}}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>New Follow-up Plan</DialogTitle></DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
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
                  <FormItem><FormLabel>Link to referral <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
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
                  <FormItem><FormLabel>Link to contact <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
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
                        <Mail className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <Input
                          type="date"
                          value={step.scheduledSendDate}
                          onChange={e => updateStep(i, "scheduledSendDate", e.target.value)}
                          className="h-7 text-xs flex-1"
                          title="Date to auto-email this milestone reminder to the agent"
                        />
                        <span className="text-xs text-muted-foreground whitespace-nowrap">Send email on</span>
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
    </div>
  );
}
