import { useState } from "react";
import { Link } from "wouter";
import { Plus, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  useListReferrals,
  getListReferralsQueryKey,
  useCreateReferral,
  useListContacts,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

const statusColors: Record<string, string> = {
  pending: "bg-amber-100 text-amber-700 border-amber-200",
  active: "bg-blue-100 text-blue-700 border-blue-200",
  closed: "bg-green-100 text-green-700 border-green-200",
  lost: "bg-red-100 text-red-700 border-red-200",
};

const referralSchema = z.object({
  title: z.string().min(1, "Required"),
  description: z.string().optional(),
  status: z.enum(["pending", "active", "closed", "lost"]).default("pending"),
  referralSourceId: z.coerce.number().min(1, "Required"),
  prospectId: z.coerce.number().optional(),
  agentId: z.coerce.number().optional(),
  dealValue: z.coerce.number().optional(),
  notes: z.string().optional(),
});

type ReferralFormData = z.infer<typeof referralSchema>;

function CreateReferralDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createReferral = useCreateReferral();
  const { data: contacts } = useListContacts();
  const referralSources = (contacts ?? []).filter(c => c.type === "referral_source");
  const agents = (contacts ?? []).filter(c => c.type === "agent");

  const form = useForm<ReferralFormData>({
    resolver: zodResolver(referralSchema),
    defaultValues: { title: "", description: "", status: "pending", referralSourceId: 0, agentId: undefined, dealValue: undefined, notes: "" },
  });

  function onSubmit(data: ReferralFormData) {
    const payload = {
      ...data,
      referralSourceId: Number(data.referralSourceId),
      agentId: data.agentId ? Number(data.agentId) : undefined,
    };
    createReferral.mutate({ data: payload }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListReferralsQueryKey() });
        toast({ title: "Referral created" });
        form.reset();
        onOpenChange(false);
      },
      onError: () => toast({ title: "Failed to create referral", variant: "destructive" }),
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>New Referral</DialogTitle></DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField control={form.control} name="title" render={({ field }) => (
              <FormItem><FormLabel>Title</FormLabel><FormControl><Input data-testid="input-referral-title" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="referralSourceId" render={({ field }) => (
              <FormItem><FormLabel>Referral Source</FormLabel>
                <Select onValueChange={v => field.onChange(Number(v))} value={field.value ? String(field.value) : ""}>
                  <FormControl><SelectTrigger data-testid="select-referral-source"><SelectValue placeholder="Select referral source" /></SelectTrigger></FormControl>
                  <SelectContent>
                    {referralSources.length > 0 ? (
                      referralSources.map(c => (
                        <SelectItem key={c.id} value={String(c.id)}>{c.firstName} {c.lastName}</SelectItem>
                      ))
                    ) : (
                      (contacts ?? []).map(c => (
                        <SelectItem key={c.id} value={String(c.id)}>{c.firstName} {c.lastName}</SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
                <FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="agentId" render={({ field }) => (
              <FormItem><FormLabel>Assign agent <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                <Select onValueChange={v => field.onChange(v === "none" ? undefined : Number(v))} value={field.value ? String(field.value) : "none"}>
                  <FormControl><SelectTrigger><SelectValue placeholder="No agent" /></SelectTrigger></FormControl>
                  <SelectContent>
                    <SelectItem value="none">No agent</SelectItem>
                    {agents.map(a => (
                      <SelectItem key={a.id} value={String(a.id)}>{a.firstName} {a.lastName}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage /></FormItem>
            )} />
            <div className="grid grid-cols-2 gap-3">
              <FormField control={form.control} name="status" render={({ field }) => (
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
              <FormField control={form.control} name="dealValue" render={({ field }) => (
                <FormItem><FormLabel>Deal value ($)</FormLabel>
                  <FormControl><Input data-testid="input-deal-value" type="number" {...field} value={field.value ?? ""} onChange={e => field.onChange(e.target.value === "" ? undefined : Number(e.target.value))} /></FormControl>
                  <FormMessage /></FormItem>
              )} />
            </div>
            <FormField control={form.control} name="description" render={({ field }) => (
              <FormItem><FormLabel>Description</FormLabel><FormControl><Textarea rows={2} {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button data-testid="button-submit-referral" type="submit" disabled={createReferral.isPending}>
                {createReferral.isPending ? "Creating..." : "Create Referral"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

export default function Referrals() {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [createOpen, setCreateOpen] = useState(false);

  const params = statusFilter && statusFilter !== "all"
    ? { status: statusFilter as "pending" | "active" | "closed" | "lost" }
    : {};
  const { data: referrals, isLoading } = useListReferrals(params);

  const fmt = (n: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground">Referrals</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{referrals?.length ?? 0} referrals</p>
        </div>
        <Button data-testid="button-new-referral" onClick={() => setCreateOpen(true)}>
          <Plus className="w-4 h-4 mr-1.5" />
          New Referral
        </Button>
      </div>

      <div className="flex gap-3">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger data-testid="select-status-filter" className="w-36">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="closed">Closed</SelectItem>
            <SelectItem value="lost">Lost</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="space-y-3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full rounded-lg" />)}</div>
      ) : !referrals?.length ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Share2 className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm font-medium text-foreground">No referrals found</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {referrals.map(ref => (
            <Link key={ref.id} href={`/referrals/${ref.id}`}>
              <div
                data-testid={`card-referral-${ref.id}`}
                className="flex items-center gap-4 px-5 py-4 bg-card border border-card-border rounded-lg hover:shadow-sm transition-shadow cursor-pointer"
              >
                <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-primary/10 shrink-0">
                  <Share2 className="w-4 h-4 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-foreground">{ref.title}</p>
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${statusColors[ref.status] ?? ""}`}>
                      {ref.status}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Referral Source: {ref.referralSourceName ?? "Unknown"}
                    {ref.prospectName ? ` · Prospect: ${ref.prospectName}` : ""}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  {ref.dealValue ? (
                    <p className="text-sm font-bold text-foreground">{fmt(ref.dealValue)}</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">No value set</p>
                  )}
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {new Date(ref.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      <CreateReferralDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
