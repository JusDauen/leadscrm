import { useParams, useLocation } from "wouter";
import { useState } from "react";
import { ArrowLeft, Edit, Trash2, DollarSign, MessageSquare, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  useGetReferral, getGetReferralQueryKey,
  useUpdateReferral, useDeleteReferral,
  getListReferralsQueryKey,
  useListFees, getListFeesQueryKey,
  useCreateFee,
  useUpdateFee,
  useListCommunications,
  useListContacts,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

const statusColors: Record<string, string> = {
  pending: "bg-amber-100 text-amber-700",
  active: "bg-blue-100 text-blue-700",
  closed: "bg-green-100 text-green-700",
  lost: "bg-red-100 text-red-700",
};

const feeStatusColors: Record<string, string> = {
  pending: "bg-amber-100 text-amber-700",
  paid: "bg-green-100 text-green-700",
  overdue: "bg-red-100 text-red-700",
  waived: "bg-gray-100 text-gray-500",
};

const feeSchema = z.object({
  type: z.enum(["referral_fee", "commission", "bonus", "other"]),
  amount: z.coerce.number().min(0.01, "Required"),
  payableTo: z.string().min(1, "Required"),
  status: z.enum(["pending", "paid", "overdue", "waived"]).default("pending"),
  notes: z.string().optional(),
});

type FeeFormData = z.infer<typeof feeSchema>;

const editSchema = z.object({
  title: z.string().min(1, "Required"),
  status: z.enum(["pending", "active", "closed", "lost"]),
  dealValue: z.coerce.number().optional(),
  notes: z.string().optional().nullable(),
});

type EditFormData = z.infer<typeof editSchema>;

export default function ReferralDetail() {
  const params = useParams<{ id: string }>();
  const id = parseInt(params.id ?? "0", 10);
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [addFeeOpen, setAddFeeOpen] = useState(false);

  const { data: referral, isLoading } = useGetReferral(id, {
    query: { enabled: !!id, queryKey: getGetReferralQueryKey(id) },
  });
  const { data: fees } = useListFees({ referralId: id });
  const { data: communications } = useListCommunications({ referralId: id });

  const updateReferral = useUpdateReferral();
  const deleteReferral = useDeleteReferral();
  const createFee = useCreateFee();
  const updateFee = useUpdateFee();

  const editForm = useForm<EditFormData>({
    resolver: zodResolver(editSchema),
    values: referral ? {
      title: referral.title,
      status: referral.status as "pending" | "active" | "closed" | "lost",
      dealValue: referral.dealValue ?? undefined,
      notes: referral.notes ?? "",
    } : { title: "", status: "pending", dealValue: undefined, notes: "" },
  });

  const feeForm = useForm<FeeFormData>({
    resolver: zodResolver(feeSchema),
    defaultValues: { type: "referral_fee", amount: 0, payableTo: "", status: "pending", notes: "" },
  });

  function onEdit(data: EditFormData) {
    updateReferral.mutate({ id, data }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetReferralQueryKey(id) });
        queryClient.invalidateQueries({ queryKey: getListReferralsQueryKey() });
        toast({ title: "Referral updated" });
        setEditOpen(false);
      },
      onError: () => toast({ title: "Failed to update", variant: "destructive" }),
    });
  }

  function onDelete() {
    deleteReferral.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListReferralsQueryKey() });
        toast({ title: "Referral deleted" });
        setLocation("/referrals");
      },
      onError: () => toast({ title: "Failed to delete", variant: "destructive" }),
    });
  }

  function onAddFee(data: FeeFormData) {
    createFee.mutate({ data: { ...data, referralId: id } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListFeesQueryKey({ referralId: id }) });
        toast({ title: "Fee added" });
        feeForm.reset();
        setAddFeeOpen(false);
      },
      onError: () => toast({ title: "Failed to add fee", variant: "destructive" }),
    });
  }

  function markFeePaid(feeId: number) {
    updateFee.mutate({ id: feeId, data: { status: "paid", paidAt: new Date().toISOString() } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListFeesQueryKey({ referralId: id }) });
        toast({ title: "Fee marked as paid" });
      },
    });
  }

  const fmt = (n: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n);

  if (isLoading) return <div className="p-6"><Skeleton className="h-24 w-full" /></div>;
  if (!referral) return <div className="p-6"><p className="text-muted-foreground">Referral not found.</p></div>;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => setLocation("/referrals")} data-testid="button-back">
          <ArrowLeft className="w-4 h-4 mr-1" /> Back
        </Button>
      </div>

      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-foreground">{referral.title}</h1>
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${statusColors[referral.status] ?? ""}`}>
              {referral.status}
            </span>
          </div>
          {referral.dealValue && (
            <p className="text-lg font-semibold text-primary mt-1">{fmt(referral.dealValue)} deal value</p>
          )}
          <p className="text-sm text-muted-foreground mt-0.5">Referred by {referral.referrerName ?? "Unknown"}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditOpen(true)} data-testid="button-edit-referral">
            <Edit className="w-4 h-4 mr-1.5" /> Edit
          </Button>
          <Button variant="outline" size="sm" onClick={() => setDeleteOpen(true)} data-testid="button-delete-referral"
            className="text-destructive hover:bg-destructive/10">
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {referral.description && (
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-sm text-foreground">{referral.description}</p>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Fees */}
        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <DollarSign className="w-4 h-4" /> Fees & Commissions ({fees?.length ?? 0})
            </CardTitle>
            <Button size="sm" variant="outline" onClick={() => setAddFeeOpen(true)} data-testid="button-add-fee">
              <Plus className="w-3.5 h-3.5 mr-1" /> Add
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {!fees?.length ? (
              <p className="px-5 py-4 text-sm text-muted-foreground">No fees recorded</p>
            ) : (
              <ul className="divide-y divide-border">
                {fees.map(fee => (
                  <li key={fee.id} className="px-5 py-3 flex items-center justify-between" data-testid={`fee-item-${fee.id}`}>
                    <div>
                      <p className="text-sm font-medium text-foreground">{fmt(fee.amount)}</p>
                      <p className="text-xs text-muted-foreground mt-0.5 capitalize">
                        {fee.type.replace("_", " ")} · Payable to {fee.payableTo}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${feeStatusColors[fee.status] ?? ""}`}>
                        {fee.status}
                      </span>
                      {fee.status === "pending" && (
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => markFeePaid(fee.id)}>
                          Mark paid
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Communications */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <MessageSquare className="w-4 h-4" /> Communications ({communications?.length ?? 0})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {!communications?.length ? (
              <p className="px-5 py-4 text-sm text-muted-foreground">No communications logged</p>
            ) : (
              <ul className="divide-y divide-border">
                {communications.map(c => (
                  <li key={c.id} className="px-5 py-3">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium text-foreground">{c.subject}</p>
                      <span className="text-xs text-muted-foreground capitalize">{c.type}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{c.contactName}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Edit dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Edit Referral</DialogTitle></DialogHeader>
          <Form {...editForm}>
            <form onSubmit={editForm.handleSubmit(onEdit)} className="space-y-4">
              <FormField control={editForm.control} name="title" render={({ field }) => (
                <FormItem><FormLabel>Title</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <div className="grid grid-cols-2 gap-3">
                <FormField control={editForm.control} name="status" render={({ field }) => (
                  <FormItem><FormLabel>Status</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="pending">Pending</SelectItem>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="closed">Closed</SelectItem>
                        <SelectItem value="lost">Lost</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage /></FormItem>
                )} />
                <FormField control={editForm.control} name="dealValue" render={({ field }) => (
                  <FormItem><FormLabel>Deal value ($)</FormLabel>
                    <FormControl><Input type="number" {...field} value={field.value ?? ""} onChange={e => field.onChange(e.target.value === "" ? undefined : Number(e.target.value))} /></FormControl>
                    <FormMessage /></FormItem>
                )} />
              </div>
              <FormField control={editForm.control} name="notes" render={({ field }) => (
                <FormItem><FormLabel>Notes</FormLabel><FormControl><Textarea rows={3} {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
              )} />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={updateReferral.isPending}>{updateReferral.isPending ? "Saving..." : "Save"}</Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete referral?</AlertDialogTitle>
            <AlertDialogDescription>This will permanently delete "{referral.title}". This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Add fee dialog */}
      <Dialog open={addFeeOpen} onOpenChange={setAddFeeOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Add Fee / Commission</DialogTitle></DialogHeader>
          <Form {...feeForm}>
            <form onSubmit={feeForm.handleSubmit(onAddFee)} className="space-y-4">
              <FormField control={feeForm.control} name="type" render={({ field }) => (
                <FormItem><FormLabel>Type</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="referral_fee">Referral Fee</SelectItem>
                      <SelectItem value="commission">Commission</SelectItem>
                      <SelectItem value="bonus">Bonus</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage /></FormItem>
              )} />
              <div className="grid grid-cols-2 gap-3">
                <FormField control={feeForm.control} name="amount" render={({ field }) => (
                  <FormItem><FormLabel>Amount ($)</FormLabel>
                    <FormControl><Input data-testid="input-fee-amount" type="number" step="0.01" {...field} /></FormControl>
                    <FormMessage /></FormItem>
                )} />
                <FormField control={feeForm.control} name="status" render={({ field }) => (
                  <FormItem><FormLabel>Status</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="pending">Pending</SelectItem>
                        <SelectItem value="paid">Paid</SelectItem>
                        <SelectItem value="overdue">Overdue</SelectItem>
                        <SelectItem value="waived">Waived</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage /></FormItem>
                )} />
              </div>
              <FormField control={feeForm.control} name="payableTo" render={({ field }) => (
                <FormItem><FormLabel>Payable to</FormLabel>
                  <FormControl><Input data-testid="input-payable-to" placeholder="Name or entity" {...field} /></FormControl>
                  <FormMessage /></FormItem>
              )} />
              <FormField control={feeForm.control} name="notes" render={({ field }) => (
                <FormItem><FormLabel>Notes</FormLabel><FormControl><Textarea rows={2} {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setAddFeeOpen(false)}>Cancel</Button>
                <Button data-testid="button-submit-fee" type="submit" disabled={createFee.isPending}>
                  {createFee.isPending ? "Adding..." : "Add Fee"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
