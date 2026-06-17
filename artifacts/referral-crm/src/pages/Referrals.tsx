import { useState } from "react";
import { Link } from "wouter";
import { Plus, Share2, AlertTriangle, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  useListReferrals,
  getListReferralsQueryKey,
  useCreateReferral,
  useCreateFee,
  useListContacts,
  useListReferralSources,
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
  clientFirstName: z.string().min(1, "Required"),
  clientLastName: z.string().min(1, "Required"),
  partnerName: z.string().optional(),
  clientPhone: z.string().optional(),
  clientEmail: z.string().email("Invalid email").optional().or(z.literal("")),
  clientType: z.enum(["buyer", "seller"]).optional(),
  propertyAddress: z.string().optional(),
  desiredArea: z.string().optional(),
  priceRangeMin: z.coerce.number().optional(),
  priceRangeMax: z.coerce.number().optional(),
  referralSourceId: z.coerce.number().min(1, "Required"),
  agentId: z.coerce.number().optional(),
  status: z.enum(["pending", "active", "closed", "lost"]).default("active"),
  dealValue: z.coerce.number().optional(),
  notes: z.string().optional(),
  leadSource: z.enum(["brand website", "corporate relocation/RMC", "affinity partner", "broker-to-broker referral", "internet/e-commerce"]).optional(),
  leadType: z.enum(["buyer", "seller", "renter", "relocation"]).optional(),
  stage: z.enum(["initial contact", "needs assessment", "showing/meeting scheduled", "under contract", "closed won", "closed dead"]).optional(),
  feePercent: z.coerce.number().min(0).max(100).optional(),
  fee2Percent: z.coerce.number().min(0).max(100).optional(),
  fee2Payee: z.string().optional(),
  upchargePercent: z.coerce.number().min(0).max(100).optional(),
  originMarket: z.string().optional(),
  destinationMarket: z.string().optional(),
  timeline: z.string().optional(),
  receivedAt: z.string().optional(),
  assignedAt: z.string().optional(),
  firstContactAt: z.string().optional(),
  acceptedAt: z.string().optional(),
  projectedCloseDate: z.string().optional(),
  deadDate: z.string().optional(),
});

type ReferralFormData = z.infer<typeof referralSchema>;

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border pb-1 mb-3">
      {children}
    </p>
  );
}

function CreateReferralDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createReferral = useCreateReferral();
  const { data: contacts } = useListContacts();
  const { data: referralSources } = useListReferralSources();
  const agents = (contacts ?? []).filter(c => c.type === "agent" && c.isActive);

  const form = useForm<ReferralFormData>({
    resolver: zodResolver(referralSchema),
    defaultValues: {
      clientFirstName: "",
      clientLastName: "",
      partnerName: "",
      clientPhone: "",
      clientEmail: "",
      clientType: undefined,
      propertyAddress: "",
      desiredArea: "",
      priceRangeMin: undefined,
      priceRangeMax: undefined,
      referralSourceId: 0,
      agentId: undefined,
      status: "active",
      dealValue: undefined,
      notes: "",
      leadSource: undefined,
      leadType: undefined,
      stage: undefined,
      feePercent: undefined,
      fee2Percent: undefined,
      fee2Payee: "",
      upchargePercent: undefined,
      originMarket: "",
      destinationMarket: "",
      timeline: "",
      receivedAt: "",
      assignedAt: "",
      firstContactAt: "",
      acceptedAt: "",
      projectedCloseDate: "",
      deadDate: "",
    },
  });

  const clientType = useWatch({ control: form.control, name: "clientType" });
  const selectedSourceId = useWatch({ control: form.control, name: "referralSourceId" });
  const createFee = useCreateFee();

  function onSubmit(data: ReferralFormData) {
    const autoTitle = `${data.clientFirstName} ${data.clientLastName}${data.clientType ? ` (${data.clientType === "buyer" ? "Buyer" : "Seller"})` : ""}`;
    type LS = "brand website" | "corporate relocation/RMC" | "affinity partner" | "broker-to-broker referral" | "internet/e-commerce" | undefined;
    type LT = "buyer" | "seller" | "renter" | "relocation" | undefined;
    type ST = "initial contact" | "needs assessment" | "showing/meeting scheduled" | "under contract" | "closed won" | "closed dead" | undefined;
    const payload = {
      title: autoTitle,
      clientFirstName: data.clientFirstName || undefined,
      clientLastName: data.clientLastName || undefined,
      partnerName: data.partnerName || undefined,
      clientPhone: data.clientPhone || undefined,
      clientEmail: data.clientEmail || undefined,
      clientType: data.clientType,
      propertyAddress: data.propertyAddress || undefined,
      desiredArea: data.desiredArea || undefined,
      priceRangeMin: data.priceRangeMin,
      priceRangeMax: data.priceRangeMax,
      referralSourceId: Number(data.referralSourceId),
      agentId: data.agentId ? Number(data.agentId) : undefined,
      status: data.status,
      dealValue: data.dealValue,
      notes: data.notes || undefined,
      leadSource: data.leadSource as LS,
      leadType: data.leadType as LT,
      stage: data.stage as ST,
      feePercent: data.feePercent,
      originMarket: data.originMarket || undefined,
      destinationMarket: data.destinationMarket || undefined,
      timeline: data.timeline || undefined,
      receivedAt: data.receivedAt ? new Date(data.receivedAt).toISOString() : undefined,
      assignedAt: data.assignedAt ? new Date(data.assignedAt).toISOString() : undefined,
      firstContactAt: data.firstContactAt ? new Date(data.firstContactAt).toISOString() : undefined,
      acceptedAt: data.acceptedAt ? new Date(data.acceptedAt).toISOString() : undefined,
      projectedCloseDate: data.projectedCloseDate ? new Date(data.projectedCloseDate).toISOString() : undefined,
      deadDate: data.deadDate ? new Date(data.deadDate).toISOString() : undefined,
    };
    createReferral.mutate({ data: payload }, {
      onSuccess: (newReferral) => {
        const hasFeeDetails = data.feePercent || data.fee2Percent || data.fee2Payee || data.upchargePercent;
        if (hasFeeDetails && newReferral?.id) {
          const sourceName = referralSources?.find(s => s.id === data.referralSourceId)?.name ?? "TBD";
          createFee.mutate({
            data: {
              referralId: newReferral.id,
              type: "referral_fee",
              amount: 0,
              payableTo: sourceName,
              status: "pending",
              ...(data.feePercent !== undefined ? { referralFeePercent: data.feePercent } : {}),
              ...(data.fee2Percent !== undefined ? { referralFeePercent2: data.fee2Percent } : {}),
              ...(data.fee2Payee ? { payableTo2: data.fee2Payee } : {}),
              ...(data.upchargePercent !== undefined ? { upchargePercent: data.upchargePercent } : {}),
            }
          });
        }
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
      <DialogContent className="sm:max-w-2xl max-h-[88vh] flex flex-col">
        <DialogHeader className="shrink-0">
          <DialogTitle>New Referral</DialogTitle>
        </DialogHeader>
        <div className="overflow-y-auto flex-1 pr-1">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5 pb-2">

              <div>
                <SectionLabel>Client Information</SectionLabel>
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <FormField control={form.control} name="clientFirstName" render={({ field }) => (
                      <FormItem><FormLabel>First Name</FormLabel><FormControl><Input data-testid="input-client-first-name" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={form.control} name="clientLastName" render={({ field }) => (
                      <FormItem><FormLabel>Last Name</FormLabel><FormControl><Input data-testid="input-client-last-name" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                  </div>
                  <FormField control={form.control} name="partnerName" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Partner / Co-Buyer Name <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                      <FormControl><Input placeholder="Partner's full name" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <div className="grid grid-cols-2 gap-3">
                    <FormField control={form.control} name="clientPhone" render={({ field }) => (
                      <FormItem><FormLabel>Phone <span className="text-muted-foreground font-normal">(optional)</span></FormLabel><FormControl><Input type="tel" placeholder="(555) 000-0000" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={form.control} name="clientEmail" render={({ field }) => (
                      <FormItem><FormLabel>Email <span className="text-muted-foreground font-normal">(optional)</span></FormLabel><FormControl><Input type="email" placeholder="client@email.com" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                  </div>
                  <FormField control={form.control} name="clientType" render={({ field }) => (
                    <FormItem><FormLabel>Buyer or Seller</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value ?? ""}>
                        <FormControl><SelectTrigger data-testid="select-client-type"><SelectValue placeholder="Select type" /></SelectTrigger></FormControl>
                        <SelectContent>
                          <SelectItem value="buyer">Buyer</SelectItem>
                          <SelectItem value="seller">Seller</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )} />
                  {clientType === "seller" && (
                    <FormField control={form.control} name="propertyAddress" render={({ field }) => (
                      <FormItem><FormLabel>Property Address</FormLabel><FormControl><Input placeholder="123 Main St, City, State 00000" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                  )}
                  {clientType === "buyer" && (
                    <FormField control={form.control} name="desiredArea" render={({ field }) => (
                      <FormItem><FormLabel>Desired Area / Neighborhood</FormLabel><FormControl><Input placeholder="e.g. Downtown, Eastside, zip code..." {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <FormField control={form.control} name="priceRangeMin" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Price Range Min ($) <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                        <FormControl><Input type="number" placeholder="0" {...field} value={field.value ?? ""} onChange={e => field.onChange(e.target.value === "" ? undefined : Number(e.target.value))} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="priceRangeMax" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Price Range Max ($) <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                        <FormControl><Input type="number" placeholder="0" {...field} value={field.value ?? ""} onChange={e => field.onChange(e.target.value === "" ? undefined : Number(e.target.value))} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                </div>
              </div>

              <div>
                <SectionLabel>Referral Details</SectionLabel>
                <div className="space-y-3">
                  <FormField control={form.control} name="referralSourceId" render={({ field }) => (
                    <FormItem><FormLabel>Referral Source</FormLabel>
                      <Select onValueChange={v => field.onChange(Number(v))} value={field.value ? String(field.value) : ""}>
                        <FormControl><SelectTrigger data-testid="select-referral-source"><SelectValue placeholder="Select referral source" /></SelectTrigger></FormControl>
                        <SelectContent>
                          {(referralSources ?? []).length > 0 ? (
                            (referralSources ?? []).map(s => (
                              <SelectItem key={s.id} value={String(s.id)}>{s.name} — {s.type}</SelectItem>
                            ))
                          ) : (
                            <SelectItem value="_none" disabled>No referral sources configured</SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                      <FormMessage /></FormItem>
                  )} />
                  <FormField control={form.control} name="agentId" render={({ field }) => (
                    <FormItem><FormLabel>Assign Agent <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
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
                      <FormItem><FormLabel>Deal Value ($) <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                        <FormControl><Input data-testid="input-deal-value" type="number" {...field} value={field.value ?? ""} onChange={e => field.onChange(e.target.value === "" ? undefined : Number(e.target.value))} /></FormControl>
                        <FormMessage /></FormItem>
                    )} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <FormField control={form.control} name="leadSource" render={({ field }) => (
                      <FormItem><FormLabel>Lead Source <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                        <Select onValueChange={v => field.onChange(v === "none" ? undefined : v)} value={field.value ?? "none"}>
                          <FormControl><SelectTrigger><SelectValue placeholder="Select source" /></SelectTrigger></FormControl>
                          <SelectContent>
                            <SelectItem value="none">None</SelectItem>
                            <SelectItem value="brand website">Brand Website</SelectItem>
                            <SelectItem value="corporate relocation/RMC">Corporate Relocation / RMC</SelectItem>
                            <SelectItem value="affinity partner">Affinity Partner</SelectItem>
                            <SelectItem value="broker-to-broker referral">Broker-to-Broker</SelectItem>
                            <SelectItem value="internet/e-commerce">Internet / E-Commerce</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage /></FormItem>
                    )} />
                    <FormField control={form.control} name="leadType" render={({ field }) => (
                      <FormItem><FormLabel>Lead Type <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                        <Select onValueChange={v => field.onChange(v === "none" ? undefined : v)} value={field.value ?? "none"}>
                          <FormControl><SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger></FormControl>
                          <SelectContent>
                            <SelectItem value="none">None</SelectItem>
                            <SelectItem value="buyer">Buyer</SelectItem>
                            <SelectItem value="seller">Seller</SelectItem>
                            <SelectItem value="renter">Renter</SelectItem>
                            <SelectItem value="relocation">Relocation</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage /></FormItem>
                    )} />
                  </div>
                  <FormField control={form.control} name="stage" render={({ field }) => (
                    <FormItem><FormLabel>Stage <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                      <Select onValueChange={v => field.onChange(v === "none" ? undefined : v)} value={field.value ?? "none"}>
                        <FormControl><SelectTrigger><SelectValue placeholder="Select stage" /></SelectTrigger></FormControl>
                        <SelectContent>
                          <SelectItem value="none">None</SelectItem>
                          <SelectItem value="initial contact">Initial Contact</SelectItem>
                          <SelectItem value="needs assessment">Needs Assessment</SelectItem>
                          <SelectItem value="showing/meeting scheduled">Showing / Meeting Scheduled</SelectItem>
                          <SelectItem value="under contract">Under Contract</SelectItem>
                          <SelectItem value="closed won">Closed Won</SelectItem>
                          <SelectItem value="closed dead">Closed Dead</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage /></FormItem>
                  )} />
                  {/* Referral Fees */}
                  <div className="rounded-md border border-border bg-muted/20 p-3 space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Referral Fees <span className="normal-case font-normal">(optional)</span></p>

                    {/* Fee 1 */}
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-foreground">Fee 1</p>
                      <div className="grid grid-cols-2 gap-3">
                        <FormField control={form.control} name="feePercent" render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-xs">Fee 1 %</FormLabel>
                            <FormControl><Input type="number" step="0.01" placeholder="e.g. 25" {...field} value={field.value ?? ""} onChange={e => field.onChange(e.target.value === "" ? undefined : Number(e.target.value))} /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium leading-none">Payee</p>
                          <p className="text-sm border border-input rounded-md px-3 py-2 bg-background text-muted-foreground min-h-[36px] flex items-center">
                            {referralSources?.find(s => s.id === Number(selectedSourceId))?.name ?? <span className="italic text-xs">Select source above</span>}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Fee 2 */}
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-foreground">Fee 2 <span className="text-muted-foreground font-normal">(optional)</span></p>
                      <div className="grid grid-cols-2 gap-3">
                        <FormField control={form.control} name="fee2Percent" render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-xs">Fee 2 %</FormLabel>
                            <FormControl><Input type="number" step="0.01" placeholder="e.g. 10" {...field} value={field.value ?? ""} onChange={e => field.onChange(e.target.value === "" ? undefined : Number(e.target.value))} /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />
                        <FormField control={form.control} name="fee2Payee" render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-xs">Fee 2 Payee</FormLabel>
                            <FormControl><Input placeholder="Payee name" {...field} /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />
                      </div>
                    </div>

                    {/* Upcharge */}
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-foreground">Upcharge <span className="text-muted-foreground font-normal">(optional)</span></p>
                      <div className="grid grid-cols-2 gap-3">
                        <FormField control={form.control} name="upchargePercent" render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-xs">Upcharge %</FormLabel>
                            <FormControl><Input type="number" step="0.01" placeholder="e.g. 5" {...field} value={field.value ?? ""} onChange={e => field.onChange(e.target.value === "" ? undefined : Number(e.target.value))} /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <FormField control={form.control} name="originMarket" render={({ field }) => (
                      <FormItem><FormLabel>Origin Market <span className="text-muted-foreground font-normal">(optional)</span></FormLabel><FormControl><Input placeholder="e.g. Boise, ID" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={form.control} name="destinationMarket" render={({ field }) => (
                      <FormItem><FormLabel>Destination Market <span className="text-muted-foreground font-normal">(optional)</span></FormLabel><FormControl><Input placeholder="e.g. Seattle, WA" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                  </div>
                  <FormField control={form.control} name="timeline" render={({ field }) => (
                    <FormItem><FormLabel>Timeline <span className="text-muted-foreground font-normal">(optional)</span></FormLabel><FormControl><Input placeholder="e.g. 3–6 months" {...field} /></FormControl><FormMessage /></FormItem>
                  )} />
                  <div className="grid grid-cols-2 gap-3">
                    <FormField control={form.control} name="receivedAt" render={({ field }) => (
                      <FormItem><FormLabel>Date Received <span className="text-muted-foreground font-normal">(optional)</span></FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={form.control} name="assignedAt" render={({ field }) => (
                      <FormItem><FormLabel>Date Assigned <span className="text-muted-foreground font-normal">(optional)</span></FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <FormField control={form.control} name="firstContactAt" render={({ field }) => (
                      <FormItem><FormLabel>First Contact Date <span className="text-muted-foreground font-normal">(optional)</span></FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={form.control} name="acceptedAt" render={({ field }) => (
                      <FormItem><FormLabel>Date Accepted <span className="text-muted-foreground font-normal">(optional)</span></FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <FormField control={form.control} name="projectedCloseDate" render={({ field }) => (
                      <FormItem><FormLabel>Projected Close <span className="text-muted-foreground font-normal">(optional)</span></FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={form.control} name="deadDate" render={({ field }) => (
                      <FormItem><FormLabel>Dead Date <span className="text-muted-foreground font-normal">(optional)</span></FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                  </div>
                  <FormField control={form.control} name="notes" render={({ field }) => (
                    <FormItem><FormLabel>Notes <span className="text-muted-foreground font-normal">(optional)</span></FormLabel><FormControl><Textarea rows={2} {...field} /></FormControl><FormMessage /></FormItem>
                  )} />
                </div>
              </div>

              <DialogFooter className="pt-1">
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                <Button data-testid="button-submit-referral" type="submit" disabled={createReferral.isPending}>
                  {createReferral.isPending ? "Creating..." : "Create Referral"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function Referrals() {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [staleOnly, setStaleOnly] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const params = statusFilter && statusFilter !== "all"
    ? { status: statusFilter as "pending" | "active" | "closed" | "lost" }
    : {};
  const { data: rawReferrals, isLoading } = useListReferrals(params);
  const referrals = staleOnly ? (rawReferrals ?? []).filter(r => r.isStale) : rawReferrals;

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

      <div className="flex gap-3 flex-wrap items-center">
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
        <button
          onClick={() => setStaleOnly(v => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
            staleOnly
              ? "bg-amber-100 border-amber-300 text-amber-700"
              : "bg-background border-border text-muted-foreground hover:bg-accent"
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          Stale only
        </button>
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
                    {ref.clientType && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border border-purple-200 bg-purple-50 text-purple-700 capitalize">
                        {ref.clientType}
                      </span>
                    )}
                    {ref.acceptanceStatus === "accepted" && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border border-green-200 bg-green-100 text-green-700">
                        Accepted
                      </span>
                    )}
                    {ref.acceptanceStatus === "pending" && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border border-amber-200 bg-amber-100 text-amber-700">
                        Awaiting Acceptance
                      </span>
                    )}
                    {ref.assignmentOverdue && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium border border-red-300 bg-red-100 text-red-700">
                        <AlertTriangle className="w-3 h-3" />
                        Assignment Overdue
                      </span>
                    )}
                    {ref.isStale && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium border border-amber-300 bg-amber-100 text-amber-700">
                        <Clock className="w-3 h-3" />
                        Stale
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Source: {ref.referralSourceName ?? "Unknown"}
                    {ref.clientPhone ? ` · ${ref.clientPhone}` : ""}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  {ref.dealValue ? (
                    <p className="text-sm font-bold text-foreground">{fmt(ref.dealValue)}</p>
                  ) : ref.priceRangeMin || ref.priceRangeMax ? (
                    <p className="text-sm font-semibold text-foreground">
                      {ref.priceRangeMin ? fmt(ref.priceRangeMin) : "?"} – {ref.priceRangeMax ? fmt(ref.priceRangeMax) : "?"}
                    </p>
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
