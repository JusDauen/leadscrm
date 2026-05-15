import { useParams, useLocation } from "wouter";
import { useState } from "react";
import { ArrowLeft, Mail, Phone, Building2, Edit, Trash2, Share2, MessageSquare, Bell, CreditCard } from "lucide-react";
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
  useGetContact, getGetContactQueryKey,
  useUpdateContact, useDeleteContact,
  useListReferrals, getListContactsQueryKey,
  useListCommunications,
  useCreateReminder, getListRemindersQueryKey,
  useListOffices,
} from "@workspace/api-client-react";
import { FollowUpPlanPanel } from "@/components/FollowUpPlanPanel";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

const typeColors: Record<string, string> = {
  referral_source: "bg-blue-100 text-blue-700",
  prospect: "bg-amber-100 text-amber-700",
  client: "bg-green-100 text-green-700",
  partner: "bg-purple-100 text-purple-700",
  agent: "bg-teal-100 text-teal-700",
};

const typeLabels: Record<string, string> = {
  referral_source: "Referral Source",
  prospect: "Prospect",
  client: "Client",
  partner: "Partner",
  agent: "Agent",
};

const brandColors: Record<string, string> = {
  CB: "bg-blue-100 text-blue-700",
  C21: "bg-amber-100 text-amber-700",
  SIR: "bg-purple-100 text-purple-700",
};

const brandLabels: Record<string, string> = {
  CB: "Coldwell Banker",
  C21: "Century 21",
  SIR: "Sotheby's",
};

const paymentMethodLabels: Record<string, string> = {
  check: "Check",
  ach: "ACH / Bank Transfer",
  wire: "Wire Transfer",
  paypal: "PayPal",
  venmo: "Venmo",
  zelle: "Zelle",
  other: "Other",
};

const commTypeIcons: Record<string, React.ElementType> = {
  email: Mail,
  call: Phone,
  text: MessageSquare,
  "in-person": Building2,
};

const editSchema = z.object({
  firstName: z.string().min(1, "Required"),
  lastName: z.string().min(1, "Required"),
  email: z.string().email("Invalid email"),
  phone: z.string().optional().nullable(),
  company: z.string().optional().nullable(),
  type: z.enum(["referral_source", "prospect", "client", "partner", "agent"]),
  notes: z.string().optional().nullable(),
  paymentMethod: z.string().optional().nullable(),
  paymentDetails: z.string().optional().nullable(),
  defaultFeePercent: z.coerce.number().min(0).max(100).optional().nullable(),
  officeId: z.coerce.number().optional().nullable(),
  brand: z.enum(["CB", "C21", "SIR"]).optional().nullable(),
});

type EditFormData = z.infer<typeof editSchema>;

export default function ContactDetail() {
  const params = useParams<{ id: string }>();
  const id = parseInt(params.id ?? "0", 10);
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [addReminderOpen, setAddReminderOpen] = useState(false);
  const [reminderTitle, setReminderTitle] = useState("");
  const [reminderDueDate, setReminderDueDate] = useState("");
  const [reminderType, setReminderType] = useState("follow_up");

  const { data: contact, isLoading } = useGetContact(id, {
    query: { enabled: !!id, queryKey: getGetContactQueryKey(id) },
  });
  const { data: referrals } = useListReferrals({ contactId: id });
  const { data: communications } = useListCommunications({ contactId: id });
  const { data: offices } = useListOffices();

  const updateContact = useUpdateContact();
  const deleteContact = useDeleteContact();
  const createReminder = useCreateReminder();

  const form = useForm<EditFormData>({
    resolver: zodResolver(editSchema),
    values: contact ? {
      firstName: contact.firstName,
      lastName: contact.lastName,
      email: contact.email,
      phone: contact.phone ?? "",
      company: contact.company ?? "",
      type: contact.type as "referral_source" | "prospect" | "client" | "partner" | "agent",
      notes: contact.notes ?? "",
      paymentMethod: contact.paymentMethod ?? "",
      paymentDetails: contact.paymentDetails ?? "",
      defaultFeePercent: contact.defaultFeePercent ?? null,
      officeId: contact.officeId ?? null,
      brand: (contact.brand as "CB" | "C21" | "SIR" | null | undefined) ?? null,
    } : {
      firstName: "", lastName: "", email: "", phone: "", company: "", type: "referral_source", notes: "",
      paymentMethod: "", paymentDetails: "", defaultFeePercent: null, officeId: null, brand: null,
    },
  });

  const watchedType = form.watch("type");
  const watchedOfficeId = form.watch("officeId");

  function onEdit(data: EditFormData) {
    const selectedOffice = offices?.find(o => o.id === data.officeId);
    const brand = selectedOffice ? (selectedOffice.brand as "CB" | "C21" | "SIR") : (data.brand ?? null);
    updateContact.mutate({ id, data: { ...data, brand: brand ?? undefined } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetContactQueryKey(id) });
        queryClient.invalidateQueries({ queryKey: getListContactsQueryKey() });
        toast({ title: "Contact updated" });
        setEditOpen(false);
      },
      onError: () => toast({ title: "Failed to update", variant: "destructive" }),
    });
  }

  function onDelete() {
    deleteContact.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListContactsQueryKey() });
        toast({ title: "Contact deleted" });
        setLocation("/contacts");
      },
      onError: () => toast({ title: "Failed to delete", variant: "destructive" }),
    });
  }

  if (isLoading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (!contact) {
    return (
      <div className="p-6">
        <p className="text-muted-foreground">Contact not found.</p>
      </div>
    );
  }

  const isReferralSource = contact.type === "referral_source";
  const isAgent = contact.type === "agent";

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => setLocation("/contacts")} data-testid="button-back">
          <ArrowLeft className="w-4 h-4 mr-1" /> Back
        </Button>
      </div>

      <div className="flex items-start justify-between">
        <div className="flex items-center gap-4">
          <div className="flex items-center justify-center w-14 h-14 rounded-full bg-primary/10">
            <span className="text-lg font-bold text-primary">{contact.firstName[0]}{contact.lastName[0]}</span>
          </div>
          <div>
            <h1 className="text-xl font-bold text-foreground">{contact.firstName} {contact.lastName}</h1>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${typeColors[contact.type] ?? ""}`}>
                {typeLabels[contact.type] ?? contact.type}
              </span>
              {contact.brand && (
                <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${brandColors[contact.brand] ?? ""}`}>
                  {contact.brand}
                </span>
              )}
              {contact.company && <span className="text-sm text-muted-foreground">{contact.company}</span>}
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setAddReminderOpen(true)} title="Add reminder">
            <Bell className="w-4 h-4" />
          </Button>
          <Button variant="outline" size="sm" data-testid="button-edit-contact" onClick={() => setEditOpen(true)}>
            <Edit className="w-4 h-4 mr-1.5" /> Edit
          </Button>
          <Button variant="outline" size="sm" data-testid="button-delete-contact" onClick={() => setDeleteOpen(true)}
            className="text-destructive hover:bg-destructive/10">
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Contact Info</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Mail className="w-4 h-4 shrink-0" />
                <span data-testid="text-contact-email">{contact.email}</span>
              </div>
              {contact.phone && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Phone className="w-4 h-4 shrink-0" />
                  <span>{contact.phone}</span>
                </div>
              )}
              {contact.company && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Building2 className="w-4 h-4 shrink-0" />
                  <span>{contact.company}</span>
                </div>
              )}
              {(isAgent || contact.officeName) && (
                <div className="pt-2 border-t border-border space-y-1.5">
                  {contact.officeName && (
                    <div>
                      <p className="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Office</p>
                      <p className="text-foreground font-medium">{contact.officeName}</p>
                    </div>
                  )}
                  {contact.brand && (
                    <div>
                      <p className="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Brand</p>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${brandColors[contact.brand] ?? ""}`}>
                        {brandLabels[contact.brand] ?? contact.brand}
                      </span>
                    </div>
                  )}
                  {isAgent && !contact.officeName && !contact.brand && (
                    <p className="text-xs text-muted-foreground">No office assigned. Edit to set office and brand.</p>
                  )}
                </div>
              )}
              {contact.notes && (
                <div className="pt-2 border-t border-border">
                  <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Notes</p>
                  <p className="text-foreground">{contact.notes}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {isReferralSource && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <CreditCard className="w-4 h-4" /> Payment Info
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {contact.defaultFeePercent != null ? (
                  <div>
                    <p className="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Default Fee</p>
                    <p className="font-semibold text-foreground">{contact.defaultFeePercent}%</p>
                  </div>
                ) : null}
                {contact.paymentMethod ? (
                  <div>
                    <p className="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Payment Method</p>
                    <p className="text-foreground">{paymentMethodLabels[contact.paymentMethod] ?? contact.paymentMethod}</p>
                  </div>
                ) : null}
                {contact.paymentDetails ? (
                  <div>
                    <p className="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">Payment Details</p>
                    <p className="text-foreground">{contact.paymentDetails}</p>
                  </div>
                ) : null}
                {!contact.defaultFeePercent && !contact.paymentMethod && !contact.paymentDetails && (
                  <p className="text-xs text-muted-foreground">No payment info set. Edit this contact to add fee and payment details.</p>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        <div className="lg:col-span-2 space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Share2 className="w-4 h-4" /> Referrals ({referrals?.length ?? 0})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {!referrals?.length ? (
                <p className="px-5 py-4 text-sm text-muted-foreground">No referrals associated</p>
              ) : (
                <ul className="divide-y divide-border">
                  {referrals.map(r => (
                    <li key={r.id} className="px-5 py-3 flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-foreground">{r.title}</p>
                        <p className="text-xs text-muted-foreground mt-0.5 capitalize">{r.status}</p>
                      </div>
                      {r.dealValue && (
                        <p className="text-sm font-semibold text-foreground">
                          ${r.dealValue.toLocaleString()}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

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
                  {communications.map(c => {
                    const Icon = commTypeIcons[c.type] ?? Mail;
                    return (
                      <li key={c.id} className="px-5 py-3 flex items-start gap-3">
                        <Icon className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground">{c.subject}</p>
                          <p className="text-xs text-muted-foreground line-clamp-1">{c.body}</p>
                        </div>
                        <p className="text-xs text-muted-foreground shrink-0">
                          {new Date(c.createdAt).toLocaleDateString()}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <FollowUpPlanPanel contactId={id} />
        </div>
      </div>

      {/* Add Reminder dialog */}
      <Dialog open={addReminderOpen} onOpenChange={open => { setAddReminderOpen(open); if (!open) { setReminderTitle(""); setReminderDueDate(""); setReminderType("follow_up"); }}}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Add Reminder</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">Title</label>
              <Input className="mt-1" value={reminderTitle} onChange={e => setReminderTitle(e.target.value)} placeholder="e.g. Check in with contact" />
            </div>
            <div>
              <label className="text-sm font-medium">Due date</label>
              <Input className="mt-1" type="datetime-local" value={reminderDueDate} onChange={e => setReminderDueDate(e.target.value)} />
            </div>
            <div>
              <label className="text-sm font-medium">Type</label>
              <select className="mt-1 w-full h-9 rounded-md border border-input bg-background px-3 text-sm" value={reminderType} onChange={e => setReminderType(e.target.value)}>
                <option value="follow_up">Follow-up</option>
                <option value="call">Call</option>
                <option value="meeting">Meeting</option>
                <option value="task">Task</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddReminderOpen(false)}>Cancel</Button>
            <Button disabled={!reminderTitle || !reminderDueDate || createReminder.isPending} onClick={() => {
              createReminder.mutate({ data: { title: reminderTitle, dueDate: new Date(reminderDueDate).toISOString(), type: reminderType as "follow_up" | "call" | "meeting" | "task", contactId: id } }, {
                onSuccess: () => {
                  queryClient.invalidateQueries({ queryKey: getListRemindersQueryKey() });
                  toast({ title: "Reminder added" });
                  setAddReminderOpen(false);
                  setReminderTitle(""); setReminderDueDate(""); setReminderType("follow_up");
                },
                onError: () => toast({ title: "Failed to add reminder", variant: "destructive" }),
              });
            }}>
              {createReminder.isPending ? "Adding..." : "Add Reminder"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit Contact</DialogTitle></DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onEdit)} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <FormField control={form.control} name="firstName" render={({ field }) => (
                  <FormItem><FormLabel>First name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="lastName" render={({ field }) => (
                  <FormItem><FormLabel>Last name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                )} />
              </div>
              <FormField control={form.control} name="email" render={({ field }) => (
                <FormItem><FormLabel>Email</FormLabel><FormControl><Input type="email" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <div className="grid grid-cols-2 gap-3">
                <FormField control={form.control} name="phone" render={({ field }) => (
                  <FormItem><FormLabel>Phone</FormLabel><FormControl><Input {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="company" render={({ field }) => (
                  <FormItem><FormLabel>Company</FormLabel><FormControl><Input {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                )} />
              </div>
              <FormField control={form.control} name="type" render={({ field }) => (
                <FormItem><FormLabel>Type</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="referral_source">Referral Source</SelectItem>
                      <SelectItem value="prospect">Prospect</SelectItem>
                      <SelectItem value="client">Client</SelectItem>
                      <SelectItem value="partner">Partner</SelectItem>
                      <SelectItem value="agent">Agent</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="notes" render={({ field }) => (
                <FormItem><FormLabel>Notes</FormLabel><FormControl><Textarea {...field} value={field.value ?? ""} rows={3} /></FormControl><FormMessage /></FormItem>
              )} />

              {/* Agent: office and brand */}
              {watchedType === "agent" && (
                <div className="space-y-3 pt-1 border-t border-border">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Office & Brand</p>
                  <FormField control={form.control} name="officeId" render={({ field }) => (
                    <FormItem><FormLabel>Office</FormLabel>
                      <Select
                        onValueChange={v => {
                          const officeId = v === "none" ? null : Number(v);
                          field.onChange(officeId);
                          if (officeId) {
                            const office = offices?.find(o => o.id === officeId);
                            if (office) form.setValue("brand", office.brand as "CB" | "C21" | "SIR");
                          }
                        }}
                        value={field.value ? String(field.value) : "none"}
                      >
                        <FormControl><SelectTrigger><SelectValue placeholder="Select office" /></SelectTrigger></FormControl>
                        <SelectContent>
                          <SelectItem value="none">No office</SelectItem>
                          {(offices ?? []).map(o => (
                            <SelectItem key={o.id} value={String(o.id)}>{o.name} ({o.brand}) — {o.city}, {o.state}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage /></FormItem>
                  )} />
                  {!watchedOfficeId && (
                    <FormField control={form.control} name="brand" render={({ field }) => (
                      <FormItem><FormLabel>Brand (manual)</FormLabel>
                        <Select onValueChange={v => field.onChange(v === "none" ? null : v)} value={field.value ?? "none"}>
                          <FormControl><SelectTrigger><SelectValue placeholder="Select brand" /></SelectTrigger></FormControl>
                          <SelectContent>
                            <SelectItem value="none">Not specified</SelectItem>
                            <SelectItem value="CB">Coldwell Banker</SelectItem>
                            <SelectItem value="C21">Century 21</SelectItem>
                            <SelectItem value="SIR">Sotheby's International Realty</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage /></FormItem>
                    )} />
                  )}
                </div>
              )}

              {watchedType === "referral_source" && (
                <div className="space-y-3 pt-1 border-t border-border">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Referral Fee Info</p>
                  <FormField control={form.control} name="defaultFeePercent" render={({ field }) => (
                    <FormItem><FormLabel>Default fee %</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          placeholder="e.g. 25"
                          min={0}
                          max={100}
                          step={0.01}
                          {...field}
                          value={field.value ?? ""}
                          onChange={e => field.onChange(e.target.value === "" ? null : Number(e.target.value))}
                        />
                      </FormControl>
                      <FormMessage /></FormItem>
                  )} />
                  <FormField control={form.control} name="paymentMethod" render={({ field }) => (
                    <FormItem><FormLabel>Payment method</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value ?? ""}>
                        <FormControl><SelectTrigger><SelectValue placeholder="Select method" /></SelectTrigger></FormControl>
                        <SelectContent>
                          <SelectItem value="check">Check</SelectItem>
                          <SelectItem value="ach">ACH / Bank Transfer</SelectItem>
                          <SelectItem value="wire">Wire Transfer</SelectItem>
                          <SelectItem value="paypal">PayPal</SelectItem>
                          <SelectItem value="venmo">Venmo</SelectItem>
                          <SelectItem value="zelle">Zelle</SelectItem>
                          <SelectItem value="other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage /></FormItem>
                  )} />
                  <FormField control={form.control} name="paymentDetails" render={({ field }) => (
                    <FormItem><FormLabel>Payment details</FormLabel>
                      <FormControl>
                        <Input placeholder="Account number, address, email, etc." {...field} value={field.value ?? ""} />
                      </FormControl>
                      <FormMessage /></FormItem>
                  )} />
                </div>
              )}

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={updateContact.isPending}>{updateContact.isPending ? "Saving..." : "Save"}</Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete contact?</AlertDialogTitle>
            <AlertDialogDescription>This will permanently delete {contact.firstName} {contact.lastName}. This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
