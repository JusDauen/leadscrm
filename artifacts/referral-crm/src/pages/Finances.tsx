import { useState } from "react";
import { DollarSign, CheckCircle, AlertCircle, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  useListFees,
  getListFeesQueryKey,
  useUpdateFee,
  useGetFeeSummary,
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

export default function Finances() {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const updateFee = useUpdateFee();

  const params = statusFilter && statusFilter !== "all"
    ? { status: statusFilter as "pending" | "paid" | "overdue" | "waived" }
    : {};
  const { data: fees, isLoading } = useListFees(params);
  const { data: feeSummary, isLoading: summaryLoading } = useGetFeeSummary();

  const fmt = (n: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n);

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

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Finances</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Fee and commission tracking</p>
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
          <SelectTrigger data-testid="select-fee-status-filter" className="w-40">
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
        <div className="space-y-3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full rounded-lg" />)}</div>
      ) : !fees?.length ? (
        <Card>
          <CardContent className="py-12 text-center">
            <DollarSign className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm font-medium text-foreground">No fees found</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {fees.map(fee => (
            <div
              key={fee.id}
              data-testid={`card-fee-${fee.id}`}
              className="flex items-center gap-4 px-5 py-4 bg-card border border-card-border rounded-lg"
            >
              <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-primary/10 shrink-0">
                <DollarSign className="w-4 h-4 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-bold text-foreground">{fmt(fee.amount)}</p>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${statusColors[fee.status] ?? ""}`}>
                    {fee.status}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {feeTypeLabels[fee.type] ?? fee.type} · Payable to <span className="font-medium">{fee.payableTo}</span>
                  {fee.referralTitle ? ` · ${fee.referralTitle}` : ""}
                </p>
                {fee.notes && <p className="text-xs text-muted-foreground mt-0.5 italic">{fee.notes}</p>}
              </div>
              <div className="flex gap-2 shrink-0">
                {fee.status === "pending" && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      data-testid={`button-mark-paid-${fee.id}`}
                      onClick={() => markPaid(fee.id)}
                      disabled={updateFee.isPending}
                    >
                      Mark paid
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs text-destructive hover:bg-destructive/10"
                      onClick={() => markOverdue(fee.id)}
                      disabled={updateFee.isPending}
                    >
                      Overdue
                    </Button>
                  </>
                )}
                {fee.paidAt && (
                  <p className="text-xs text-muted-foreground self-center">
                    Paid {new Date(fee.paidAt).toLocaleDateString()}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
