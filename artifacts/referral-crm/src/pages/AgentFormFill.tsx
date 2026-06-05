import { useParams } from "wouter";
import { useState } from "react";
import { CheckCircle, AlertCircle, Loader2, FormInput } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  useGetFormByToken,
  getGetFormByTokenQueryKey,
  useSubmitForm,
  type FormField,
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";

export default function AgentFormFill() {
  const params = useParams<{ token: string }>();
  const token = params.token ?? "";
  const { toast } = useToast();

  const [submitted, setSubmitted] = useState(false);
  const [values, setValues] = useState<Record<number, string>>({});

  const { data: form, isLoading, error } = useGetFormByToken(token, {
    query: { queryKey: getGetFormByTokenQueryKey(token), enabled: !!token },
  });

  const submitForm = useSubmitForm();

  function setValue(fieldId: number, value: string) {
    setValues(prev => ({ ...prev, [fieldId]: value }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    // Validate required fields
    const missing = form?.fields.filter(f => f.required && !values[f.id]?.trim());
    if (missing && missing.length > 0) {
      toast({ title: `Please fill in: ${missing.map(f => f.label).join(", ")}`, variant: "destructive" });
      return;
    }

    const responses = (form?.fields ?? []).map(f => ({
      fieldId: f.id,
      fieldLabel: f.label,
      value: values[f.id] ?? "",
    }));

    submitForm.mutate({ token, data: { responses } }, {
      onSuccess: () => setSubmitted(true),
      onError: () => toast({ title: "Submission failed. Please try again.", variant: "destructive" }),
    });
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !form) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-8 pb-8 text-center">
            <AlertCircle className="w-10 h-10 text-destructive mx-auto mb-3" />
            <h2 className="text-lg font-bold text-foreground mb-2">Form Not Found</h2>
            <p className="text-sm text-muted-foreground">
              This form link is invalid or has expired. Please contact your manager.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (submitted || form.alreadySubmitted) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-10 pb-10 text-center">
            <CheckCircle className="w-12 h-12 text-green-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-foreground mb-2">
              {submitted ? "Form Submitted!" : "Already Submitted"}
            </h2>
            <p className="text-sm text-muted-foreground max-w-xs mx-auto">
              {submitted
                ? "Thank you — your responses have been recorded."
                : "This form has already been completed."}
            </p>
            {form.referralTitle && (
              <div className="mt-6 p-3 bg-muted/50 rounded-lg text-left">
                <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Referral</p>
                <p className="text-sm font-medium text-foreground">{form.referralTitle}</p>
              </div>
            )}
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
            <FormInput className="w-4 h-4 text-primary-foreground" />
          </div>
          <div>
            <p className="text-sm font-bold text-sidebar-foreground">Tomlinson Leads</p>
            <p className="text-xs text-sidebar-foreground/50">{form.templateTitle}</p>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
        {/* Context card */}
        {(form.referralTitle || form.templateDescription) && (
          <Card>
            <CardContent className="pt-4 pb-4">
              {form.referralTitle && (
                <div className="mb-2">
                  <p className="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Referral</p>
                  <p className="font-semibold text-sm text-foreground">{form.referralTitle}</p>
                </div>
              )}
              {form.templateDescription && (
                <p className="text-sm text-muted-foreground">{form.templateDescription}</p>
              )}
            </CardContent>
          </Card>
        )}

        {/* Form */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">{form.templateTitle}</CardTitle>
            <p className="text-sm text-muted-foreground">
              Fields marked <span className="text-destructive font-medium">*</span> are required.
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              {form.fields.map(field => (
                <FormFieldRenderer
                  key={field.id}
                  field={field}
                  value={values[field.id] ?? ""}
                  onChange={v => setValue(field.id, v)}
                />
              ))}

              {form.fields.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-4">This form has no fields.</p>
              )}

              {submitForm.isError && (
                <div className="flex items-center gap-2 p-3 bg-destructive/10 rounded-lg text-sm text-destructive">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Something went wrong. Please try again.</span>
                </div>
              )}

              {form.fields.length > 0 && (
                <Button type="submit" className="w-full" size="lg" disabled={submitForm.isPending}>
                  {submitForm.isPending ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Submitting...</>
                  ) : "Submit"}
                </Button>
              )}
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-muted-foreground pb-4">
          Powered by Tomlinson Leads · Your information is kept confidential
        </p>
      </div>
    </div>
  );
}

function FormFieldRenderer({
  field, value, onChange,
}: {
  field: FormField;
  value: string;
  onChange: (v: string) => void;
}) {
  const labelEl = (
    <Label className="text-sm font-semibold">
      {field.label}
      {field.required && <span className="text-destructive ml-1">*</span>}
    </Label>
  );

  switch (field.fieldType) {
    case "textarea":
      return (
        <div className="space-y-1.5">
          {labelEl}
          <Textarea
            rows={4}
            value={value}
            onChange={e => onChange(e.target.value)}
            placeholder={field.placeholder ?? ""}
            required={field.required}
          />
        </div>
      );

    case "select": {
      const options = (field.options ?? "").split("\n").filter(Boolean);
      return (
        <div className="space-y-1.5">
          {labelEl}
          <Select value={value} onValueChange={onChange}>
            <SelectTrigger>
              <SelectValue placeholder="Select an option" />
            </SelectTrigger>
            <SelectContent>
              {options.map(o => (
                <SelectItem key={o} value={o}>{o}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      );
    }

    case "checkbox":
      return (
        <div className="flex items-center gap-2.5">
          <Switch
            id={`field-${field.id}`}
            checked={value === "true"}
            onCheckedChange={v => onChange(v ? "true" : "false")}
          />
          <Label htmlFor={`field-${field.id}`} className="text-sm cursor-pointer">
            {field.label}
            {field.required && <span className="text-destructive ml-1">*</span>}
          </Label>
        </div>
      );

    case "date":
      return (
        <div className="space-y-1.5">
          {labelEl}
          <Input type="date" value={value} onChange={e => onChange(e.target.value)} required={field.required} />
        </div>
      );

    case "number":
      return (
        <div className="space-y-1.5">
          {labelEl}
          <Input type="number" value={value} onChange={e => onChange(e.target.value)} placeholder={field.placeholder ?? ""} required={field.required} />
        </div>
      );

    case "email":
      return (
        <div className="space-y-1.5">
          {labelEl}
          <Input type="email" value={value} onChange={e => onChange(e.target.value)} placeholder={field.placeholder ?? "e.g. agent@example.com"} required={field.required} />
        </div>
      );

    case "phone":
      return (
        <div className="space-y-1.5">
          {labelEl}
          <Input type="tel" value={value} onChange={e => onChange(e.target.value)} placeholder={field.placeholder ?? "e.g. (208) 555-0100"} required={field.required} />
        </div>
      );

    default:
      return (
        <div className="space-y-1.5">
          {labelEl}
          <Input type="text" value={value} onChange={e => onChange(e.target.value)} placeholder={field.placeholder ?? ""} required={field.required} />
        </div>
      );
  }
}
