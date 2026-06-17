import { useState, useRef } from "react";
import { Settings as SettingsIcon, Building2, Plus, Edit, Trash2, Users, Shield, User, Network, Globe, ToggleLeft, ToggleRight, UserX, UserCheck, X, Check, Copy, CheckCheck, Webhook } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import {
  useListOffices, getListOfficesQueryKey,
  useCreateOffice,
  useUpdateOffice,
  useDeleteOffice,
  useListOfficeStaff, getListOfficeStaffQueryKey,
  useCreateOfficeStaff,
  useUpdateOfficeStaff,
  useDeleteOfficeStaff,
  useListContacts, getListContactsQueryKey,
  useUpdateContact,
  useDeactivateContact,
  useReactivateContact,
  useListReferralSources, getListReferralSourcesQueryKey,
  useCreateReferralSource,
  useUpdateReferralSource,
  useDeleteReferralSource,
} from "@workspace/api-client-react";
import { useQueryClient, useQuery, useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useSession } from "@/context/SessionContext";

const BRANDS = ["CB", "C21", "SIR"] as const;
const BRAND_LABELS: Record<string, string> = {
  CB: "Coldwell Banker",
  C21: "Century 21",
  SIR: "Sotheby's International Realty",
};
const BRAND_COLORS: Record<string, string> = {
  CB: "bg-blue-100 text-blue-700",
  C21: "bg-amber-100 text-amber-700",
  SIR: "bg-purple-100 text-purple-700",
};

const SOURCE_TYPES = ["brand/office", "RMC/relocation", "affinity partner", "broker-to-broker", "internet/e-commerce"] as const;
const SOURCE_TYPE_COLORS: Record<string, string> = {
  "brand/office": "bg-blue-100 text-blue-700 border-blue-200",
  "RMC/relocation": "bg-orange-100 text-orange-700 border-orange-200",
  "affinity partner": "bg-teal-100 text-teal-700 border-teal-200",
  "broker-to-broker": "bg-violet-100 text-violet-700 border-violet-200",
  "internet/e-commerce": "bg-green-100 text-green-700 border-green-200",
};

const STAFF_ROLES = [
  "Manager",
  "Sales Processor",
  "Transaction Coordinator",
  "Listing Coordinator",
  "Admin Assistant",
  "Coordinator",
  "Other",
] as const;

const officeSchema = z.object({
  name: z.string().min(1, "Required"),
  city: z.string().min(1, "Required"),
  state: z.string().min(1, "Required"),
  brand: z.enum(["CB", "C21", "SIR"]),
  address: z.string().optional(),
  email: z.string().email("Must be a valid email").optional().or(z.literal("")),
  phone: z.string().optional(),
  replyTo: z.string().email("Must be a valid email").optional().or(z.literal("")),
});
type OfficeFormData = z.infer<typeof officeSchema>;

const referralSourceSchema = z.object({
  name: z.string().min(1, "Required"),
  type: z.enum(["brand/office", "RMC/relocation", "affinity partner", "broker-to-broker", "internet/e-commerce"]),
  defaultFeePercent: z.coerce.number().min(0).max(100).optional().or(z.literal("")),
  notes: z.string().optional(),
  website: z.string().optional(),
  isActive: z.boolean().default(true),
});
type ReferralSourceFormData = z.infer<typeof referralSourceSchema>;

export default function Settings() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { session } = useSession();
  const [addOpen, setAddOpen] = useState(false);
  const [editOffice, setEditOffice] = useState<{ id: number; name: string; city: string; state: string; brand: string; address?: string | null; email?: string | null; phone?: string | null; replyTo?: string | null } | null>(null);
  const [addingStaff, setAddingStaff] = useState(false);
  const [newStaffRole, setNewStaffRole] = useState<string>("Manager");
  const [newStaffName, setNewStaffName] = useState("");
  const [newStaffEmail, setNewStaffEmail] = useState("");
  const [editingStaffId, setEditingStaffId] = useState<number | null>(null);
  const [editStaffRole, setEditStaffRole] = useState<string>("Manager");
  const [editStaffName, setEditStaffName] = useState("");
  const [editStaffEmail, setEditStaffEmail] = useState("");
  const [deleteOffice, setDeleteOffice] = useState<{ id: number; name: string } | null>(null);
  const [brandFilter, setBrandFilter] = useState<string>("all");

  const [addSourceOpen, setAddSourceOpen] = useState(false);
  const [editSource, setEditSource] = useState<{ id: number; name: string; type: string; defaultFeePercent: number | null; notes: string | null; website: string | null; isActive: boolean } | null>(null);
  const [deleteSource, setDeleteSource] = useState<{ id: number; name: string } | null>(null);
  const [showInactiveSources, setShowInactiveSources] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [expandedUnmatched, setExpandedUnmatched] = useState<number | null>(null);

  const { data: unmatchedMessages, refetch: refetchUnmatched } = useQuery({
    queryKey: ["webhooks-unmatched"],
    queryFn: async () => {
      const r = await fetch("/api/webhooks/unmatched");
      if (!r.ok) return [];
      return r.json() as Promise<{ id: number; channel: string; sender: string; subject: string | null; body: string; receivedAt: string }[]>;
    },
    enabled: session?.role === "admin",
    refetchInterval: 30_000,
  });

  const dismissUnmatched = useMutation({
    mutationFn: async (id: number) => {
      await fetch(`/api/webhooks/unmatched/${id}`, { method: "DELETE" });
    },
    onSuccess: () => refetchUnmatched(),
  });
  const [contactToDeactivate, setContactToDeactivate] = useState<{ id: number; name: string } | null>(null);

  const { data: offices, isLoading } = useListOffices();
  const { data: contacts, isLoading: contactsLoading } = useListContacts({ type: "agent" });
  const { data: allSources, isLoading: sourcesLoading } = useListReferralSources({ includeInactive: true });
  const createOffice = useCreateOffice();
  const updateOffice = useUpdateOffice();
  const deleteOfficeMutation = useDeleteOffice();
  const updateContact = useUpdateContact();
  const deactivateContactMutation = useDeactivateContact();
  const reactivateContactMutation = useReactivateContact();
  const createSource = useCreateReferralSource();
  const updateSource = useUpdateReferralSource();
  const deleteSourceMutation = useDeleteReferralSource();

  const visibleSources = (allSources ?? []).filter(s => showInactiveSources || s.isActive);

  const addForm = useForm<OfficeFormData>({
    resolver: zodResolver(officeSchema),
    defaultValues: { name: "", city: "", state: "", brand: "CB", address: "", email: "", phone: "", replyTo: "" },
  });

  const editForm = useForm<OfficeFormData>({
    resolver: zodResolver(officeSchema),
    values: editOffice ? {
      name: editOffice.name,
      city: editOffice.city,
      state: editOffice.state,
      brand: editOffice.brand as "CB" | "C21" | "SIR",
      address: editOffice.address ?? "",
      email: editOffice.email ?? "",
      phone: editOffice.phone ?? "",
      replyTo: editOffice.replyTo ?? "",
    } : { name: "", city: "", state: "", brand: "CB", address: "", email: "", phone: "", replyTo: "" },
  });

  const addSourceForm = useForm<ReferralSourceFormData>({
    resolver: zodResolver(referralSourceSchema),
    defaultValues: { name: "", type: "brand/office", defaultFeePercent: "", notes: "", website: "", isActive: true },
  });

  const editSourceForm = useForm<ReferralSourceFormData>({
    resolver: zodResolver(referralSourceSchema),
    values: editSource ? {
      name: editSource.name,
      type: editSource.type as ReferralSourceFormData["type"],
      defaultFeePercent: editSource.defaultFeePercent ?? "",
      notes: editSource.notes ?? "",
      website: editSource.website ?? "",
      isActive: editSource.isActive,
    } : { name: "", type: "brand/office", defaultFeePercent: "", notes: "", website: "", isActive: true },
  });

  const { data: officeStaff } = useListOfficeStaff(editOffice?.id ?? 0, {
    query: { enabled: !!editOffice, queryKey: getListOfficeStaffQueryKey(editOffice?.id ?? 0) },
  });
  const createStaff = useCreateOfficeStaff();
  const updateStaff = useUpdateOfficeStaff();
  const deleteStaff = useDeleteOfficeStaff();

  function invalidateStaff() {
    if (editOffice) queryClient.invalidateQueries({ queryKey: getListOfficeStaffQueryKey(editOffice.id) });
  }

  function onAddStaff() {
    if (!editOffice || !newStaffName.trim() || !newStaffRole) return;
    createStaff.mutate(
      { id: editOffice.id, data: { name: newStaffName.trim(), email: newStaffEmail.trim() || undefined, role: newStaffRole } },
      {
        onSuccess: () => { invalidateStaff(); setNewStaffName(""); setNewStaffEmail(""); setNewStaffRole("Manager"); setAddingStaff(false); },
        onError: () => toast({ title: "Failed to add staff member", variant: "destructive" }),
      }
    );
  }

  function onSaveStaff(staffId: number) {
    if (!editOffice || !editStaffName.trim()) return;
    updateStaff.mutate(
      { id: editOffice.id, staffId, data: { name: editStaffName.trim(), email: editStaffEmail.trim() || null, role: editStaffRole } },
      {
        onSuccess: () => { invalidateStaff(); setEditingStaffId(null); },
        onError: () => toast({ title: "Failed to update staff member", variant: "destructive" }),
      }
    );
  }

  function onDeleteStaff(staffId: number) {
    if (!editOffice) return;
    deleteStaff.mutate(
      { id: editOffice.id, staffId },
      {
        onSuccess: () => invalidateStaff(),
        onError: () => toast({ title: "Failed to remove staff member", variant: "destructive" }),
      }
    );
  }

  function onAdd(data: OfficeFormData) {
    const payload = {
      name: data.name,
      city: data.city,
      state: data.state,
      brand: data.brand,
      ...(data.address ? { address: data.address } : {}),
      ...(data.email ? { email: data.email } : {}),
      ...(data.phone ? { phone: data.phone } : {}),
      ...(data.replyTo ? { replyTo: data.replyTo } : {}),
    };
    createOffice.mutate({ data: payload }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListOfficesQueryKey() });
        toast({ title: "Office added" });
        addForm.reset({ name: "", city: "", state: "", brand: "CB", address: "", email: "", phone: "", replyTo: "" });
        setAddOpen(false);
      },
      onError: () => toast({ title: "Failed to add office", variant: "destructive" }),
    });
  }

  function onEdit(data: OfficeFormData) {
    if (!editOffice) return;
    const payload = {
      name: data.name,
      city: data.city,
      state: data.state,
      brand: data.brand,
      address: data.address || null,
      email: data.email || null,
      phone: data.phone || null,
      replyTo: data.replyTo || null,
    };
    updateOffice.mutate({ id: editOffice.id, data: payload }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListOfficesQueryKey() });
        toast({ title: "Office updated" });
        setEditOffice(null);
      },
      onError: () => toast({ title: "Failed to update office", variant: "destructive" }),
    });
  }

  function onDelete() {
    if (!deleteOffice) return;
    deleteOfficeMutation.mutate({ id: deleteOffice.id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListOfficesQueryKey() });
        toast({ title: "Office deleted" });
        setDeleteOffice(null);
      },
      onError: () => toast({ title: "Failed to delete office", variant: "destructive" }),
    });
  }

  function setRole(contactId: number, role: string | null) {
    updateContact.mutate({ id: contactId, data: { role: role as "admin" | "agent" | null } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListContactsQueryKey() });
        toast({ title: "Role updated" });
      },
      onError: () => toast({ title: "Failed to update role", variant: "destructive" }),
    });
  }

  function onDeactivateConfirm() {
    if (!contactToDeactivate) return;
    deactivateContactMutation.mutate({ id: contactToDeactivate.id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListContactsQueryKey() });
        toast({ title: `${contactToDeactivate.name} deactivated` });
        setContactToDeactivate(null);
      },
      onError: () => toast({ title: "Failed to deactivate user", variant: "destructive" }),
    });
  }

  function onReactivate(contactId: number, name: string) {
    reactivateContactMutation.mutate({ id: contactId }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListContactsQueryKey() });
        toast({ title: `${name} reactivated` });
      },
      onError: () => toast({ title: "Failed to reactivate user", variant: "destructive" }),
    });
  }

  function onAddSource(data: ReferralSourceFormData) {
    const feePercent = data.defaultFeePercent === "" ? undefined : Number(data.defaultFeePercent);
    createSource.mutate({ data: { name: data.name, type: data.type, defaultFeePercent: feePercent, notes: data.notes || undefined, website: data.website || undefined, isActive: data.isActive } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListReferralSourcesQueryKey() });
        toast({ title: "Referral source added" });
        addSourceForm.reset({ name: "", type: "brand/office", defaultFeePercent: "", notes: "", website: "", isActive: true });
        setAddSourceOpen(false);
      },
      onError: () => toast({ title: "Failed to add referral source", variant: "destructive" }),
    });
  }

  function onEditSource(data: ReferralSourceFormData) {
    if (!editSource) return;
    const feePercent = data.defaultFeePercent === "" ? null : Number(data.defaultFeePercent);
    updateSource.mutate({ id: editSource.id, data: { name: data.name, type: data.type, defaultFeePercent: feePercent, notes: data.notes || null, website: data.website || null, isActive: data.isActive } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListReferralSourcesQueryKey() });
        toast({ title: "Referral source updated" });
        setEditSource(null);
      },
      onError: () => toast({ title: "Failed to update referral source", variant: "destructive" }),
    });
  }

  function onDeleteSource() {
    if (!deleteSource) return;
    deleteSourceMutation.mutate({ id: deleteSource.id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListReferralSourcesQueryKey() });
        toast({ title: "Referral source deleted" });
        setDeleteSource(null);
      },
      onError: () => toast({ title: "Failed to delete referral source", variant: "destructive" }),
    });
  }

  function toggleSourceActive(s: { id: number; isActive: boolean; name: string }) {
    updateSource.mutate({ id: s.id, data: { isActive: !s.isActive } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListReferralSourcesQueryKey() });
        toast({ title: s.isActive ? "Source deactivated" : "Source activated" });
      },
      onError: () => toast({ title: "Failed to update source", variant: "destructive" }),
    });
  }

  const filtered = offices?.filter(o => brandFilter === "all" || o.brand === brandFilter) ?? [];

  const groupedByBrand: Record<string, typeof filtered> = {};
  if (brandFilter === "all") {
    for (const brand of BRANDS) {
      const byBrand = (offices ?? []).filter(o => o.brand === brand);
      if (byBrand.length > 0) groupedByBrand[brand] = byBrand;
    }
  }

  const STATES = [
    "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA",
    "KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ",
    "NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT",
    "VA","WA","WV","WI","WY",
  ];

  function OfficeFormFields({ form }: { form: ReturnType<typeof useForm<OfficeFormData>> }) {
    return (
      <div className="space-y-3">
        <FormField control={form.control} name="name" render={({ field }) => (
          <FormItem><FormLabel>Office name</FormLabel><FormControl><Input placeholder="e.g. Boise Downtown" {...field} /></FormControl><FormMessage /></FormItem>
        )} />
        <div className="grid grid-cols-2 gap-3">
          <FormField control={form.control} name="city" render={({ field }) => (
            <FormItem><FormLabel>City</FormLabel><FormControl><Input placeholder="e.g. Boise" {...field} /></FormControl><FormMessage /></FormItem>
          )} />
          <FormField control={form.control} name="state" render={({ field }) => (
            <FormItem><FormLabel>State</FormLabel>
              <Select onValueChange={field.onChange} value={field.value}>
                <FormControl><SelectTrigger><SelectValue placeholder="State" /></SelectTrigger></FormControl>
                <SelectContent>
                  {STATES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )} />
        </div>
        <FormField control={form.control} name="brand" render={({ field }) => (
          <FormItem><FormLabel>Brand</FormLabel>
            <Select onValueChange={field.onChange} value={field.value}>
              <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
              <SelectContent>
                {BRANDS.map(b => <SelectItem key={b} value={b}>{BRAND_LABELS[b]}</SelectItem>)}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )} />
        <FormField control={form.control} name="address" render={({ field }) => (
          <FormItem>
            <FormLabel>Address <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
            <FormControl><Input placeholder="e.g. 123 Main St, Boise, ID 83702" {...field} /></FormControl>
            <FormMessage />
          </FormItem>
        )} />

        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide pt-1">Office contact (used in notifications)</p>
        <FormField control={form.control} name="email" render={({ field }) => (
          <FormItem>
            <FormLabel>Office email <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
            <FormControl><Input type="email" placeholder="e.g. downtown@cboffice.com" {...field} /></FormControl>
            <FormMessage />
          </FormItem>
        )} />
        <FormField control={form.control} name="phone" render={({ field }) => (
          <FormItem>
            <FormLabel>Office phone <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
            <FormControl><Input type="tel" placeholder="e.g. (208) 555-0100" {...field} /></FormControl>
            <FormMessage />
          </FormItem>
        )} />
        <FormField control={form.control} name="replyTo" render={({ field }) => (
          <FormItem>
            <FormLabel>Reply-to email <span className="text-muted-foreground font-normal">(optional — overrides office email for replies)</span></FormLabel>
            <FormControl><Input type="email" placeholder="e.g. replies@cboffice.com" {...field} /></FormControl>
            <FormMessage />
          </FormItem>
        )} />
      </div>
    );
  }

  function ReferralSourceFormFields({ form }: { form: ReturnType<typeof useForm<ReferralSourceFormData>> }) {
    return (
      <div className="space-y-3">
        <FormField control={form.control} name="name" render={({ field }) => (
          <FormItem><FormLabel>Name</FormLabel><FormControl><Input placeholder="e.g. USAA Relocation" {...field} /></FormControl><FormMessage /></FormItem>
        )} />
        <FormField control={form.control} name="type" render={({ field }) => (
          <FormItem><FormLabel>Type</FormLabel>
            <Select onValueChange={field.onChange} value={field.value}>
              <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
              <SelectContent>
                {SOURCE_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )} />
        <div className="grid grid-cols-2 gap-3">
          <FormField control={form.control} name="defaultFeePercent" render={({ field }) => (
            <FormItem>
              <FormLabel>Default Fee % <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
              <FormControl><Input type="number" step="0.1" min="0" max="100" placeholder="e.g. 25" {...field} value={field.value ?? ""} /></FormControl>
              <FormMessage />
            </FormItem>
          )} />
          <FormField control={form.control} name="website" render={({ field }) => (
            <FormItem>
              <FormLabel>Website <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
              <FormControl><Input placeholder="https://..." {...field} /></FormControl>
              <FormMessage />
            </FormItem>
          )} />
        </div>
        <FormField control={form.control} name="notes" render={({ field }) => (
          <FormItem>
            <FormLabel>Notes <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
            <FormControl><Textarea rows={2} placeholder="Any relevant notes..." {...field} /></FormControl>
            <FormMessage />
          </FormItem>
        )} />
      </div>
    );
  }

  const ROLE_LABELS: Record<string, string> = { admin: "Admin", agent: "Agent" };
  const ROLE_COLORS: Record<string, string> = {
    admin: "bg-purple-100 text-purple-700 border-purple-200",
    agent: "bg-blue-100 text-blue-700 border-blue-200",
  };

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Settings</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Manage offices, user roles, referral sources, and account configuration</p>
      </div>

      {/* User Roles */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Users className="w-4 h-4" /> User Roles
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Control what each agent can access in the CRM. Admins have full access; agents see only their own referrals.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          {contactsLoading ? (
            <p className="px-5 py-6 text-sm text-muted-foreground">Loading agents…</p>
          ) : !contacts?.length ? (
            <div className="px-5 py-8 text-center">
              <Users className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm font-medium text-foreground">No agents found</p>
              <p className="text-xs text-muted-foreground mt-1">Add agent contacts first, then assign roles here</p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {contacts.map(contact => {
                const isSelf = session?.contactId === contact.id;
                return (
                  <li key={contact.id} className={`px-5 py-3 flex items-center gap-3 ${!contact.isActive ? "opacity-60" : ""}`}>
                    <div className="flex items-center justify-center w-7 h-7 rounded-full bg-muted shrink-0">
                      {contact.role === "admin" ? (
                        <Shield className="w-3.5 h-3.5 text-purple-600" />
                      ) : (
                        <User className="w-3.5 h-3.5 text-blue-600" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-medium text-foreground truncate">
                          {contact.firstName} {contact.lastName}
                        </p>
                        {!contact.isActive && (
                          <Badge variant="outline" className="text-xs text-muted-foreground border-muted-foreground/30 shrink-0">Inactive</Badge>
                        )}
                      </div>
                      {contact.officeName && (
                        <p className="text-xs text-muted-foreground truncate">{contact.officeName}</p>
                      )}
                    </div>
                    {contact.role && (
                      <Badge
                        variant="outline"
                        className={`text-xs shrink-0 ${ROLE_COLORS[contact.role] ?? ""}`}
                      >
                        {ROLE_LABELS[contact.role] ?? contact.role}
                      </Badge>
                    )}
                    <Select
                      value={contact.role ?? "__none__"}
                      onValueChange={val => setRole(contact.id, val === "__none__" ? null : val)}
                      disabled={!contact.isActive}
                    >
                      <SelectTrigger className="h-7 w-28 text-xs shrink-0">
                        <SelectValue placeholder="No role" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">No role</SelectItem>
                        <SelectItem value="admin">Admin</SelectItem>
                        <SelectItem value="agent">Agent</SelectItem>
                      </SelectContent>
                    </Select>
                    {contact.isActive ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                        title={isSelf ? "You cannot deactivate yourself" : "Deactivate user"}
                        disabled={isSelf}
                        onClick={() => setContactToDeactivate({ id: contact.id, name: `${contact.firstName} ${contact.lastName}` })}
                      >
                        <UserX className="w-3.5 h-3.5" />
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 text-muted-foreground hover:text-green-600 hover:bg-green-50 shrink-0"
                        title="Reactivate user"
                        disabled={reactivateContactMutation.isPending}
                        onClick={() => onReactivate(contact.id, `${contact.firstName} ${contact.lastName}`)}
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Referral Sources */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Network className="w-4 h-4" /> Referral Sources ({(allSources ?? []).filter(s => s.isActive).length} active)
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">Named entities that send referrals — brands, RMCs, partners, and brokerages.</p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                className="h-8 text-xs gap-1.5"
                onClick={() => setShowInactiveSources(v => !v)}
              >
                {showInactiveSources ? <ToggleRight className="w-4 h-4 text-primary" /> : <ToggleLeft className="w-4 h-4 text-muted-foreground" />}
                {showInactiveSources ? "Hide inactive" : "Show inactive"}
              </Button>
              <Button size="sm" onClick={() => { addSourceForm.reset({ name: "", type: "brand/office", defaultFeePercent: "", notes: "", website: "", isActive: true }); setAddSourceOpen(true); }}>
                <Plus className="w-4 h-4 mr-1" /> Add Source
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {sourcesLoading ? (
            <p className="px-5 py-6 text-sm text-muted-foreground">Loading sources…</p>
          ) : !visibleSources.length ? (
            <div className="px-5 py-8 text-center">
              <Network className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm font-medium text-foreground">No referral sources yet</p>
              <p className="text-xs text-muted-foreground mt-1">Add brands, RMCs, affinity partners, and broker contacts</p>
              <Button size="sm" className="mt-3" onClick={() => { addSourceForm.reset(); setAddSourceOpen(true); }}>
                <Plus className="w-4 h-4 mr-1" /> Add first source
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {visibleSources.map(s => (
                <li key={s.id} className={`px-5 py-3 flex items-center gap-3 ${!s.isActive ? "opacity-50" : ""}`}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-foreground truncate">{s.name}</p>
                      {!s.isActive && <Badge variant="outline" className="text-xs text-muted-foreground shrink-0">Inactive</Badge>}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <Badge variant="outline" className={`text-xs shrink-0 ${SOURCE_TYPE_COLORS[s.type] ?? ""}`}>
                        {s.type}
                      </Badge>
                      {s.defaultFeePercent != null && (
                        <span className="text-xs text-muted-foreground">{s.defaultFeePercent}% default fee</span>
                      )}
                      {s.website && (
                        <a href={s.website} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline flex items-center gap-0.5">
                          <Globe className="w-3 h-3" /> site
                        </a>
                      )}
                    </div>
                    {s.notes && <p className="text-xs text-muted-foreground mt-0.5 truncate">{s.notes}</p>}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 text-muted-foreground"
                      title={s.isActive ? "Deactivate" : "Activate"}
                      onClick={() => toggleSourceActive(s)}
                    >
                      {s.isActive ? <ToggleRight className="w-3.5 h-3.5 text-primary" /> : <ToggleLeft className="w-3.5 h-3.5" />}
                    </Button>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setEditSource({ id: s.id, name: s.name, type: s.type, defaultFeePercent: s.defaultFeePercent ?? null, notes: s.notes ?? null, website: s.website ?? null, isActive: s.isActive })}>
                      <Edit className="w-3.5 h-3.5" />
                    </Button>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10" onClick={() => setDeleteSource({ id: s.id, name: s.name })}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Offices */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Building2 className="w-4 h-4" /> Offices ({offices?.length ?? 0})
            </CardTitle>
            <div className="flex items-center gap-2">
              <Select value={brandFilter} onValueChange={setBrandFilter}>
                <SelectTrigger className="h-8 w-36 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All brands</SelectItem>
                  {BRANDS.map(b => <SelectItem key={b} value={b}>{b} — {BRAND_LABELS[b]}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button size="sm" onClick={() => { addForm.reset({ name: "", city: "", state: "", brand: "CB", email: "", phone: "", replyTo: "" }); setAddOpen(true); }}>
                <Plus className="w-4 h-4 mr-1" /> Add Office
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <p className="px-5 py-6 text-sm text-muted-foreground">Loading offices…</p>
          ) : !offices?.length ? (
            <div className="px-5 py-8 text-center">
              <Building2 className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm font-medium text-foreground">No offices yet</p>
              <p className="text-xs text-muted-foreground mt-1">Add the 24 offices across Idaho, Washington, and Montana</p>
              <Button size="sm" className="mt-3" onClick={() => { addForm.reset({ name: "", city: "", state: "", brand: "CB", email: "", phone: "", replyTo: "" }); setAddOpen(true); }}>
                <Plus className="w-4 h-4 mr-1" /> Add first office
              </Button>
            </div>
          ) : brandFilter !== "all" ? (
            <ul className="divide-y divide-border">
              {filtered.map(office => (
                <li key={office.id} className="px-5 py-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-foreground">{office.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{office.city}, {office.state}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${BRAND_COLORS[office.brand] ?? ""}`}>
                      {office.brand}
                    </span>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setEditOffice({ id: office.id, name: office.name, city: office.city, state: office.state, brand: office.brand, address: office.address, email: office.email, phone: office.phone, replyTo: office.replyTo })}>
                      <Edit className="w-3.5 h-3.5" />
                    </Button>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10" onClick={() => setDeleteOffice({ id: office.id, name: office.name })}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="divide-y divide-border">
              {Object.entries(groupedByBrand).map(([brand, officeList]) => (
                <div key={brand}>
                  <div className="px-5 py-2 bg-muted/40 flex items-center gap-2">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${BRAND_COLORS[brand] ?? ""}`}>{brand}</span>
                    <span className="text-xs text-muted-foreground">{BRAND_LABELS[brand]} — {officeList.length} office{officeList.length !== 1 ? "s" : ""}</span>
                  </div>
                  <ul className="divide-y divide-border">
                    {officeList.map(office => (
                      <li key={office.id} className="px-5 py-3 flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium text-foreground">{office.name}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{office.city}, {office.state}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setEditOffice({ id: office.id, name: office.name, city: office.city, state: office.state, brand: office.brand, address: office.address, email: office.email, phone: office.phone, replyTo: office.replyTo })}>
                            <Edit className="w-3.5 h-3.5" />
                          </Button>
                          <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10" onClick={() => setDeleteOffice({ id: office.id, name: office.name })}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold flex items-center gap-2"><SettingsIcon className="w-4 h-4" /> General</CardTitle></CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">Additional account preferences will appear here.</p>
        </CardContent>
      </Card>

      {/* Webhook Setup */}
      {session?.role === "admin" && (() => {
        const base = `${window.location.protocol}//${window.location.host}`;
        const smsUrl = `${base}/api/webhooks/twilio-inbound`;
        const emailUrl = `${base}/api/webhooks/email-inbound`;
        function copyUrl(url: string) {
          navigator.clipboard.writeText(url).then(() => {
            setCopiedUrl(url);
            setTimeout(() => setCopiedUrl(u => u === url ? null : u), 2000);
          });
        }
        return (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Webhook className="w-4 h-4" /> Inbound Webhook URLs
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Paste these URLs into Twilio and SendGrid so replies from clients and leads auto-appear in the activity timeline.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Twilio SMS */}
              <div className="space-y-1">
                <p className="text-xs font-medium text-foreground flex items-center gap-1.5">
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300">SMS</span>
                  Twilio — Inbound SMS
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-md bg-muted px-3 py-1.5 text-xs font-mono text-muted-foreground truncate">{smsUrl}</code>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1.5 text-xs shrink-0"
                    onClick={() => copyUrl(smsUrl)}
                  >
                    {copiedUrl === smsUrl ? <CheckCheck className="w-3 h-3 text-green-600" /> : <Copy className="w-3 h-3" />}
                    {copiedUrl === smsUrl ? "Copied!" : "Copy"}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  In Twilio: <span className="font-medium">Phone Numbers → Manage → Active Numbers → select number → Messaging → "When a message comes in"</span> — set to HTTP POST and paste the URL above.
                </p>
              </div>

              {/* SendGrid Email */}
              <div className="space-y-1">
                <p className="text-xs font-medium text-foreground flex items-center gap-1.5">
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">Email</span>
                  SendGrid — Inbound Parse
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-md bg-muted px-3 py-1.5 text-xs font-mono text-muted-foreground truncate">{emailUrl}</code>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1.5 text-xs shrink-0"
                    onClick={() => copyUrl(emailUrl)}
                  >
                    {copiedUrl === emailUrl ? <CheckCheck className="w-3 h-3 text-green-600" /> : <Copy className="w-3 h-3" />}
                    {copiedUrl === emailUrl ? "Copied!" : "Copy"}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  In SendGrid: <span className="font-medium">Settings → Inbound Parse → Add Host &amp; URL</span> — enter your reply-to domain and paste the URL above. Set to POST.
                </p>
              </div>

              {/* Unmatched messages */}
              {(() => {
                const msgs = unmatchedMessages ?? [];
                return (
                  <div className="space-y-2 pt-2 border-t">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        Unmatched Replies
                        {msgs.length > 0 && (
                          <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold">{msgs.length}</span>
                        )}
                      </p>
                      {msgs.length > 0 && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 text-xs text-muted-foreground px-2"
                          onClick={() => msgs.forEach(m => dismissUnmatched.mutate(m.id))}
                        >
                          Dismiss all
                        </Button>
                      )}
                    </div>
                    {msgs.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No unmatched replies — everything is routing correctly.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {msgs.map(m => (
                          <li key={m.id} className="rounded-md border bg-muted/30 px-3 py-2 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${m.channel === "sms" ? "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300"}`}>
                                    {m.channel.toUpperCase()}
                                  </span>
                                  <span className="font-medium text-foreground truncate">{m.sender}</span>
                                  {m.subject && <span className="text-muted-foreground truncate">· {m.subject}</span>}
                                </div>
                                <p className="text-muted-foreground mt-0.5 leading-relaxed">
                                  {expandedUnmatched === m.id ? m.body : m.body.slice(0, 100)}
                                  {m.body.length > 100 && (
                                    <button
                                      className="ml-1 text-primary hover:underline"
                                      onClick={() => setExpandedUnmatched(expandedUnmatched === m.id ? null : m.id)}
                                    >
                                      {expandedUnmatched === m.id ? "less" : "more"}
                                    </button>
                                  )}
                                </p>
                                <p className="text-muted-foreground/60 mt-0.5">{new Date(m.receivedAt).toLocaleString()}</p>
                              </div>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-6 w-6 p-0 shrink-0 text-muted-foreground hover:text-destructive"
                                onClick={() => dismissUnmatched.mutate(m.id)}
                                title="Dismiss"
                              >
                                <X className="w-3 h-3" />
                              </Button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })()}
            </CardContent>
          </Card>
        );
      })()}

      {/* Add Office dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Add Office</DialogTitle></DialogHeader>
          <Form {...addForm}>
            <form onSubmit={addForm.handleSubmit(onAdd)}>
              <OfficeFormFields form={addForm} />
              <DialogFooter className="mt-4">
                <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createOffice.isPending}>{createOffice.isPending ? "Adding…" : "Add Office"}</Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Edit Office dialog */}
      <Dialog open={!!editOffice} onOpenChange={open => { if (!open) { setEditOffice(null); setAddingStaff(false); setEditingStaffId(null); } }}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit Office</DialogTitle></DialogHeader>
          <Form {...editForm}>
            <form onSubmit={editForm.handleSubmit(onEdit)}>
              <OfficeFormFields form={editForm} />
              <DialogFooter className="mt-4">
                <Button type="button" variant="outline" onClick={() => setEditOffice(null)}>Cancel</Button>
                <Button type="submit" disabled={updateOffice.isPending}>{updateOffice.isPending ? "Saving…" : "Save Office Details"}</Button>
              </DialogFooter>
            </form>
          </Form>

          {/* Staff section */}
          <div className="border-t pt-4 mt-2">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Staff</p>
              {!addingStaff && (
                <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => { setAddingStaff(true); setNewStaffRole("Manager"); setNewStaffName(""); setNewStaffEmail(""); }}>
                  <Plus className="w-3 h-3" /> Add Member
                </Button>
              )}
            </div>

            {/* Existing staff list */}
            {(officeStaff ?? []).length === 0 && !addingStaff && (
              <p className="text-xs text-muted-foreground py-2">No staff added yet.</p>
            )}
            <ul className="space-y-1 mb-2">
              {(officeStaff ?? []).map(member => (
                <li key={member.id} className="rounded-md border border-border bg-muted/30 px-3 py-2">
                  {editingStaffId === member.id ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-xs text-muted-foreground">Role</label>
                          <Select value={editStaffRole} onValueChange={setEditStaffRole}>
                            <SelectTrigger className="h-7 text-xs mt-0.5"><SelectValue /></SelectTrigger>
                            <SelectContent>{STAFF_ROLES.map(r => <SelectItem key={r} value={r} className="text-xs">{r}</SelectItem>)}</SelectContent>
                          </Select>
                        </div>
                        <div>
                          <label className="text-xs text-muted-foreground">Name</label>
                          <Input className="h-7 text-xs mt-0.5" value={editStaffName} onChange={e => setEditStaffName(e.target.value)} placeholder="Full name" />
                        </div>
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground">Email</label>
                        <Input className="h-7 text-xs mt-0.5" type="email" value={editStaffEmail} onChange={e => setEditStaffEmail(e.target.value)} placeholder="email@office.com" />
                      </div>
                      <div className="flex gap-1.5 justify-end">
                        <Button size="sm" variant="ghost" className="h-6 text-xs px-2" onClick={() => setEditingStaffId(null)}><X className="w-3 h-3" /></Button>
                        <Button size="sm" className="h-6 text-xs px-2" onClick={() => onSaveStaff(member.id)} disabled={updateStaff.isPending}><Check className="w-3 h-3 mr-1" />Save</Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-primary/10 text-primary">{member.role}</span>
                          <span className="text-sm font-medium text-foreground truncate">{member.name}</span>
                        </div>
                        {member.email && <p className="text-xs text-muted-foreground mt-0.5 truncate">{member.email}</p>}
                      </div>
                      <Button variant="ghost" size="sm" className="h-6 w-6 p-0 shrink-0" onClick={() => { setEditingStaffId(member.id); setEditStaffRole(member.role); setEditStaffName(member.name); setEditStaffEmail(member.email ?? ""); }}>
                        <Edit className="w-3 h-3" />
                      </Button>
                      <Button variant="ghost" size="sm" className="h-6 w-6 p-0 shrink-0 text-destructive hover:bg-destructive/10" onClick={() => onDeleteStaff(member.id)} disabled={deleteStaff.isPending}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>

            {/* Add new staff row */}
            {addingStaff && (
              <div className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-muted-foreground">Role</label>
                    <Select value={newStaffRole} onValueChange={setNewStaffRole}>
                      <SelectTrigger className="h-7 text-xs mt-0.5"><SelectValue /></SelectTrigger>
                      <SelectContent>{STAFF_ROLES.map(r => <SelectItem key={r} value={r} className="text-xs">{r}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground">Name *</label>
                    <Input className="h-7 text-xs mt-0.5" value={newStaffName} onChange={e => setNewStaffName(e.target.value)} placeholder="Full name" />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground">Email</label>
                  <Input className="h-7 text-xs mt-0.5" type="email" value={newStaffEmail} onChange={e => setNewStaffEmail(e.target.value)} placeholder="email@office.com" />
                </div>
                <div className="flex gap-1.5 justify-end">
                  <Button size="sm" variant="ghost" className="h-6 text-xs px-2" onClick={() => setAddingStaff(false)}>Cancel</Button>
                  <Button size="sm" className="h-6 text-xs px-2" onClick={onAddStaff} disabled={!newStaffName.trim() || createStaff.isPending}>
                    <Plus className="w-3 h-3 mr-1" />{createStaff.isPending ? "Adding…" : "Add"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Office confirm */}
      <AlertDialog open={!!deleteOffice} onOpenChange={open => { if (!open) setDeleteOffice(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete office?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete "{deleteOffice?.name}". Agents currently assigned to this office will lose the office association.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Add Referral Source dialog */}
      <Dialog open={addSourceOpen} onOpenChange={setAddSourceOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Add Referral Source</DialogTitle></DialogHeader>
          <Form {...addSourceForm}>
            <form onSubmit={addSourceForm.handleSubmit(onAddSource)}>
              <ReferralSourceFormFields form={addSourceForm} />
              <DialogFooter className="mt-4">
                <Button type="button" variant="outline" onClick={() => setAddSourceOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createSource.isPending}>{createSource.isPending ? "Adding…" : "Add Source"}</Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Edit Referral Source dialog */}
      <Dialog open={!!editSource} onOpenChange={open => { if (!open) setEditSource(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Edit Referral Source</DialogTitle></DialogHeader>
          <Form {...editSourceForm}>
            <form onSubmit={editSourceForm.handleSubmit(onEditSource)}>
              <ReferralSourceFormFields form={editSourceForm} />
              <DialogFooter className="mt-4">
                <Button type="button" variant="outline" onClick={() => setEditSource(null)}>Cancel</Button>
                <Button type="submit" disabled={updateSource.isPending}>{updateSource.isPending ? "Saving…" : "Save"}</Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Delete Referral Source confirm */}
      <AlertDialog open={!!deleteSource} onOpenChange={open => { if (!open) setDeleteSource(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive referral source?</AlertDialogTitle>
            <AlertDialogDescription>
              This will archive "{deleteSource?.name}". Any referrals linked to this source will retain the reference but the source will no longer appear in pickers.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onDeleteSource} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Archive
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Deactivate user confirm */}
      <AlertDialog open={!!contactToDeactivate} onOpenChange={open => { if (!open) setContactToDeactivate(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate {contactToDeactivate?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This agent will no longer appear in the login picker or referral assignment dropdowns. Their existing referrals and activity history remain intact. You can reactivate them at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={onDeactivateConfirm}
              disabled={deactivateContactMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deactivateContactMutation.isPending ? "Deactivating…" : "Deactivate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
