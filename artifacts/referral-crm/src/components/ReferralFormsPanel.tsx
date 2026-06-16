import { useState } from "react";
import {
  FormInput, CheckCircle2, Clock, ChevronDown,
  ChevronUp, Copy, Eye, Send, Link as LinkIcon,
  MessageCircle, Mail,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  useListFormTemplates,
  getListFormSubmissionsQueryKey,
  useListFormSubmissions,
  useCreateFormSubmission,
  useSendFormSms,
  useSendFormEmail,
  type FormSubmission,
  type FormSubmissionResponsesItem,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

interface Props {
  referralId: number;
  referralTitle: string;
  agentHasPhone?: boolean;
  agentHasEmail?: boolean;
}

type Delivery = "link" | "sms" | "email";

export function ReferralFormsPanel({ referralId, referralTitle, agentHasPhone = false, agentHasEmail = false }: Props) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: templates } = useListFormTemplates();
  const { data: submissions, isLoading } = useListFormSubmissions(referralId);
  const createSubmission = useCreateFormSubmission();
  const sendFormSms = useSendFormSms();
  const sendFormEmail = useSendFormEmail();

  const [sendOpen, setSendOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");
  const [delivery, setDelivery] = useState<Delivery>("link");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [createdLink, setCreatedLink] = useState<string | null>(null);

  function getFormUrl(token: string) {
    const base = window.location.origin + import.meta.env.BASE_URL.replace(/\/$/, "");
    return `${base}/form/${token}`;
  }

  function handleSend() {
    if (!selectedTemplate) return;
    const selectedTpl = templates?.find(t => String(t.id) === selectedTemplate);
    const baseUrl = window.location.origin + import.meta.env.BASE_URL.replace(/\/$/, "");

    createSubmission.mutate(
      { id: referralId, data: { templateId: Number(selectedTemplate) } },
      {
        onSuccess: (sub) => {
          qc.invalidateQueries({ queryKey: getListFormSubmissionsQueryKey(referralId) });
          const link = getFormUrl(sub.token);

          if (delivery === "sms") {
            sendFormSms.mutate(
              { data: { referralId, token: sub.token, baseUrl, templateTitle: selectedTpl?.title } },
              {
                onSuccess: (r) => {
                  setSendOpen(false);
                  setSelectedTemplate("");
                  setDelivery("link");
                  toast({ title: `Form link sent via SMS to ${r.agentPhone}` });
                },
                onError: (err: Error) => {
                  const msg = err.message?.includes("phone") ? "Agent has no phone number on file" : "Failed to send SMS";
                  toast({ title: msg, variant: "destructive" });
                },
              }
            );
          } else if (delivery === "email") {
            sendFormEmail.mutate(
              { data: { referralId, token: sub.token, baseUrl, templateTitle: selectedTpl?.title } },
              {
                onSuccess: (r) => {
                  setSendOpen(false);
                  setSelectedTemplate("");
                  setDelivery("link");
                  toast({ title: `Form link emailed to ${r.agentEmail}` });
                },
                onError: (err: Error) => {
                  const msg = err.message?.includes("email") ? "Agent has no email address on file" : "Failed to send email";
                  toast({ title: msg, variant: "destructive" });
                },
              }
            );
          } else {
            // Copy link
            navigator.clipboard.writeText(link).catch(() => {});
            setCreatedLink(link);
            setSendOpen(false);
            setSelectedTemplate("");
            setDelivery("link");
            toast({ title: "Form link copied to clipboard" });
          }
        },
        onError: () => toast({ title: "Failed to create form link", variant: "destructive" }),
      }
    );
  }

  function copyLink(token: string) {
    navigator.clipboard.writeText(getFormUrl(token)).then(() => {
      toast({ title: "Link copied to clipboard" });
    });
  }

  const isBusy = createSubmission.isPending || sendFormSms.isPending || sendFormEmail.isPending;

  return (
    <>
      <Card>
        <CardHeader className="pb-2 flex flex-row items-center justify-between">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <FormInput className="w-4 h-4" /> Forms
            {(submissions?.length ?? 0) > 0 && (
              <Badge variant="secondary" className="text-[10px] h-4 px-1.5">
                {submissions!.length}
              </Badge>
            )}
          </CardTitle>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs px-2"
            onClick={() => { setSendOpen(true); setCreatedLink(null); }}
          >
            <Send className="w-3.5 h-3.5 mr-1" /> Send Form
          </Button>
        </CardHeader>

        <CardContent className="p-0">
          {isLoading ? (
            <p className="px-5 py-4 text-sm text-muted-foreground animate-pulse">Loading…</p>
          ) : !submissions?.length && !createdLink ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">No forms sent yet</p>
          ) : (
            <ul className="divide-y divide-border">
              {/* Newly created link banner */}
              {createdLink && (
                <li className="px-5 py-3 bg-green-50 border-b border-green-100">
                  <div className="flex items-start gap-2">
                    <LinkIcon className="w-3.5 h-3.5 text-green-600 mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-green-800 mb-0.5">Form link copied — paste it to share with the agent</p>
                      <p className="text-xs text-green-700 font-mono truncate break-all">{createdLink}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 px-2 text-xs border-green-300 text-green-700 hover:bg-green-100 shrink-0"
                      onClick={() => navigator.clipboard.writeText(createdLink).then(() => toast({ title: "Copied!" }))}
                    >
                      <Copy className="w-3 h-3 mr-1" /> Copy
                    </Button>
                  </div>
                </li>
              )}

              {submissions?.map(sub => (
                <SubmissionRow
                  key={sub.id}
                  submission={sub}
                  expanded={expandedId === sub.id}
                  onToggle={() => setExpandedId(expandedId === sub.id ? null : sub.id)}
                  onCopy={() => copyLink(sub.token)}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Send form dialog */}
      <Dialog open={sendOpen} onOpenChange={v => { setSendOpen(v); if (!v) { setSelectedTemplate(""); setDelivery("link"); } }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="w-4 h-4" /> Send Form
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {/* Template selector */}
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1.5">Form template</p>
              <Select value={selectedTemplate} onValueChange={setSelectedTemplate}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a form…" />
                </SelectTrigger>
                <SelectContent>
                  {!templates?.length ? (
                    <div className="px-3 py-2 text-sm text-muted-foreground">
                      No forms yet — create one in Form Builder
                    </div>
                  ) : (
                    templates.map(t => (
                      <SelectItem key={t.id} value={String(t.id)}>
                        <span>{t.title}</span>
                        <span className="ml-1 text-xs text-muted-foreground">({t.fields.length} fields)</span>
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>

            {/* Delivery picker */}
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">Send via</p>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { key: "link" as Delivery, label: "Copy Link", Icon: Copy, avail: true },
                  { key: "sms" as Delivery, label: "SMS", Icon: MessageCircle, avail: agentHasPhone },
                  { key: "email" as Delivery, label: "Email", Icon: Mail, avail: agentHasEmail },
                ]).map(({ key, label, Icon, avail }) => (
                  <button
                    key={key}
                    type="button"
                    disabled={!avail}
                    onClick={() => setDelivery(key)}
                    className={`flex flex-col items-center gap-1.5 py-3 px-2 rounded-lg border-2 text-xs font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                      delivery === key
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border text-muted-foreground hover:border-primary/40"
                    }`}
                    title={!avail ? (key === "sms" ? "No phone on file" : "No email on file") : label}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                  </button>
                ))}
              </div>
              {delivery === "link" && (
                <p className="text-xs text-muted-foreground mt-1.5">Link will be copied to your clipboard</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSendOpen(false)}>Cancel</Button>
            <Button
              onClick={handleSend}
              disabled={!selectedTemplate || isBusy || !templates?.length}
            >
              {isBusy ? "Sending…"
                : delivery === "link" ? "Copy Link"
                : delivery === "sms" ? "Send via SMS"
                : "Send via Email"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function SubmissionRow({
  submission, expanded, onToggle, onCopy,
}: {
  submission: FormSubmission;
  expanded: boolean;
  onToggle: () => void;
  onCopy: () => void;
}) {
  const isSubmitted = !!submission.submittedAt;

  return (
    <li className="px-5 py-3">
      <div className="flex items-start gap-3">
        <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${isSubmitted ? "bg-green-100" : "bg-amber-50"}`}>
          {isSubmitted
            ? <CheckCircle2 className="w-3.5 h-3.5 text-green-600" />
            : <Clock className="w-3.5 h-3.5 text-amber-500" />
          }
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium text-foreground truncate">
              {submission.templateTitle ?? `Form #${submission.id}`}
            </p>
            <Badge
              variant={isSubmitted ? "default" : "secondary"}
              className={`text-[10px] h-4 px-1.5 shrink-0 ${isSubmitted ? "bg-green-100 text-green-800 border-green-200" : ""}`}
            >
              {isSubmitted ? "Submitted" : "Pending"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Sent {new Date(submission.createdAt).toLocaleDateString()}
            {isSubmitted && submission.submittedAt && (
              <> · Filled {new Date(submission.submittedAt).toLocaleDateString()}</>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isSubmitted && (
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" title="Copy link" onClick={onCopy}>
              <Copy className="w-3.5 h-3.5" />
            </Button>
          )}
          {isSubmitted && submission.responses && submission.responses.length > 0 && (
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={onToggle}>
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <><Eye className="w-3.5 h-3.5 mr-1" />View</>}
            </Button>
          )}
        </div>
      </div>

      {/* Expanded responses */}
      {expanded && isSubmitted && (
        <div className="mt-3 ml-9 space-y-2 border-l-2 border-border pl-3">
          {!submission.responses?.length ? (
            <p className="text-xs text-muted-foreground">No responses recorded</p>
          ) : (
            submission.responses.map((r: FormSubmissionResponsesItem) => (
              <div key={r.id}>
                <p className="text-xs font-medium text-muted-foreground">{r.fieldLabel}</p>
                <p className="text-sm text-foreground mt-0.5 break-words">
                  {r.value === "true"
                    ? "✓ Yes"
                    : r.value === "false"
                    ? "✗ No"
                    : r.value || <span className="italic text-muted-foreground">—</span>}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </li>
  );
}
