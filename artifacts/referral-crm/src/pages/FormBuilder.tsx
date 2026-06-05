import { useState } from "react";
import {
  FormInput, Plus, Trash2, Edit, GripVertical, X, Type, AlignLeft,
  Calendar, Hash, List, CheckSquare, Mail, Phone, Eye, ChevronDown, ChevronUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  useListFormTemplates,
  getListFormTemplatesQueryKey,
  useCreateFormTemplate,
  useUpdateFormTemplate,
  useDeleteFormTemplate,
  useAddFormField,
  useUpdateFormField,
  useDeleteFormField,
  type FormTemplate,
  type FormField,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

type FieldType = "text" | "textarea" | "date" | "number" | "select" | "checkbox" | "email" | "phone";

const FIELD_TYPE_CONFIG: Record<FieldType, { label: string; icon: React.ElementType; description: string }> = {
  text: { label: "Short text", icon: Type, description: "Single line text" },
  textarea: { label: "Long text", icon: AlignLeft, description: "Multi-line text" },
  email: { label: "Email", icon: Mail, description: "Email address" },
  phone: { label: "Phone", icon: Phone, description: "Phone number" },
  number: { label: "Number", icon: Hash, description: "Numeric value" },
  date: { label: "Date", icon: Calendar, description: "Date picker" },
  select: { label: "Dropdown", icon: List, description: "Single choice from list" },
  checkbox: { label: "Checkbox", icon: CheckSquare, description: "Yes / No toggle" },
};

const FIELD_TYPE_OPTIONS = Object.entries(FIELD_TYPE_CONFIG) as [FieldType, typeof FIELD_TYPE_CONFIG[FieldType]][];

interface EditingField {
  id?: number;
  label: string;
  fieldType: FieldType;
  required: boolean;
  placeholder: string;
  options: string;
}

const EMPTY_FIELD: EditingField = {
  label: "",
  fieldType: "text",
  required: false,
  placeholder: "",
  options: "",
};

export default function FormBuilder() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const qKey = getListFormTemplatesQueryKey();

  const { data: templates, isLoading } = useListFormTemplates();
  const createTemplate = useCreateFormTemplate();
  const updateTemplate = useUpdateFormTemplate();
  const deleteTemplate = useDeleteFormTemplate();
  const addField = useAddFormField();
  const updateField = useUpdateFormField();
  const deleteField = useDeleteFormField();

  const [editTemplate, setEditTemplate] = useState<FormTemplate | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editingTitleInline, setEditingTitleInline] = useState(false);

  const [fieldDialog, setFieldDialog] = useState<{ mode: "add" } | { mode: "edit"; field: FormField } | null>(null);
  const [fieldForm, setFieldForm] = useState<EditingField>(EMPTY_FIELD);
  const [expandedTemplates, setExpandedTemplates] = useState<Set<number>>(new Set());
  const [previewTemplate, setPreviewTemplate] = useState<FormTemplate | null>(null);

  function invalidate() { queryClient.invalidateQueries({ queryKey: qKey }); }

  function toggleExpand(id: number) {
    setExpandedTemplates(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function handleCreate() {
    if (!newTitle.trim()) return;
    createTemplate.mutate({ data: { title: newTitle.trim(), description: newDesc.trim() || undefined } }, {
      onSuccess: (t) => {
        invalidate();
        toast({ title: "Form created" });
        setCreateOpen(false);
        setNewTitle(""); setNewDesc("");
        setExpandedTemplates(prev => new Set([...prev, t.id]));
        setEditTemplate(t);
        setEditTitle(t.title);
        setEditDesc(t.description ?? "");
      },
      onError: () => toast({ title: "Failed to create form", variant: "destructive" }),
    });
  }

  function handleSaveTitle() {
    if (!editTemplate || !editTitle.trim()) return;
    updateTemplate.mutate(
      { id: editTemplate.id, data: { title: editTitle.trim(), description: editDesc.trim() || undefined } },
      {
        onSuccess: (t) => {
          invalidate();
          setEditTemplate(t);
          setEditingTitleInline(false);
          toast({ title: "Saved" });
        },
      }
    );
  }

  function handleDeleteTemplate(id: number) {
    deleteTemplate.mutate({ id }, {
      onSuccess: () => {
        invalidate();
        toast({ title: "Form deleted" });
        if (editTemplate?.id === id) setEditTemplate(null);
      },
    });
  }

  function openAddField() {
    setFieldForm(EMPTY_FIELD);
    setFieldDialog({ mode: "add" });
  }

  function openEditField(field: FormField) {
    setFieldForm({
      id: field.id,
      label: field.label,
      fieldType: field.fieldType as FieldType,
      required: field.required,
      placeholder: field.placeholder ?? "",
      options: field.options ?? "",
    });
    setFieldDialog({ mode: "edit", field });
  }

  function handleSaveField() {
    if (!editTemplate || !fieldForm.label.trim()) return;

    if (fieldDialog?.mode === "add") {
      addField.mutate({
        id: editTemplate.id,
        data: {
          label: fieldForm.label.trim(),
          fieldType: fieldForm.fieldType,
          required: fieldForm.required,
          placeholder: fieldForm.placeholder.trim() || undefined,
          options: fieldForm.fieldType === "select" && fieldForm.options.trim() ? fieldForm.options.trim() : undefined,
        },
      }, {
        onSuccess: () => { invalidate(); setFieldDialog(null); toast({ title: "Field added" }); },
        onError: () => toast({ title: "Failed to add field", variant: "destructive" }),
      });
    } else if (fieldDialog?.mode === "edit" && fieldForm.id) {
      updateField.mutate({
        id: editTemplate.id,
        fieldId: fieldForm.id,
        data: {
          label: fieldForm.label.trim(),
          fieldType: fieldForm.fieldType,
          required: fieldForm.required,
          placeholder: fieldForm.placeholder.trim() || undefined,
          options: fieldForm.fieldType === "select" && fieldForm.options.trim() ? fieldForm.options.trim() : undefined,
        },
      }, {
        onSuccess: () => { invalidate(); setFieldDialog(null); toast({ title: "Field updated" }); },
        onError: () => toast({ title: "Failed to update field", variant: "destructive" }),
      });
    }
  }

  function handleDeleteField(fieldId: number) {
    if (!editTemplate) return;
    deleteField.mutate({ id: editTemplate.id, fieldId }, {
      onSuccess: () => { invalidate(); toast({ title: "Field removed" }); },
    });
  }

  const FieldIcon = ({ type }: { type: string }) => {
    const cfg = FIELD_TYPE_CONFIG[type as FieldType];
    if (!cfg) return null;
    const Icon = cfg.icon;
    return <Icon className="w-3.5 h-3.5 text-muted-foreground shrink-0" />;
  };

  const activeTemplate = editTemplate
    ? templates?.find(t => t.id === editTemplate.id) ?? editTemplate
    : null;

  return (
    <div className="flex h-full">
      {/* ── Left panel: template list ── */}
      <div className="w-72 border-r border-border flex flex-col shrink-0">
        <div className="px-4 py-4 border-b border-border flex items-center justify-between">
          <div>
            <h1 className="text-sm font-bold text-foreground flex items-center gap-2">
              <FormInput className="w-4 h-4 text-primary" /> Form Builder
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">Reusable forms for agents</p>
          </div>
          <Button size="sm" className="h-7 px-2 text-xs" onClick={() => setCreateOpen(true)}>
            <Plus className="w-3.5 h-3.5 mr-1" /> New
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto py-2">
          {isLoading ? (
            <div className="space-y-2 px-3 mt-2">
              {[1, 2, 3].map(i => <div key={i} className="h-16 bg-muted animate-pulse rounded-lg" />)}
            </div>
          ) : !templates?.length ? (
            <div className="text-center py-12 px-4">
              <FormInput className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" />
              <p className="text-xs text-muted-foreground">No forms yet</p>
              <Button size="sm" variant="outline" className="mt-3 text-xs" onClick={() => setCreateOpen(true)}>
                Create your first form
              </Button>
            </div>
          ) : (
            <ul className="space-y-1 px-2">
              {templates.map(t => (
                <li key={t.id}>
                  <button
                    onClick={() => { setEditTemplate(t); setEditTitle(t.title); setEditDesc(t.description ?? ""); setEditingTitleInline(false); }}
                    className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors ${
                      activeTemplate?.id === t.id
                        ? "bg-primary/10 border border-primary/20"
                        : "hover:bg-muted/60"
                    }`}
                  >
                    <p className={`text-sm font-medium truncate ${activeTemplate?.id === t.id ? "text-primary" : "text-foreground"}`}>
                      {t.title}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {t.fields.length} {t.fields.length === 1 ? "field" : "fields"}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* ── Right panel: template editor ── */}
      <div className="flex-1 overflow-y-auto">
        {!activeTemplate ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-center">
              <FormInput className="w-12 h-12 text-muted-foreground/20 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">Select a form to edit</p>
              <p className="text-xs text-muted-foreground/60 mt-1">or create a new one</p>
            </div>
          </div>
        ) : (
          <div className="max-w-2xl mx-auto px-6 py-6 space-y-6">
            {/* Title/description editor */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                {editingTitleInline ? (
                  <div className="space-y-2">
                    <Input
                      value={editTitle}
                      onChange={e => setEditTitle(e.target.value)}
                      className="text-lg font-bold h-9"
                      placeholder="Form name"
                      autoFocus
                    />
                    <Input
                      value={editDesc}
                      onChange={e => setEditDesc(e.target.value)}
                      className="text-sm h-8"
                      placeholder="Description (optional)"
                    />
                    <div className="flex gap-2">
                      <Button size="sm" className="h-7 text-xs" onClick={handleSaveTitle} disabled={updateTemplate.isPending}>
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setEditingTitleInline(false); setEditTitle(activeTemplate.title); setEditDesc(activeTemplate.description ?? ""); }}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <h2 className="text-lg font-bold text-foreground">{activeTemplate.title}</h2>
                    {activeTemplate.description && (
                      <p className="text-sm text-muted-foreground mt-0.5">{activeTemplate.description}</p>
                    )}
                  </div>
                )}
              </div>
              {!editingTitleInline && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { setPreviewTemplate(activeTemplate); }}>
                    <Eye className="w-3.5 h-3.5 mr-1" /> Preview
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setEditingTitleInline(true)}>
                    <Edit className="w-3.5 h-3.5 mr-1" /> Rename
                  </Button>
                  <Button
                    size="sm" variant="ghost"
                    className="h-7 px-2 text-xs text-muted-foreground hover:text-red-600"
                    onClick={() => handleDeleteTemplate(activeTemplate.id)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              )}
            </div>

            {/* Fields list */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-foreground">Fields</h3>
                <Button size="sm" className="h-7 px-2 text-xs" onClick={openAddField}>
                  <Plus className="w-3.5 h-3.5 mr-1" /> Add Field
                </Button>
              </div>

              {activeTemplate.fields.length === 0 ? (
                <div className="border-2 border-dashed border-border rounded-lg py-10 text-center">
                  <p className="text-sm text-muted-foreground">No fields yet</p>
                  <p className="text-xs text-muted-foreground/60 mt-1">Add fields to define what agents will fill out</p>
                  <Button size="sm" variant="outline" className="mt-3 text-xs" onClick={openAddField}>
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add first field
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  {activeTemplate.fields.map((field, i) => {
                    const cfg = FIELD_TYPE_CONFIG[field.fieldType as FieldType];
                    return (
                      <div
                        key={field.id}
                        className="flex items-center gap-3 px-4 py-3 bg-muted/40 rounded-lg border border-border hover:border-primary/30 group"
                      >
                        <GripVertical className="w-3.5 h-3.5 text-muted-foreground/30 shrink-0" />
                        <span className="text-xs text-muted-foreground/50 w-4 shrink-0">{i + 1}.</span>
                        <FieldIcon type={field.fieldType} />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">{field.label}</p>
                          <p className="text-xs text-muted-foreground">{cfg?.label ?? field.fieldType}</p>
                        </div>
                        {field.required && (
                          <Badge variant="secondary" className="text-[10px] h-4 shrink-0">Required</Badge>
                        )}
                        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => openEditField(field)}>
                            <Edit className="w-3 h-3" />
                          </Button>
                          <Button size="sm" variant="ghost" className="h-6 w-6 p-0 hover:text-red-600" onClick={() => handleDeleteField(field.id)}>
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Usage hint */}
            {activeTemplate.fields.length > 0 && (
              <div className="bg-muted/40 rounded-lg px-4 py-3 text-xs text-muted-foreground border border-border">
                <p className="font-medium text-foreground mb-0.5">How to use this form</p>
                <p>Open any referral → Forms panel → Send Form → pick this template. A unique link is generated and you can share it directly with the agent.</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Create template dialog ── */}
      <Dialog open={createOpen} onOpenChange={v => { setCreateOpen(v); if (!v) { setNewTitle(""); setNewDesc(""); } }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>New Form</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs font-medium">Form name</Label>
              <Input
                className="mt-1.5"
                value={newTitle}
                onChange={e => setNewTitle(e.target.value)}
                placeholder="e.g. Transaction Info Request"
                onKeyDown={e => e.key === "Enter" && handleCreate()}
                autoFocus
              />
            </div>
            <div>
              <Label className="text-xs font-medium">Description <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input
                className="mt-1.5"
                value={newDesc}
                onChange={e => setNewDesc(e.target.value)}
                placeholder="What is this form for?"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={!newTitle.trim() || createTemplate.isPending}>
              {createTemplate.isPending ? "Creating..." : "Create Form"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Add/Edit field dialog ── */}
      <Dialog open={!!fieldDialog} onOpenChange={v => { if (!v) setFieldDialog(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{fieldDialog?.mode === "add" ? "Add Field" : "Edit Field"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label className="text-xs font-medium">Field type</Label>
              <Select value={fieldForm.fieldType} onValueChange={v => setFieldForm(f => ({ ...f, fieldType: v as FieldType }))}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FIELD_TYPE_OPTIONS.map(([type, cfg]) => {
                    const Icon = cfg.icon;
                    return (
                      <SelectItem key={type} value={type}>
                        <div className="flex items-center gap-2">
                          <Icon className="w-3.5 h-3.5 text-muted-foreground" />
                          <span>{cfg.label}</span>
                          <span className="text-xs text-muted-foreground">— {cfg.description}</span>
                        </div>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-medium">Label <span className="text-destructive">*</span></Label>
              <Input
                className="mt-1.5"
                value={fieldForm.label}
                onChange={e => setFieldForm(f => ({ ...f, label: e.target.value }))}
                placeholder={`e.g. ${fieldForm.fieldType === "date" ? "Close Date" : fieldForm.fieldType === "email" ? "Agent Email" : "Client Full Name"}`}
                autoFocus
              />
            </div>

            {fieldForm.fieldType !== "checkbox" && (
              <div>
                <Label className="text-xs font-medium">Placeholder <span className="text-muted-foreground font-normal">(optional)</span></Label>
                <Input
                  className="mt-1.5"
                  value={fieldForm.placeholder}
                  onChange={e => setFieldForm(f => ({ ...f, placeholder: e.target.value }))}
                  placeholder="Hint text shown inside the field"
                />
              </div>
            )}

            {fieldForm.fieldType === "select" && (
              <div>
                <Label className="text-xs font-medium">Options <span className="text-destructive">*</span></Label>
                <Textarea
                  className="mt-1.5 text-sm"
                  rows={4}
                  value={fieldForm.options}
                  onChange={e => setFieldForm(f => ({ ...f, options: e.target.value }))}
                  placeholder={`One option per line:\nBuyer\nSeller\nRenter`}
                />
                <p className="text-xs text-muted-foreground mt-1">Enter one option per line</p>
              </div>
            )}

            <div className="flex items-center gap-2">
              <Switch
                id="required"
                checked={fieldForm.required}
                onCheckedChange={v => setFieldForm(f => ({ ...f, required: v }))}
              />
              <Label htmlFor="required" className="text-sm cursor-pointer">Required field</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFieldDialog(null)}>Cancel</Button>
            <Button
              onClick={handleSaveField}
              disabled={!fieldForm.label.trim() || addField.isPending || updateField.isPending}
            >
              {addField.isPending || updateField.isPending ? "Saving..." : fieldDialog?.mode === "add" ? "Add Field" : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Preview dialog ── */}
      <Dialog open={!!previewTemplate} onOpenChange={v => { if (!v) setPreviewTemplate(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Eye className="w-4 h-4" /> Preview: {previewTemplate?.title}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 max-h-[60vh] overflow-y-auto py-1">
            {previewTemplate?.description && (
              <p className="text-sm text-muted-foreground">{previewTemplate.description}</p>
            )}
            {previewTemplate?.fields.map(field => {
              const cfg = FIELD_TYPE_CONFIG[field.fieldType as FieldType];
              return (
                <div key={field.id} className="space-y-1.5">
                  <Label className="text-sm font-medium">
                    {field.label}
                    {field.required && <span className="text-destructive ml-1">*</span>}
                  </Label>
                  {field.fieldType === "textarea" ? (
                    <Textarea rows={3} placeholder={field.placeholder ?? ""} disabled className="bg-muted/30" />
                  ) : field.fieldType === "select" ? (
                    <Select disabled>
                      <SelectTrigger className="bg-muted/30"><SelectValue placeholder="Select an option" /></SelectTrigger>
                      <SelectContent>
                        {(field.options ?? "").split("\n").filter(Boolean).map(o => (
                          <SelectItem key={o} value={o}>{o}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : field.fieldType === "checkbox" ? (
                    <div className="flex items-center gap-2">
                      <input type="checkbox" disabled className="h-4 w-4" />
                      <span className="text-sm text-muted-foreground">{field.label}</span>
                    </div>
                  ) : (
                    <Input
                      type={field.fieldType === "date" ? "date" : field.fieldType === "number" ? "number" : field.fieldType === "email" ? "email" : field.fieldType === "phone" ? "tel" : "text"}
                      placeholder={field.placeholder ?? ""}
                      disabled
                      className="bg-muted/30"
                    />
                  )}
                </div>
              );
            })}
            {(!previewTemplate?.fields.length) && (
              <p className="text-sm text-muted-foreground text-center py-4">No fields added yet</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreviewTemplate(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
