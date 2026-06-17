import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Plus, Trash2, Edit2, FlaskConical, GripVertical, ChevronDown, ChevronUp } from "lucide-react";
import {
  useListEmailParsers,
  useCreateEmailParser,
  useUpdateEmailParser,
  useDeleteEmailParser,
  useTestEmailParser,
} from "@workspace/api-client-react";
import type { EmailParserConfig, EmailParserRule } from "@workspace/api-client-react";

// ── Types ─────────────────────────────────────────────────────────────────────

type TargetField = EmailParserRule["targetField"];
type ExtractType = EmailParserRule["extractType"];

const TARGET_FIELD_LABELS: Record<TargetField, string> = {
  clientFirstName: "First Name",
  clientLastName: "Last Name",
  clientPhone: "Phone",
  clientEmail: "Email",
  comments: "Comments / Notes",
  referralSource: "Referral Source",
};

const EXTRACT_TYPE_LABELS: Record<ExtractType, string> = {
  after_label: "After Label",
  regex: "Regex Pattern",
  between: "Between Markers",
};

function newRule(): EmailParserRule {
  return {
    id: crypto.randomUUID(),
    targetField: "clientFirstName",
    extractType: "after_label",
    label: "",
    pattern: "",
    betweenStart: "",
    betweenEnd: "",
  };
}

function blankForm() {
  return {
    name: "",
    description: "",
    matchSenderDomain: "",
    matchSubjectContains: "",
    isActive: true,
    rules: [] as EmailParserRule[],
  };
}

// ── Rule Row ──────────────────────────────────────────────────────────────────

function RuleRow({
  rule,
  onChange,
  onRemove,
}: {
  rule: EmailParserRule;
  onChange: (r: EmailParserRule) => void;
  onRemove: () => void;
}) {
  return (
    <div className="rounded-md border bg-muted/30 p-3 space-y-2">
      <div className="flex items-center gap-2">
        <GripVertical className="h-4 w-4 text-muted-foreground shrink-0" />
        <div className="grid grid-cols-2 gap-2 flex-1">
          <div>
            <Label className="text-xs mb-1 block">Extract into</Label>
            <Select
              value={rule.targetField}
              onValueChange={v => onChange({ ...rule, targetField: v as TargetField })}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(TARGET_FIELD_LABELS) as TargetField[]).map(f => (
                  <SelectItem key={f} value={f} className="text-xs">
                    {TARGET_FIELD_LABELS[f]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs mb-1 block">Method</Label>
            <Select
              value={rule.extractType}
              onValueChange={v => onChange({ ...rule, extractType: v as ExtractType })}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(EXTRACT_TYPE_LABELS) as ExtractType[]).map(t => (
                  <SelectItem key={t} value={t} className="text-xs">
                    {EXTRACT_TYPE_LABELS[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
          onClick={onRemove}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>

      {rule.extractType === "after_label" && (
        <div>
          <Label className="text-xs mb-1 block">Label (e.g. "Name:" or "Phone:")</Label>
          <Input
            className="h-7 text-xs"
            placeholder="Name:"
            value={rule.label ?? ""}
            onChange={e => onChange({ ...rule, label: e.target.value })}
          />
        </div>
      )}
      {rule.extractType === "regex" && (
        <div>
          <Label className="text-xs mb-1 block">Regex pattern (capture group 1 is used)</Label>
          <Input
            className="h-7 text-xs font-mono"
            placeholder="Name:\s*(.+)"
            value={rule.pattern ?? ""}
            onChange={e => onChange({ ...rule, pattern: e.target.value })}
          />
        </div>
      )}
      {rule.extractType === "between" && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label className="text-xs mb-1 block">Start marker</Label>
            <Input
              className="h-7 text-xs"
              placeholder="Name: "
              value={rule.betweenStart ?? ""}
              onChange={e => onChange({ ...rule, betweenStart: e.target.value })}
            />
          </div>
          <div>
            <Label className="text-xs mb-1 block">End marker (blank = end of line)</Label>
            <Input
              className="h-7 text-xs"
              placeholder="\n"
              value={rule.betweenEnd ?? ""}
              onChange={e => onChange({ ...rule, betweenEnd: e.target.value })}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ── Parser Form Dialog ────────────────────────────────────────────────────────

function ParserFormDialog({
  open,
  onClose,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  initial: EmailParserConfig | null;
}) {
  const { toast } = useToast();
  const create = useCreateEmailParser();
  const update = useUpdateEmailParser();
  const [form, setForm] = useState(() =>
    initial
      ? {
          name: initial.name,
          description: initial.description ?? "",
          matchSenderDomain: initial.matchSenderDomain ?? "",
          matchSubjectContains: initial.matchSubjectContains ?? "",
          isActive: initial.isActive,
          rules: (initial.rules as EmailParserRule[]).map(r => ({ ...r })),
        }
      : blankForm()
  );

  // Test panel state
  const [showTest, setShowTest] = useState(false);
  const [sampleEmail, setSampleEmail] = useState("");
  const testParser = useTestEmailParser();

  function updateRule(idx: number, r: EmailParserRule) {
    setForm(f => {
      const rules = [...f.rules];
      rules[idx] = r;
      return { ...f, rules };
    });
  }
  function removeRule(idx: number) {
    setForm(f => ({ ...f, rules: f.rules.filter((_, i) => i !== idx) }));
  }
  function addRule() {
    setForm(f => ({ ...f, rules: [...f.rules, newRule()] }));
  }

  async function handleSave() {
    if (!form.name.trim()) {
      toast({ title: "Name required", variant: "destructive" });
      return;
    }
    const payload = {
      name: form.name.trim(),
      description: form.description || undefined,
      matchSenderDomain: form.matchSenderDomain || undefined,
      matchSubjectContains: form.matchSubjectContains || undefined,
      isActive: form.isActive,
      rules: form.rules,
    };
    try {
      if (initial) {
        await update.mutateAsync({ id: initial.id, data: payload });
        toast({ title: "Parser updated" });
      } else {
        await create.mutateAsync({ data: payload });
        toast({ title: "Parser created" });
      }
      onClose();
    } catch {
      toast({ title: "Save failed", variant: "destructive" });
    }
  }

  async function handleTest() {
    if (!sampleEmail.trim()) return;
    try {
      const result = await testParser.mutateAsync({
        data: { rules: form.rules, emailText: sampleEmail },
      });
      return result;
    } catch {
      toast({ title: "Test failed", variant: "destructive" });
      return null;
    }
  }

  const [testResult, setTestResult] = useState<Record<string, string> | null>(null);

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit Parser" : "New Email Parser"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Basic info */}
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Label>Name *</Label>
              <Input
                placeholder="Zillow Lead Notification"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="col-span-2">
              <Label>Description</Label>
              <Input
                placeholder="Parses leads from Zillow email notifications"
                value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              />
            </div>
          </div>

          {/* Matching criteria */}
          <div className="rounded-md border p-3 space-y-3">
            <p className="text-sm font-medium">Matching criteria</p>
            <p className="text-xs text-muted-foreground">
              Leave both blank to match all emails to leads.tomlinsonbd.com.
              If both are set, both must match.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Sender domain</Label>
                <Input
                  className="h-8 text-sm"
                  placeholder="zillow.com"
                  value={form.matchSenderDomain}
                  onChange={e => setForm(f => ({ ...f, matchSenderDomain: e.target.value }))}
                />
              </div>
              <div>
                <Label className="text-xs">Subject contains</Label>
                <Input
                  className="h-8 text-sm"
                  placeholder="New Lead from"
                  value={form.matchSubjectContains}
                  onChange={e => setForm(f => ({ ...f, matchSubjectContains: e.target.value }))}
                />
              </div>
            </div>
          </div>

          {/* Active toggle */}
          <div className="flex items-center gap-2">
            <Switch
              checked={form.isActive}
              onCheckedChange={v => setForm(f => ({ ...f, isActive: v }))}
            />
            <Label>Active</Label>
          </div>

          {/* Rules */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Field extraction rules</p>
              <Button variant="outline" size="sm" onClick={addRule}>
                <Plus className="h-3.5 w-3.5 mr-1" /> Add Rule
              </Button>
            </div>
            {form.rules.length === 0 && (
              <p className="text-xs text-muted-foreground py-2 text-center border rounded-md">
                No rules yet — add one to start extracting fields from the email body.
              </p>
            )}
            {form.rules.map((rule, i) => (
              <RuleRow
                key={rule.id}
                rule={rule}
                onChange={r => updateRule(i, r)}
                onRemove={() => removeRule(i)}
              />
            ))}
          </div>

          {/* Test panel */}
          <div className="rounded-md border">
            <button
              type="button"
              className="flex w-full items-center justify-between px-3 py-2 text-sm font-medium"
              onClick={() => setShowTest(v => !v)}
            >
              <span className="flex items-center gap-1.5">
                <FlaskConical className="h-4 w-4 text-muted-foreground" />
                Test against sample email
              </span>
              {showTest ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showTest && (
              <div className="border-t p-3 space-y-3">
                <Textarea
                  placeholder={"Paste a sample email body here...\n\nName: John Smith\nPhone: 555-123-4567\nEmail: john@example.com"}
                  className="font-mono text-xs h-32 resize-none"
                  value={sampleEmail}
                  onChange={e => setSampleEmail(e.target.value)}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!sampleEmail.trim() || testParser.isPending}
                  onClick={async () => {
                    const r = await handleTest();
                    if (r) setTestResult(r.extracted as Record<string, string>);
                  }}
                >
                  {testParser.isPending ? "Testing…" : "Run Test"}
                </Button>
                {testResult && (
                  <div className="rounded-md bg-muted p-3 text-xs space-y-1">
                    <p className="font-medium mb-2">Extracted fields:</p>
                    {Object.keys(testResult).length === 0 ? (
                      <p className="text-muted-foreground">No fields matched.</p>
                    ) : (
                      Object.entries(testResult).map(([k, v]) => (
                        <div key={k} className="flex gap-2">
                          <span className="text-muted-foreground w-36 shrink-0">
                            {TARGET_FIELD_LABELS[k as TargetField] ?? k}
                          </span>
                          <span className="font-medium">{v}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={create.isPending || update.isPending}>
            {create.isPending || update.isPending ? "Saving…" : "Save Parser"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function EmailParsers() {
  const { toast } = useToast();
  const { data: parsers = [], isLoading } = useListEmailParsers();
  const deleteMutation = useDeleteEmailParser();
  const updateMutation = useUpdateEmailParser();

  const [editing, setEditing] = useState<EmailParserConfig | null | "new">(null);

  async function handleDelete(id: number) {
    if (!confirm("Delete this parser config?")) return;
    try {
      await deleteMutation.mutateAsync({ id });
      toast({ title: "Parser deleted" });
    } catch {
      toast({ title: "Delete failed", variant: "destructive" });
    }
  }

  async function handleToggleActive(p: EmailParserConfig) {
    try {
      await updateMutation.mutateAsync({
        id: p.id,
        data: {
          name: p.name,
          description: p.description ?? undefined,
          matchSenderDomain: p.matchSenderDomain ?? undefined,
          matchSubjectContains: p.matchSubjectContains ?? undefined,
          isActive: !p.isActive,
          rules: p.rules as EmailParserRule[],
        },
      });
    } catch {
      toast({ title: "Update failed", variant: "destructive" });
    }
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Email Parsers</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Define how inbound emails to leads.tomlinsonbd.com are parsed into structured lead fields.
          </p>
        </div>
        <Button onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4 mr-1" /> New Parser
        </Button>
      </div>

      {isLoading && (
        <div className="text-sm text-muted-foreground">Loading…</div>
      )}

      {!isLoading && parsers.length === 0 && (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-muted-foreground text-sm">
              No parser configs yet. Create one to automatically extract lead fields from inbound emails.
            </p>
            <Button className="mt-4" onClick={() => setEditing("new")}>
              <Plus className="h-4 w-4 mr-1" /> Create your first parser
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        {parsers.map(parser => (
          <Card key={parser.id}>
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-base">{parser.name}</CardTitle>
                    <Badge variant={parser.isActive ? "default" : "secondary"}>
                      {parser.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                  {parser.description && (
                    <CardDescription>{parser.description}</CardDescription>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Switch
                    checked={parser.isActive}
                    onCheckedChange={() => handleToggleActive(parser)}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => setEditing(parser)}
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    onClick={() => handleDelete(parser.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                {parser.matchSenderDomain && (
                  <span>Sender domain: <span className="font-medium text-foreground">{parser.matchSenderDomain}</span></span>
                )}
                {parser.matchSubjectContains && (
                  <span>Subject contains: <span className="font-medium text-foreground">"{parser.matchSubjectContains}"</span></span>
                )}
                {!parser.matchSenderDomain && !parser.matchSubjectContains && (
                  <span className="italic">Matches all emails</span>
                )}
                <span>{(parser.rules as EmailParserRule[]).length} rule{(parser.rules as EmailParserRule[]).length !== 1 ? "s" : ""}</span>
              </div>

              {(parser.rules as EmailParserRule[]).length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {(parser.rules as EmailParserRule[]).map(rule => (
                    <Badge key={rule.id} variant="outline" className="text-xs font-normal">
                      {TARGET_FIELD_LABELS[rule.targetField] ?? rule.targetField}
                      <span className="mx-1 text-muted-foreground">←</span>
                      {rule.extractType === "after_label" && rule.label}
                      {rule.extractType === "regex" && <span className="font-mono">{rule.pattern}</span>}
                      {rule.extractType === "between" && `${rule.betweenStart}…${rule.betweenEnd}`}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {editing !== null && (
        <ParserFormDialog
          open
          onClose={() => setEditing(null)}
          initial={editing === "new" ? null : editing}
        />
      )}
    </div>
  );
}
