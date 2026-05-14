import { useState, useEffect } from "react";
import { DollarSign, CheckCircle, AlertCircle, Clock, ChevronDown, ChevronUp, Edit2, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  useListFees,
  getListFeesQueryKey,
  useUpdateFee,
  useGetFeeSummary,
  type Fee,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

const statusColors: Record<string, string> = {
  pending: "bg-amber-100 text-amber-700 border-amber-200",
  paid: "bg-green-100 text-green-700 border-green-200",
  overdue: "bg-red-100 text-red-700 border-red-200",
  waived: "bg-gray-100 text-gray-500 border-gray-200",
};

const feeTypeLabels: Record<string, string> = {
  referral_fee: "Referral Fee",
  commission: "Commission",
  bonus: "Bonus",
  other: "Other",
};

const feeEditSchema = z.object({
  type: z.enum(["referral_fee", "commission", "bonus", "other"]),
  amount: z.coerce.number().min(0),
  status: z.enum(["pending", "paid", "overdue", "waived"]),
  payableTo: z.string().min(1, "Required"),
  dueDate: z.string().optional().nullable(),
  paidAt: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  salePrice: z.coerce.number().optional().nullable(),
  grossCommissionPercent: z.coerce.number().optional().nullable(),
  transactionCommissionPercent: z.coerce.number().optional().nullable(),
  referralFeePercent: z.coerce.number().optional().nullable(),
  companyAmount: z.coerce.number().optional().nullable(),
  checkNumber: z.string().optional().nullable(),
  checkDate: z.string().optional().nullable(),
  purpose: z.string().optional().nullable(),
});

type FeeEditData = z.infer<typeof feeEditSchema>;

const fmt = (n: number | null | undefined) =>
  n != null
    ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n)
    : "—";

const fmtPct = (n: number | null | undefined) => (n != null ? `${n}%` : "—");

const fmtDate = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleDateString() : "—";

function toDateInput(s: string | null | undefined) {
  if (!s) return "";
  try { return new Date(s).toISOString().split("T")[0]; } catch { return ""; }
}

function calcAmt(base: number | null | undefined, pct: number | null | undefined) {
  if (base == null || pct == null) return null;
  return Math.round(base * pct) / 100;
}

export default function Finances() {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [expandedFees, setExpandedFees] = useState<Set<number>>(new Set());
  const [editFee, setEditFee] = useState<Fee | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const updateFee = useUpdateFee();

  const params = statusFilter && statusFilter !== "all"
    ? { status: statusFilter as "pending" | "paid" | "overdue" | "waived" }
    : {};
  const { data: fees, isLoading } = useListFees(params);
  const { data: feeSummary, isLoading: summaryLoading } = useGetFeeSummary();

  const editForm = useForm<FeeEditData>({
    resolver: zodResolver(feeEditSchema),
    defaultValues: { type: "referral_fee", amount: 0, status: "pending", payableTo: "" },
  });

  const [watchedSalePrice, watchedGrossPct, watchedTransPct, watchedRefPct] =
    editForm.watch(["salePrice", "grossCommissionPercent", "transactionCommissionPercent", "referralFeePercent"]);

  const displayGrossAmt = calcAmt(watchedSalePrice, watchedGrossPct);
  const displayTransAmt = calcAmt(watchedSalePrice, watchedTransPct);
  const displayRefAmt = displayTransAmt != null && watchedRefPct != null
    ? Math.round(displayTransAmt * watchedRefPct) / 100
    : null;
  const displayCompanyAmt = displayTransAmt != null && displayRefAmt != null
    ? Math.round((displayTransAmt - displayRefAmt) * 100) / 100
    : null;

  useEffect(() => {
    if (displayRefAmt != null) editForm.setValue("amount", displayRefAmt);
    if (displayCompanyAmt != null) editForm.setValue("companyAmount", displayCompanyAmt);
  }, [displayRefAmt, displayCompanyAmt]);

  function toggleExpand(id: number) {
    setExpandedFees(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function openEdit(fee: Fee) {
    setEditFee(fee);
    editForm.reset({
      type: fee.type as FeeEditData["type"],
      amount: fee.amount,
      status: fee.status as FeeEditData["status"],
      payableTo: fee.payableTo,
      dueDate: toDateInput(fee.dueDate),
      paidAt: toDateInput(fee.paidAt),
      notes: fee.notes ?? "",
      salePrice: fee.salePrice ?? undefined,
      grossCommissionPercent: fee.grossCommissionPercent ?? undefined,
      transactionCommissionPercent: fee.transactionCommissionPercent ?? undefined,
      referralFeePercent: fee.referralFeePercent ?? undefined,
      companyAmount: fee.companyAmount ?? undefined,
      checkNumber: fee.checkNumber ?? "",
      checkDate: toDateInput(fee.checkDate),
      purpose: fee.purpose ?? "",
    });
  }

  function onSaveEdit(data: FeeEditData) {
    if (!editFee) return;
    updateFee.mutate({
      id: editFee.id,
      data: {
        ...data,
        dueDate: data.dueDate ? new Date(data.dueDate).toISOString() : null,
        paidAt: data.paidAt ? new Date(data.paidAt).toISOString() : null,
        checkDate: data.checkDate ? new Date(data.checkDate).toISOString() : null,
        notes: data.notes || null,
        checkNumber: data.checkNumber || null,
        purpose: data.purpose || null,
        salePrice: data.salePrice ?? null,
        grossCommissionPercent: data.grossCommissionPercent ?? null,
        transactionCommissionPercent: data.transactionCommissionPercent ?? null,
        referralFeePercent: data.referralFeePercent ?? null,
        companyAmount: data.companyAmount ?? null,
      },
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListFeesQueryKey() });
        toast({ title: "Fee updated" });
        setEditFee(null);
      },
      onError: () => toast({ title: "Failed to update fee", variant: "destructive" }),
    });
  }

  function markPaid(feeId: number) {
    updateFee.mutate({ id: feeId, data: { status: "paid", paidAt: new Date().toISOString() } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListFeesQueryKey() });
        toast({ title: "Fee marked as paid" });
      },
      onError: () => toast({ title: "Failed to update fee", variant: "destructive" }),
    });
  }

  function markOverdue(feeId: number) {
    updateFee.mutate({ id: feeId, data: { status: "overdue" } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListFeesQueryKey() });
        toast({ title: "Fee marked as overdue" });
      },
      onError: () => toast({ title: "Failed to update fee", variant: "destructive" }),
    });
  }

  const hasDetail = (fee: Fee) =>
    fee.salePrice != null ||
    fee.grossCommissionPercent != null ||
    fee.referralFeePercent != null ||
    fee.companyAmount != null;

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Finances</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Referral fee & commission tracking</p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Pending", key: "pending", icon: Clock, color: "text-amber-600" },
          { label: "Paid", key: "paid", icon: CheckCircle, color: "text-green-600" },
          { label: "Overdue", key: "overdue", icon: AlertCircle, color: "text-red-600" },
          { label: "Waived", key: "waived", icon: DollarSign, color: "text-gray-400" },
        ].map(({ label, key, icon: Icon, color }) => (
          <Card key={key}>
            <CardContent className="pt-5 pb-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</p>
                  {summaryLoading ? (
                    <Skeleton className="h-7 w-20 mt-1" />
                  ) : (
                    <p className="text-xl font-bold text-foreground mt-1">
                      {fmt(feeSummary?.[key as keyof typeof feeSummary] ?? 0)}
                    </p>
                  )}
                </div>
                <Icon className={`w-5 h-5 ${color}`} />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filter */}
      <div className="flex items-center gap-3">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger data-testid="select-fee-status-filter" className="w-44">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="paid">Paid</SelectItem>
            <SelectItem value="overdue">Overdue</SelectItem>
            <SelectItem value="waived">Waived</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-sm text-muted-foreground">{fees?.length ?? 0} records</p>
      </div>

      {/* Fees list */}
      {isLoading ? (
        <div className="space-y-3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-24 w-full rounded-lg" />)}</div>
      ) : !fees?.length ? (
        <Card>
          <CardContent className="py-12 text-center">
            <DollarSign className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm font-medium text-foreground">No fees found</p>
            <p className="text-xs text-muted-foreground mt-1">Fees are created from individual referrals</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {fees.map(fee => {
            const isExpanded = expandedFees.has(fee.id);
            const feeGrossAmt = fee.salePrice != null && fee.grossCommissionPercent != null
              ? (fee.salePrice * fee.grossCommissionPercent) / 100 : null;
            const feeTransAmt = fee.salePrice != null && fee.transactionCommissionPercent != null
              ? (fee.salePrice * fee.transactionCommissionPercent) / 100 : null;
            const feeRefAmt = feeTransAmt != null && fee.referralFeePercent != null
              ? (feeTransAmt * fee.referralFeePercent) / 100 : null;

            return (
              <div key={fee.id} data-testid={`card-fee-${fee.id}`} className="bg-card border border-border rounded-lg overflow-hidden">
                {/* Main row */}
                <div className="flex items-center gap-4 px-5 py-4">
                  <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-primary/10 shrink-0">
                    <DollarSign className="w-4 h-4 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-foreground">{fmt(fee.amount)}</p>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${statusColors[fee.status] ?? ""}`}>
                        {fee.status}
                      </span>
                      {fee.referralTitle && (
                        <a
                          href={`/referrals/${fee.referralId}`}
                          className="text-xs text-primary hover:underline flex items-center gap-0.5"
                        >
                          {fee.referralTitle}
                          <ExternalLink className="w-2.5 h-2.5 ml-0.5" />
                        </a>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {feeTypeLabels[fee.type] ?? fee.type}
                      {" · Payable to "}
                      <span className="font-medium">{fee.payableTo}</span>
                      {fee.checkNumber ? ` · Check #${fee.checkNumber}` : ""}
                      {fee.checkDate ? ` · ${fmtDate(fee.checkDate)}` : ""}
                    </p>
                    {fee.purpose && (
                      <p className="text-xs text-muted-foreground mt-0.5 italic">{fee.purpose}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {hasDetail(fee) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0"
                        onClick={() => toggleExpand(fee.id)}
                        title={isExpanded ? "Collapse" : "Show commission breakdown"}
                      >
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      data-testid={`button-edit-fee-${fee.id}`}
                      onClick={() => openEdit(fee)}
                    >
                      <Edit2 className="w-3 h-3 mr-1" /> Edit
                    </Button>
                    {fee.status === "pending" && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          data-testid={`button-mark-paid-${fee.id}`}
                          onClick={() => markPaid(fee.id)}
                          disabled={updateFee.isPending}
                        >
                          Mark paid
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs text-destructive hover:bg-destructive/10"
                          onClick={() => markOverdue(fee.id)}
                          disabled={updateFee.isPending}
                        >
                          Overdue
                        </Button>
                      </>
                    )}
                    {fee.paidAt && (
                      <p className="text-xs text-muted-foreground">Paid {fmtDate(fee.paidAt)}</p>
                    )}
                  </div>
                </div>

                {/* Commission breakdown (expanded) */}
                {isExpanded && hasDetail(fee) && (
                  <div className="border-t border-border px-5 pb-4 pt-3 bg-muted/30">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Commission Breakdown</p>
                    <table className="w-full text-xs border border-border rounded overflow-hidden">
                      <thead className="bg-muted">
                        <tr>
                          <th className="text-left font-medium px-3 py-2 text-muted-foreground">Item</th>
                          <th className="text-right font-medium px-3 py-2 text-muted-foreground">%</th>
                          <th className="text-right font-medium px-3 py-2 text-muted-foreground">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="bg-card divide-y divide-border">
                        {fee.salePrice != null && (
                          <tr>
                            <td className="px-3 py-2 font-semibold text-foreground">Sale / Transaction Price</td>
                            <td className="px-3 py-2 text-right text-muted-foreground">—</td>
                            <td className="px-3 py-2 text-right font-bold">{fmt(fee.salePrice)}</td>
                          </tr>
                        )}
                        {fee.grossCommissionPercent != null && (
                          <tr>
                            <td className="px-3 py-2 text-foreground">Gross Commission</td>
                            <td className="px-3 py-2 text-right">{fmtPct(fee.grossCommissionPercent)}</td>
                            <td className="px-3 py-2 text-right">{fmt(feeGrossAmt)}</td>
                          </tr>
                        )}
                        {fee.transactionCommissionPercent != null && (
                          <tr>
                            <td className="px-3 py-2 text-foreground">Transaction Commission</td>
                            <td className="px-3 py-2 text-right">{fmtPct(fee.transactionCommissionPercent)}</td>
                            <td className="px-3 py-2 text-right">{fmt(feeTransAmt)}</td>
                          </tr>
                        )}
                        <tr className="bg-primary/5">
                          <td className="px-3 py-2 font-semibold text-foreground">
                            Referral Fee
                            <span className="font-normal text-muted-foreground ml-1">· {fee.payableTo}</span>
                          </td>
                          <td className="px-3 py-2 text-right">{fmtPct(fee.referralFeePercent)}</td>
                          <td className="px-3 py-2 text-right font-bold text-primary">
                            {fmt(feeRefAmt ?? fee.amount)}
                          </td>
                        </tr>
                        {fee.companyAmount != null && (
                          <tr>
                            <td className="px-3 py-2 text-foreground">Company Amount</td>
                            <td className="px-3 py-2 text-right text-muted-foreground">—</td>
                            <td className="px-3 py-2 text-right font-semibold">{fmt(fee.companyAmount)}</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                    {fee.notes && (
                      <p className="text-xs text-muted-foreground mt-2 italic">{fee.notes}</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Fee — Accounting Sheet Dialog */}
      <Dialog open={!!editFee} onOpenChange={open => { if (!open) setEditFee(null); }}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Edit Fee — Accounting Sheet
              {editFee?.referralTitle && (
                <span className="ml-2 text-sm font-normal text-muted-foreground">{editFee.referralTitle}</span>
              )}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={editForm.handleSubmit(onSaveEdit)} className="space-y-5">
            {/* Type / Status / Purpose */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Type</label>
                <Controller control={editForm.control} name="type" render={({ field }) => (
                  <Select onValueChange={field.onChange} value={field.value}>
                    <SelectTrigger className="mt-1 h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="referral_fee">Referral Fee</SelectItem>
                      <SelectItem value="commission">Commission</SelectItem>
                      <SelectItem value="bonus">Bonus</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                )} />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Status</label>
                <Controller control={editForm.control} name="status" render={({ field }) => (
                  <Select onValueChange={field.onChange} value={field.value}>
                    <SelectTrigger className="mt-1 h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="paid">Paid</SelectItem>
                      <SelectItem value="overdue">Overdue</SelectItem>
                      <SelectItem value="waived">Waived</SelectItem>
                    </SelectContent>
                  </Select>
                )} />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Purpose / Category</label>
                <Input className="mt-1 h-9" placeholder="e.g. Broker to Broker" {...editForm.register("purpose")} />
              </div>
            </div>

            {/* Commission Calculator */}
            <div className="rounded-lg border border-border overflow-hidden">
              <div className="bg-muted px-4 py-2.5 border-b border-border">
                <p className="text-xs font-semibold text-foreground uppercase tracking-wider">Commission Breakdown</p>
              </div>
              <div className="p-4 space-y-3">
                <div className="grid grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Sale / Transaction Price ($)</label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      className="mt-1 h-9"
                      placeholder="0.00"
                      {...editForm.register("salePrice", {
                        setValueAs: v => (v === "" || v == null) ? null : Number(v),
                      })}
                    />
                  </div>
                  <div />
                </div>

                <table className="w-full text-sm border border-border rounded overflow-hidden">
                  <thead className="bg-muted/60">
                    <tr>
                      <th className="text-left text-xs font-medium text-muted-foreground px-3 py-2">Commission Item</th>
                      <th className="text-right text-xs font-medium text-muted-foreground px-3 py-2 w-32">% of Sale Price</th>
                      <th className="text-right text-xs font-medium text-muted-foreground px-3 py-2 w-36">Calculated Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-card">
                    <tr>
                      <td className="px-3 py-2 text-sm text-foreground">Gross Commission</td>
                      <td className="px-3 py-2">
                        <Input
                          type="number"
                          step="0.001"
                          min="0"
                          max="100"
                          className="h-8 text-right w-full"
                          placeholder="0.000"
                          {...editForm.register("grossCommissionPercent", {
                            setValueAs: v => (v === "" || v == null) ? null : Number(v),
                          })}
                        />
                      </td>
                      <td className="px-3 py-2 text-right text-sm font-medium">{fmt(displayGrossAmt)}</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 text-sm text-foreground">Transaction Commission</td>
                      <td className="px-3 py-2">
                        <Input
                          type="number"
                          step="0.001"
                          min="0"
                          max="100"
                          className="h-8 text-right w-full"
                          placeholder="0.000"
                          {...editForm.register("transactionCommissionPercent", {
                            setValueAs: v => (v === "" || v == null) ? null : Number(v),
                          })}
                        />
                      </td>
                      <td className="px-3 py-2 text-right text-sm font-medium">{fmt(displayTransAmt)}</td>
                    </tr>
                    <tr className="bg-primary/5">
                      <td className="px-3 py-2 text-sm font-semibold text-foreground">Referral Fee (% of Trans Comm)</td>
                      <td className="px-3 py-2">
                        <Input
                          type="number"
                          step="0.001"
                          min="0"
                          max="100"
                          className="h-8 text-right w-full"
                          placeholder="0.000"
                          {...editForm.register("referralFeePercent", {
                            setValueAs: v => (v === "" || v == null) ? null : Number(v),
                          })}
                        />
                      </td>
                      <td className="px-3 py-2 text-right text-sm font-bold text-primary">{fmt(displayRefAmt)}</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 text-sm text-foreground">Company Amount</td>
                      <td className="px-3 py-2 text-right text-xs text-muted-foreground">auto</td>
                      <td className="px-3 py-2 text-right text-sm font-semibold">{fmt(displayCompanyAmt)}</td>
                    </tr>
                  </tbody>
                </table>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Referral Fee Amount ($) <span className="text-muted-foreground/60">— override if needed</span></label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      className="mt-1 h-9"
                      {...editForm.register("amount", { valueAsNumber: true })}
                    />
                    {editForm.formState.errors.amount && (
                      <p className="text-xs text-destructive mt-0.5">{editForm.formState.errors.amount.message}</p>
                    )}
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Company Amount ($) <span className="text-muted-foreground/60">— override if needed</span></label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      className="mt-1 h-9"
                      {...editForm.register("companyAmount", {
                        setValueAs: v => (v === "" || v == null) ? null : Number(v),
                      })}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Payment Details */}
            <div className="rounded-lg border border-border overflow-hidden">
              <div className="bg-muted px-4 py-2.5 border-b border-border">
                <p className="text-xs font-semibold text-foreground uppercase tracking-wider">Payment Details</p>
              </div>
              <div className="p-4 space-y-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Payable To (Written To)</label>
                  <Input
                    className="mt-1 h-9"
                    placeholder="Name, firm, or organization"
                    {...editForm.register("payableTo")}
                  />
                  {editForm.formState.errors.payableTo && (
                    <p className="text-xs text-destructive mt-0.5">{editForm.formState.errors.payableTo.message}</p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Check Number</label>
                    <Input className="mt-1 h-9" placeholder="e.g. 12345" {...editForm.register("checkNumber")} />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Check Date</label>
                    <Input type="date" className="mt-1 h-9" {...editForm.register("checkDate")} />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Due Date</label>
                    <Input type="date" className="mt-1 h-9" {...editForm.register("dueDate")} />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Paid At</label>
                    <Input type="date" className="mt-1 h-9" {...editForm.register("paidAt")} />
                  </div>
                </div>
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="text-xs font-medium text-muted-foreground">Notes / Special Instructions</label>
              <Textarea className="mt-1" rows={2} placeholder="Any additional notes..." {...editForm.register("notes")} />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditFee(null)}>Cancel</Button>
              <Button type="submit" disabled={updateFee.isPending}>
                {updateFee.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
