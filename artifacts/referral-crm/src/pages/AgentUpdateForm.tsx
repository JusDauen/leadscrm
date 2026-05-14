import { useParams } from "wouter";
import { useState } from "react";
import { CheckCircle, AlertCircle, Loader2, ClipboardList, User, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  useGetUpdateRequestByToken,
  getGetUpdateRequestByTokenQueryKey,
  useSubmitUpdateRequest,
} from "@workspace/api-client-react";

const statusOptions = [
  { value: "on_track", label: "On Track", description: "Everything is proceeding as expected" },
  { value: "needs_attention", label: "Needs Attention", description: "Minor issues that require monitoring" },
  { value: "blocked", label: "Blocked", description: "Progress is stalled and needs help to resolve" },
  { value: "completed", label: "Completed", description: "The referral has been successfully closed" },
  { value: "lost", label: "Lost", description: "The deal was not successful" },
] as const;

const statusColors: Record<string, string> = {
  on_track: "bg-green-100 text-green-700",
  needs_attention: "bg-amber-100 text-amber-700",
  blocked: "bg-red-100 text-red-700",
  completed: "bg-blue-100 text-blue-700",
  lost: "bg-gray-100 text-gray-600",
};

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

  function onSubmit(data: SubmissionData) {
    submitUpdate.mutate({ token, data }, {
      onSuccess: () => setSubmitted(true),
    });
  }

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

      <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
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

        {/* Form */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">Progress Update</CardTitle>
            <p className="text-sm text-muted-foreground">Please fill out the fields below to report on your progress.</p>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                {/* Status */}
                <FormField control={form.control} name="currentStatus" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-sm font-semibold">Current Status <span className="text-destructive">*</span></FormLabel>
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
                            field.value === opt.value
                              ? "bg-primary"
                              : "bg-muted-foreground/30"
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

                {/* Progress notes */}
                <FormField control={form.control} name="progressNotes" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-sm font-semibold">Progress Notes <span className="text-destructive">*</span></FormLabel>
                    <FormDescription className="text-xs">
                      Describe what has happened since the last update. Be specific and include key milestones.
                    </FormDescription>
                    <FormControl>
                      <Textarea
                        {...field}
                        rows={5}
                        placeholder="e.g. Met with the client on Tuesday. They're reviewing the purchase agreement. Lender pre-approval is confirmed at $850k. Scheduled follow-up for Friday..."
                        data-testid="input-progress-notes"
                      />
                    </FormControl>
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
                        placeholder="e.g. Submit offer by end of week, schedule home inspection, finalize financing..."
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

                {/* Blockers */}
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
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Submitting...
                    </>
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
