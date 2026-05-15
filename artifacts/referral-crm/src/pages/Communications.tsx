import { useState } from "react";
import { Plus, Mail, Phone, MessageCircle, Users } from "lucide-react";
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
  useListCommunications,
  getListCommunicationsQueryKey,
  useCreateCommunication,
  useListContacts,
  useListReferrals,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

const typeIcons: Record<string, React.ElementType> = {
  email: Mail,
  call: Phone,
  text: MessageCircle,
  "in-person": Users,
};

const typeColors: Record<string, string> = {
  email: "bg-blue-100 text-blue-700",
  call: "bg-green-100 text-green-700",
  text: "bg-purple-100 text-purple-700",
  "in-person": "bg-orange-100 text-orange-700",
};

const directionColors: Record<string, string> = {
  inbound: "text-amber-600",
  outbound: "text-blue-600",
};

const commSchema = z.object({
  type: z.enum(["email", "call", "text", "in-person"]),
  contactId: z.coerce.number().min(1, "Required"),
  referralId: z.coerce.number().optional(),
  subject: z.string().min(1, "Required"),
  body: z.string().min(1, "Required"),
  direction: z.enum(["inbound", "outbound"]),
  duration: z.coerce.number().optional(),
  status: z.enum(["sent", "received", "missed", "draft"]).default("sent"),
  outcome: z.string().default(""),
});

type CommFormData = z.infer<typeof commSchema>;

function LogCommunicationDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createComm = useCreateCommunication();
  const { data: contacts } = useListContacts();
  const { data: referrals } = useListReferrals();

  const form = useForm<CommFormData>({
    resolver: zodResolver(commSchema),
    defaultValues: { type: "email", contactId: 0, subject: "", body: "", direction: "outbound", status: "sent", outcome: "" },
  });

  const commType = form.watch("type");

  function onSubmit(data: CommFormData) {
    createComm.mutate({ data }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListCommunicationsQueryKey() });
        toast({ title: "Communication logged" });
        form.reset();
        onOpenChange(false);
      },
      onError: () => toast({ title: "Failed to log communication", variant: "destructive" }),
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Log Communication</DialogTitle></DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <FormField control={form.control} name="type" render={({ field }) => (
                <FormItem><FormLabel>Type</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger data-testid="select-comm-type"><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="email">Email</SelectItem>
                      <SelectItem value="call">Call</SelectItem>
                      <SelectItem value="text">Text</SelectItem>
                      <SelectItem value="in-person">In-Person</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="direction" render={({ field }) => (
                <FormItem><FormLabel>Direction</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="outbound">Outbound</SelectItem>
                      <SelectItem value="inbound">Inbound</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage /></FormItem>
              )} />
            </div>
            <FormField control={form.control} name="contactId" render={({ field }) => (
              <FormItem><FormLabel>Contact</FormLabel>
                <Select onValueChange={v => field.onChange(Number(v))} value={field.value ? String(field.value) : ""}>
                  <FormControl><SelectTrigger data-testid="select-comm-contact"><SelectValue placeholder="Select contact" /></SelectTrigger></FormControl>
                  <SelectContent>
                    {(contacts ?? []).map(c => (
                      <SelectItem key={c.id} value={String(c.id)}>{c.firstName} {c.lastName}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="referralId" render={({ field }) => (
              <FormItem><FormLabel>Referral (optional)</FormLabel>
                <Select onValueChange={v => field.onChange(v === "none" ? undefined : Number(v))} value={field.value ? String(field.value) : "none"}>
                  <FormControl><SelectTrigger><SelectValue placeholder="Link to referral" /></SelectTrigger></FormControl>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {(referrals ?? []).map(r => (
                      <SelectItem key={r.id} value={String(r.id)}>{r.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="subject" render={({ field }) => (
              <FormItem><FormLabel>{commType === "call" ? "Call summary" : "Subject"}</FormLabel>
                <FormControl><Input data-testid="input-comm-subject" {...field} /></FormControl>
                <FormMessage /></FormItem>
            )} />
            {commType === "call" && (
              <FormField control={form.control} name="duration" render={({ field }) => (
                <FormItem><FormLabel>Duration (seconds)</FormLabel>
                  <FormControl><Input type="number" {...field} value={field.value ?? ""} onChange={e => field.onChange(e.target.value === "" ? undefined : Number(e.target.value))} /></FormControl>
                  <FormMessage /></FormItem>
              )} />
            )}
            <FormField control={form.control} name="body" render={({ field }) => (
              <FormItem><FormLabel>{commType === "call" ? "Notes" : "Message"}</FormLabel>
                <FormControl><Textarea data-testid="input-comm-body" rows={3} {...field} /></FormControl>
                <FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="outcome" render={({ field }) => (
              <FormItem><FormLabel>Outcome <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                <FormControl><Input placeholder="e.g. Left voicemail, scheduled follow-up" {...field} /></FormControl>
                <FormMessage /></FormItem>
            )} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button data-testid="button-submit-comm" type="submit" disabled={createComm.isPending}>
                {createComm.isPending ? "Logging..." : "Log Communication"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

export default function Communications() {
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [logOpen, setLogOpen] = useState(false);

  const params = typeFilter && typeFilter !== "all"
    ? { type: typeFilter as "email" | "call" | "text" | "in-person" }
    : {};
  const { data: communications, isLoading } = useListCommunications(params);

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground">Communications</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{communications?.length ?? 0} logged</p>
        </div>
        <Button data-testid="button-log-communication" onClick={() => setLogOpen(true)}>
          <Plus className="w-4 h-4 mr-1.5" />
          Log Communication
        </Button>
      </div>

      <div className="flex gap-3">
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger data-testid="select-comm-type-filter" className="w-36">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            <SelectItem value="email">Email</SelectItem>
            <SelectItem value="call">Call</SelectItem>
            <SelectItem value="text">Text</SelectItem>
            <SelectItem value="in-person">In-Person</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="space-y-3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full rounded-lg" />)}</div>
      ) : !communications?.length ? (
        <Card>
          <CardContent className="py-12 text-center">
            <MessageCircle className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm font-medium text-foreground">No communications logged</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {communications.map(comm => {
            const Icon = typeIcons[comm.type] ?? Mail;
            return (
              <div
                key={comm.id}
                data-testid={`card-comm-${comm.id}`}
                className="flex items-start gap-4 px-5 py-4 bg-card border border-card-border rounded-lg"
              >
                <div className={`flex items-center justify-center w-9 h-9 rounded-lg shrink-0 ${typeColors[comm.type] ?? "bg-muted text-muted-foreground"}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-foreground">{comm.subject}</p>
                    <span className={`text-xs font-medium capitalize ${directionColors[comm.direction] ?? ""}`}>
                      {comm.direction}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {comm.contactName}
                    {comm.duration ? ` · ${Math.floor(comm.duration / 60)}m ${comm.duration % 60}s` : ""}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{comm.body}</p>
                </div>
                <p className="text-xs text-muted-foreground shrink-0">
                  {new Date(comm.createdAt).toLocaleDateString()}
                </p>
              </div>
            );
          })}
        </div>
      )}

      <LogCommunicationDialog open={logOpen} onOpenChange={setLogOpen} />
    </div>
  );
}
