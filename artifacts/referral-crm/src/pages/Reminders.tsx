import { useState } from "react";
import { Link } from "wouter";
import { Plus, Bell, CheckCircle2, Clock, Phone, CalendarDays, ClipboardList, AlertTriangle, Trash2, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  useListReminders,
  getListRemindersQueryKey,
  useCreateReminder,
  useCompleteReminder,
  useDeleteReminder,
  useListContacts,
  useListReferrals,
  useListFollowUpPlans,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

const typeIcons: Record<string, React.ElementType> = {
  follow_up: Bell,
  call: Phone,
  meeting: CalendarDays,
  task: ClipboardList,
};

const typeLabels: Record<string, string> = {
  follow_up: "Follow-up",
  call: "Call",
  meeting: "Meeting",
  task: "Task",
};

const typeColors: Record<string, string> = {
  follow_up: "bg-blue-100 text-blue-700",
  call: "bg-green-100 text-green-700",
  meeting: "bg-purple-100 text-purple-700",
  task: "bg-amber-100 text-amber-700",
};

const reminderSchema = z.object({
  title: z.string().min(1, "Required"),
  notes: z.string().optional(),
  dueDate: z.string().min(1, "Required"),
  type: z.enum(["follow_up", "call", "meeting", "task"]).default("follow_up"),
  contactId: z.coerce.number().optional(),
  referralId: z.coerce.number().optional(),
});

type ReminderFormData = z.infer<typeof reminderSchema>;

function CreateReminderDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createReminder = useCreateReminder();
  const { data: contacts } = useListContacts();
  const { data: referrals } = useListReferrals();

  const form = useForm<ReminderFormData>({
    resolver: zodResolver(reminderSchema),
    defaultValues: { title: "", notes: "", type: "follow_up", dueDate: "" },
  });

  function onSubmit(data: ReminderFormData) {
    createReminder.mutate({
      data: {
        ...data,
        contactId: data.contactId || undefined,
        referralId: data.referralId || undefined,
      }
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListRemindersQueryKey() });
        toast({ title: "Reminder created" });
        form.reset();
        onOpenChange(false);
      },
      onError: () => toast({ title: "Failed to create reminder", variant: "destructive" }),
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>New Reminder</DialogTitle></DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField control={form.control} name="title" render={({ field }) => (
              <FormItem><FormLabel>Title</FormLabel><FormControl><Input placeholder="e.g. Follow up with Sarah" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <div className="grid grid-cols-2 gap-3">
              <FormField control={form.control} name="type" render={({ field }) => (
                <FormItem><FormLabel>Type</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="follow_up">Follow-up</SelectItem>
                      <SelectItem value="call">Call</SelectItem>
                      <SelectItem value="meeting">Meeting</SelectItem>
                      <SelectItem value="task">Task</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="dueDate" render={({ field }) => (
                <FormItem><FormLabel>Due date</FormLabel>
                  <FormControl><Input type="datetime-local" {...field} /></FormControl>
                  <FormMessage /></FormItem>
              )} />
            </div>
            <FormField control={form.control} name="contactId" render={({ field }) => (
              <FormItem><FormLabel>Contact <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                <Select onValueChange={v => field.onChange(v === "none" ? undefined : Number(v))} value={field.value ? String(field.value) : "none"}>
                  <FormControl><SelectTrigger><SelectValue placeholder="No contact" /></SelectTrigger></FormControl>
                  <SelectContent>
                    <SelectItem value="none">No contact</SelectItem>
                    {(contacts ?? []).map(c => (
                      <SelectItem key={c.id} value={String(c.id)}>{c.firstName} {c.lastName}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="referralId" render={({ field }) => (
              <FormItem><FormLabel>Referral <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                <Select onValueChange={v => field.onChange(v === "none" ? undefined : Number(v))} value={field.value ? String(field.value) : "none"}>
                  <FormControl><SelectTrigger><SelectValue placeholder="No referral" /></SelectTrigger></FormControl>
                  <SelectContent>
                    <SelectItem value="none">No referral</SelectItem>
                    {(referrals ?? []).map(r => (
                      <SelectItem key={r.id} value={String(r.id)}>{r.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="notes" render={({ field }) => (
              <FormItem><FormLabel>Notes <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                <FormControl><Textarea rows={2} placeholder="Any extra context..." {...field} /></FormControl>
                <FormMessage /></FormItem>
            )} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={createReminder.isPending}>
                {createReminder.isPending ? "Creating..." : "Create Reminder"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function isOverdue(dueDate: string) {
  return new Date(dueDate) < new Date();
}

function formatDue(dueDate: string) {
  const d = new Date(dueDate);
  const now = new Date();
  const diffMs = d.getTime() - now.getTime();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return overdueDays === 1 ? "1 day overdue" : `${overdueDays} days overdue`;
  }
  if (diffDays === 0) return "Due today";
  if (diffDays === 1) return "Due tomorrow";
  if (diffDays <= 7) return `Due in ${diffDays} days`;
  return `Due ${d.toLocaleDateString()}`;
}

export default function Reminders() {
  const [statusFilter, setStatusFilter] = useState("pending");
  const [typeFilter, setTypeFilter] = useState("all");
  const [createOpen, setCreateOpen] = useState(false);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const params = {
    ...(statusFilter !== "all" ? { status: statusFilter as "pending" | "completed" | "dismissed" } : {}),
    ...(typeFilter !== "all" ? { type: typeFilter as "follow_up" | "call" | "meeting" | "task" } : {}),
  };

  const { data: reminders, isLoading } = useListReminders(params);
  const { data: followUpPlans } = useListFollowUpPlans();
  const completeReminder = useCompleteReminder();
  const deleteReminder = useDeleteReminder();

  const pendingFollowUpSteps = (followUpPlans ?? [])
    .filter(p => p.status === "active")
    .flatMap(p =>
      (p.steps ?? []).map(step => ({
        ...step,
        planId: p.id,
        referralId: p.referralId,
        referralTitle: p.referralTitle,
        contactName: p.contactName,
      }))
    )
    .filter(s => s.dueDate != null)
    .sort((a, b) => new Date(a.dueDate!).getTime() - new Date(b.dueDate!).getTime());

  function handleComplete(id: number) {
    completeReminder.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListRemindersQueryKey() });
        toast({ title: "Marked as complete" });
      },
    });
  }

  function handleDelete(id: number) {
    deleteReminder.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListRemindersQueryKey() });
        toast({ title: "Reminder deleted" });
      },
    });
  }

  const pending = reminders?.filter(r => r.status === "pending") ?? [];
  const overdueCount = pending.filter(r => isOverdue(r.dueDate)).length;

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground">Reminders</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {reminders?.length ?? 0} reminders
            {overdueCount > 0 && statusFilter === "pending" && (
              <span className="ml-2 text-red-600 font-medium">· {overdueCount} overdue</span>
            )}
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="w-4 h-4 mr-1.5" />
          New Reminder
        </Button>
      </div>

      <div className="flex gap-3">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="all">All</SelectItem>
          </SelectContent>
        </Select>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-36">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            <SelectItem value="follow_up">Follow-up</SelectItem>
            <SelectItem value="call">Call</SelectItem>
            <SelectItem value="meeting">Meeting</SelectItem>
            <SelectItem value="task">Task</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-20 w-full rounded-lg" />)}</div>
      ) : !reminders?.length ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Bell className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm font-medium text-foreground">No reminders</p>
            <p className="text-xs text-muted-foreground mt-1">Create one to track follow-ups and tasks</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {reminders.map(reminder => {
            const overdue = reminder.status === "pending" && isOverdue(reminder.dueDate);
            const Icon = typeIcons[reminder.type] ?? Bell;
            return (
              <div
                key={reminder.id}
                className={`flex items-start gap-4 px-5 py-4 bg-card border rounded-lg transition-colors ${
                  overdue ? "border-red-200 bg-red-50/30" : "border-card-border"
                } ${reminder.status === "completed" ? "opacity-60" : ""}`}
              >
                <div className={`flex items-center justify-center w-9 h-9 rounded-lg shrink-0 ${typeColors[reminder.type] ?? "bg-muted text-muted-foreground"}`}>
                  <Icon className="w-4 h-4" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className={`text-sm font-semibold ${reminder.status === "completed" ? "line-through text-muted-foreground" : "text-foreground"}`}>
                      {reminder.title}
                    </p>
                    <Badge variant="outline" className="text-xs capitalize">
                      {typeLabels[reminder.type] ?? reminder.type}
                    </Badge>
                    {overdue && (
                      <span className="flex items-center gap-1 text-xs text-red-600 font-medium">
                        <AlertTriangle className="w-3 h-3" />
                        Overdue
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <span className={`flex items-center gap-1 text-xs font-medium ${overdue ? "text-red-600" : "text-muted-foreground"}`}>
                      <Clock className="w-3 h-3" />
                      {formatDue(reminder.dueDate)}
                    </span>
                    {reminder.contactName && (
                      <span className="text-xs text-muted-foreground">· {reminder.contactName}</span>
                    )}
                    {reminder.referralTitle && (
                      <>
                        <span className="text-xs text-muted-foreground">·</span>
                        <Link href={`/referrals/${reminder.referralId}`}>
                          <span className="text-xs text-primary hover:underline cursor-pointer">{reminder.referralTitle}</span>
                        </Link>
                      </>
                    )}
                  </div>

                  {reminder.notes && (
                    <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{reminder.notes}</p>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {reminder.status === "pending" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 text-green-600 hover:text-green-700 hover:bg-green-50"
                      onClick={() => handleComplete(reminder.id)}
                      title="Mark complete"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 w-8 p-0 text-muted-foreground hover:text-red-600 hover:bg-red-50"
                    onClick={() => handleDelete(reminder.id)}
                    title="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pendingFollowUpSteps.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <ListChecks className="w-4 h-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold text-foreground">Follow-up Plan Steps</h2>
            <Badge variant="secondary" className="text-xs">{pendingFollowUpSteps.length} pending</Badge>
          </div>
          <div className="space-y-2">
            {pendingFollowUpSteps.map(step => {
              const overdue = isOverdue(step.dueDate!);
              return (
                <div
                  key={step.id}
                  className={`flex items-start gap-4 px-5 py-4 bg-card border rounded-lg ${
                    overdue ? "border-red-200 bg-red-50/30" : "border-card-border"
                  }`}
                >
                  <div className={`flex items-center justify-center w-9 h-9 rounded-lg shrink-0 ${overdue ? "bg-red-100 text-red-600" : "bg-amber-100 text-amber-700"}`}>
                    <CalendarDays className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className={`text-sm font-semibold ${step.completedAt ? "line-through text-muted-foreground" : "text-foreground"}`}>
                        {step.title}
                      </p>
                      {step.completedAt ? (
                        <span className="flex items-center gap-1 text-xs text-green-600 font-medium">
                          <CheckCircle2 className="w-3 h-3" />
                          Completed
                        </span>
                      ) : overdue ? (
                        <span className="flex items-center gap-1 text-xs text-red-600 font-medium">
                          <AlertTriangle className="w-3 h-3" />
                          Overdue
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className={`flex items-center gap-1 text-xs font-medium ${overdue ? "text-red-600" : "text-muted-foreground"}`}>
                        <Clock className="w-3 h-3" />
                        {formatDue(step.dueDate!)}
                      </span>
                      {step.contactName && (
                        <span className="text-xs text-muted-foreground">· {step.contactName}</span>
                      )}
                      {step.referralTitle && (
                        <>
                          <span className="text-xs text-muted-foreground">·</span>
                          <Link href={`/referrals/${step.referralId}`}>
                            <span className="text-xs text-primary hover:underline cursor-pointer">{step.referralTitle}</span>
                          </Link>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <CreateReminderDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
