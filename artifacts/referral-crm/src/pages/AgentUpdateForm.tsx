import { useParams } from "wouter";
import { useState } from "react";
import {
  CheckCircle, AlertCircle, Loader2, ClipboardList, User, FileText,
  CheckSquare, Square, ChevronDown, ChevronUp, MapPin, ArrowRight,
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

// ── Stage constants ────────────────────────────────────────────────────────────

const STAGES = [
  "initial contact",
  "needs assessment",
  "showing/meeting scheduled",
  "under contract",
  "closed won",
  "closed dead",
] as const;
type Stage = typeof STAGES[number];

const STAGE_ORDER: Record<Stage, number> = {
  "initial contact": 0,
  "needs assessment": 1,
  "showing/meeting scheduled": 2,
  "under contract": 3,
  "closed won": 4,
  "closed dead": 4,
};

const stageConfig: Record<Stage, {
  label: string;
  shortLabel: string;
  color: string;
  badge: string;
  guidance: string;
}> = {
  "initial contact": {
    label: "Initial Contact",
    shortLabel: "Initial Contact",
    color: "bg-slate-100 text-slate-700 border-slate-200",
    badge: "bg-slate-100 text-slate-700",
    guidance: "Record whether you made contact, how you reached the client, and what was discussed.",
  },
  "needs assessment": {
    label: "Needs Assessment",
    shortLabel: "Needs Assessment",
    color: "bg-blue-100 text-blue-700 border-blue-200",
    badge: "bg-blue-100 text-blue-700",
    guidance: "Capture what the client is looking for — property type, budget, location, and timeline.",
  },
  "showing/meeting scheduled": {
    label: "Showing / Meeting",
    shortLabel: "Showing/Meeting",
    color: "bg-violet-100 text-violet-700 border-violet-200",
    badge: "bg-violet-100 text-violet-700",
    guidance: "Document properties shown, client reactions, and whether they are ready to make an offer.",
  },
  "under contract": {
    label: "Under Contract",
    shortLabel: "Under Contract",
    color: "bg-amber-100 text-amber-700 border-amber-200",
    badge: "bg-amber-100 text-amber-700",
    guidance: "Record the contract details — address, price, closing date, financing, and inspection status.",
  },
  "closed won": {
    label: "Closed — Won",
    shortLabel: "Closed Won",
    color: "bg-green-100 text-green-700 border-green-200",
    badge: "bg-green-100 text-green-700",
    guidance: "Confirm the final sale price, closing date, and any post-closing items.",
  },
  "closed dead": {
    label: "Closed — Dead",
    shortLabel: "Closed Dead",
    color: "bg-gray-100 text-gray-600 border-gray-200",
    badge: "bg-gray-100 text-gray-600",
    guidance: "Explain why the deal fell through and whether it can be revived.",
  },
};

function getStageConfig(stage: string | null | undefined) {
  const key = stage as Stage;
  return stageConfig[key] ?? {
    label: stage ?? "Unknown Stage",
    shortLabel: stage ?? "Unknown",
    color: "bg-slate-100 text-slate-700 border-slate-200",
    badge: "bg-slate-100 text-slate-700",
    guidance: "Please fill in your progress update below.",
  };
}

// ── Stage-specific question definitions ───────────────────────────────────────

interface QuestionField {
  key: string;
  label: string;
  type: "radio" | "text" | "textarea" | "date";
  options?: string[];
  placeholder?: string;
  required?: boolean;
  dependsOn?: { key: string; value: string };
  hint?: string;
}

const STAGE_QUESTIONS: Record<Stage, QuestionField[]> = {
  "initial contact": [
    {
      key: "contactMade",
      label: "Did you successfully make contact with the client?",
      type: "radio",
      options: ["Yes", "Not yet"],
      required: true,
    },
    {
      key: "contactMethod",
      label: "How did you reach them?",
      type: "radio",
      options: ["Phone call", "Text message", "Email", "In-person", "Other"],
      dependsOn: { key: "contactMade", value: "Yes" },
    },
    {
      key: "conversationSummary",
      label: "What was your conversation about?",
      type: "textarea",
      placeholder: "Summarize your initial conversation — what was discussed, their interest level, any key details they shared...",
      dependsOn: { key: "contactMade", value: "Yes" },
    },
    {
      key: "followUpPlan",
      label: "What is your plan to follow up?",
      type: "textarea",
      placeholder: "e.g. Will call again Thursday, scheduled a Zoom for next week...",
      dependsOn: { key: "contactMade", value: "Not yet" },
    },
  ],
  "needs assessment": [
    {
      key: "propertyType",
      label: "What type of property are they looking for?",
      type: "text",
      placeholder: "e.g. 3-bed single family home, condo, investment property...",
    },
    {
      key: "priceRange",
      label: "What is their budget or price range?",
      type: "text",
      placeholder: "e.g. $400k–$550k, up to $300k...",
    },
    {
      key: "targetLocations",
      label: "Which areas or neighborhoods are they considering?",
      type: "textarea",
      placeholder: "e.g. Westside, near good schools, within 20 miles of downtown...",
    },
    {
      key: "timeline",
      label: "What is their timeline?",
      type: "text",
      placeholder: "e.g. Ready to move in 60 days, flexible, needs to sell current home first...",
    },
    {
      key: "mustHaves",
      label: "Any specific requirements or must-haves?",
      type: "textarea",
      placeholder: "e.g. Pool, home office, large backyard, no HOA, specific school district...",
    },
  ],
  "showing/meeting scheduled": [
    {
      key: "propertiesShown",
      label: "How many properties have been shown so far?",
      type: "text",
      placeholder: "e.g. 4",
    },
    {
      key: "topInterests",
      label: "Which properties were most of interest to the client?",
      type: "textarea",
      placeholder: "Describe addresses, features they liked, reactions during showings...",
    },
    {
      key: "clientPlan",
      label: "What is the client's current plan?",
      type: "textarea",
      placeholder: "e.g. Wants to revisit two properties before deciding, waiting on financing approval, ready to write an offer...",
    },
    {
      key: "readyToOffer",
      label: "Are they ready to make an offer?",
      type: "radio",
      options: ["Yes, ready now", "Possibly — still evaluating", "Not yet"],
    },
  ],
  "under contract": [
    {
      key: "propertyAddress",
      label: "Property address",
      type: "text",
      placeholder: "123 Main St, City, State 00000",
      required: true,
    },
    {
      key: "contractPrice",
      label: "Contract price",
      type: "text",
      placeholder: "e.g. $485,000",
      required: true,
    },
    {
      key: "expectedCloseDate",
      label: "Expected closing date",
      type: "date",
    },
    {
      key: "earnestMoney",
      label: "Earnest money / deposit amount",
      type: "text",
      placeholder: "e.g. $5,000",
    },
    {
      key: "financingType",
      label: "Financing type",
      type: "radio",
      options: ["Conventional", "FHA", "VA", "Cash", "Other"],
    },
    {
      key: "inspectionStatus",
      label: "Inspection status",
      type: "radio",
      options: ["Pending", "Scheduled", "Completed — no issues", "Completed — repairs requested", "Waived"],
    },
    {
      key: "contingencies",
      label: "Any contingencies or concerns?",
      type: "textarea",
      placeholder: "e.g. Financing contingency still open, appraisal pending, seller agreed to repair credit...",
    },
  ],
  "closed won": [
    {
      key: "finalSalePrice",
      label: "Final sale / close price",
      type: "text",
      placeholder: "e.g. $485,000",
      required: true,
    },
    {
      key: "closingDate",
      label: "Actual closing date",
      type: "date",
    },
    {
      key: "postClosingNotes",
      label: "Any post-closing notes?",
      type: "textarea",
      placeholder: "e.g. Client is very happy, keys handed over, any outstanding items or follow-ups needed...",
    },
  ],
  "closed dead": [
    {
      key: "deadReason",
      label: "What caused this deal to fall through?",
      type: "textarea",
      placeholder: "e.g. Client changed plans, financing fell through, found a property with another agent, personal circumstances...",
      required: true,
    },
    {
      key: "revivable",
      label: "Is there any chance this deal can be revived?",
      type: "radio",
      options: ["Yes, likely", "Possibly in the future", "No — deal is fully dead"],
    },
    {
      key: "deadNotes",
      label: "Additional notes for your manager",
      type: "textarea",
      placeholder: "Any other context that would be helpful...",
    },
  ],
};

// Build a plain-text summary of stage answers for progressNotes
function buildProgressNotes(stage: Stage, answers: Record<string, string>): string {
  const questions = STAGE_QUESTIONS[stage] ?? [];
  const lines: string[] = [`Stage: ${getStageConfig(stage).label}`];
  for (const q of questions) {
    const val = (answers[q.key] ?? "").trim();
    if (val) lines.push(`${q.label}: ${val}`);
  }
  return lines.join("\n");
}

// ── Status options ─────────────────────────────────────────────────────────────

const statusOptions = [
  { value: "on_track", label: "On Track", description: "Everything is proceeding as expected" },
  { value: "needs_attention", label: "Needs Attention", description: "Minor issues that require monitoring" },
  { value: "blocked", label: "Blocked", description: "Progress is stalled and needs help to resolve" },
  { value: "completed", label: "Completed", description: "The referral has been successfully closed" },
  { value: "lost", label: "Lost", description: "The deal was not successful" },
] as const;

// ── Form schema ────────────────────────────────────────────────────────────────

const submissionSchema = z.object({
  currentStatus: z.enum(["on_track", "needs_attention", "blocked", "completed", "lost"], {
    errorMap: () => ({ message: "Please select a status" }),
  }),
  nextSteps: z.string().optional(),
  blockers: z.string().optional(),
});
type SubmissionData = z.infer<typeof submissionSchema>;

// ── Step state ─────────────────────────────────────────────────────────────────

interface StepState {
  checked: boolean;
  note: string;
  noteOpen: boolean;
}

// ── Component ──────────────────────────────────────────────────────────────────

export default function AgentUpdateForm() {
  const params = useParams<{ token: string }>();
  const token = params.token ?? "";

  // All hooks must be declared before any early returns
  const [submitted, setSubmitted] = useState(false);
  const [stepStates, setStepStates] = useState<Record<number, StepState>>({});
  const [otherExpanded, setOtherExpanded] = useState(false);
  const [selectedStage, setSelectedStage] = useState<Stage | null>(null);
  const [stageAnswers, setStageAnswers] = useState<Record<string, string>>({});

  const { data: request, isLoading, error } = useGetUpdateRequestByToken(token, {
    query: { queryKey: getGetUpdateRequestByTokenQueryKey(token), enabled: !!token },
  });

  const submitUpdate = useSubmitUpdateRequest();

  const form = useForm<SubmissionData>({
    resolver: zodResolver(submissionSchema),
    defaultValues: {
      currentStatus: undefined,
      nextSteps: "",
      blockers: "",
    },
  });

  const watchedStatus = form.watch("currentStatus");

  function getStepState(step: FollowUpStep): StepState {
    if (stepStates[step.id] !== undefined) return stepStates[step.id];
    return { checked: step.status === "completed", note: step.completionNote ?? "", noteOpen: false };
  }

  function getStepStateById(stepId: number): StepState {
    if (stepStates[stepId] !== undefined) return stepStates[stepId];
    const step = request?.followUpPlan?.steps?.find(s => s.id === stepId);
    return { checked: step?.status === "completed", note: step?.completionNote ?? "", noteOpen: false };
  }

  function toggleStep(stepId: number, currentChecked: boolean) {
    setStepStates(prev => ({
      ...prev,
      [stepId]: { ...getStepStateById(stepId), checked: !currentChecked, noteOpen: !currentChecked },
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

  function onSubmit(data: SubmissionData) {
    const activeStage = (selectedStage ?? request?.referralStage ?? null) as Stage | null;
    const progressNotes = activeStage
      ? buildProgressNotes(activeStage, stageAnswers)
      : "(No details provided)";

    const plan = request?.followUpPlan;
    const stepCompletions = plan?.steps
      ?.filter((step: FollowUpStep) => {
        const state = getStepState(step);
        return state.checked !== (step.status === "completed");
      })
      .map((step: FollowUpStep) => {
        const state = getStepState(step);
        return { stepId: step.id, completed: state.checked, note: state.note || undefined };
      }) ?? [];

    const currentReferralStage = request?.referralStage ?? null;
    const isStageAdvanced = activeStage && activeStage !== currentReferralStage;

    // Pull expectedCloseDate from stage answers if under contract
    const expectedCloseDate =
      (activeStage === "under contract" ? stageAnswers["expectedCloseDate"] : undefined) ||
      (activeStage === "closed won" ? stageAnswers["closingDate"] : undefined) ||
      undefined;

    submitUpdate.mutate(
      {
        token,
        data: {
          ...data,
          progressNotes,
          expectedCloseDate: expectedCloseDate || undefined,
          newStage: isStageAdvanced ? activeStage : undefined,
          stageAnswers: activeStage ? stageAnswers : undefined,
          stepCompletions: stepCompletions.length > 0 ? stepCompletions : undefined,
        },
      },
      { onSuccess: () => setSubmitted(true) },
    );
  }

  // ── Early returns (all hooks above this line) ──────────────────────────────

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

  // ── Derived render values ──────────────────────────────────────────────────

  const currentReferralStage = (request.referralStage ?? null) as Stage | null;
  const activeStage = selectedStage ?? currentReferralStage;
  const cfg = getStageConfig(activeStage);
  const plan = request.followUpPlan ?? null;
  const steps: FollowUpStep[] = plan?.steps ?? [];
  const currentStageSteps = steps.filter(s => !s.pipelineStage || s.pipelineStage === activeStage);
  const otherSteps = steps.filter(s => s.pipelineStage && s.pipelineStage !== activeStage);

  // Stages the agent can advance to (at or after current, plus closed dead always available)
  const currentOrder = currentReferralStage ? STAGE_ORDER[currentReferralStage] : -1;
  const availableStages = STAGES.filter(s => {
    if (s === "closed dead") return true;
    return STAGE_ORDER[s] >= currentOrder;
  });

  const activeQuestions = activeStage ? STAGE_QUESTIONS[activeStage] : [];

  // ── Render ─────────────────────────────────────────────────────────────────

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

            {currentReferralStage && (
              <div className="mt-4 pt-4 border-t border-border flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span className="text-xs text-muted-foreground">Current stage:</span>
                <Badge className={`text-xs ${getStageConfig(currentReferralStage).badge} border`} variant="outline">
                  {getStageConfig(currentReferralStage).label}
                </Badge>
                {selectedStage && selectedStage !== currentReferralStage && (
                  <>
                    <ArrowRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <Badge className={`text-xs ${cfg.badge} border`} variant="outline">
                      {cfg.label}
                    </Badge>
                  </>
                )}
              </div>
            )}

            {request.message && (
              <div className="mt-4 pt-4 border-t border-border">
                <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1 flex items-center gap-1">
                  <FileText className="w-3 h-3" /> Message from your manager
                </p>
                <p className="text-sm text-foreground italic">"{request.message}"</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Stage selector */}
        {availableStages.length > 1 && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-semibold">Pipeline Stage</CardTitle>
              <p className="text-sm text-muted-foreground">
                Select the stage this referral is currently in. Advancing the stage will update the pipeline.
              </p>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {availableStages.map(stage => {
                  const sc = getStageConfig(stage);
                  const isActive = activeStage === stage;
                  const isCurrent = currentReferralStage === stage;
                  return (
                    <button
                      key={stage}
                      type="button"
                      onClick={() => {
                        setSelectedStage(stage);
                        setStageAnswers({});
                      }}
                      className={`flex flex-col items-start px-3 py-2.5 rounded-lg border-2 text-left transition-all ${
                        isActive
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-primary/40"
                      }`}
                    >
                      <span className={`text-xs font-semibold leading-tight ${isActive ? "text-primary" : "text-foreground"}`}>
                        {sc.shortLabel}
                      </span>
                      {isCurrent && !isActive && (
                        <span className="text-[10px] text-muted-foreground mt-0.5">current</span>
                      )}
                      {isActive && !isCurrent && (
                        <span className="text-[10px] text-primary mt-0.5">advancing to</span>
                      )}
                      {isActive && isCurrent && (
                        <span className="text-[10px] text-primary mt-0.5">selected</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Stage guidance + questions */}
        {activeStage && (
          <>
            <div className={`rounded-lg border px-4 py-3 ${cfg.color}`}>
              <p className="text-xs font-semibold uppercase tracking-wider mb-0.5">{cfg.label}</p>
              <p className="text-sm">{cfg.guidance}</p>
            </div>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-semibold">Stage Details</CardTitle>
                <p className="text-sm text-muted-foreground">Answer the questions below for this stage.</p>
              </CardHeader>
              <CardContent className="space-y-5">
                {activeQuestions.map(q => {
                  // Handle conditional rendering based on dependsOn
                  if (q.dependsOn) {
                    const depVal = stageAnswers[q.dependsOn.key] ?? "";
                    if (depVal !== q.dependsOn.value) return null;
                  }
                  return (
                    <StageQuestion
                      key={q.key}
                      field={q}
                      value={stageAnswers[q.key] ?? ""}
                      onChange={val => setStageAnswers(prev => ({ ...prev, [q.key]: val }))}
                    />
                  );
                })}
              </CardContent>
            </Card>
          </>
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
                      highlight={!!activeStage}
                    />
                  ))}
                </div>
              )}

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

        {/* Overall status + submission */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">Overall Status</CardTitle>
            <p className="text-sm text-muted-foreground">How is this referral progressing overall?</p>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">

                {/* Status */}
                <FormField control={form.control} name="currentStatus" render={({ field }) => (
                  <FormItem>
                    <div className="grid grid-cols-1 gap-2">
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

                {/* Next steps */}
                <FormField control={form.control} name="nextSteps" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-sm font-semibold">Next Steps</FormLabel>
                    <FormDescription className="text-xs">What actions are planned for the coming days or weeks?</FormDescription>
                    <FormControl>
                      <Textarea
                        {...field}
                        rows={3}
                        placeholder="e.g. Schedule second showing, follow up on financing, confirm closing date..."
                        data-testid="input-next-steps"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />

                {/* Blockers — conditional on status */}
                {(watchedStatus === "blocked" || watchedStatus === "needs_attention") && (
                  <FormField control={form.control} name="blockers" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-sm font-semibold">Blockers / Issues</FormLabel>
                      <FormDescription className="text-xs">Describe any obstacles preventing progress.</FormDescription>
                      <FormControl>
                        <Textarea
                          {...field}
                          rows={3}
                          placeholder="e.g. Client waiting on tax returns for mortgage approval, need help escalating with the lender..."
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
                  ) : selectedStage && selectedStage !== currentReferralStage ? (
                    `Submit Update & Advance to ${getStageConfig(selectedStage).shortLabel}`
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

// ── Stage question renderer ────────────────────────────────────────────────────

function StageQuestion({
  field, value, onChange,
}: {
  field: QuestionField;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-semibold text-foreground">
        {field.label}
        {field.required && <span className="text-destructive ml-1">*</span>}
      </label>

      {field.type === "radio" && field.options && (
        <div className="grid grid-cols-1 gap-1.5">
          {field.options.map(opt => (
            <button
              key={opt}
              type="button"
              onClick={() => onChange(opt)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border-2 text-left transition-all ${
                value === opt
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-primary/40"
              }`}
            >
              <div className={`w-2 h-2 rounded-full shrink-0 ${value === opt ? "bg-primary" : "bg-muted-foreground/30"}`} />
              <span className={`text-sm ${value === opt ? "text-primary font-medium" : "text-foreground"}`}>{opt}</span>
            </button>
          ))}
        </div>
      )}

      {field.type === "textarea" && (
        <Textarea
          value={value}
          onChange={e => onChange(e.target.value)}
          rows={3}
          placeholder={field.placeholder}
          className="text-sm"
        />
      )}

      {(field.type === "text") && (
        <Input
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={field.placeholder}
          className="text-sm"
        />
      )}

      {field.type === "date" && (
        <Input
          type="date"
          value={value}
          onChange={e => onChange(e.target.value)}
          className="text-sm"
        />
      )}
    </div>
  );
}

// ── Step row sub-component ─────────────────────────────────────────────────────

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
            ? <CheckSquare className="w-[18px] h-[18px]" />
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
