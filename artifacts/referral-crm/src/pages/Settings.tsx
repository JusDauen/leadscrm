import { useState } from "react";
import { Settings as SettingsIcon, Building2, Plus, Edit, Trash2, Users, Shield, User } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import {
  useListOffices, getListOfficesQueryKey,
  useCreateOffice,
  useUpdateOffice,
  useDeleteOffice,
  useListContacts, getListContactsQueryKey,
  useUpdateContact,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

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

const officeSchema = z.object({
  name: z.string().min(1, "Required"),
  city: z.string().min(1, "Required"),
  state: z.string().min(1, "Required"),
  brand: z.enum(["CB", "C21", "SIR"]),
});
type OfficeFormData = z.infer<typeof officeSchema>;

export default function Settings() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [addOpen, setAddOpen] = useState(false);
  const [editOffice, setEditOffice] = useState<{ id: number; name: string; city: string; state: string; brand: string } | null>(null);
  const [deleteOffice, setDeleteOffice] = useState<{ id: number; name: string } | null>(null);
  const [brandFilter, setBrandFilter] = useState<string>("all");

  const { data: offices, isLoading } = useListOffices();
  const { data: contacts, isLoading: contactsLoading } = useListContacts({ type: "agent" });
  const createOffice = useCreateOffice();
  const updateOffice = useUpdateOffice();
  const deleteOfficeMutation = useDeleteOffice();
  const updateContact = useUpdateContact();

  const addForm = useForm<OfficeFormData>({
    resolver: zodResolver(officeSchema),
    defaultValues: { name: "", city: "", state: "", brand: "CB" },
  });

  const editForm = useForm<OfficeFormData>({
    resolver: zodResolver(officeSchema),
    values: editOffice ? {
      name: editOffice.name,
      city: editOffice.city,
      state: editOffice.state,
      brand: editOffice.brand as "CB" | "C21" | "SIR",
    } : { name: "", city: "", state: "", brand: "CB" },
  });

  function onAdd(data: OfficeFormData) {
    createOffice.mutate({ data }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListOfficesQueryKey() });
        toast({ title: "Office added" });
        addForm.reset({ name: "", city: "", state: "", brand: "CB" });
        setAddOpen(false);
      },
      onError: () => toast({ title: "Failed to add office", variant: "destructive" }),
    });
  }

  function onEdit(data: OfficeFormData) {
    if (!editOffice) return;
    updateOffice.mutate({ id: editOffice.id, data }, {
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
        <p className="text-sm text-muted-foreground mt-0.5">Manage offices, user roles, and account configuration</p>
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
              {contacts.map(contact => (
                <li key={contact.id} className="px-5 py-3 flex items-center gap-3">
                  <div className="flex items-center justify-center w-7 h-7 rounded-full bg-muted shrink-0">
                    {contact.role === "admin" ? (
                      <Shield className="w-3.5 h-3.5 text-purple-600" />
                    ) : (
                      <User className="w-3.5 h-3.5 text-blue-600" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">
                      {contact.firstName} {contact.lastName}
                    </p>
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
              <Button size="sm" onClick={() => { addForm.reset({ name: "", city: "", state: "", brand: "CB" }); setAddOpen(true); }}>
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
              <Button size="sm" className="mt-3" onClick={() => { addForm.reset(); setAddOpen(true); }}>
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
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setEditOffice(office)}>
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
                          <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setEditOffice(office)}>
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

      {/* Add dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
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

      {/* Edit dialog */}
      <Dialog open={!!editOffice} onOpenChange={open => { if (!open) setEditOffice(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Edit Office</DialogTitle></DialogHeader>
          <Form {...editForm}>
            <form onSubmit={editForm.handleSubmit(onEdit)}>
              <OfficeFormFields form={editForm} />
              <DialogFooter className="mt-4">
                <Button type="button" variant="outline" onClick={() => setEditOffice(null)}>Cancel</Button>
                <Button type="submit" disabled={updateOffice.isPending}>{updateOffice.isPending ? "Saving…" : "Save"}</Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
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
    </div>
  );
}
