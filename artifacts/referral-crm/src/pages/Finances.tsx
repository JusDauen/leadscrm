import { useState, useEffect } from "react";
import { DollarSign, CheckCircle, AlertCircle, Clock, ChevronDown, ChevronUp, Edit2, ExternalLink, Plus, X, ArrowUpDown } from "lucide-react";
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
  status: z.enum(["pending", "paid", "overdue", "waived"]),
  purpose: z.string().optional().nullable(),
  // Commission info (shared for the file)
  salePrice: z.coerce.number().optional().nullable(),
  grossCommissionPercent: z.coerce.number().optional().nullable(),
  transactionCommissionPercent: z.coerce.number().optional().nullable(),
  // Referral Fee 1
  referralFeePercent: z.coerce.number().optional().nullable(),
  amount: z.coerce.number().min(0),
  payableTo: z.string().min(1, "Required"),
  payToAddress: z.string().optional().nullable(),
  // Referral Fee 2
  referralFeePercent2: z.coerce.number().optional().nullable(),
  amount2: z.coerce.number().optional().nullable(),
  payableTo2: z.string().optional().nullable(),
  payToAddress2: z.string().optional().nullable(),
  // Referral Fee 3
  referralFeePercent3: z.coerce.number().optional().nullable(),
  amount3: z.coerce.number().optional().nullable(),
  payableTo3: z.string().optional().nullable(),
  payToAddress3: z.string().optional().nullable(),
  // AGCI
  companyAmount: z.coerce.number().optional().nullable(),
  // Payment
  dueDate: z.string().optional().nullable(),
  paidAt: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

type FeeEditData = z.infer<typeof feeEditSchema>;

const fmt = (n: number | null | undefined) =>
  n != null
    ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n)
    : "—";

const fmtPct = (n: number | null | undefined) => (n != null ? `${n}%` : "—");
const fmtDate = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString() : "—");

function toDateInput(s: string | null | undefined) {
  if (!s) return "";
  try { return new Date(s).toISOString().split("T")[0]; } catch { return ""; }
}

function pctOf(base: number | null | undefined, pct: number | null | undefined) {
  if (base == null || pct == null) return null;
  return Math.round(base * pct) / 100;
}

export default function Finances() {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [referralSearch, setReferralSearch] = useState<string>("");
  const [referralSort, setReferralSort] = useState<"asc" | "desc" | null>(null);
  const [expandedFees, setExpandedFees] = useState<Set<number>>(new Set());
  const [editFee, setEditFee] = useState<Fee | null>(null);
  const [showFee2, setShowFee2] = useState(false);
  const [showFee3, setShowFee3] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const updateFee = useUpdateFee();

  const params = statusFilter && statusFilter !== "all"
    ? { status: statusFilter as "pending" | "paid" | "overdue" | "waived" }
    : {};
  const { data: feesRaw, isLoading } = useListFees(params);
  const { data: feeSummary, isLoading: summaryLoading } = useGetFeeSummary();

  const fees = (() => {
    let list = feesRaw ?? [];
    if (referralSearch.trim()) {
      list = list.filter(f =>
        f.referralTitle?.toLowerCase().includes(referralSearch.toLowerCase())
      );
    }
    if (referralSort) {
      list = [...list].sort((a, b) => {
        const at = (a.referralTitle ?? "").toLowerCase();
        const bt = (b.referralTitle ?? "").toLowerCase();
        return referralSort === "asc" ? at.localeCompare(bt) : bt.localeCompare(at);
      });
    }
    return list;
  })();

  const editForm = useForm<FeeEditData>({
    resolver: zodResolver(feeEditSchema),
    defaultValues: { type: "referral_fee", amount: 0, status: "pending", payableTo: "" },
  });

  const [
    watchedSalePrice, watchedGrossPct, watchedTransPct,
    watchedRefPct, watchedRef2Pct, watchedRef3Pct,
    watchedAmt, watchedAmt2, watchedAmt3,
  ] = editForm.watch([
    "salePrice", "grossCommissionPercent", "transactionCommissionPercent",
    "referralFeePercent", "referralFeePercent2", "referralFeePercent3",
    "amount", "amount2", "amount3",
  ]);

  const displayGrossAmt = pctOf(watchedSalePrice, watchedGrossPct);
  const displayTransAmt = pctOf(watchedSalePrice, watchedTransPct);
  const displayRefAmt = displayTransAmt != null && watchedRefPct != null
    ? Math.round(displayTransAmt * watchedRefPct) / 100 : null;
  const displayRef2Amt = displayTransAmt != null && watchedRef2Pct != null
    ? Math.round(displayTransAmt * watchedRef2Pct) / 100 : null;
  const displayRef3Amt = displayTransAmt != null && watchedRef3Pct != null
    ? Math.round(displayTransAmt * watchedRef3Pct) / 100 : null;
  const displayAgci = displayTransAmt != null
    ? Math.round((displayTransAmt - (watchedAmt || 0) - (watchedAmt2 || 0) - (watchedAmt3 || 0)) * 100) / 100
    : null;

  useEffect(() => { if (displayRefAmt != null) editForm.setValue("amount", displayRefAmt); }, [displayRefAmt]);
  useEffect(() => { if (displayRef2Amt != null) editForm.setValue("amount2", displayRef2Amt); }, [displayRef2Amt]);
  useEffect(() => { if (displayRef3Amt != null) editForm.setValue("amount3", displayRef3Amt); }, [displayRef3Amt]);
  useEffect(() => { if (displayAgci != null) editForm.setValue("companyAmount", displayAgci); }, [displayAgci]);

  function toggleExpand(id: number) {
    setExpandedFees(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function openEdit(fee: Fee) {
    setEditFee(fee);
    const has2 = !!(fee.payableTo2 || fee.amount2 || fee.referralFeePercent2);
    const has3 = !!(fee.payableTo3 || fee.amount3 || fee.referralFeePercent3);
    setShowFee2(has2);
    setShowFee3(has3);
    editForm.reset({
      type: fee.type as FeeEditData["type"],
      status: fee.status as FeeEditData["status"],
      purpose: fee.purpose ?? "",
      salePrice: fee.salePrice ?? undefined,
      grossCommissionPercent: fee.grossCommissionPercent ?? undefined,
      transactionCommissionPercent: fee.transactionCommissionPercent ?? undefined,
      referralFeePercent: fee.referralFeePercent ?? undefined,
      amount: fee.amount,
      payableTo: fee.payableTo,
      payToAddress: fee.payToAddress ?? "",
      referralFeePercent2: fee.referralFeePercent2 ?? undefined,
      amount2: fee.amount2 ?? undefined,
      payableTo2: fee.payableTo2 ?? "",
      payToAddress2: fee.payToAddress2 ?? "",
      referralFeePercent3: fee.referralFeePercent3 ?? undefined,
      amount3: fee.amount3 ?? undefined,
      payableTo3: fee.payableTo3 ?? "",
      payToAddress3: fee.payToAddress3 ?? "",
      companyAmount: fee.companyAmount ?? undefined,
      dueDate: toDateInput(fee.dueDate),
      paidAt: toDateInput(fee.paidAt),
      notes: fee.notes ?? "",
    });
  }

  function clearFee2() {
    setShowFee2(false);
    editForm.setValue("referralFeePercent2", null);
    editForm.setValue("amount2", null);
    editForm.setValue("payableTo2", null);
    editForm.setValue("payToAddress2", null);
  }

  function clearFee3() {
    setShowFee3(false);
    editForm.setValue("referralFeePercent3", null);
    editForm.setValue("amount3", null);
    editForm.setValue("payableTo3", null);
    editForm.setValue("payToAddress3", null);
  }

  function onSaveEdit(data: FeeEditData) {
    if (!editFee) return;
    updateFee.mutate({
      id: editFee.id,
      data: {
        ...data,
        dueDate: data.dueDate ? new Date(data.dueDate).toISOString() : null,
        paidAt: data.paidAt ? new Date(data.paidAt).toISOString() : null,
        notes: data.notes || null,
        payToAddress: data.payToAddress || null,
        payableTo2: data.payableTo2 || null,
        payToAddress2: data.payToAddress2 || null,
        payableTo3: data.payableTo3 || null,
        payToAddress3: data.payToAddress3 || null,
        purpose: data.purpose || null,
        salePrice: data.salePrice ?? null,
        grossCommissionPercent: data.grossCommissionPercent ?? null,
        transactionCommissionPercent: data.transactionCommissionPercent ?? null,
        referralFeePercent: data.referralFeePercent ?? null,
        referralFeePercent2: data.referralFeePercent2 ?? null,
        amount2: data.amount2 ?? null,
        referralFeePercent3: data.referralFeePercent3 ?? null,
        amount3: data.amount3 ?? null,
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
    fee.salePrice != null || fee.grossCommissionPercent != null ||
    fee.referralFeePercent != null || fee.companyAmount != null ||
    fee.amount2 != null || fee.amount3 != null ||
    fee.payToAddress != null;

  // Per-fee commission calculations
  function feeCalc(fee: Fee) {
    const grossAmt = fee.salePrice != null && fee.grossCommissionPercent != null
      ? (fee.salePrice * fee.grossCommissionPercent) / 100 : null;
    const transAmt = fee.salePrice != null && fee.transactionCommissionPercent != null
      ? (fee.salePrice * fee.transactionCommissionPercent) / 100 : null;
    const refAmt = transAmt != null && fee.referralFeePercent != null
      ? (transAmt * fee.referralFeePercent) / 100 : null;
    const ref2Amt = transAmt != null && fee.referralFeePercent2 != null
      ? (transAmt * fee.referralFeePercent2) / 100 : null;
    const ref3Amt = transAmt != null && fee.referralFeePercent3 != null
      ? (transAmt * fee.referralFeePercent3) / 100 : null;
    return { grossAmt, transAmt, refAmt, ref2Amt, ref3Amt };
  }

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
      <div className="flex items-center gap-3 flex-wrap">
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
        <Input
          className="w-56 h-9 text-sm"
          placeholder="Filter by referral name…"
          value={referralSearch}
          onChange={e => setReferralSearch(e.target.value)}
          data-testid="input-referral-search"
        />
        {referralSearch && (
          <button
            className="text-xs text-muted-foreground hover:text-foreground underline"
            onClick={() => setReferralSearch("")}
          >
            Clear
          </button>
        )}
        <button
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground border border-border rounded px-2 py-1.5"
          onClick={() => setReferralSort(s => s === "asc" ? "desc" : s === "desc" ? null : "asc")}
          data-testid="button-sort-referral"
          title="Sort by referral name"
        >
          <ArrowUpDown className="w-3 h-3" />
          Referral {referralSort === "asc" ? "↑" : referralSort === "desc" ? "↓" : ""}
        </button>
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
            const { grossAmt, transAmt, refAmt, ref2Amt, ref3Amt } = feeCalc(fee);
            const totalRefFees = (refAmt ?? fee.amount) + (fee.amount2 ?? 0) + (fee.amount3 ?? 0);
            const agci = fee.companyAmount ?? (transAmt != null ? transAmt - totalRefFees : null);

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
                      {(fee.amount2 || fee.amount3) && (
                        <p className="text-xs text-muted-foreground">
                          {[fee.amount2, fee.amount3].filter(Boolean).map((a, i) =>
                            <span key={i}>+ {fmt(a)}</span>
                          )}
                        </p>
                      )}
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${statusColors[fee.status] ?? ""}`}>
                        {fee.status}
                      </span>
                      {fee.referralTitle && (
                        <a href={`/referrals/${fee.referralId}`} className="text-xs text-primary hover:underline flex items-center gap-0.5">
                          {fee.referralTitle}<ExternalLink className="w-2.5 h-2.5 ml-0.5" />
                        </a>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {feeTypeLabels[fee.type] ?? fee.type}
                      {" · "}<span className="font-medium">{fee.payableTo}</span>
                      {fee.payToAddress ? ` · ${fee.payToAddress}` : ""}
                    </p>
                    {fee.purpose && <p className="text-xs text-muted-foreground mt-0.5 italic">{fee.purpose}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {hasDetail(fee) && (
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => toggleExpand(fee.id)}>
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </Button>
                    )}
                    <Button size="sm" variant="outline" className="h-7 text-xs" data-testid={`button-edit-fee-${fee.id}`} onClick={() => openEdit(fee)}>
                      <Edit2 className="w-3 h-3 mr-1" /> Edit
                    </Button>
                    {fee.status === "pending" && (
                      <>
                        <Button size="sm" variant="outline" className="h-7 text-xs" data-testid={`button-mark-paid-${fee.id}`}
                          onClick={() => markPaid(fee.id)} disabled={updateFee.isPending}>
                          Mark paid
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 text-xs text-destructive hover:bg-destructive/10"
                          onClick={() => markOverdue(fee.id)} disabled={updateFee.isPending}>
                          Overdue
                        </Button>
                      </>
                    )}
                    {fee.paidAt && <p className="text-xs text-muted-foreground">Paid {fmtDate(fee.paidAt)}</p>}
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
                          <th className="text-left font-medium px-3 py-2 text-muted-foreground">Written To / Check</th>
                        </tr>
                      </thead>
                      <tbody className="bg-card divide-y divide-border">
                        {fee.salePrice != null && (
                          <tr>
                            <td className="px-3 py-2 font-semibold text-foreground">Sale / Transaction Price</td>
                            <td className="px-3 py-2 text-right text-muted-foreground">—</td>
                            <td className="px-3 py-2 text-right font-bold">{fmt(fee.salePrice)}</td>
                            <td className="px-3 py-2 text-muted-foreground" />
                          </tr>
                        )}
                        {fee.grossCommissionPercent != null && (
                          <tr>
                            <td className="px-3 py-2 text-foreground">Gross Commission</td>
                            <td className="px-3 py-2 text-right">{fmtPct(fee.grossCommissionPercent)}</td>
                            <td className="px-3 py-2 text-right">{fmt(grossAmt)}</td>
                            <td className="px-3 py-2" />
                          </tr>
                        )}
                        {fee.transactionCommissionPercent != null && (
                          <tr>
                            <td className="px-3 py-2 text-foreground">Transaction Commission</td>
                            <td className="px-3 py-2 text-right">{fmtPct(fee.transactionCommissionPercent)}</td>
                            <td className="px-3 py-2 text-right">{fmt(transAmt)}</td>
                            <td className="px-3 py-2" />
                          </tr>
                        )}
                        {/* Fee 1 */}
                        <tr className="bg-primary/5">
                          <td className="px-3 py-2 font-semibold text-foreground">Referral Fee 1</td>
                          <td className="px-3 py-2 text-right">{fmtPct(fee.referralFeePercent)}</td>
                          <td className="px-3 py-2 text-right font-bold text-primary">{fmt(refAmt ?? fee.amount)}</td>
                          <td className="px-3 py-2 text-xs text-muted-foreground">
                            <div className="font-medium">{fee.payableTo}</div>
                            {fee.payToAddress && <div className="text-muted-foreground">{fee.payToAddress}</div>}
                          </td>
                        </tr>
                        {/* Fee 2 */}
                        {(fee.amount2 != null || fee.payableTo2) && (
                          <tr className="bg-primary/5">
                            <td className="px-3 py-2 font-semibold text-foreground">Referral Fee 2</td>
                            <td className="px-3 py-2 text-right">{fmtPct(fee.referralFeePercent2)}</td>
                            <td className="px-3 py-2 text-right font-bold text-primary">{fmt(ref2Amt ?? fee.amount2)}</td>
                            <td className="px-3 py-2 text-xs text-muted-foreground">
                              <div className="font-medium">{fee.payableTo2 ?? ""}</div>
                              {fee.payToAddress2 && <div className="text-muted-foreground">{fee.payToAddress2}</div>}
                            </td>
                          </tr>
                        )}
                        {/* Fee 3 */}
                        {(fee.amount3 != null || fee.payableTo3) && (
                          <tr className="bg-primary/5">
                            <td className="px-3 py-2 font-semibold text-foreground">Referral Fee 3</td>
                            <td className="px-3 py-2 text-right">{fmtPct(fee.referralFeePercent3)}</td>
                            <td className="px-3 py-2 text-right font-bold text-primary">{fmt(ref3Amt ?? fee.amount3)}</td>
                            <td className="px-3 py-2 text-xs text-muted-foreground">
                              <div className="font-medium">{fee.payableTo3 ?? ""}</div>
                              {fee.payToAddress3 && <div className="text-muted-foreground">{fee.payToAddress3}</div>}
                            </td>
                          </tr>
                        )}
                        {/* AGCI */}
                        {agci != null && (
                          <tr className="bg-muted/60">
                            <td className="px-3 py-2 font-bold text-foreground">AGCI</td>
                            <td className="px-3 py-2 text-right text-muted-foreground">—</td>
                            <td className="px-3 py-2 text-right font-bold">{fmt(agci)}</td>
                            <td className="px-3 py-2" />
                          </tr>
                        )}
                      </tbody>
                    </table>
                    {fee.notes && <p className="text-xs text-muted-foreground mt-2 italic">{fee.notes}</p>}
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

            {/* Commission Breakdown */}
            <div className="rounded-lg border border-border overflow-hidden">
              <div className="bg-muted px-4 py-2.5 border-b border-border">
                <p className="text-xs font-semibold text-foreground uppercase tracking-wider">Commission Breakdown</p>
              </div>
              <div className="p-4 space-y-4">
                {/* Sale Price */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Sale / Transaction Price ($)</label>
                    <Input type="number" step="0.01" min="0" className="mt-1 h-9" placeholder="0.00"
                      {...editForm.register("salePrice", { setValueAs: v => (v === "" || v == null) ? null : Number(v) })} />
                  </div>
                  <div />
                </div>

                {/* Gross & Trans Commission */}
                <div className="grid grid-cols-2 gap-2 text-xs rounded border border-border overflow-hidden">
                  <div className="px-3 py-2 bg-muted/50 font-medium text-muted-foreground">Commission Item</div>
                  <div className="px-3 py-2 bg-muted/50 font-medium text-muted-foreground text-right">% → Calculated</div>
                  <div className="px-3 py-2 border-t border-border text-foreground">Gross Commission (%)</div>
                  <div className="px-3 py-1 border-t border-border flex items-center gap-2 justify-end">
                    <Input type="number" step="0.001" min="0" max="100" className="h-7 text-right w-24 text-xs"
                      {...editForm.register("grossCommissionPercent", { setValueAs: v => (v === "" || v == null) ? null : Number(v) })} />
                    <span className="text-muted-foreground shrink-0 w-20 text-right">{fmt(displayGrossAmt)}</span>
                  </div>
                  <div className="px-3 py-2 border-t border-border text-foreground">Transaction Commission (%)</div>
                  <div className="px-3 py-1 border-t border-border flex items-center gap-2 justify-end">
                    <Input type="number" step="0.001" min="0" max="100" className="h-7 text-right w-24 text-xs"
                      {...editForm.register("transactionCommissionPercent", { setValueAs: v => (v === "" || v == null) ? null : Number(v) })} />
                    <span className="text-muted-foreground shrink-0 w-20 text-right">{fmt(displayTransAmt)}</span>
                  </div>
                </div>

                {/* Referral Fee 1 */}
                <FeeRow
                  label="Referral Fee 1"
                  calcAmt={displayRefAmt}
                  pctProps={editForm.register("referralFeePercent", { setValueAs: v => (v === "" || v == null) ? null : Number(v) })}
                  amtProps={editForm.register("amount", { valueAsNumber: true })}
                  amtError={editForm.formState.errors.amount?.message}
                  payableToProps={editForm.register("payableTo")}
                  payableToError={editForm.formState.errors.payableTo?.message}
                  addressProps={editForm.register("payToAddress")}
                />

                {/* Referral Fee 2 */}
                {showFee2 ? (
                  <div className="relative">
                    <Button type="button" size="sm" variant="ghost"
                      className="absolute -top-1 right-0 h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                      onClick={clearFee2}>
                      <X className="w-3.5 h-3.5" />
                    </Button>
                    <FeeRow
                      label="Referral Fee 2"
                      calcAmt={displayRef2Amt}
                      pctProps={editForm.register("referralFeePercent2", { setValueAs: v => (v === "" || v == null) ? null : Number(v) })}
                      amtProps={editForm.register("amount2", { setValueAs: v => (v === "" || v == null) ? null : Number(v) })}
                      payableToProps={editForm.register("payableTo2")}
                      addressProps={editForm.register("payToAddress2")}
                    />
                  </div>
                ) : (
                  <Button type="button" variant="outline" size="sm" className="w-full text-xs h-8" onClick={() => setShowFee2(true)}>
                    <Plus className="w-3 h-3 mr-1" /> Add 2nd Referral Fee
                  </Button>
                )}

                {/* Referral Fee 3 (only after fee 2 is shown) */}
                {showFee2 && (
                  showFee3 ? (
                    <div className="relative">
                      <Button type="button" size="sm" variant="ghost"
                        className="absolute -top-1 right-0 h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                        onClick={clearFee3}>
                        <X className="w-3.5 h-3.5" />
                      </Button>
                      <FeeRow
                        label="Referral Fee 3"
                        calcAmt={displayRef3Amt}
                        pctProps={editForm.register("referralFeePercent3", { setValueAs: v => (v === "" || v == null) ? null : Number(v) })}
                        amtProps={editForm.register("amount3", { setValueAs: v => (v === "" || v == null) ? null : Number(v) })}
                        payableToProps={editForm.register("payableTo3")}
                        addressProps={editForm.register("payToAddress3")}
                      />
                    </div>
                  ) : (
                    <Button type="button" variant="outline" size="sm" className="w-full text-xs h-8" onClick={() => setShowFee3(true)}>
                      <Plus className="w-3 h-3 mr-1" /> Add 3rd Referral Fee
                    </Button>
                  )
                )}

                {/* AGCI */}
                <div className="flex items-center gap-3 pt-1 border-t border-border">
                  <div className="flex-1">
                    <label className="text-xs font-bold text-foreground uppercase tracking-wider">AGCI</label>
                    <p className="text-xs text-muted-foreground">Trans Commission − all referral fees</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-foreground">{fmt(displayAgci)}</p>
                  </div>
                  <div className="w-36">
                    <label className="text-xs text-muted-foreground">Override ($)</label>
                    <Input type="number" step="0.01" min="0" className="mt-0.5 h-8 text-xs"
                      {...editForm.register("companyAmount", { setValueAs: v => (v === "" || v == null) ? null : Number(v) })} />
                  </div>
                </div>
              </div>
            </div>

            {/* Payment / Status */}
            <div className="rounded-lg border border-border overflow-hidden">
              <div className="bg-muted px-4 py-2.5 border-b border-border">
                <p className="text-xs font-semibold text-foreground uppercase tracking-wider">Payment Status</p>
              </div>
              <div className="p-4 grid grid-cols-2 gap-3">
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

            {/* Notes */}
            <div>
              <label className="text-xs font-medium text-muted-foreground">Notes</label>
              <Textarea className="mt-1" rows={2} placeholder="Additional notes..." {...editForm.register("notes")} />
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

// Reusable referral fee row component for the edit form
function FeeRow({
  label, calcAmt,
  pctProps, amtProps, amtError, payableToProps, payableToError, addressProps,
}: {
  label: string;
  calcAmt: number | null;
  pctProps: object;
  amtProps: object;
  amtError?: string;
  payableToProps: object;
  payableToError?: string;
  addressProps: object;
}) {
  const fmtAmt = (n: number | null | undefined) =>
    n != null ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n) : "";

  return (
    <div className="rounded border border-primary/20 bg-primary/5 p-3 space-y-2">
      <p className="text-xs font-semibold text-foreground">{label} <span className="text-muted-foreground font-normal">(% of Trans Commission)</span></p>
      <div className="grid grid-cols-4 gap-2">
        <div>
          <label className="text-xs text-muted-foreground">%</label>
          <Input type="number" step="0.001" min="0" max="100" className="mt-0.5 h-8 text-xs text-right" placeholder="0.000" {...pctProps} />
          {calcAmt != null && <p className="text-xs text-muted-foreground mt-0.5">= {fmtAmt(calcAmt)}</p>}
        </div>
        <div>
          <label className="text-xs text-muted-foreground">Amount ($)</label>
          <Input type="number" step="0.01" min="0" className="mt-0.5 h-8 text-xs" {...amtProps} />
          {amtError && <p className="text-xs text-destructive mt-0.5">{amtError}</p>}
        </div>
        <div>
          <label className="text-xs text-muted-foreground">Written To</label>
          <Input className="mt-0.5 h-8 text-xs" placeholder="Payee name" {...payableToProps} />
          {payableToError && <p className="text-xs text-destructive mt-0.5">{payableToError}</p>}
        </div>
        <div>
          <label className="text-xs text-muted-foreground">Pay To Address</label>
          <Input className="mt-0.5 h-8 text-xs" placeholder="123 Main St, City, ST 00000" {...addressProps} />
        </div>
      </div>
    </div>
  );
}
