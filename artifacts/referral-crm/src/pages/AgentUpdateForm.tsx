import { useParams } from "wouter";
import { useState } from "react";
import {
  CheckCircle, AlertCircle, Loader2, ClipboardList, User, FileText,
  CheckSquare, Square, ChevronDown, ChevronUp, MapPin,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  useGetUpdateRequestByToken,
  getGetUpdateRequestByTokenQueryKey,
  useSubmitUpdateRequest,
  type FollowUpStep,
} from "@workspace/api-client-react";

// ── Stage metadata ────────────────────────────────────────────────────────────

const STAGES = [
  "initial contact",
  "needs assessment",
  "showing/meeting scheduled",
  "under contract",
  "closed won",
  "closed dead",
] as const;
type Stage = typeof STAGES[number];

const stageConfig: Record<Stage, {
  label: string;
  color: string;
  badge: string;
  guidance: string;
  statusHint: string;
  notesPlaceholder: string;
  nextStepsPlaceholder: string;
}> = {
  "initial contact": {
    label: "Initial Contact",
    color: "bg-slate-100 text-slate-700 border-slate-200",
    badge: "bg-slate-100 text-slate-700",
    guidance: "At this stage, focus on confirming first contact has been made and the client has been reached.",
    statusHint: "Have you been able to reach the client and introduce yourself?",
    notesPlaceholder: "e.g. Called the client on Monday. Left a voicemail and sent an introductory email. Awaiting response...",
    nextStepsPlaceholder: "e.g. Follow up with a second call by end of week, schedule a needs assessment meeting...",
  },
  "needs assessment": {
    label: "Needs Assessment",
    color: "bg-blue-100 text-blue-700 border-blue-200",
    badge: "bg-blue-100 text-blue-700",
    guidance: "At this stage, focus on understanding the client's requirements, budget, and timeline.",
    statusHint: "Have you completed the needs assessment? Do you have a clear picture of what the client is looking for?",
    notesPlaceholder: "e.g. Met with the client and discussed their needs. Looking for a 3-bed home under $600k. Pre-approval in progress...",
    nextStepsPlaceholder: "e.g. Send curated property shortlist, confirm pre-approval status, schedule first showings...",
  },
  "showing/meeting scheduled": {
    label: "Showing / Meeting Scheduled",
    color: "bg-violet-100 text-violet-700 border-violet-200",
    badge: "bg-violet-100 text-violet-700",
    guidance: "At this stage, focus on property showings, client feedback, and narrowing down options.",
    statusHint: "Have showings taken place? How is the client responding to properties?",
    notesPlaceholder: "e.g. Showed 4 properties on Saturday. Client is most interested in 123 Maple St. Wants to revisit before making an offer...",
    nextStepsPlaceholder: "e.g. Schedule second showing for 123 Maple St, prepare comparative market analysis, discuss offer strategy...",
  },
  "under contract": {
    label: "Under Contract",
    color: "bg-amber-100 text-amber-700 border-amber-200",
    badge: "bg-amber-100 text-amber-700",
    guidance: "At this stage, focus on inspection results, financing progress, and any contract contingencies.",
    statusHint: "Is the transaction on track? Are there any inspection issues or financing concerns?",
    notesPlaceholder: "e.g. Inspection completed. Minor repairs requested. Lender confirmed financing is on track for closing on the 15th...",
    nextStepsPlaceholder: "e.g. Negotiate repair credits, confirm closing date, coordinate with title company, final walkthrough...",
  },
  "closed won": {
    label: "Closed — Won",
    color: "bg-green-100 text-green-700 border-green-200",
    badge: "bg-green-100 text-green-700",
    guidance: "Congratulations! Please confirm the closing details and any outstanding items.",
    statusHint: "Has the transaction fully closed? Any post-closing items to report?",
    notesPlaceholder: "e.g. Closed successfully on the 15th. Keys handed over. Client is very happy with the outcome...",
    nextStepsPlaceholder: "e.g. Send closing gift, request referral testimonial, update CRM records...",
  },
  "closed dead": {
    label: "Closed — Dead",
    color: "bg-gray-100 text-gray-600 border-gray-200",
    badge: "bg-gray-100 text-gray-600",
    guidance: "Please provide context on why this deal did not proceed.",
    statusHint: "What caused the deal to fall through? Are there any next steps to attempt to revive it?",
    notesPlaceholder: "e.g. Client decided not to move forward due to personal circumstances. Financing fell through at the last stage...",
    nextStepsPlaceholder: "e.g. Stay in touch for future opportunities, document reasons for internal review...",
  },
};

function getStageConfig(stage: string | null | undefined) {
  const key = stage as Stage;
  return stageConfig[key] ?? {
    label: stage ?? "Unknown Stage",
    color: "bg-slate-100 text-slate-700 border-slate-200",
    badge: "bg-slate-100 text-slate-700",
    guidance: "Please fill in your progress update below.",
    statusHint: "How is this referral progressing overall?",
    notesPlaceholder: "Describe what has happened since the last update...",
    nextStepsPlaceholder: "What actions are planned for the coming days or weeks?",
  };
}

// ── Status options ────────────────────────────────────────────────────────────

const statusOptions = [
  { value: "on_track", label: "On Track", description: "Everything is proceeding as expected" },
  { value: "needs_attention", label: "Needs Attention", description: "Minor issues that require monitoring" },
  { value: "blocked", label: "Blocked", description: "Progress is stalled and needs help to resolve" },
  { value: "completed", label: "Completed", description: "The referral has been successfully closed" },
  { value: "lost", label: "Lost", description: "The deal was not successful" },
] as const;

// ── Schema ────────────────────────────────────────────────────────────────────

const submissionSchema = z.object({
  currentStatus: z.enum(["on_track", "needs_attention", "blocked", "completed", "lost"], {
    errorMap: () => ({ message: "Please select a status" }),
  }),
  progressNotes: z.string().min(10, "Please provide at least 10 characters describing the progress"),
  nextSteps: z.string().optional(),
  expectedCloseDate: z.string().optional(),
  blockers: z.string().optional(),
});

type SubmissionData = z.infer<typeof submissionSchema>;

// ── Step state ────────────────────────────────────────────────────────────────

interface StepState {
  checked: boolean;
  note: string;
  noteOpen: boolean;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function AgentUpdateForm() {
  const params = useParams<{ token: string }>();
  const token = params.token ?? "";
  const [submitted, setSubmitted] = useState(false);

  const { data: request, isLoading, error } = useGetUpdateRequestByToken(token, {
    query: { queryKey: getGetUpdateRequestByTokenQueryKey(token), enabled: !!token },
  });

  const submitUpdate = useSubmitUpdateRequest();

  const form = useForm<SubmissionData>({
    resolver: zodResolver(submissionSchema),
    defaultValues: {
      currentStatus: undefined,
      progressNotes: "",
      nextSteps: "",
      expectedCloseDate: "",
      blockers: "",
    },
  });

  const watchedStatus = form.watch("currentStatus");

  // Step checklist state — keyed by step id
  const [stepStates, setStepStates] = useState<Record<number, StepState>>({});

  function getStepState(step: FollowUpStep): StepState {
    if (stepStates[step.id] !== undefined) return stepStates[step.id];
    // Default: already-completed steps start checked
    return { checked: step.status === "completed", note: step.completionNote ?? "", noteOpen: false };
  }

  function toggleStep(stepId: number, currentChecked: boolean) {
    setStepStates(prev => ({
      ...prev,
      [stepId]: {
        ...getStepStateById(stepId),
        checked: !currentChecked,
        noteOpen: !currentChecked, // open note field when checking
      },
    }));
  }

  function toggleNote(stepId: number) {
    setStepStates(prev => ({
      ...prev,
      [stepId]: { ...getStepStateById(stepId), noteOpen: !getStepStateById(stepId).noteOpen },
    }));
  }

  function setNote(stepId: number, note: string) {
    setStepStates(prev => ({
      ...prev,
      [stepId]: { ...getStepStateById(stepId), note },
    }));
  }

  function getStepStateById(stepId: number): StepState {
    if (stepStates[stepId] !== undefined) return stepStates[stepId];
    const step = request?.followUpPlan?.steps?.find(s => s.id === stepId);
    return { checked: step?.status === "completed", note: step?.completionNote ?? "", noteOpen: false };
  }

  function onSubmit(data: SubmissionData) {
    const plan = request?.followUpPlan;
    const stepCompletions = plan?.steps
      ?.filter((step: FollowUpStep) => {
        const state = getStepState(step);
        // Only include steps whose state differs from what's persisted
        const wasCompleted = step.status === "completed";
        return state.checked !== wasCompleted;
      })
      .map((step: FollowUpStep) => {
        const state = getStepState(step);
        return { stepId: step.id, completed: state.checked, note: state.note || undefined };
      }) ?? [];

    submitUpdate.mutate(
      { token, data: { ...data, stepCompletions: stepCompletions.length > 0 ? stepCompletions : undefined } },
      { onSuccess: () => setSubmitted(true) },
    );
  }

  // ── Loading / error / already-submitted states ──────────────────────────────

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !request) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-8 pb-8 text-center">
            <AlertCircle className="w-10 h-10 text-destructive mx-auto mb-3" />
            <h2 className="text-lg font-bold text-foreground mb-2">Link Not Found</h2>
            <p className="text-sm text-muted-foreground">
              This update request link is invalid or has expired. Please contact your manager for a new link.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (submitted || request.alreadySubmitted) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-10 pb-10 text-center">
            <CheckCircle className="w-12 h-12 text-green-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-foreground mb-2">
              {submitted ? "Update Submitted!" : "Already Submitted"}
            </h2>
            <p className="text-sm text-muted-foreground max-w-xs mx-auto">
              {submitted
                ? "Thank you for your update. Your manager has been notified."
                : "This update request has already been completed."}
            </p>
            <div className="mt-6 p-3 bg-muted/50 rounded-lg text-left">
              <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Referral</p>
              <p className="text-sm font-medium text-foreground">{request.referralTitle}</p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const stage = request.referralStage ?? null;
  const cfg = getStageConfig(stage);
  const plan = request.followUpPlan ?? null;
  const steps: FollowUpStep[] = plan?.steps ?? [];

  // Split steps into "current stage" and "other"
  const currentStageSteps = steps.filter(s => !s.pipelineStage || s.pipelineStage === stage);
  const otherSteps = steps.filter(s => s.pipelineStage && s.pipelineStage !== stage);
  const [otherExpanded, setOtherExpanded] = useState(false);

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="bg-sidebar border-b border-sidebar-border px-6 py-4">
        <div className="max-w-2xl mx-auto flex items-center gap-3">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary">
            <ClipboardList className="w-4 h-4 text-primary-foreground" />
          </div>
          <div>
            <p className="text-sm font-bold text-sidebar-foreground">Tomlinson Leads</p>
            <p className="text-xs text-sidebar-foreground/50">Referral Progress Update</p>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-8 space-y-5">

        {/* Context card */}
        <Card>
          <CardContent className="pt-5 pb-5">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Referral</p>
                <p className="font-semibold text-foreground">{request.referralTitle}</p>
                {request.referralDescription && (
                  <p className="text-muted-foreground text-xs mt-0.5">{request.referralDescription}</p>
                )}
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Agent</p>
                <div className="flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-muted-foreground" />
                  <p className="font-medium text-foreground">{request.agentName}</p>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">{request.agentEmail}</p>
              </div>
            </div>

            {/* Stage badge */}
            {stage && (
              <div className="mt-4 pt-4 border-t border-border flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span className="text-xs text-muted-foreground">Current stage:</span>
                <Badge className={`text-xs ${cfg.badge} border`} variant="outline">
                  {cfg.label}
                </Badge>
              </div>
            )}

            {request.message && (
              <div className={`mt-4 pt-4 border-t border-border`}>
                <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1 flex items-center gap-1">
                  <FileText className="w-3 h-3" /> Message from your manager
                </p>
                <p className="text-sm text-foreground italic">"{request.message}"</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Stage guidance banner */}
        {stage && (
          <div className={`rounded-lg border px-4 py-3 ${cfg.color}`}>
            <p className="text-xs font-semibold uppercase tracking-wider mb-0.5">{cfg.label}</p>
            <p className="text-sm">{cfg.guidance}</p>
          </div>
        )}

        {/* Follow-up plan checklist */}
        {plan && steps.length > 0 && (
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <CheckSquare className="w-4 h-4 text-primary" />
                  {plan.title}
                </CardTitle>
                <span className="text-xs text-muted-foreground">
                  {steps.filter(s => s.status === "completed").length} / {steps.length} complete
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Check off any milestones you've completed — your manager will see these updates.
              </p>
            </CardHeader>
            <CardContent className="pt-0">
              {/* Current-stage steps */}
              {currentStageSteps.length > 0 && (
                <div className="space-y-2">
                  {currentStageSteps.map(step => (
                    <StepRow
                      key={step.id}
                      step={step}
                      state={getStepState(step)}
                      onToggle={() => toggleStep(step.id, getStepState(step).checked)}
                      onToggleNote={() => toggleNote(step.id)}
                      onNoteChange={(v) => setNote(step.id, v)}
                      highlight={!!stage}
                    />
                  ))}
                </div>
              )}

              {/* Other-stage steps (collapsed by default) */}
              {otherSteps.length > 0 && (
                <div className={currentStageSteps.length > 0 ? "mt-3 pt-3 border-t border-border" : ""}>
                  <button
                    type="button"
                    className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors w-full"
                    onClick={() => setOtherExpanded(v => !v)}
                  >
                    {otherExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    {otherExpanded ? "Hide" : "Show"} {otherSteps.length} other step{otherSteps.length !== 1 ? "s" : ""} from other stages
                  </button>
                  {otherExpanded && (
                    <div className="mt-2 space-y-2">
                      {otherSteps.map(step => (
                        <StepRow
                          key={step.id}
                          step={step}
                          state={getStepState(step)}
                          onToggle={() => toggleStep(step.id, getStepState(step).checked)}
                          onToggleNote={() => toggleNote(step.id)}
                          onNoteChange={(v) => setNote(step.id, v)}
                          highlight={false}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {currentStageSteps.length === 0 && otherSteps.length === 0 && (
                <p className="text-sm text-muted-foreground py-2">No steps in this plan yet.</p>
              )}
            </CardContent>
          </Card>
        )}

        {/* Progress update form */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">Progress Update</CardTitle>
            <p className="text-sm text-muted-foreground">{cfg.statusHint}</p>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">

                {/* Status */}
                <FormField control={form.control} name="currentStatus" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-sm font-semibold">
                      Current Status <span className="text-destructive">*</span>
                    </FormLabel>
                    <FormDescription className="text-xs">How is this referral progressing overall?</FormDescription>
                    <div className="grid grid-cols-1 gap-2 mt-2">
                      {statusOptions.map(opt => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => field.onChange(opt.value)}
                          className={`flex items-start gap-3 px-4 py-3 rounded-lg border-2 text-left transition-all ${
                            field.value === opt.value
                              ? "border-primary bg-primary/5"
                              : "border-border hover:border-primary/40"
                          }`}
                        >
                          <div className={`mt-0.5 w-2 h-2 rounded-full shrink-0 ${
                            field.value === opt.value ? "bg-primary" : "bg-muted-foreground/30"
                          }`} />
                          <div>
                            <span className={`text-sm font-medium ${field.value === opt.value ? "text-primary" : "text-foreground"}`}>
                              {opt.label}
                            </span>
                            <p className="text-xs text-muted-foreground mt-0.5">{opt.description}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                    <FormMessage />
                  </FormItem>
                )} />

                {/* Progress notes — stage-aware placeholder */}
                <FormField control={form.control} name="progressNotes" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-sm font-semibold">
                      Progress Notes <span className="text-destructive">*</span>
                    </FormLabel>
                    <FormDescription className="text-xs">
                      Describe what has happened since the last update. Be specific and include key milestones.
                    </FormDescription>
                    <FormControl>
                      <Textarea
                        {...field}
                        rows={5}
                        placeholder={cfg.notesPlaceholder}
                        data-testid="input-progress-notes"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />

                {/* Next steps — stage-aware placeholder */}
                <FormField control={form.control} name="nextSteps" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-sm font-semibold">Next Steps</FormLabel>
                    <FormDescription className="text-xs">What actions are planned for the coming days or weeks?</FormDescription>
                    <FormControl>
                      <Textarea
                        {...field}
                        rows={3}
                        placeholder={cfg.nextStepsPlaceholder}
                        data-testid="input-next-steps"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />

                {/* Expected close date */}
                <FormField control={form.control} name="expectedCloseDate" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-sm font-semibold">Expected Close Date</FormLabel>
                    <FormDescription className="text-xs">Your best estimate for when this deal will close.</FormDescription>
                    <FormControl>
                      <Input type="date" {...field} data-testid="input-expected-close-date" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />

                {/* Blockers — conditional on status */}
                {(watchedStatus === "blocked" || watchedStatus === "needs_attention") && (
                  <FormField control={form.control} name="blockers" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-sm font-semibold">Blockers / Issues</FormLabel>
                      <FormDescription className="text-xs">Describe any obstacles or issues that are preventing progress.</FormDescription>
                      <FormControl>
                        <Textarea
                          {...field}
                          rows={3}
                          placeholder="e.g. Client is waiting on tax returns for mortgage approval. Need help escalating with the lender..."
                          data-testid="input-blockers"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                )}

                {submitUpdate.isError && (
                  <div className="flex items-center gap-2 p-3 bg-destructive/10 rounded-lg text-sm text-destructive">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>Something went wrong. Please try again.</span>
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  size="lg"
                  disabled={submitUpdate.isPending}
                  data-testid="button-submit-update"
                >
                  {submitUpdate.isPending ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Submitting...</>
                  ) : (
                    "Submit Progress Update"
                  )}
                </Button>
              </form>
            </Form>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-muted-foreground pb-4">
          Powered by Tomlinson Leads · Your information is kept confidential
        </p>
      </div>
    </div>
  );
}

// ── Step row sub-component ────────────────────────────────────────────────────

function StepRow({
  step, state, onToggle, onToggleNote, onNoteChange, highlight,
}: {
  step: FollowUpStep;
  state: StepState;
  onToggle: () => void;
  onToggleNote: () => void;
  onNoteChange: (v: string) => void;
  highlight: boolean;
}) {
  const isAlreadyDone = step.status === "completed" || step.status === "skipped";

  return (
    <div className={`rounded-lg border px-3 py-2.5 transition-colors ${
      state.checked
        ? "bg-green-50 border-green-200"
        : highlight
        ? "bg-primary/5 border-primary/20"
        : "bg-background border-border"
    }`}>
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          onClick={onToggle}
          className={`mt-0.5 shrink-0 transition-colors ${state.checked ? "text-green-600" : "text-muted-foreground hover:text-primary"}`}
          title={state.checked ? "Mark as incomplete" : "Mark as complete"}
        >
          {state.checked
            ? <CheckSquare className="w-4.5 h-4.5 w-[18px] h-[18px]" />
            : <Square className="w-[18px] h-[18px]" />
          }
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className={`text-sm font-medium leading-snug ${state.checked ? "line-through text-muted-foreground" : "text-foreground"}`}>
              {step.title}
            </p>
            {step.pipelineStage && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border shrink-0">
                {step.pipelineStage}
              </span>
            )}
            {isAlreadyDone && !state.checked && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
                was done
              </span>
            )}
          </div>
          {step.notes && (
            <p className="text-xs text-muted-foreground mt-0.5">{step.notes}</p>
          )}

          {/* Completion note toggle */}
          {state.checked && (
            <div className="mt-1.5">
              <button
                type="button"
                onClick={onToggleNote}
                className="text-xs text-primary hover:underline flex items-center gap-1"
              >
                {state.noteOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                {state.note ? "Edit note" : "Add completion note"}
              </button>
              {state.noteOpen && (
                <Textarea
                  value={state.note}
                  onChange={e => onNoteChange(e.target.value)}
                  rows={2}
                  placeholder="Optional: describe what was done..."
                  className="mt-1 text-xs"
                />
              )}
              {!state.noteOpen && state.note && (
                <p className="text-xs text-muted-foreground mt-0.5 italic">"{state.note}"</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
