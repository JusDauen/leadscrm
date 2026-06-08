import { useState } from "react";
import {
  Inbox, Clock, CheckCircle2, XCircle, RefreshCw, Eye, ArrowRight,
  User, Mail, Phone, Tag, MessageSquare, Search, Filter, ChevronDown,
  Edit, Trash2, Copy, TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  useListIntakeSubmissions,
  getListIntakeSubmissionsQueryKey,
  useUpdateIntakeSubmission,
  useDeleteIntakeSubmission,
  useConvertIntakeToReferral,
  useIncubateIntakeLead,
  useListReferralSources,
  useListContacts,
  type IntakeSubmission,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";

const STATUS_CONFIG = {
  pending:   { label: "Pending",   color: "bg-amber-100 text-amber-800 border-amber-200",   icon: Clock },
  reviewing: { label: "Reviewing", color: "bg-blue-100 text-blue-800 border-blue-200",      icon: Eye },
  converted: { label: "Converted", color: "bg-green-100 text-green-800 border-green-200",   icon: CheckCircle2 },
  incubated: { label: "Incubating", color: "bg-violet-100 text-violet-800 border-violet-200", icon: TrendingUp },
  rejected:  { label: "Rejected",  color: "bg-red-100 text-red-800 border-red-200",         icon: XCircle },
} as const;

type StatusKey = keyof typeof STATUS_CONFIG;
type FilterStatus = StatusKey | "all";

export default function IntakeQueue() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [, navigate] = useLocation();

  const [filterStatus, setFilterStatus] = useState<FilterStatus>("all");
  const [search, setSearch] = useState("");
  const [detailItem, setDetailItem] = useState<IntakeSubmission | null>(null);
  const [editItem, setEditItem] = useState<IntakeSubmission | null>(null);
  const [convertItem, setConvertItem] = useState<IntakeSubmission | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const params = filterStatus !== "all" ? { status: filterStatus } : undefined;
  const { data: submissions, isLoading, refetch } = useListIntakeSubmissions(params);
  const { data: referralSources } = useListReferralSources();
  const { data: allContacts } = useListContacts();

  const updateSubmission = useUpdateIntakeSubmission();
  const deleteSubmission = useDeleteIntakeSubmission();
  const convertToReferral = useConvertIntakeToReferral();
  const incubateLead = useIncubateIntakeLead();

  // Edit form state
  const [editForm, setEditForm] = useState({
    clientFirstName: "", clientLastName: "", clientEmail: "",
    clientPhone: "", referralSource: "", fileType: "", comments: "",
  });

  // Convert form state
  const [convertForm, setConvertForm] = useState({
    referralSourceId: "",
    agentId: "",
    notes: "",
  });

  const agents = allContacts?.filter(c => c.type === "agent") ?? [];

  function invalidate() {
    qc.invalidateQueries({ queryKey: getListIntakeSubmissionsQueryKey() });
    qc.invalidateQueries({ queryKey: getListIntakeSubmissionsQueryKey(params) });
  }

  function openEdit(item: IntakeSubmission) {
    setEditForm({
      clientFirstName: item.clientFirstName ?? "",
      clientLastName: item.clientLastName ?? "",
      clientEmail: item.clientEmail ?? "",
      clientPhone: item.clientPhone ?? "",
      referralSource: item.referralSource ?? "",
      fileType: item.fileType ?? "",
      comments: item.comments ?? "",
    });
    setEditItem(item);
    // Also mark as reviewing if still pending
    if (item.status === "pending") {
      updateSubmission.mutate({ id: item.id, data: { status: "reviewing" } }, {
        onSuccess: invalidate,
      });
    }
  }

  function handleSaveEdit() {
    if (!editItem) return;
    updateSubmission.mutate({ id: editItem.id, data: editForm }, {
      onSuccess: () => {
        invalidate();
        setEditItem(null);
        toast({ title: "Intake record updated" });
      },
      onError: () => toast({ title: "Failed to save", variant: "destructive" }),
    });
  }

  function handleDelete() {
    if (deleteId === null) return;
    deleteSubmission.mutate({ id: deleteId }, {
      onSuccess: () => {
        invalidate();
        setDeleteId(null);
        toast({ title: "Intake record deleted" });
        if (detailItem?.id === deleteId) setDetailItem(null);
      },
    });
  }

  function handleIncubate(item: IntakeSubmission) {
    incubateLead.mutate({ id: item.id }, {
      onSuccess: (result) => {
        invalidate();
        toast({ title: "Moved to Lead Pipeline!", description: "Opening the lead…" });
        navigate(`/leads`);
      },
      onError: () => toast({ title: "Failed to incubate", variant: "destructive" }),
    });
  }

  function openConvert(item: IntakeSubmission) {
    setConvertForm({ referralSourceId: "", agentId: "", notes: "" });
    setConvertItem(item);
  }

  function handleConvert() {
    if (!convertItem || !convertForm.referralSourceId) return;
    convertToReferral.mutate({
      id: convertItem.id,
      data: {
        referralSourceId: Number(convertForm.referralSourceId),
        agentId: convertForm.agentId ? Number(convertForm.agentId) : undefined,
        notes: convertForm.notes || undefined,
      },
    }, {
      onSuccess: (result) => {
        invalidate();
        setConvertItem(null);
        toast({ title: "Referral created successfully!" });
        navigate(`/referrals/${result.referralId}`);
      },
      onError: () => toast({ title: "Failed to convert", variant: "destructive" }),
    });
  }

  // Filter by search
  const filtered = (submissions ?? []).filter(s => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return [
      s.clientFirstName, s.clientLastName, s.clientEmail, s.clientPhone,
      s.referralSource, s.fileType, s.comments, s.rawEmailSubject, s.rawEmailFrom,
    ].some(v => v?.toLowerCase().includes(q));
  });

  const counts = (submissions ?? []).reduce<Record<string, number>>((acc, s) => {
    acc[s.status] = (acc[s.status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="flex h-full min-h-0">
      {/* ── Left: list panel ── */}
      <div className={`flex flex-col border-r border-border ${detailItem ? "w-1/2" : "flex-1"} min-w-0`}>
        {/* Header */}
        <div className="px-5 py-4 border-b border-border">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h1 className="text-base font-bold text-foreground flex items-center gap-2">
                <Inbox className="w-4 h-4 text-primary" /> Intake Queue
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                Emails parsed and awaiting review
              </p>
            </div>
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => refetch()}>
              <RefreshCw className="w-3.5 h-3.5 mr-1" /> Refresh
            </Button>
          </div>

          {/* Status filter tabs */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {(["all", "pending", "reviewing", "incubated", "converted", "rejected"] as const).map(s => {
              const count = s === "all" ? (submissions?.length ?? 0) : (counts[s] ?? 0);
              return (
                <button
                  key={s}
                  onClick={() => setFilterStatus(s)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors flex items-center gap-1 ${
                    filterStatus === s
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                >
                  {s === "all" ? "All" : STATUS_CONFIG[s].label}
                  <span className={`${filterStatus === s ? "bg-white/20" : "bg-background"} text-[10px] px-1 rounded-full`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search */}
          <div className="relative mt-2">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input
              className="pl-8 h-8 text-xs"
              placeholder="Search by name, email, phone, source…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="space-y-2 p-4">
              {[1, 2, 3].map(i => <div key={i} className="h-20 bg-muted animate-pulse rounded-lg" />)}
            </div>
          ) : !filtered.length ? (
            <div className="text-center py-16">
              <Inbox className="w-10 h-10 text-muted-foreground/20 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">
                {search ? "No results match your search" : "No intake submissions"}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {filtered.map(item => {
                const cfg = STATUS_CONFIG[item.status as StatusKey] ?? STATUS_CONFIG.pending;
                const Icon = cfg.icon;
                const clientName = [item.clientFirstName, item.clientLastName].filter(Boolean).join(" ") || "Unknown Client";
                const isActive = detailItem?.id === item.id;

                return (
                  <li
                    key={item.id}
                    onClick={() => setDetailItem(isActive ? null : item)}
                    className={`px-5 py-3.5 cursor-pointer hover:bg-muted/40 transition-colors ${isActive ? "bg-primary/5 border-l-2 border-primary" : ""}`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${cfg.color}`}>
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <p className="text-sm font-semibold text-foreground truncate">{clientName}</p>
                          <Badge variant="outline" className={`text-[10px] h-4 px-1.5 shrink-0 ${cfg.color}`}>
                            {cfg.label}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                          {item.fileType && (
                            <span className="flex items-center gap-1">
                              <Tag className="w-3 h-3" /> {item.fileType}
                            </span>
                          )}
                          {item.clientEmail && (
                            <span className="flex items-center gap-1 truncate max-w-[140px]">
                              <Mail className="w-3 h-3 shrink-0" /> {item.clientEmail}
                            </span>
                          )}
                          {item.clientPhone && (
                            <span className="flex items-center gap-1">
                              <Phone className="w-3 h-3" /> {item.clientPhone}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground/60 mt-1">
                          {item.rawEmailSubject && <span className="truncate block">"{item.rawEmailSubject}"</span>}
                          {new Date(item.createdAt).toLocaleString()}
                        </p>
                      </div>
                      {item.status === "pending" || item.status === "reviewing" ? (
                        <div className="flex flex-col gap-1 shrink-0">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[10px]"
                            onClick={e => { e.stopPropagation(); handleIncubate(item); }}
                            disabled={incubateLead.isPending}
                          >
                            <TrendingUp className="w-3 h-3 mr-1" /> Incubate
                          </Button>
                          <Button
                            size="sm"
                            className="h-6 px-2 text-[10px]"
                            onClick={e => { e.stopPropagation(); openConvert(item); }}
                          >
                            <ArrowRight className="w-3 h-3 mr-1" /> Convert
                          </Button>
                        </div>
                      ) : item.status === "converted" && item.convertedReferralId ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[10px] shrink-0"
                          onClick={e => { e.stopPropagation(); navigate(`/referrals/${item.convertedReferralId}`); }}
                        >
                          View Referral
                        </Button>
                      ) : item.status === "incubated" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[10px] shrink-0"
                          onClick={e => { e.stopPropagation(); navigate(`/leads`); }}
                        >
                          <TrendingUp className="w-3 h-3 mr-1" /> View Lead
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* ── Right: detail panel ── */}
      {detailItem && (
        <div className="w-1/2 flex flex-col border-l border-border overflow-y-auto">
          <div className="px-5 py-4 border-b border-border flex items-start justify-between">
            <div>
              <h2 className="text-sm font-bold text-foreground">
                {[detailItem.clientFirstName, detailItem.clientLastName].filter(Boolean).join(" ") || "Unknown Client"}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Received {new Date(detailItem.createdAt).toLocaleString()}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
              {(detailItem.status === "pending" || detailItem.status === "reviewing") && (
                <>
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => openEdit(detailItem)}>
                    <Edit className="w-3.5 h-3.5 mr-1" /> Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    onClick={() => handleIncubate(detailItem)}
                    disabled={incubateLead.isPending}
                  >
                    <TrendingUp className="w-3.5 h-3.5 mr-1" /> Incubate
                  </Button>
                  <Button size="sm" className="h-7 px-2 text-xs" onClick={() => openConvert(detailItem)}>
                    <ArrowRight className="w-3.5 h-3.5 mr-1" /> Convert
                  </Button>
                </>
              )}
              {detailItem.status === "incubated" && (
                <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => navigate(`/leads`)}>
                  <TrendingUp className="w-3.5 h-3.5 mr-1" /> View in Pipeline
                </Button>
              )}
              {detailItem.status === "converted" && detailItem.convertedReferralId && (
                <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => navigate(`/referrals/${detailItem.convertedReferralId}`)}>
                  View Referral →
                </Button>
              )}
              <Button
                size="sm" variant="ghost"
                className="h-7 w-7 p-0 text-muted-foreground hover:text-red-600"
                onClick={() => setDeleteId(detailItem.id)}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
              <button
                className="text-muted-foreground hover:text-foreground ml-1 text-lg leading-none"
                onClick={() => setDetailItem(null)}
              >
                ×
              </button>
            </div>
          </div>

          <div className="px-5 py-4 space-y-5">
            {/* Status */}
            <div>
              {(() => {
                const cfg = STATUS_CONFIG[detailItem.status as StatusKey] ?? STATUS_CONFIG.pending;
                const Icon = cfg.icon;
                return (
                  <Badge variant="outline" className={`${cfg.color} text-xs px-2 py-0.5`}>
                    <Icon className="w-3 h-3 mr-1" /> {cfg.label}
                  </Badge>
                );
              })()}
              {detailItem.reviewedBy && (
                <p className="text-xs text-muted-foreground mt-1">
                  Reviewed by {detailItem.reviewedBy}
                  {detailItem.reviewedAt ? ` on ${new Date(detailItem.reviewedAt).toLocaleDateString()}` : ""}
                </p>
              )}
            </div>

            {/* Client fields */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Client Info</p>
              <div className="space-y-2">
                <DetailRow icon={User} label="Name" value={[detailItem.clientFirstName, detailItem.clientLastName].filter(Boolean).join(" ") || "—"} />
                <DetailRow icon={Mail} label="Email" value={detailItem.clientEmail} copyable />
                <DetailRow icon={Phone} label="Phone" value={detailItem.clientPhone} copyable />
                <DetailRow icon={Tag} label="File Type" value={detailItem.fileType} />
                <DetailRow icon={User} label="Referral Source" value={detailItem.referralSource} />
              </div>
            </div>

            {/* Comments */}
            {detailItem.comments && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Comments</p>
                <div className="bg-muted/40 rounded-lg px-3 py-2.5 text-sm text-foreground border border-border">
                  {detailItem.comments}
                </div>
              </div>
            )}

            {/* Raw email */}
            {(detailItem.rawEmailFrom || detailItem.rawEmailSubject || detailItem.rawEmailBody) && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Original Email</p>
                <div className="bg-muted/30 rounded-lg border border-border overflow-hidden">
                  {detailItem.rawEmailFrom && (
                    <div className="px-3 py-2 border-b border-border text-xs">
                      <span className="text-muted-foreground">From: </span>
                      <span className="text-foreground font-medium">{detailItem.rawEmailFrom}</span>
                    </div>
                  )}
                  {detailItem.rawEmailSubject && (
                    <div className="px-3 py-2 border-b border-border text-xs">
                      <span className="text-muted-foreground">Subject: </span>
                      <span className="text-foreground font-medium">{detailItem.rawEmailSubject}</span>
                    </div>
                  )}
                  {detailItem.rawEmailBody && (
                    <div className="px-3 py-2.5 text-xs text-foreground whitespace-pre-wrap font-mono leading-relaxed max-h-60 overflow-y-auto">
                      {detailItem.rawEmailBody}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Edit dialog ── */}
      <Dialog open={!!editItem} onOpenChange={v => { if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Edit Intake Record</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-medium">First Name</Label>
                <Input className="mt-1" value={editForm.clientFirstName} onChange={e => setEditForm(f => ({ ...f, clientFirstName: e.target.value }))} placeholder="First name" />
              </div>
              <div>
                <Label className="text-xs font-medium">Last Name</Label>
                <Input className="mt-1" value={editForm.clientLastName} onChange={e => setEditForm(f => ({ ...f, clientLastName: e.target.value }))} placeholder="Last name" />
              </div>
            </div>
            <div>
              <Label className="text-xs font-medium">Email</Label>
              <Input className="mt-1" type="email" value={editForm.clientEmail} onChange={e => setEditForm(f => ({ ...f, clientEmail: e.target.value }))} placeholder="client@example.com" />
            </div>
            <div>
              <Label className="text-xs font-medium">Phone</Label>
              <Input className="mt-1" type="tel" value={editForm.clientPhone} onChange={e => setEditForm(f => ({ ...f, clientPhone: e.target.value }))} placeholder="(208) 555-0100" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-medium">File Type</Label>
                <Select value={editForm.fileType} onValueChange={v => setEditForm(f => ({ ...f, fileType: v }))}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Type…" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Buyer">Buyer</SelectItem>
                    <SelectItem value="Seller">Seller</SelectItem>
                    <SelectItem value="Buyer/Seller">Buyer/Seller</SelectItem>
                    <SelectItem value="Renter">Renter</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs font-medium">Referral Source</Label>
                <Input className="mt-1" value={editForm.referralSource} onChange={e => setEditForm(f => ({ ...f, referralSource: e.target.value }))} placeholder="Agent name or company" />
              </div>
            </div>
            <div>
              <Label className="text-xs font-medium">Comments</Label>
              <Textarea className="mt-1 text-sm" rows={3} value={editForm.comments} onChange={e => setEditForm(f => ({ ...f, comments: e.target.value }))} placeholder="Additional notes…" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditItem(null)}>Cancel</Button>
            <Button onClick={handleSaveEdit} disabled={updateSubmission.isPending}>
              {updateSubmission.isPending ? "Saving…" : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Convert dialog ── */}
      <Dialog open={!!convertItem} onOpenChange={v => { if (!v) setConvertItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowRight className="w-4 h-4 text-primary" /> Convert to Referral
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {convertItem && (
              <div className="bg-muted/40 rounded-lg px-3 py-2.5 border border-border text-sm">
                <p className="font-medium text-foreground">
                  {[convertItem.clientFirstName, convertItem.clientLastName].filter(Boolean).join(" ") || "Unknown Client"}
                </p>
                {convertItem.fileType && <p className="text-xs text-muted-foreground mt-0.5">{convertItem.fileType}</p>}
              </div>
            )}
            <div>
              <Label className="text-xs font-semibold">Referral Source <span className="text-destructive">*</span></Label>
              <p className="text-xs text-muted-foreground mb-1.5 mt-0.5">Which contact in the system is sending this referral?</p>
              <Select value={convertForm.referralSourceId} onValueChange={v => setConvertForm(f => ({ ...f, referralSourceId: v }))}>
                <SelectTrigger>
                  <SelectValue placeholder="Select referral source…" />
                </SelectTrigger>
                <SelectContent>
                  {referralSources?.map(s => (
                    <SelectItem key={s.id} value={String(s.id)}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs font-semibold">Assign to Agent <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Select value={convertForm.agentId} onValueChange={v => setConvertForm(f => ({ ...f, agentId: v }))}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue placeholder="Assign later…" />
                </SelectTrigger>
                <SelectContent>
                  {agents.map(a => (
                    <SelectItem key={a.id} value={String(a.id)}>
                      {a.firstName} {a.lastName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs font-semibold">Notes <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Textarea
                className="mt-1.5 text-sm"
                rows={2}
                value={convertForm.notes}
                onChange={e => setConvertForm(f => ({ ...f, notes: e.target.value }))}
                placeholder="Any additional context for this referral…"
              />
            </div>
            <div className="bg-primary/5 rounded-lg px-3 py-2.5 border border-primary/20 text-xs text-muted-foreground">
              This will create a full referral with the client info from the intake record and take you directly to the referral page.
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConvertItem(null)}>Cancel</Button>
            <Button
              onClick={handleConvert}
              disabled={!convertForm.referralSourceId || convertToReferral.isPending}
            >
              {convertToReferral.isPending ? "Creating…" : "Create Referral →"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete confirmation ── */}
      <AlertDialog open={deleteId !== null} onOpenChange={v => { if (!v) setDeleteId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete intake record?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove this intake submission. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function DetailRow({
  icon: Icon, label, value, copyable,
}: {
  icon: React.ElementType;
  label: string;
  value?: string | null;
  copyable?: boolean;
}) {
  const { toast } = useToast();
  if (!value) return null;
  return (
    <div className="flex items-center gap-2.5">
      <Icon className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
      <span className="text-xs text-muted-foreground w-24 shrink-0">{label}</span>
      <span className="text-sm text-foreground flex-1">{value}</span>
      {copyable && (
        <button
          onClick={() => navigator.clipboard.writeText(value).then(() => toast({ title: "Copied!" }))}
          className="text-muted-foreground hover:text-foreground"
        >
          <Copy className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}
