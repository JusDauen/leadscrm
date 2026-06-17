import { useParams, useLocation } from "wouter";
import { useState } from "react";
import { ArrowLeft, Edit, Trash2, DollarSign, MessageSquare, Plus, UserCheck, Send, Clock, CheckCircle, AlertTriangle, XCircle, ChevronDown, ChevronUp, Copy, ExternalLink, Bell, MessageCircle, Building2, Phone, Mail, MapPin, Home, Search, FileSignature, Download, History, ThumbsUp, ThumbsDown, Filter, Activity, ClipboardCheck, CheckCircle2, TrendingUp } from "lucide-react";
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
  useCreateFee, useUpdateFee,
  useListCommunications,
  useListContacts,
  useListUpdateRequests, getListUpdateRequestsQueryKey,
  useCreateUpdateRequest,
  useListReferralUpdates, getListReferralUpdatesQueryKey,
  useCreateReminder, getListRemindersQueryKey,
  useSendUpdateRequestSms,
  useSendUpdateRequestEmail,
  useSendAcceptanceRequest,
  useListAcceptanceRequests, getListAcceptanceRequestsQueryKey,
  useListAssignmentHistory, getListAssignmentHistoryQueryKey,
  useAcceptAssignment,
  useDeclineAssignment,
  useListOffices,
  getGetNotificationUnreadCountQueryKey,
  useListActivityLogs, getListActivityLogsQueryKey,
  useCreateActivityLog,
  useAdvanceStage,
  useCloseReferral,
  useSendAccountingSheetEmail,
  useSendMessageToClient,
  getListCommunicationsQueryKey,
} from "@workspace/api-client-react";
import { FollowUpPlanPanel } from "@/components/FollowUpPlanPanel";
import { ReferralFormsPanel } from "@/components/ReferralFormsPanel";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useSession } from "@/context/SessionContext";

const statusColors: Record<string, string> = {
  pending: "bg-amber-100 text-amber-700",
  active: "bg-blue-100 text-blue-700",
  closed: "bg-green-100 text-green-700",
  lost: "bg-red-100 text-red-700",
};


const updateStatusConfig: Record<string, { label: string; color: string; Icon: React.ElementType }> = {
  on_track: { label: "On Track", color: "text-green-600", Icon: CheckCircle },
  needs_attention: { label: "Needs Attention", color: "text-amber-600", Icon: AlertTriangle },
  blocked: { label: "Blocked", color: "text-red-600", Icon: XCircle },
  completed: { label: "Completed", color: "text-blue-600", Icon: CheckCircle },
  lost: { label: "Lost", color: "text-gray-500", Icon: XCircle },
};

const reqStatusColors: Record<string, string> = {
  pending: "bg-amber-100 text-amber-700",
  submitted: "bg-green-100 text-green-700",
  expired: "bg-gray-100 text-gray-500",
};


const LEAD_SOURCES = [
  "brand website",
  "corporate relocation/RMC",
  "affinity partner",
  "broker-to-broker referral",
  "internet/e-commerce",
] as const;

const STAGES = [
  "initial contact",
  "needs assessment",
  "showing/meeting scheduled",
  "under contract",
  "closed won",
  "closed dead",
] as const;

const stageColors: Record<string, string> = {
  "initial contact": "bg-gray-100 text-gray-700",
  "needs assessment": "bg-blue-100 text-blue-700",
  "showing/meeting scheduled": "bg-amber-100 text-amber-700",
  "under contract": "bg-orange-100 text-orange-700",
  "closed won": "bg-green-100 text-green-700",
  "closed dead": "bg-red-100 text-red-700",
};

const editSchema = z.object({
  title: z.string().min(1, "Required"),
  status: z.enum(["pending", "active", "closed", "lost"]),
  agentId: z.coerce.number().optional().nullable(),
  dealValue: z.coerce.number().optional(),
  tenureMonths: z.coerce.number().int().min(1).max(120).optional(),
  notes: z.string().optional().nullable(),
});

const referralMetaSchema = z.object({
  leadSource: z.string().optional().nullable(),
  leadType: z.enum(["buyer", "seller", "renter", "relocation"]).optional().nullable(),
  feePercent: z.coerce.number().min(0).max(100).optional().nullable(),
  originMarket: z.string().optional().nullable(),
  destinationMarket: z.string().optional().nullable(),
  timeline: z.string().optional().nullable(),
  receivedAt: z.string().optional().nullable(),
  assignedAt: z.string().optional().nullable(),
  firstContactAt: z.string().optional().nullable(),
  acceptedAt: z.string().optional().nullable(),
  projectedCloseDate: z.string().optional().nullable(),
  deadDate: z.string().optional().nullable(),
});
type ReferralMetaData = z.infer<typeof referralMetaSchema>;

const requestUpdateSchema = z.object({
  message: z.string().optional(),
});

const clientInfoSchema = z.object({
  clientFirstName: z.string().optional().nullable(),
  clientLastName: z.string().optional().nullable(),
  partnerName: z.string().optional().nullable(),
  clientPhone: z.string().optional().nullable(),
  clientEmail: z.string().email("Invalid email").optional().nullable().or(z.literal("")),
  clientType: z.enum(["buyer", "seller"]).optional().nullable(),
  propertyAddress: z.string().optional().nullable(),
  desiredArea: z.string().optional().nullable(),
  priceRangeMin: z.coerce.number().optional().nullable(),
  priceRangeMax: z.coerce.number().optional().nullable(),
});
type ClientInfoData = z.infer<typeof clientInfoSchema>;

const transactionSchema = z.object({
  transactionAddress: z.string().optional().nullable(),
  fileNumber: z.string().optional().nullable(),
  referralType: z.string().optional().nullable(),
  w9OnFile: z.boolean().optional().nullable(),
  contractDate: z.string().optional().nullable(),
  estClosingDate: z.string().optional().nullable(),
  listPrice: z.coerce.number().optional().nullable(),
  preferredMortgageCo: z.string().optional().nullable(),
  actualMortgageCo: z.string().optional().nullable(),
  preferredTitleCo: z.string().optional().nullable(),
  actualTitleCo: z.string().optional().nullable(),
  preferredEscrowCo: z.string().optional().nullable(),
  actualEscrowCo: z.string().optional().nullable(),
  specialInstructions: z.string().optional().nullable(),
});
type TransactionData = z.infer<typeof transactionSchema>;

const closingDetailsSchema = z.object({
  salePrice: z.coerce.number().min(0, "Required"),
  grossCommissionPercent: z.coerce.number().min(0).max(100),
  transactionCommissionPercent: z.coerce.number().min(0).max(100),
  referralFeePercent: z.coerce.number().min(0).max(100),
  payableTo: z.string().min(1, "Required"),
  payToAddress: z.string().optional().nullable(),
  referralFeePercent2: z.coerce.number().min(0).max(100).optional().nullable(),
  payableTo2: z.string().optional().nullable(),
  payToAddress2: z.string().optional().nullable(),
  upchargePercent: z.coerce.number().min(0).max(100).optional().nullable(),
  advanceStage: z.boolean().default(false),
});
type ClosingDetailsData = z.infer<typeof closingDetailsSchema>;

const STAGE_ORDER = [
  "initial contact",
  "needs assessment",
  "showing/meeting scheduled",
  "under contract",
  "closed won",
  "closed dead",
] as const;
type Stage = typeof STAGE_ORDER[number];

const DEAD_REASON_CODES = ["unresponsive", "timeline too long", "price mismatch", "chose another agent", "other"] as const;
type DeadReasonCode = typeof DEAD_REASON_CODES[number];
const DEAD_REASON_LABELS: Record<DeadReasonCode, string> = {
  "unresponsive": "Unresponsive",
  "timeline too long": "Timeline too long",
  "price mismatch": "Price mismatch",
  "chose another agent": "Chose another agent",
  "other": "Other",
};

const logActivitySchema = z.object({
  contactType: z.enum(["call", "email", "text", "in-person"]),
  loggedAt: z.string().min(1, "Required"),
  note: z.string().min(1, "Note is required — summarize what happened"),
  outcome: z.string().min(1, "Outcome is required — what is the next step?"),
  nextStage: z.string().optional().nullable(),
  deadReason: z.enum(DEAD_REASON_CODES).optional().nullable(),
  deadReasonNote: z.string().optional().nullable(),
}).superRefine((data, ctx) => {
  if (data.nextStage === "closed dead") {
    if (!data.deadReason) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Select a reason", path: ["deadReason"] });
    }
    if (data.deadReason === "other" && !data.deadReasonNote?.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Describe the reason when selecting 'Other'", path: ["deadReasonNote"] });
    }
  }
});
type LogActivityData = z.infer<typeof logActivitySchema>;

type EditFormData = z.infer<typeof editSchema>;
type RequestUpdateData = z.infer<typeof requestUpdateSchema>;

interface AgentPickerPanelProps {
  contacts: { id: number; firstName: string; lastName: string; type: string; officeId?: number | null }[] | undefined;
  offices: { id: number; name: string; brand: string }[] | undefined;
  officeFilter: string;
  brandFilter: string;
  agentSearch: string;
  onOfficeFilter: (v: string) => void;
  onBrandFilter: (v: string) => void;
  onSearch: (v: string) => void;
  onSelect: (c: { id: number; firstName: string; lastName: string }) => void;
  isPending: boolean;
}

function AgentPickerPanel({
  contacts, offices, officeFilter, brandFilter, agentSearch,
  onOfficeFilter, onBrandFilter, onSearch, onSelect, isPending,
}: AgentPickerPanelProps) {
  const filtered = (contacts ?? [])
    .filter(c => c.type === "agent")
    .filter(c => officeFilter === "all" || String(c.officeId) === officeFilter)
    .filter(c => {
      if (brandFilter === "all") return true;
      if (officeFilter !== "all") return true;
      const agentOffice = offices?.find(o => o.id === c.officeId);
      return agentOffice?.brand === brandFilter;
    })
    .filter(c => {
      if (!agentSearch.trim()) return true;
      const full = `${c.firstName} ${c.lastName}`.toLowerCase();
      return full.includes(agentSearch.toLowerCase());
    });

  return (
    <div className="mt-3 space-y-3 border-t border-border pt-3">
      <input
        type="text"
        className="w-full h-8 rounded-md border border-input bg-background px-3 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
        placeholder="Search agent by name…"
        value={agentSearch}
        onChange={e => onSearch(e.target.value)}
      />
      <div className="flex gap-3 flex-wrap">
        <div className="flex-1 min-w-[130px]">
          <Select value={brandFilter} onValueChange={onBrandFilter}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="All brands" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All brands</SelectItem>
              <SelectItem value="CB">CB</SelectItem>
              <SelectItem value="C21">C21</SelectItem>
              <SelectItem value="SIR">SIR</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex-1 min-w-[150px]">
          <Select value={officeFilter} onValueChange={onOfficeFilter}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="All offices" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All offices</SelectItem>
              {(offices ?? [])
                .filter(o => brandFilter === "all" || o.brand === brandFilter)
                .map(o => (
                  <SelectItem key={o.id} value={String(o.id)}>{o.name}</SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="max-h-52 overflow-y-auto space-y-0.5">
        {filtered.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-4">No agents match</p>
        ) : filtered.map(c => {
          const office = offices?.find(o => o.id === c.officeId);
          return (
            <button
              key={c.id}
              className="w-full text-left px-3 py-2 rounded-md text-sm hover:bg-accent transition-colors flex items-center gap-2 disabled:opacity-60"
              onClick={() => onSelect(c)}
              disabled={isPending}
            >
              <UserCheck className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <span className="font-medium">{c.firstName} {c.lastName}</span>
              {office && (
                <span className="text-xs text-muted-foreground ml-auto">{office.name} · {office.brand}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function getUpdateFormUrl(token: string) {
  const base = window.location.origin + import.meta.env.BASE_URL.replace(/\/$/, "");
  return `${base}/update/${token}`;
}

const CLIENT_MESSAGE_TEMPLATES = [
  { id: "custom", label: "Custom / Freeform", subject: "", body: "" },
  { id: "welcome", label: "Welcome Introduction", subject: "Welcome to Tomlinson Leads!", body: "Hi {clientName},\n\nWelcome! We're excited to help you with your real estate needs. Your referral has been received and we've assigned a local agent to assist you.\n\nPlease don't hesitate to reach out with any questions.\n\nWarm regards,\nTomlinson Leads" },
  { id: "checkin", label: "Check-in", subject: "Checking In on Your Search", body: "Hi {clientName},\n\nJust reaching out to see how things are going with your search. Is there anything we can help with or any questions we can answer?\n\nBest,\nTomlinson Leads" },
  { id: "contract", label: "Under Contract Congrats", subject: "Congratulations — You're Under Contract!", body: "Hi {clientName},\n\nCongratulations on going under contract! This is a huge milestone and we're so thrilled for you.\n\nIf you need anything between now and closing, please don't hesitate to reach out.\n\nWarm regards,\nTomlinson Leads" },
  { id: "closing", label: "Closing Reminder", subject: "Your Closing is Coming Up!", body: "Hi {clientName},\n\nJust a friendly reminder that your closing date is approaching. Please make sure you have all necessary documents ready and feel free to contact us with any last-minute questions.\n\nCongratulations in advance!\n\nTomlinson Leads" },
];

function getAcceptanceFormUrl(token: string) {
  const base = window.location.origin + import.meta.env.BASE_URL.replace(/\/$/, "");
  return `${base}/accept/${token}`;
}

export default function ReferralDetail() {
  const params = useParams<{ id: string }>();
  const id = parseInt(params.id ?? "0", 10);
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [requestUpdateOpen, setRequestUpdateOpen] = useState(false);
  const [showUpdates, setShowUpdates] = useState(true);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [addReminderOpen, setAddReminderOpen] = useState(false);
  const [reminderTitle, setReminderTitle] = useState("");
  const [reminderDueDate, setReminderDueDate] = useState("");
  const [reminderType, setReminderType] = useState("follow_up");
  const [financialsOpen, setFinancialsOpen] = useState(false);
  const [financialsTab, setFinancialsTab] = useState<"transaction" | "commission">("commission");
  const [clientInfoEditOpen, setClientInfoEditOpen] = useState(false);
  const [referralMetaOpen, setReferralMetaOpen] = useState(false);
  const [sendAcceptanceOpen, setSendAcceptanceOpen] = useState(false);
  const [acceptanceTenure, setAcceptanceTenure] = useState<number>(24);
  const [acceptanceDelivery, setAcceptanceDelivery] = useState<"sms" | "email" | "link">("sms");
  const [copiedAcceptToken, setCopiedAcceptToken] = useState<string | null>(null);
  const [updateDelivery, setUpdateDelivery] = useState<"link" | "sms" | "email">("link");
  const [declineOpen, setDeclineOpen] = useState(false);
  const { session } = useSession();
  const isAdmin = !session || session.role === "admin";

  const [declineReason, setDeclineReason] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [officeFilter, setOfficeFilter] = useState<string>("all");
  const [brandFilter, setBrandFilter] = useState<string>("all");
  const [showAssignPanel, setShowAssignPanel] = useState(false);
  const [agentSearch, setAgentSearch] = useState("");
  const [logActivityOpen, setLogActivityOpen] = useState(false);
  const [overwriteConfirmOpen, setOverwriteConfirmOpen] = useState(false);
  const [pendingClosingData, setPendingClosingData] = useState<ClosingDetailsData | null>(null);
  const [existingFeeAmount, setExistingFeeAmount] = useState<number | null>(null);
  const [accountingSheetOpen, setAccountingSheetOpen] = useState(false);
  const [sheetRecipients, setSheetRecipients] = useState("");
  const [sendMsgOpen, setSendMsgOpen] = useState(false);
  const [msgChannel, setMsgChannel] = useState<"email" | "sms">("email");
  const [msgTemplateId, setMsgTemplateId] = useState("custom");
  const [msgSubject, setMsgSubject] = useState("");
  const [msgBody, setMsgBody] = useState("");

  const { data: referral, isLoading } = useGetReferral(id, {
    query: { enabled: !!id, queryKey: getGetReferralQueryKey(id) },
  });
  const { data: fees } = useListFees({ referralId: id });
  const { data: communications } = useListCommunications({ referralId: id });
  const { data: contacts } = useListContacts();
  const { data: offices } = useListOffices();
  const { data: updateRequests } = useListUpdateRequests(id, {
    query: { queryKey: getListUpdateRequestsQueryKey(id) },
  });
  const { data: agentUpdates } = useListReferralUpdates(id, {
    query: { queryKey: getListReferralUpdatesQueryKey(id) },
  });
  const { data: assignmentHistory } = useListAssignmentHistory(id, {
    query: { queryKey: getListAssignmentHistoryQueryKey(id) },
  });
  const { data: activityLogs } = useListActivityLogs(id, {
    query: { queryKey: getListActivityLogsQueryKey(id) },
  });

  const updateReferral = useUpdateReferral();
  const deleteReferral = useDeleteReferral();
  const acceptAssignment = useAcceptAssignment();
  const declineAssignment = useDeclineAssignment();
  const createFee = useCreateFee();
  const updateFee = useUpdateFee();
  const createUpdateRequest = useCreateUpdateRequest();
  const createReminder = useCreateReminder();
  const sendUpdateSms = useSendUpdateRequestSms();
  const sendUpdateEmail = useSendUpdateRequestEmail();
  const sendAcceptance = useSendAcceptanceRequest();
  const createActivityLog = useCreateActivityLog();
  const advanceStage = useAdvanceStage();
  const closeReferral = useCloseReferral();
  const sendAccountingSheet = useSendAccountingSheetEmail();
  const sendMessageToClient = useSendMessageToClient();
  const { data: acceptanceRequests } = useListAcceptanceRequests(id, {
    query: { queryKey: getListAcceptanceRequestsQueryKey(id) },
  });

  const agents = contacts?.filter(c => c.type === "agent" && c.isActive) ?? [];
  const assignedAgent = referral?.agentId ? (contacts?.find(c => c.id === referral.agentId) ?? null) : null;
  const agentHasPhone = !!(assignedAgent?.phone);
  const agentHasEmail = !!(assignedAgent?.email);

  const editForm = useForm<EditFormData>({
    resolver: zodResolver(editSchema),
    values: referral ? {
      title: referral.title,
      status: referral.status as "pending" | "active" | "closed" | "lost",
      agentId: referral.agentId ?? null,
      dealValue: referral.dealValue ?? undefined,
      tenureMonths: referral.tenureMonths ?? 24,
      notes: referral.notes ?? "",
    } : { title: "", status: "pending", agentId: null, dealValue: undefined, tenureMonths: 24, notes: "" },
  });

  const requestUpdateForm = useForm<RequestUpdateData>({
    resolver: zodResolver(requestUpdateSchema),
    defaultValues: { message: "" },
  });

  const transactionForm = useForm<TransactionData>({
    resolver: zodResolver(transactionSchema),
    defaultValues: {},
  });

  const referralMetaForm = useForm<ReferralMetaData>({
    resolver: zodResolver(referralMetaSchema),
    defaultValues: {},
  });

  const logActivityForm = useForm<LogActivityData>({
    resolver: zodResolver(logActivitySchema),
    defaultValues: {
      contactType: "call",
      loggedAt: new Date().toISOString().slice(0, 16),
      note: "",
      outcome: "",
      nextStage: null,
      deadReason: null,
      deadReasonNote: "",
    },
  });

  const closingDetailsForm = useForm<ClosingDetailsData>({
    resolver: zodResolver(closingDetailsSchema),
    defaultValues: {
      salePrice: 0,
      grossCommissionPercent: 0,
      transactionCommissionPercent: 0,
      referralFeePercent: 0,
      payableTo: "",
      payToAddress: "",
      referralFeePercent2: null,
      payableTo2: "",
      payToAddress2: "",
      upchargePercent: null,
      advanceStage: false,
    },
  });
  const [wSalePrice, wGrossPct, wTransPct, wRefPct, wRefPct2, wUpchargePct] = closingDetailsForm.watch([
    "salePrice", "grossCommissionPercent", "transactionCommissionPercent", "referralFeePercent",
    "referralFeePercent2", "upchargePercent",
  ]);
  const closingGrossAmt = wSalePrice && wGrossPct ? (wSalePrice * wGrossPct) / 100 : null;
  const closingTransAmt = wSalePrice && wTransPct ? (wSalePrice * wTransPct) / 100 : null;
  const closingRefAmt = closingTransAmt != null && wRefPct ? (closingTransAmt * wRefPct) / 100 : null;
  const closingRefAmt2 = closingTransAmt != null && wRefPct2 ? (closingTransAmt * wRefPct2) / 100 : null;
  const closingUpchargeAmt = closingTransAmt != null && wUpchargePct ? (closingTransAmt * wUpchargePct) / 100 : null;
  const closingAgci = closingTransAmt != null && closingRefAmt != null
    ? closingTransAmt - closingRefAmt - (closingRefAmt2 ?? 0) - (closingUpchargeAmt ?? 0)
    : null;

  const clientInfoForm = useForm<ClientInfoData>({
    resolver: zodResolver(clientInfoSchema),
    values: referral ? {
      clientFirstName: referral.clientFirstName ?? "",
      clientLastName: referral.clientLastName ?? "",
      partnerName: referral.partnerName ?? "",
      clientPhone: referral.clientPhone ?? "",
      clientEmail: referral.clientEmail ?? "",
      clientType: (referral.clientType as "buyer" | "seller" | null | undefined) ?? null,
      propertyAddress: referral.propertyAddress ?? "",
      desiredArea: referral.desiredArea ?? "",
      priceRangeMin: referral.priceRangeMin ?? null,
      priceRangeMax: referral.priceRangeMax ?? null,
    } : {},
  });

  function onSendAcceptance() {
    const baseUrl = window.location.origin + import.meta.env.BASE_URL.replace(/\/$/, "");
    sendAcceptance.mutate({ id, data: { baseUrl, tenureMonths: acceptanceTenure, delivery: acceptanceDelivery } }, {
      onSuccess: (result) => {
        queryClient.invalidateQueries({ queryKey: getListAcceptanceRequestsQueryKey(id) });
        if (acceptanceDelivery === "link" && (result as any).acceptanceUrl) {
          navigator.clipboard.writeText((result as any).acceptanceUrl).catch(() => {});
          toast({ title: "Acceptance link copied to clipboard" });
        } else if (acceptanceDelivery === "sms") {
          toast({ title: `Acceptance request texted to ${referral?.agentName}` });
        } else if (acceptanceDelivery === "email") {
          toast({ title: `Acceptance request emailed to ${assignedAgent?.email}` });
        }
        setSendAcceptanceOpen(false);
      },
      onError: (err: Error) => {
        const msg = err.message?.includes("phone") ? "Agent has no phone number on file"
          : err.message?.includes("email") ? "Agent has no email address on file"
          : err.message?.includes("No agent") ? "Assign an agent first"
          : acceptanceDelivery === "sms" ? "Failed to send text"
          : acceptanceDelivery === "email" ? "Failed to send email"
          : "Failed to generate link";
        toast({ title: msg, variant: "destructive" });
      },
    });
  }

  function copyAcceptLink(token: string) {
    navigator.clipboard.writeText(getAcceptanceFormUrl(token));
    setCopiedAcceptToken(token);
    setTimeout(() => setCopiedAcceptToken(null), 2000);
  }

  function openLogActivity() {
    logActivityForm.reset({
      contactType: "call",
      loggedAt: new Date().toISOString().slice(0, 16),
      note: "",
      outcome: "",
      nextStage: null,
      deadReason: null,
      deadReasonNote: "",
    });
    setLogActivityOpen(true);
  }

  function onLogActivity(data: LogActivityData) {
    createActivityLog.mutate(
      {
        id,
        data: {
          contactType: data.contactType,
          loggedAt: new Date(data.loggedAt).toISOString(),
          note: data.note,
          outcome: data.outcome,
          stageAtTime: referral?.stage ?? undefined,
        },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListActivityLogsQueryKey(id) });
          toast({ title: "Activity logged" });
          setLogActivityOpen(false);
        },
        onError: () => toast({ title: "Failed to log activity", variant: "destructive" }),
      }
    );
  }

  function onLogActivityAndAdvance(data: LogActivityData) {
    if (!data.nextStage || data.nextStage === referral?.stage) {
      onLogActivity(data);
      return;
    }
    advanceStage.mutate(
      {
        id,
        data: {
          nextStage: data.nextStage as Stage,
          contactType: data.contactType,
          loggedAt: new Date(data.loggedAt).toISOString(),
          note: data.note,
          outcome: data.outcome,
          ...(data.nextStage === "closed dead" && data.deadReason
            ? {
                deadReason: data.deadReason as "unresponsive" | "timeline too long" | "price mismatch" | "chose another agent" | "other",
                ...(data.deadReason === "other" ? { deadReasonNote: data.deadReasonNote ?? undefined } : {}),
              }
            : {}),
        },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetReferralQueryKey(id) });
          queryClient.invalidateQueries({ queryKey: getListReferralsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getListActivityLogsQueryKey(id) });
          toast({ title: `Activity logged · Stage advanced to "${data.nextStage}"` });
          setLogActivityOpen(false);
        },
        onError: (err: Error) => {
          toast({ title: err.message || "Failed to advance stage", variant: "destructive" });
        },
      }
    );
  }

  function onEdit(data: EditFormData) {
    updateReferral.mutate({ id, data: { ...data, agentId: data.agentId || undefined } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetReferralQueryKey(id) });
        queryClient.invalidateQueries({ queryKey: getListReferralsQueryKey() });
        toast({ title: "Referral updated" });
        setEditOpen(false);
      },
      onError: () => toast({ title: "Failed to update", variant: "destructive" }),
    });
  }

  function onClientInfoEdit(data: ClientInfoData) {
    const payload = {
      clientFirstName: data.clientFirstName || null,
      clientLastName: data.clientLastName || null,
      partnerName: data.partnerName || null,
      clientPhone: data.clientPhone || null,
      clientEmail: data.clientEmail || null,
      clientType: data.clientType || null,
      propertyAddress: data.propertyAddress || null,
      desiredArea: data.desiredArea || null,
      priceRangeMin: data.priceRangeMin ?? null,
      priceRangeMax: data.priceRangeMax ?? null,
    };
    const newTitle = data.clientFirstName && data.clientLastName
      ? `${data.clientFirstName} ${data.clientLastName}${data.clientType ? ` (${data.clientType === "buyer" ? "Buyer" : "Seller"})` : ""}`
      : undefined;
    updateReferral.mutate({ id, data: { ...payload, ...(newTitle ? { title: newTitle } : {}) } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetReferralQueryKey(id) });
        queryClient.invalidateQueries({ queryKey: getListReferralsQueryKey() });
        toast({ title: "Client info updated" });
        setClientInfoEditOpen(false);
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

  function onRequestUpdate(data: RequestUpdateData) {
    const baseUrl = window.location.origin + import.meta.env.BASE_URL.replace(/\/$/, "");
    if (updateDelivery === "sms") {
      sendUpdateSms.mutate({ data: { referralId: id, baseUrl } }, {
        onSuccess: (result) => {
          queryClient.invalidateQueries({ queryKey: getListUpdateRequestsQueryKey(id) });
          toast({ title: `Update link texted to ${result.agentPhone}` });
          requestUpdateForm.reset();
          setRequestUpdateOpen(false);
        },
        onError: (err: Error) => {
          const msg = err.message?.includes("phone") ? "Agent has no phone number on file" : "Failed to send text";
          toast({ title: msg, variant: "destructive" });
        },
      });
      return;
    }
    if (updateDelivery === "email") {
      sendUpdateEmail.mutate({ data: { referralId: id, baseUrl } }, {
        onSuccess: (result) => {
          queryClient.invalidateQueries({ queryKey: getListUpdateRequestsQueryKey(id) });
          toast({ title: `Update link emailed to ${result.agentEmail}` });
          requestUpdateForm.reset();
          setRequestUpdateOpen(false);
        },
        onError: (err: Error) => {
          const msg = err.message?.includes("email") ? "Agent has no email address on file" : "Failed to send email";
          toast({ title: msg, variant: "destructive" });
        },
      });
      return;
    }
    // Default: copy link
    createUpdateRequest.mutate({ id, data: { message: data.message || undefined } }, {
      onSuccess: (result) => {
        queryClient.invalidateQueries({ queryKey: getListUpdateRequestsQueryKey(id) });
        const url = getUpdateFormUrl(result.token);
        navigator.clipboard.writeText(url).catch(() => {});
        toast({ title: "Update link copied to clipboard" });
        requestUpdateForm.reset();
        setRequestUpdateOpen(false);
      },
      onError: (err: Error) => {
        const msg = err.message?.includes("No agent") ? "Assign an agent to this referral first" : "Failed to create request";
        toast({ title: msg, variant: "destructive" });
      },
    });
  }

  function toggleFee1Paid(fee: { id: number; status: string }) {
    const isPaid = fee.status === "paid";
    updateFee.mutate(
      { id: fee.id, data: { status: isPaid ? "pending" : "paid", paidAt: isPaid ? null : new Date().toISOString() } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListFeesQueryKey({ referralId: id }) });
          toast({ title: isPaid ? "Fee 1 marked unpaid" : "Fee 1 marked paid" });
        },
      },
    );
  }

  function toggleFee2Paid(fee: { id: number; paidAt2?: string | null }) {
    const isPaid = fee.paidAt2 != null;
    updateFee.mutate(
      { id: fee.id, data: { paidAt2: isPaid ? null : new Date().toISOString() } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListFeesQueryKey({ referralId: id }) });
          toast({ title: isPaid ? "Fee 2 marked unpaid" : "Fee 2 marked paid" });
        },
      },
    );
  }

  function copyLink(token: string) {
    navigator.clipboard.writeText(getUpdateFormUrl(token));
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 2000);
  }

  function toDateInput(s: string | null | undefined) {
    if (!s) return "";
    try { return new Date(s).toISOString().split("T")[0]; } catch { return ""; }
  }

  function openReferralMetaEdit() {
    if (!referral) return;
    referralMetaForm.reset({
      leadSource: referral.leadSource ?? null,
      leadType: (referral.leadType as ReferralMetaData["leadType"]) ?? null,
      feePercent: referral.feePercent ?? null,
      originMarket: referral.originMarket ?? "",
      destinationMarket: referral.destinationMarket ?? "",
      timeline: referral.timeline ?? "",
      receivedAt: toDateInput(referral.receivedAt as string | undefined),
      assignedAt: toDateInput(referral.assignedAt as string | undefined),
      firstContactAt: toDateInput(referral.firstContactAt as string | undefined),
      acceptedAt: toDateInput(referral.acceptedAt as string | undefined),
      projectedCloseDate: toDateInput(referral.projectedCloseDate as string | undefined),
      deadDate: toDateInput(referral.deadDate as string | undefined),
    });
    setReferralMetaOpen(true);
  }

  function onSaveReferralMeta(data: ReferralMetaData) {
    type LS = "brand website" | "corporate relocation/RMC" | "affinity partner" | "broker-to-broker referral" | "internet/e-commerce" | null | undefined;
    type LT = "buyer" | "seller" | "renter" | "relocation" | null | undefined;
    updateReferral.mutate({ id, data: {
      leadSource: (data.leadSource ?? null) as LS,
      leadType: (data.leadType ?? null) as LT,
      feePercent: data.feePercent ?? null,
      originMarket: data.originMarket || null,
      destinationMarket: data.destinationMarket || null,
      timeline: data.timeline || null,
      receivedAt: data.receivedAt ? new Date(data.receivedAt).toISOString() : null,
      assignedAt: data.assignedAt ? new Date(data.assignedAt).toISOString() : null,
      firstContactAt: data.firstContactAt ? new Date(data.firstContactAt).toISOString() : null,
      acceptedAt: data.acceptedAt ? new Date(data.acceptedAt).toISOString() : null,
      projectedCloseDate: data.projectedCloseDate ? new Date(data.projectedCloseDate).toISOString() : null,
      deadDate: data.deadDate ? new Date(data.deadDate).toISOString() : null,
    } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetReferralQueryKey(id) });
        toast({ title: "Referral details saved" });
        setReferralMetaOpen(false);
      },
      onError: () => toast({ title: "Failed to save", variant: "destructive" }),
    });
  }

  function openTransactionEdit() {
    if (!referral) return;
    transactionForm.reset({
      transactionAddress: referral.transactionAddress ?? "",
      fileNumber: referral.fileNumber ?? "",
      referralType: referral.referralType ?? "",
      w9OnFile: referral.w9OnFile ?? null,
      contractDate: toDateInput(referral.contractDate),
      estClosingDate: toDateInput(referral.estClosingDate),
      listPrice: referral.listPrice ?? undefined,
      preferredMortgageCo: referral.preferredMortgageCo ?? "",
      actualMortgageCo: referral.actualMortgageCo ?? "",
      preferredTitleCo: referral.preferredTitleCo ?? "",
      actualTitleCo: referral.actualTitleCo ?? "",
      preferredEscrowCo: referral.preferredEscrowCo ?? "",
      actualEscrowCo: referral.actualEscrowCo ?? "",
      specialInstructions: referral.specialInstructions ?? "",
    });
    setFinancialsTab("transaction");
    setFinancialsOpen(true);
  }

  function onSaveTransaction(data: TransactionData) {
    updateReferral.mutate({ id, data: {
      transactionAddress: data.transactionAddress || null,
      fileNumber: data.fileNumber || null,
      referralType: data.referralType || null,
      w9OnFile: data.w9OnFile ?? null,
      contractDate: data.contractDate ? new Date(data.contractDate).toISOString() : null,
      estClosingDate: data.estClosingDate ? new Date(data.estClosingDate).toISOString() : null,
      listPrice: data.listPrice ?? null,
      preferredMortgageCo: data.preferredMortgageCo || null,
      actualMortgageCo: data.actualMortgageCo || null,
      preferredTitleCo: data.preferredTitleCo || null,
      actualTitleCo: data.actualTitleCo || null,
      preferredEscrowCo: data.preferredEscrowCo || null,
      actualEscrowCo: data.actualEscrowCo || null,
      specialInstructions: data.specialInstructions || null,
    } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetReferralQueryKey(id) });
        toast({ title: "Transaction details saved" });
        setFinancialsOpen(false);
      },
      onError: () => toast({ title: "Failed to save", variant: "destructive" }),
    });
  }

  function openClosingDetails() {
    if (!referral) return;
    const primaryFee = fees?.[0];
    closingDetailsForm.reset({
      salePrice: primaryFee?.salePrice ?? referral.dealValue ?? 0,
      grossCommissionPercent: primaryFee?.grossCommissionPercent ?? referral.feePercent ?? 0,
      transactionCommissionPercent: primaryFee?.transactionCommissionPercent ?? referral.feePercent ?? 0,
      referralFeePercent: primaryFee?.referralFeePercent ?? referral.feePercent ?? 0,
      payableTo: primaryFee?.payableTo ?? referral.referralSourceName ?? "",
      payToAddress: primaryFee?.payToAddress ?? "",
      referralFeePercent2: primaryFee?.referralFeePercent2 ?? null,
      payableTo2: primaryFee?.payableTo2 ?? "",
      payToAddress2: primaryFee?.payToAddress2 ?? "",
      upchargePercent: primaryFee?.upchargePercent ?? null,
      advanceStage: false,
    });
    setFinancialsTab("commission");
    setFinancialsOpen(true);
  }

  function submitClosingDetails(data: ClosingDetailsData, confirm = false) {
    closeReferral.mutate({ id, data: {
      salePrice: data.salePrice,
      grossCommissionPercent: data.grossCommissionPercent,
      transactionCommissionPercent: data.transactionCommissionPercent,
      referralFeePercent: data.referralFeePercent,
      payableTo: data.payableTo,
      payToAddress: data.payToAddress || null,
      referralFeePercent2: data.referralFeePercent2 ?? undefined,
      payableTo2: data.payableTo2 || null,
      payToAddress2: data.payToAddress2 || null,
      upchargePercent: data.upchargePercent ?? undefined,
      advanceStage: data.advanceStage,
      confirmRecalculate: confirm || undefined,
    }}, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListFeesQueryKey({ referralId: id }) });
        queryClient.invalidateQueries({ queryKey: getGetReferralQueryKey(id) });
        queryClient.invalidateQueries({ queryKey: getListReferralsQueryKey() });
        toast({ title: data.advanceStage ? "Closing details saved · Stage advanced to Closed Won" : "Closing details saved" });
        setFinancialsOpen(false);
        setOverwriteConfirmOpen(false);
        setPendingClosingData(null);
      },
      onError: async (err: unknown) => {
        // Check for 409 conflict (existing fee needs confirmation)
        const anyErr = err as { response?: Response };
        if (anyErr?.response?.status === 409) {
          try {
            const body = await anyErr.response.clone().json() as { existingAmount?: number };
            setExistingFeeAmount(body.existingAmount ?? null);
          } catch { /* ignore */ }
          setPendingClosingData(data);
          setOverwriteConfirmOpen(true);
          return;
        }
        const msg = (err instanceof Error) ? err.message : "Failed to save closing details";
        toast({ title: msg, variant: "destructive" });
      },
    });
  }

  function onSaveClosingDetails(data: ClosingDetailsData) {
    submitClosingDetails(data, false);
  }

  function onConfirmOverwrite() {
    if (pendingClosingData) submitClosingDetails(pendingClosingData, true);
  }

  const fmt = (n: number | null | undefined) =>
    n != null ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n) : "—";
  const fmtPct = (n: number | null | undefined) => n != null ? `${n}%` : "—";

  if (isLoading) return <div className="p-6"><Skeleton className="h-24 w-full" /></div>;
  if (!referral) return <div className="p-6"><p className="text-muted-foreground">Referral not found.</p></div>;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => setLocation("/referrals")}>
          <ArrowLeft className="w-4 h-4 mr-1" /> Back
        </Button>
      </div>

      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-xl font-bold text-foreground">{referral.title}</h1>
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${statusColors[referral.status] ?? ""}`}>
              {referral.status}
            </span>
            {referral.stage && (
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${stageColors[referral.stage] ?? "bg-gray-100 text-gray-700"}`}>
                {referral.stage}
              </span>
            )}
            {referral.assignmentOverdue && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border border-red-300 bg-red-100 text-red-700">
                <AlertTriangle className="w-3 h-3" />
                Assignment Overdue
              </span>
            )}
            {referral.isStale && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border border-amber-300 bg-amber-100 text-amber-700">
                <Clock className="w-3 h-3" />
                Stale
              </span>
            )}
          </div>
          {referral.dealValue && (
            <p className="text-lg font-semibold text-primary mt-1">{fmt(referral.dealValue)} deal value</p>
          )}
          <p className="text-sm text-muted-foreground mt-0.5">Referral Source: {referral.referralSourceName ?? "Unknown"}</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRequestUpdateOpen(true)}
            data-testid="button-request-update"
            disabled={!referral.agentId}
            title={!referral.agentId ? "Assign an agent first" : "Request a progress update from the agent"}
          >
            <Send className="w-4 h-4 mr-1.5" />
            Request Update
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => { setAcceptanceTenure(referral.tenureMonths ?? 24); setSendAcceptanceOpen(true); }}
            disabled={!referral.agentId}
            title={!referral.agentId ? "Assign an agent first" : "Send referral acceptance request to agent"}
            data-testid="button-send-acceptance"
          >
            <FileSignature className="w-4 h-4 mr-1.5" />
            Send Acceptance Form
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={openLogActivity}
            title="Log an activity and optionally advance the pipeline stage"
          >
            <Activity className="w-4 h-4 mr-1.5" />
            Log Activity
          </Button>
          <Button variant="outline" size="sm" onClick={() => setEditOpen(true)} data-testid="button-edit-referral">
            <Edit className="w-4 h-4 mr-1.5" /> Edit
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAddReminderOpen(true)} title="Add reminder">
            <Bell className="w-4 h-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setDeleteOpen(true)} data-testid="button-delete-referral"
            className="text-destructive hover:bg-destructive/10">
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Pipeline Stage Stepper */}
      <Card>
        <CardHeader className="pb-2 pt-4">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4" />
            Pipeline Stage
          </CardTitle>
        </CardHeader>
        <CardContent className="pb-4">
          {/* Main stages 1-4 */}
          <div className="flex items-start gap-0">
            {(["initial contact", "needs assessment", "showing/meeting scheduled", "under contract"] as const).map((stage, i) => {
              const stageList = ["initial contact", "needs assessment", "showing/meeting scheduled", "under contract", "closed won", "closed dead"];
              const currentIdx = stageList.indexOf(referral.stage ?? "initial contact");
              const stageIdx = stageList.indexOf(stage);
              const done = currentIdx > stageIdx && currentIdx < 4;
              const active = currentIdx === stageIdx;
              const closedDone = currentIdx >= 4;
              const effectiveDone = done || closedDone;
              return (
                <div key={stage} className="flex items-center flex-1">
                  <div className="flex flex-col items-center flex-1">
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 ${
                      effectiveDone ? "bg-primary border-primary text-primary-foreground" :
                      active ? "border-primary bg-primary/10 text-primary" :
                      "border-muted-foreground/25 bg-muted text-muted-foreground"
                    }`}>{effectiveDone ? <CheckCircle className="w-3.5 h-3.5" /> : <span>{i + 1}</span>}</div>
                    <span className={`mt-1.5 text-xs text-center leading-tight px-1 ${active ? "font-semibold text-primary" : effectiveDone ? "text-foreground" : "text-muted-foreground"}`} style={{ maxWidth: 72 }}>
                      {stage === "showing/meeting scheduled" ? "Showing / Meeting" : stage}
                    </span>
                  </div>
                  {i < 3 && <div className={`h-0.5 w-6 shrink-0 self-start mt-3.5 ${effectiveDone ? "bg-primary" : "bg-muted-foreground/20"}`} />}
                </div>
              );
            })}
          </div>
          {/* Terminal stages */}
          <div className="flex gap-3 mt-4">
            {(["closed won", "closed dead"] as const).map(stage => {
              const active = referral.stage === stage;
              return (
                <div key={stage} className={`flex-1 flex items-center gap-2 rounded-lg px-3 py-2 border ${
                  active && stage === "closed won" ? "border-green-300 bg-green-50 text-green-700" :
                  active && stage === "closed dead" ? "border-red-300 bg-red-50 text-red-700" :
                  "border-border bg-muted/30 text-muted-foreground"
                }`}>
                  {stage === "closed won"
                    ? <CheckCircle2 className="w-4 h-4 shrink-0" />
                    : <XCircle className="w-4 h-4 shrink-0" />}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold capitalize">{stage}</p>
                    {active && stage === "closed dead" && (referral as { deadReason?: string | null }).deadReason && (
                      <p className="text-xs mt-0.5 opacity-80 truncate">{(referral as { deadReason?: string | null }).deadReason}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Referral Overview card */}
      <Card>
        <CardHeader className="pb-2 pt-4">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-semibold">Referral Details</CardTitle>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={openReferralMetaEdit}>
              <Edit className="w-3 h-3 mr-1" /> Edit
            </Button>
          </div>
        </CardHeader>
        <CardContent className="pb-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-3 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">Lead Source</p>
              <p className="font-medium capitalize">{referral.leadSource ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Lead Type</p>
              <p className="font-medium capitalize">{referral.leadType ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Stage</p>
              {referral.stage ? (
                <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium capitalize ${stageColors[referral.stage] ?? ""}`}>
                  {referral.stage}
                </span>
              ) : <p className="text-muted-foreground">—</p>}
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Fee %</p>
              <p className="font-medium">{referral.feePercent != null ? `${referral.feePercent}%` : "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Origin Market</p>
              <p className="font-medium">{referral.originMarket ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Destination Market</p>
              <p className="font-medium">{referral.destinationMarket ?? "—"}</p>
            </div>
            <div className="col-span-2">
              <p className="text-xs text-muted-foreground">Timeline</p>
              <p className="font-medium">{referral.timeline ?? "—"}</p>
            </div>
          </div>
          {/* Key dates */}
          <div className="mt-4 pt-3 border-t border-border">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Key Dates</p>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-2 text-xs">
              {[
                { label: "Received", value: referral.receivedAt },
                { label: "Assigned", value: referral.assignedAt },
                { label: "First Contact", value: referral.firstContactAt },
                { label: "Accepted", value: referral.acceptedAt },
                { label: "Proj. Close", value: referral.projectedCloseDate },
                { label: "Dead", value: referral.deadDate },
              ].map(({ label, value }) => (
                <div key={label}>
                  <span className="text-muted-foreground">{label}: </span>
                  <span className="font-medium">{value ? new Date(value as string).toLocaleDateString() : "—"}</span>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Client Info card */}
      <Card>
        <CardHeader className="pb-2 pt-4">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-semibold">Client Information</CardTitle>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setClientInfoEditOpen(true)}>
              <Edit className="w-3 h-3 mr-1" /> Edit
            </Button>
          </div>
        </CardHeader>
        <CardContent className="pb-4">
          {referral.clientFirstName || referral.clientLastName ? (
            <div className="space-y-2">
              <div className="flex items-start gap-4 flex-wrap">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-foreground">
                      {[referral.clientFirstName, referral.clientLastName].filter(Boolean).join(" ")}
                    </p>
                    {referral.clientType && (
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border capitalize ${referral.clientType === "buyer" ? "bg-purple-50 text-purple-700 border-purple-200" : "bg-orange-50 text-orange-700 border-orange-200"}`}>
                        {referral.clientType === "buyer" ? <Search className="w-3 h-3 mr-1" /> : <Home className="w-3 h-3 mr-1" />}
                        {referral.clientType}
                      </span>
                    )}
                  </div>
                  {referral.partnerName && (
                    <p className="text-xs text-muted-foreground mt-0.5">Partner: {referral.partnerName}</p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-1.5 mt-2">
                {referral.clientPhone && (
                  <div className="flex items-center gap-1.5 text-xs text-foreground">
                    <Phone className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <a href={`tel:${referral.clientPhone}`} className="hover:underline">{referral.clientPhone}</a>
                  </div>
                )}
                {referral.clientEmail && (
                  <div className="flex items-center gap-1.5 text-xs text-foreground">
                    <Mail className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <a href={`mailto:${referral.clientEmail}`} className="hover:underline">{referral.clientEmail}</a>
                  </div>
                )}
              </div>
              {(referral.priceRangeMin || referral.priceRangeMax) && (
                <div className="flex items-center gap-1.5 text-xs text-foreground">
                  <DollarSign className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  <span>
                    Price range:{" "}
                    {referral.priceRangeMin ? fmt(referral.priceRangeMin) : "?"}{" – "}
                    {referral.priceRangeMax ? fmt(referral.priceRangeMax) : "?"}
                  </span>
                </div>
              )}
              {referral.propertyAddress && (
                <div className="flex items-center gap-1.5 text-xs text-foreground">
                  <MapPin className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  <span>{referral.propertyAddress}</span>
                </div>
              )}
              {referral.desiredArea && (
                <div className="flex items-center gap-1.5 text-xs text-foreground">
                  <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  <span>Looking in: {referral.desiredArea}</span>
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No client info yet — click Edit to add details.</p>
          )}
        </CardContent>
      </Card>

      {/* Agent banner */}
      {referral.agentId ? (
        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="py-3 px-4">
            <div className="flex items-center gap-3">
              <UserCheck className="w-4 h-4 text-primary shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground">
                  Agent: <span className="text-primary">{referral.agentName}</span>
                  {referral.agentOfficeName && (
                    <span className="ml-2 text-xs text-muted-foreground font-normal">· {referral.agentOfficeName}</span>
                  )}
                  {referral.agentBrand && (
                    <span className="ml-1 text-xs font-semibold text-muted-foreground">({referral.agentBrand})</span>
                  )}
                </p>
                {agentUpdates && agentUpdates.length > 0 && (() => {
                  const latest = agentUpdates[agentUpdates.length - 1];
                  const cfg = updateStatusConfig[latest.currentStatus];
                  return cfg ? (
                    <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                      <cfg.Icon className={`w-3 h-3 ${cfg.color}`} />
                      Latest update: <span className={cfg.color}>{cfg.label}</span> ·{" "}
                      {new Date(latest.createdAt).toLocaleDateString()}
                    </p>
                  ) : null;
                })()}
                {/* Acceptance status pill */}
                {referral.acceptedAt ? (
                  <p className="text-xs text-green-600 font-medium mt-0.5 flex items-center gap-1">
                    <CheckCircle className="w-3 h-3" /> Accepted by agent
                  </p>
                ) : (
                  <p className="text-xs text-amber-600 font-medium mt-0.5 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Pending acceptance
                  </p>
                )}
              </div>
              <div className="flex gap-2 shrink-0 flex-wrap justify-end">
                {isAdmin && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => { setShowAssignPanel(v => !v); setAgentSearch(""); }}
                  >
                    <Filter className="w-3 h-3 mr-1" />
                    {showAssignPanel ? "Hide" : "Reassign"}
                  </Button>
                )}
                {!referral.acceptedAt && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs border-green-400 text-green-700 hover:bg-green-50"
                    onClick={() => acceptAssignment.mutate({ id, data: { agentId: referral.agentId! } }, {
                      onSuccess: () => {
                        queryClient.invalidateQueries({ queryKey: getGetReferralQueryKey(id) });
                        queryClient.invalidateQueries({ queryKey: getListAssignmentHistoryQueryKey(id) });
                        queryClient.invalidateQueries({ queryKey: getGetNotificationUnreadCountQueryKey() });
                        toast({ title: "Assignment accepted" });
                      },
                      onError: () => toast({ title: "Failed to accept", variant: "destructive" }),
                    })}
                    disabled={acceptAssignment.isPending}
                  >
                    <ThumbsUp className="w-3 h-3 mr-1" /> Accept
                  </Button>
                )}
                {!referral.acceptedAt && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs border-red-300 text-red-700 hover:bg-red-50"
                    onClick={() => setDeclineOpen(true)}
                  >
                    <ThumbsDown className="w-3 h-3 mr-1" /> Decline
                  </Button>
                )}
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setRequestUpdateOpen(true)}>
                  <Send className="w-3 h-3 mr-1" /> Request Update
                </Button>
              </div>
            </div>
            {showAssignPanel && <AgentPickerPanel
              contacts={contacts?.filter(c => c.isActive)}
              offices={offices}
              officeFilter={officeFilter}
              brandFilter={brandFilter}
              agentSearch={agentSearch}
              onOfficeFilter={setOfficeFilter}
              onBrandFilter={v => { setBrandFilter(v); setOfficeFilter("all"); }}
              onSearch={setAgentSearch}
              onSelect={c => {
                updateReferral.mutate({ id, data: { agentId: c.id } }, {
                  onSuccess: () => {
                    queryClient.invalidateQueries({ queryKey: getGetReferralQueryKey(id) });
                    queryClient.invalidateQueries({ queryKey: getListAssignmentHistoryQueryKey(id) });
                    queryClient.invalidateQueries({ queryKey: getGetNotificationUnreadCountQueryKey() });
                    setShowAssignPanel(false);
                    setAgentSearch("");
                    toast({ title: `Reassigned to ${c.firstName} ${c.lastName}` });
                  },
                  onError: () => toast({ title: "Reassignment failed", variant: "destructive" }),
                });
              }}
              isPending={updateReferral.isPending}
            />}
          </CardContent>
        </Card>
      ) : (
        <Card className="border-dashed border-muted-foreground/30">
          <CardContent className="py-3 px-4">
            <div className="flex items-center gap-3">
              <UserCheck className="w-4 h-4 text-muted-foreground shrink-0" />
              <p className="text-sm text-muted-foreground flex-1">No agent assigned</p>
              {isAdmin && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => setShowAssignPanel(v => !v)}
                >
                  <Filter className="w-3 h-3 mr-1" />
                  {showAssignPanel ? "Hide Panel" : "Assign Agent"}
                </Button>
              )}
            </div>
            {showAssignPanel && <AgentPickerPanel
              contacts={contacts?.filter(c => c.isActive)}
              offices={offices}
              officeFilter={officeFilter}
              brandFilter={brandFilter}
              agentSearch={agentSearch}
              onOfficeFilter={setOfficeFilter}
              onBrandFilter={v => { setBrandFilter(v); setOfficeFilter("all"); }}
              onSearch={setAgentSearch}
              onSelect={c => {
                updateReferral.mutate({ id, data: { agentId: c.id } }, {
                  onSuccess: () => {
                    queryClient.invalidateQueries({ queryKey: getGetReferralQueryKey(id) });
                    queryClient.invalidateQueries({ queryKey: getListAssignmentHistoryQueryKey(id) });
                    queryClient.invalidateQueries({ queryKey: getGetNotificationUnreadCountQueryKey() });
                    setShowAssignPanel(false);
                    toast({ title: `Assigned to ${c.firstName} ${c.lastName}` });
                  },
                  onError: () => toast({ title: "Assignment failed", variant: "destructive" }),
                });
              }}
              isPending={updateReferral.isPending}
            />}
          </CardContent>
        </Card>
      )}

      {referral.description && (
        <Card>
          <CardContent className="pt-4 pb-4">
            <p className="text-sm text-foreground">{referral.description}</p>
          </CardContent>
        </Card>
      )}

      {/* Agent Update History */}
      {((agentUpdates?.length ?? 0) > 0 || (updateRequests?.length ?? 0) > 0) && (
        <Card>
          <CardHeader className="pb-2">
            <button
              className="flex items-center justify-between w-full"
              onClick={() => setShowUpdates(!showUpdates)}
            >
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Clock className="w-4 h-4" />
                Agent Update History
                <span className="text-xs font-normal text-muted-foreground">
                  ({agentUpdates?.length ?? 0} submitted)
                </span>
              </CardTitle>
              {showUpdates ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
            </button>
          </CardHeader>
          {showUpdates && (
            <CardContent className="p-0">
              {/* Pending requests */}
              {updateRequests?.filter(r => r.status === "pending").map(req => (
                <div key={req.id} className="px-5 py-3 border-b border-border bg-amber-50/50 flex items-center gap-3">
                  <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-foreground">Awaiting response from {req.agentName}</p>
                    <p className="text-xs text-muted-foreground">Requested {new Date(req.createdAt).toLocaleDateString()}</p>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => copyLink(req.token)}
                    >
                      {copiedToken === req.token ? <CheckCircle className="w-3 h-3 mr-1 text-green-600" /> : <Copy className="w-3 h-3 mr-1" />}
                      {copiedToken === req.token ? "Copied!" : "Copy Link"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => window.open(getUpdateFormUrl(req.token), "_blank")}
                    >
                      <ExternalLink className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
              ))}
              {/* Submitted updates */}
              {agentUpdates && agentUpdates.length > 0 ? (
                <ul className="divide-y divide-border">
                  {[...agentUpdates].reverse().map(update => {
                    const cfg = updateStatusConfig[update.currentStatus];
                    const Icon = cfg?.Icon ?? CheckCircle;
                    return (
                      <li key={update.id} className="px-5 py-4" data-testid={`agent-update-${update.id}`}>
                        <div className="flex items-start gap-3">
                          <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${cfg?.color ?? "text-muted-foreground"}`} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className={`text-sm font-semibold ${cfg?.color ?? ""}`}>{cfg?.label ?? update.currentStatus}</p>
                              <span className="text-xs text-muted-foreground">by {update.agentName}</span>
                              <span className="text-xs text-muted-foreground">·</span>
                              <span className="text-xs text-muted-foreground">
                                {new Date(update.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                              </span>
                            </div>
                            <div className="mt-2 space-y-2">
                              <div>
                                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Progress Notes</p>
                                <p className="text-sm text-foreground mt-0.5">{update.progressNotes}</p>
                              </div>
                              {update.nextSteps && (
                                <div>
                                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Next Steps</p>
                                  <p className="text-sm text-foreground mt-0.5">{update.nextSteps}</p>
                                </div>
                              )}
                              {update.blockers && (
                                <div>
                                  <p className="text-xs font-medium text-destructive uppercase tracking-wider">Blockers</p>
                                  <p className="text-sm text-foreground mt-0.5">{update.blockers}</p>
                                </div>
                              )}
                              {update.expectedCloseDate && (
                                <p className="text-xs text-muted-foreground">Expected close: {update.expectedCloseDate}</p>
                              )}
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="px-5 py-3 text-sm text-muted-foreground">No updates submitted yet.</p>
              )}
            </CardContent>
          )}
        </Card>
      )}

      {/* Acceptance Status Card — always visible */}
      {(() => {
        const sorted = [...(acceptanceRequests ?? [])].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        const latest = sorted[0] ?? null;
        const acceptedReq = sorted.find(r => r.status === "accepted") ?? null;
        return (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <FileSignature className="w-4 h-4" />
                Acceptance Status
              </CardTitle>
            </CardHeader>
            <CardContent className="pb-4 space-y-3">
              {!latest ? (
                <div className="flex items-center gap-2 py-1">
                  <Clock className="w-4 h-4 text-muted-foreground shrink-0" />
                  <p className="text-sm text-muted-foreground">No acceptance request sent yet. Use the "Send Acceptance" button above to request agent sign-off.</p>
                </div>
              ) : acceptedReq ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <CheckCircle className="w-4 h-4 text-green-500 shrink-0" />
                    <p className="text-sm font-medium text-foreground">
                      Accepted by {acceptedReq.agentName}
                    </p>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">Accepted</span>
                  </div>
                  {acceptedReq.acceptedAt && (
                    <p className="text-xs text-muted-foreground pl-6">
                      on {new Date(acceptedReq.acceptedAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
                    </p>
                  )}
                  {acceptedReq.agentSignature && (
                    <div className="ml-6 inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-muted/60 border border-border">
                      <span className="text-xs text-muted-foreground">Signed as:</span>
                      <span className="text-sm font-medium text-foreground italic">{acceptedReq.agentSignature}</span>
                    </div>
                  )}
                  <div className="pl-6 pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs gap-1.5"
                      data-testid="button-download-agreement"
                      onClick={() => window.open(`/api/acceptance-requests/${acceptedReq.token}/pdf`, "_blank")}
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Agreement
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                    <p className="text-sm font-medium text-foreground">Awaiting acceptance from {latest.agentName}</p>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">Pending</span>
                  </div>
                  <p className="text-xs text-muted-foreground pl-6">
                    Sent {new Date(latest.createdAt).toLocaleDateString()}
                  </p>
                  <div className="flex gap-1.5 pl-6">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => copyAcceptLink(latest.token)}
                    >
                      {copiedAcceptToken === latest.token ? <CheckCircle className="w-3 h-3 mr-1 text-green-600" /> : <Copy className="w-3 h-3 mr-1" />}
                      {copiedAcceptToken === latest.token ? "Copied!" : "Copy Link"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => window.open(getAcceptanceFormUrl(latest.token), "_blank")}
                    >
                      <ExternalLink className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
              )}

              {/* History — show older requests if more than one */}
              {sorted.length > 1 && (
                <div className="border-t border-border pt-3">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">History</p>
                  <ul className="space-y-1.5">
                    {sorted.slice(1).map(req => (
                      <li key={req.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                        {req.status === "accepted"
                          ? <CheckCircle className="w-3 h-3 text-green-500 shrink-0" />
                          : <Clock className="w-3 h-3 text-amber-400 shrink-0" />
                        }
                        <span>
                          {req.status === "accepted" ? "Accepted" : "Pending"} · Sent {new Date(req.createdAt).toLocaleDateString()}
                          {req.acceptedAt && ` · Accepted ${new Date(req.acceptedAt).toLocaleDateString()}`}
                          {req.agentSignature && ` · Signed as "${req.agentSignature}"`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })()}

      {/* Assignment History */}
      {(assignmentHistory?.length ?? 0) > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <button
              className="flex items-center justify-between w-full"
              onClick={() => setShowHistory(v => !v)}
            >
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <History className="w-4 h-4" />
                Assignment History
                <span className="text-xs font-normal text-muted-foreground">
                  ({assignmentHistory?.length ?? 0} events)
                </span>
              </CardTitle>
              {showHistory ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
            </button>
          </CardHeader>
          {showHistory && (
            <CardContent className="p-0">
              {[...(assignmentHistory ?? [])].reverse().map((event, i) => {
                const actionColors: Record<string, string> = {
                  assigned: "text-blue-600 bg-blue-50 border-blue-200",
                  accepted: "text-green-600 bg-green-50 border-green-200",
                  declined: "text-red-600 bg-red-50 border-red-200",
                  reassigned: "text-amber-600 bg-amber-50 border-amber-200",
                };
                const colorClass = actionColors[event.action] ?? "text-gray-600 bg-gray-50 border-gray-200";
                return (
                  <div key={event.id} className={`px-5 py-3 flex items-start gap-3 ${i < (assignmentHistory?.length ?? 0) - 1 ? "border-b border-border" : ""}`}>
                    <div className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold border capitalize shrink-0 ${colorClass}`}>
                      {event.action}
                    </div>
                    <div className="flex-1 min-w-0">
                      {event.agentName && (
                        <p className="text-sm font-medium text-foreground">{event.agentName}</p>
                      )}
                      {event.reason && (
                        <p className="text-xs text-muted-foreground mt-0.5">"{event.reason}"</p>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground shrink-0">
                      {new Date(event.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    </p>
                  </div>
                );
              })}
            </CardContent>
          )}
        </Card>
      )}

      {/* Financials */}
      {(() => {
        const primaryFee = fees?.[0];
        const hasSalePrice = primaryFee?.salePrice != null;
        const grossAmt = hasSalePrice && primaryFee?.grossCommissionPercent != null
          ? (primaryFee.salePrice! * primaryFee.grossCommissionPercent) / 100 : null;
        const transAmt = hasSalePrice && primaryFee?.transactionCommissionPercent != null
          ? (primaryFee.salePrice! * primaryFee.transactionCommissionPercent) / 100 : null;
        const feeAmt = transAmt != null && primaryFee?.referralFeePercent != null
          ? (transAmt * primaryFee.referralFeePercent) / 100 : null;
        const fee2Amt = transAmt != null && primaryFee?.referralFeePercent2 != null
          ? (transAmt * primaryFee.referralFeePercent2) / 100 : null;
        const upchargeDisplayAmt = transAmt != null && primaryFee?.upchargePercent != null
          ? (transAmt * primaryFee.upchargePercent) / 100 : null;
        const agciAmt = primaryFee?.companyAmount != null ? primaryFee.companyAmount : null;
        const agreedFeeRate = referral.feePercent;

        return (
          <Card>
            {/* ── Header ── */}
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-primary" />
                  <CardTitle className="text-sm font-semibold">Financials</CardTitle>
                  {hasSalePrice && (
                    <span className="text-xs font-normal text-green-700 bg-green-100 px-2 py-0.5 rounded-full">Closed</span>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap justify-end">
                  {isAdmin && hasSalePrice && (
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => {
                      setSheetRecipients(assignedAgent?.email ?? "");
                      setAccountingSheetOpen(true);
                    }}>
                      <Send className="w-3 h-3 mr-1" /> Send Sheet
                    </Button>
                  )}
                  {isAdmin && (
                    <Button size="sm" variant={hasSalePrice ? "outline" : "default"} className="h-7 text-xs"
                      data-testid="button-edit-financials"
                      onClick={() => {
                        if (!hasSalePrice) openClosingDetails();
                        else { setFinancialsTab("commission"); setFinancialsOpen(true); }
                      }}>
                      {hasSalePrice ? <><Edit className="w-3 h-3 mr-1" /> Edit Financials</> : <><Plus className="w-3 h-3 mr-1" /> Enter Financials</>}
                    </Button>
                  )}
                </div>
              </div>
              {/* Agreed referral fee rate — set at referral creation, drives fee calculation */}
              {agreedFeeRate != null && (
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-primary/20 bg-primary/5 px-2.5 py-1.5 text-xs">
                  <span className="text-muted-foreground">Agreed referral fee rate:</span>
                  <span className="font-bold text-primary">{agreedFeeRate}%</span>
                  <span className="text-muted-foreground">· pre-filled in closing details</span>
                </div>
              )}
            </CardHeader>

            <CardContent className="pt-0 space-y-0 divide-y divide-border">

              {/* ── Transaction Details ── */}
              <div className="pb-4">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5" /> Transaction Details
                  </p>
                  {isAdmin && (
                    <Button size="sm" variant="ghost" className="h-6 text-xs px-2" onClick={openTransactionEdit}>
                      <Edit className="w-3 h-3 mr-1" /> Edit
                    </Button>
                  )}
                </div>

                {referral.transactionAddress && (
                  <p className="text-sm font-medium text-foreground mb-2">{referral.transactionAddress}</p>
                )}
                <div className="grid grid-cols-3 gap-3 text-sm">
                  <div>
                    <p className="text-xs text-muted-foreground">File #</p>
                    <p className="font-medium">{referral.fileNumber ?? "—"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Referral Type</p>
                    <p className="font-medium">{referral.referralType ?? "—"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">W-9 on File</p>
                    <p className="font-medium">{referral.w9OnFile === true ? "Yes" : referral.w9OnFile === false ? "No" : "—"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Contract Date</p>
                    <p className="font-medium">{referral.contractDate ? new Date(referral.contractDate).toLocaleDateString() : "—"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Est. Closing</p>
                    <p className="font-medium">{referral.estClosingDate ? new Date(referral.estClosingDate).toLocaleDateString() : "—"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">List Price</p>
                    <p className="font-medium">{referral.listPrice ? fmt(referral.listPrice) : "—"}</p>
                  </div>
                </div>
                {(referral.preferredMortgageCo || referral.actualMortgageCo || referral.preferredTitleCo || referral.actualTitleCo || referral.preferredEscrowCo || referral.actualEscrowCo) && (
                  <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
                    <div className="flex gap-1.5"><span className="text-muted-foreground shrink-0">Pref. Mortgage:</span><span>{referral.preferredMortgageCo ?? "—"}</span></div>
                    <div className="flex gap-1.5"><span className="text-muted-foreground shrink-0">Actual Mortgage:</span><span>{referral.actualMortgageCo ?? "—"}</span></div>
                    <div className="flex gap-1.5"><span className="text-muted-foreground shrink-0">Pref. Title:</span><span>{referral.preferredTitleCo ?? "—"}</span></div>
                    <div className="flex gap-1.5"><span className="text-muted-foreground shrink-0">Actual Title:</span><span>{referral.actualTitleCo ?? "—"}</span></div>
                    <div className="flex gap-1.5"><span className="text-muted-foreground shrink-0">Pref. Escrow:</span><span>{referral.preferredEscrowCo ?? "—"}</span></div>
                    <div className="flex gap-1.5"><span className="text-muted-foreground shrink-0">Actual Escrow:</span><span>{referral.actualEscrowCo ?? "—"}</span></div>
                  </div>
                )}
                {referral.specialInstructions && (
                  <p className="text-xs text-muted-foreground mt-2 italic">{referral.specialInstructions}</p>
                )}
              </div>

              {/* ── Sale & Commission ── */}
              {isAdmin && (
                <div className="py-4">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5" /> Sale & Commission
                    </p>
                  </div>

                  {hasSalePrice ? (
                    <div className="space-y-2">
                      {/* Calculation chain */}
                      <div className="rounded-lg border border-border bg-muted/30 overflow-hidden">
                        <div className="grid grid-cols-3 divide-x divide-border text-sm">
                          <div className="px-3 py-2.5">
                            <p className="text-xs text-muted-foreground">Sale Price</p>
                            <p className="font-bold text-foreground">{fmt(primaryFee!.salePrice!)}</p>
                          </div>
                          <div className="px-3 py-2.5">
                            <p className="text-xs text-muted-foreground">Gross Commission</p>
                            <p className="font-medium">{fmtPct(primaryFee!.grossCommissionPercent)}</p>
                            {grossAmt != null && <p className="text-xs text-muted-foreground">= {fmt(grossAmt)}</p>}
                          </div>
                          <div className="px-3 py-2.5">
                            <p className="text-xs text-muted-foreground">Trans. Commission</p>
                            <p className="font-medium">{fmtPct(primaryFee!.transactionCommissionPercent)}</p>
                            {transAmt != null && <p className="text-xs text-muted-foreground">= {fmt(transAmt)}</p>}
                          </div>
                        </div>

                        {/* Referral Fee 1 row */}
                        <div className="border-t border-border bg-primary/5 grid grid-cols-3 divide-x divide-border text-sm">
                          <div className="px-3 py-2.5 col-span-2">
                            <p className="text-xs text-muted-foreground">
                              Referral Fee 1
                              {agreedFeeRate != null && primaryFee?.referralFeePercent != null && Number(agreedFeeRate) === primaryFee.referralFeePercent && (
                                <span className="ml-1 text-primary/70">(agreed rate)</span>
                              )}
                            </p>
                            <p className="font-bold text-primary">{fmtPct(primaryFee!.referralFeePercent)}</p>
                            {feeAmt != null
                              ? <p className="text-sm font-bold text-primary">= {fmt(feeAmt)}</p>
                              : <p className="text-sm font-bold text-primary">{fmt(primaryFee!.amount)}</p>}
                            <p className="text-xs text-muted-foreground mt-0.5">to {primaryFee!.payableTo}</p>
                          </div>
                          <div className="px-3 py-2.5 col-span-1 flex flex-col items-center justify-center gap-1">
                            {isAdmin && (
                              <label className="flex items-center gap-1.5 cursor-pointer select-none" title="Mark Fee 1 paid">
                                <input
                                  type="checkbox"
                                  className="w-4 h-4 rounded accent-primary"
                                  checked={primaryFee!.status === "paid"}
                                  onChange={() => toggleFee1Paid(primaryFee!)}
                                  disabled={updateFee.isPending}
                                />
                                <span className="text-xs font-medium text-foreground">Paid</span>
                              </label>
                            )}
                            {primaryFee!.paidAt && (
                              <p className="text-xs text-muted-foreground">{new Date(primaryFee!.paidAt).toLocaleDateString()}</p>
                            )}
                            {!isAdmin && primaryFee!.status === "paid" && (
                              <span className="text-xs text-green-600 font-medium">✓ Paid</span>
                            )}
                          </div>
                        </div>

                        {/* Referral Fee 2 row — only shown when a second referral source exists */}
                        {primaryFee?.referralFeePercent2 != null && (
                          <div className="border-t border-border bg-primary/5 grid grid-cols-3 divide-x divide-border text-sm">
                            <div className="px-3 py-2.5 col-span-2">
                              <p className="text-xs text-muted-foreground">Referral Fee 2</p>
                              <p className="font-bold text-primary">{fmtPct(primaryFee.referralFeePercent2)}</p>
                              {fee2Amt != null && <p className="text-sm font-bold text-primary">= {fmt(fee2Amt)}</p>}
                              {primaryFee.payableTo2 && <p className="text-xs text-muted-foreground mt-0.5">to {primaryFee.payableTo2}</p>}
                            </div>
                            <div className="px-3 py-2.5 col-span-1 flex flex-col items-center justify-center gap-1">
                              {isAdmin && (
                                <label className="flex items-center gap-1.5 cursor-pointer select-none" title="Mark Fee 2 paid">
                                  <input
                                    type="checkbox"
                                    className="w-4 h-4 rounded accent-primary"
                                    checked={primaryFee.paidAt2 != null}
                                    onChange={() => toggleFee2Paid(primaryFee)}
                                    disabled={updateFee.isPending}
                                  />
                                  <span className="text-xs font-medium text-foreground">Paid</span>
                                </label>
                              )}
                              {primaryFee.paidAt2 && (
                                <p className="text-xs text-muted-foreground">{new Date(primaryFee.paidAt2).toLocaleDateString()}</p>
                              )}
                              {!isAdmin && primaryFee.paidAt2 != null && (
                                <span className="text-xs text-green-600 font-medium">✓ Paid</span>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Upcharge row — only shown when upcharge % is set */}
                        {primaryFee?.upchargePercent != null && (
                          <div className="border-t border-border bg-amber-50/50 grid grid-cols-3 divide-x divide-border text-sm">
                            <div className="px-3 py-2.5 col-span-1">
                              <p className="text-xs text-muted-foreground">Upcharge</p>
                              <p className="font-bold text-amber-700">{fmtPct(primaryFee.upchargePercent)}</p>
                              {upchargeDisplayAmt != null && <p className="text-sm font-bold text-amber-700">= {fmt(upchargeDisplayAmt)}</p>}
                            </div>
                            <div className="px-3 py-2.5 col-span-2" />
                          </div>
                        )}

                        {/* AGCI row */}
                        <div className="border-t border-border bg-green-50/50 grid grid-cols-3 divide-x divide-border text-sm">
                          <div className="px-3 py-2.5 col-span-3">
                            <p className="text-xs text-muted-foreground">AGCI (Company Remainder)</p>
                            <p className="font-semibold text-foreground text-base">
                              {agciAmt != null ? fmt(agciAmt) : "—"}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-border p-4 text-center">
                      <p className="text-sm text-muted-foreground">No closing details recorded yet.</p>
                      {agreedFeeRate != null && (
                        <p className="text-xs text-muted-foreground mt-1">
                          Once you enter the sale price and commissions, the <strong>{agreedFeeRate}% referral fee</strong> will calculate automatically.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}


            </CardContent>
          </Card>
        );
      })()}

      {/* Communications */}
      <Card>
        <CardHeader className="pb-2 pt-4">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <MessageSquare className="w-4 h-4" /> Communications ({communications?.length ?? 0})
            </CardTitle>
            {isAdmin && (
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setMsgChannel("email"); setMsgTemplateId("custom"); setMsgSubject(""); setMsgBody(""); setSendMsgOpen(true); }}>
                <Send className="w-3 h-3 mr-1" /> Send Message
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {!communications?.length ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">No messages sent yet. Use "Send Message" to contact this client.</p>
          ) : (
            <ul className="divide-y divide-border">
              {communications.map(c => (
                <li key={c.id} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-foreground">{c.subject}</p>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${c.type === "email" ? "bg-blue-100 text-blue-700" : c.type === "text" ? "bg-purple-100 text-purple-700" : "bg-muted text-muted-foreground"}`}>{c.type}</span>
                      <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${c.direction === "outbound" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"}`}>{c.direction}</span>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">{new Date(c.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Activity Log */}
      <Card>
        <CardHeader className="pb-2 pt-4">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Activity className="w-4 h-4" />
              Activity Log ({activityLogs?.length ?? 0})
            </CardTitle>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={openLogActivity}>
              <Plus className="w-3 h-3 mr-1" /> Log Activity
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {!activityLogs?.length ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">No activity logged yet. Use "Log Activity" to add the first entry.</p>
          ) : (
            <ul className="divide-y divide-border">
              {activityLogs.map(log => {
                const typeIconMap: Record<string, React.ElementType> = { call: Phone, email: Mail, text: MessageCircle, "in-person": MapPin };
                const TypeIcon = typeIconMap[log.contactType] ?? Activity;
                const typeColorMap: Record<string, string> = {
                  call: "bg-green-100 text-green-700",
                  email: "bg-blue-100 text-blue-700",
                  text: "bg-purple-100 text-purple-700",
                  "in-person": "bg-amber-100 text-amber-700",
                };
                return (
                  <li key={log.id} className="px-5 py-3">
                    <div className="flex items-start gap-3">
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${typeColorMap[log.contactType] ?? "bg-muted text-muted-foreground"}`}>
                        <TypeIcon className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold capitalize text-foreground">{log.contactType}</span>
                          <span className="text-xs text-muted-foreground shrink-0">
                            {new Date(log.loggedAt).toLocaleDateString()} {new Date(log.loggedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </div>
                        {log.loggedByName && (
                          <p className="text-xs text-muted-foreground mt-0.5">Agent: {log.loggedByName}</p>
                        )}
                        <p className="text-xs text-foreground mt-0.5">{log.note}</p>
                        <p className="text-xs text-muted-foreground mt-0.5 italic">Outcome: {log.outcome}</p>
                        {log.stageAtTime && (
                          <span className={`inline-flex items-center mt-1 px-1.5 py-0.5 rounded text-xs font-medium capitalize ${stageColors[log.stageAtTime] ?? "bg-gray-100 text-gray-700"}`}>
                            {log.stageAtTime}
                          </span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <FollowUpPlanPanel
        referralId={id}
        currentStage={referral?.stage ?? undefined}
        nextStage={(() => {
          const idx = STAGE_ORDER.indexOf(referral?.stage as Stage);
          return idx >= 0 && idx < STAGE_ORDER.length - 1 ? STAGE_ORDER[idx + 1] : null;
        })()}
        onAdvanceStage={(nextStage) => {
          logActivityForm.setValue("nextStage", nextStage as Stage);
          setLogActivityOpen(true);
        }}
      />

      <ReferralFormsPanel
        referralId={id}
        referralTitle={[referral?.clientFirstName, referral?.clientLastName].filter(Boolean).join(" ") || `Referral #${id}`}
        agentHasPhone={agentHasPhone}
        agentHasEmail={agentHasEmail}
      />

      {/* Log Activity modal */}
      <Dialog open={logActivityOpen} onOpenChange={setLogActivityOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] flex flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle>Log Activity</DialogTitle>
          </DialogHeader>
          <div className="overflow-y-auto flex-1 pr-1">
            <Form {...logActivityForm}>
              <form onSubmit={logActivityForm.handleSubmit(onLogActivityAndAdvance)} className="space-y-4 pb-2">
                <div className="grid grid-cols-2 gap-3">
                  <FormField control={logActivityForm.control} name="contactType" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Contact Type</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>
                          <SelectItem value="call">Call</SelectItem>
                          <SelectItem value="email">Email</SelectItem>
                          <SelectItem value="text">Text</SelectItem>
                          <SelectItem value="in-person">In-person</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={logActivityForm.control} name="loggedAt" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Date &amp; Time</FormLabel>
                      <FormControl><Input type="datetime-local" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>
                <FormField control={logActivityForm.control} name="note" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Note <span className="text-muted-foreground font-normal text-xs">(required)</span></FormLabel>
                    <FormControl><Textarea rows={2} placeholder="Summarize what happened in this interaction..." {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={logActivityForm.control} name="outcome" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Outcome / Next Step <span className="text-muted-foreground font-normal text-xs">(required)</span></FormLabel>
                    <FormControl><Textarea rows={2} placeholder="What is the next step or outcome?" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={logActivityForm.control} name="nextStage" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Advance Stage <span className="text-muted-foreground font-normal text-xs">(optional)</span></FormLabel>
                    <Select onValueChange={v => field.onChange(v === "none" ? null : v)} value={field.value ?? "none"}>
                      <FormControl><SelectTrigger><SelectValue placeholder="Don't advance stage" /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="none">Don't advance stage</SelectItem>
                        {(() => {
                          const VALID_NEXT: Record<string, Stage[]> = {
                            "initial contact": ["needs assessment"],
                            "needs assessment": ["showing/meeting scheduled"],
                            "showing/meeting scheduled": ["under contract"],
                            "under contract": ["closed won", "closed dead"],
                            "closed won": [],
                            "closed dead": [],
                          };
                          return (VALID_NEXT[(referral.stage ?? "initial contact")] ?? []);
                        })().map(s => (
                          <SelectItem key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )} />
                {logActivityForm.watch("nextStage") === "closed dead" && (
                  <>
                    <FormField control={logActivityForm.control} name="deadReason" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Reason Lead is Dead <span className="text-destructive">*</span></FormLabel>
                        <Select onValueChange={v => field.onChange(v as DeadReasonCode)} value={field.value ?? ""}>
                          <FormControl><SelectTrigger><SelectValue placeholder="Select reason" /></SelectTrigger></FormControl>
                          <SelectContent>
                            {DEAD_REASON_CODES.map(code => (
                              <SelectItem key={code} value={code}>{DEAD_REASON_LABELS[code]}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )} />
                    {logActivityForm.watch("deadReason") === "other" && (
                      <FormField control={logActivityForm.control} name="deadReasonNote" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Describe reason <span className="text-destructive">*</span></FormLabel>
                          <FormControl><Input placeholder="Explain why this lead is dead..." {...field} value={field.value ?? ""} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    )}
                  </>
                )}
                <DialogFooter className="pt-1">
                  <Button type="button" variant="outline" onClick={() => setLogActivityOpen(false)}>Cancel</Button>
                  <Button type="submit" disabled={createActivityLog.isPending || advanceStage.isPending}>
                    {createActivityLog.isPending || advanceStage.isPending
                      ? "Saving..."
                      : logActivityForm.watch("nextStage")
                        ? "Log & Advance Stage"
                        : "Log Activity"}
                  </Button>
                </DialogFooter>
              </form>
            </Form>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add Reminder dialog */}
      <Dialog open={addReminderOpen} onOpenChange={open => { setAddReminderOpen(open); if (!open) { setReminderTitle(""); setReminderDueDate(""); setReminderType("follow_up"); }}}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Add Reminder</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">Title</label>
              <Input className="mt-1" value={reminderTitle} onChange={e => setReminderTitle(e.target.value)} placeholder="e.g. Follow up with client" />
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
              createReminder.mutate({ data: { title: reminderTitle, dueDate: new Date(reminderDueDate).toISOString(), type: reminderType as "follow_up" | "call" | "meeting" | "task", referralId: id } }, {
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
              <div className="rounded-md bg-muted/40 border border-border px-3 py-2.5 text-xs text-muted-foreground">
                To assign or reassign an agent, use the <span className="font-semibold text-foreground">Assign Agent</span> / <span className="font-semibold text-foreground">Reassign</span> panel on the referral page (with brand and office filters).
              </div>
              <FormField control={editForm.control} name="tenureMonths" render={({ field }) => (
                <FormItem><FormLabel>Tenure (months)</FormLabel>
                  <FormControl><Input type="number" min={1} max={120} {...field} value={field.value ?? 24} onChange={e => field.onChange(e.target.value === "" ? 24 : Number(e.target.value))} /></FormControl>
                  <FormMessage /></FormItem>
              )} />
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

      {/* Send Acceptance dialog */}
      <Dialog open={sendAcceptanceOpen} onOpenChange={v => { setSendAcceptanceOpen(v); if (!v) setAcceptanceDelivery("sms"); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Send Acceptance Request</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <p className="text-sm text-muted-foreground">
              The agent will receive a link to review client details, fee breakdown, tenure terms, and sign electronically.
            </p>

            {/* Delivery picker */}
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">Send via</p>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { key: "sms", label: "SMS", Icon: MessageCircle, avail: agentHasPhone, hint: agentHasPhone ? assignedAgent?.phone : "No phone on file" },
                  { key: "email", label: "Email", Icon: Mail, avail: agentHasEmail, hint: agentHasEmail ? assignedAgent?.email : "No email on file" },
                  { key: "link", label: "Copy Link", Icon: Copy, avail: true, hint: "Copy to clipboard" },
                ] as const).map(({ key, label, Icon, avail, hint }) => (
                  <button
                    key={key}
                    type="button"
                    disabled={!avail}
                    onClick={() => setAcceptanceDelivery(key)}
                    className={`flex flex-col items-center gap-1.5 py-3 px-2 rounded-lg border-2 text-xs font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                      acceptanceDelivery === key
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border text-muted-foreground hover:border-primary/40"
                    }`}
                    title={hint ?? ""}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                  </button>
                ))}
              </div>
              {acceptanceDelivery === "sms" && assignedAgent?.phone && (
                <p className="text-xs text-muted-foreground mt-1.5">To: {assignedAgent.phone}</p>
              )}
              {acceptanceDelivery === "email" && assignedAgent?.email && (
                <p className="text-xs text-muted-foreground mt-1.5">To: {assignedAgent.email}</p>
              )}
              {acceptanceDelivery === "link" && (
                <p className="text-xs text-muted-foreground mt-1.5">Link will be copied to your clipboard</p>
              )}
            </div>

            <div>
              <label className="text-sm font-medium">Tenure (months)</label>
              <Input
                type="number"
                min={1}
                max={120}
                className="mt-1"
                value={acceptanceTenure}
                onChange={e => setAcceptanceTenure(Number(e.target.value) || 24)}
              />
              <p className="text-xs text-muted-foreground mt-1">How long the agent is bound to refer clients to you (default 24 months).</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSendAcceptanceOpen(false)}>Cancel</Button>
            <Button
              onClick={onSendAcceptance}
              disabled={sendAcceptance.isPending || !referral.agentId || (acceptanceDelivery === "sms" && !agentHasPhone) || (acceptanceDelivery === "email" && !agentHasEmail)}
              data-testid="button-confirm-send-acceptance"
            >
              {sendAcceptance.isPending ? "Sending…"
                : acceptanceDelivery === "sms" ? "Send via SMS"
                : acceptanceDelivery === "email" ? "Send via Email"
                : "Copy Link"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Client Info edit dialog */}
      <Dialog open={clientInfoEditOpen} onOpenChange={setClientInfoEditOpen}>
        <DialogContent className="sm:max-w-lg max-h-[88vh] flex flex-col">
          <DialogHeader className="shrink-0"><DialogTitle>Edit Client Information</DialogTitle></DialogHeader>
          <div className="overflow-y-auto flex-1 pr-1">
            <Form {...clientInfoForm}>
              <form onSubmit={clientInfoForm.handleSubmit(onClientInfoEdit)} className="space-y-3 pb-2">
                <div className="grid grid-cols-2 gap-3">
                  <FormField control={clientInfoForm.control} name="clientFirstName" render={({ field }) => (
                    <FormItem><FormLabel>First Name</FormLabel><FormControl><Input {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField control={clientInfoForm.control} name="clientLastName" render={({ field }) => (
                    <FormItem><FormLabel>Last Name</FormLabel><FormControl><Input {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                  )} />
                </div>
                <FormField control={clientInfoForm.control} name="partnerName" render={({ field }) => (
                  <FormItem><FormLabel>Partner / Co-Buyer Name <span className="text-muted-foreground font-normal">(optional)</span></FormLabel><FormControl><Input placeholder="Partner's full name" {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                )} />
                <div className="grid grid-cols-2 gap-3">
                  <FormField control={clientInfoForm.control} name="clientPhone" render={({ field }) => (
                    <FormItem><FormLabel>Phone</FormLabel><FormControl><Input type="tel" {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField control={clientInfoForm.control} name="clientEmail" render={({ field }) => (
                    <FormItem><FormLabel>Email</FormLabel><FormControl><Input type="email" {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                  )} />
                </div>
                <FormField control={clientInfoForm.control} name="clientType" render={({ field }) => (
                  <FormItem><FormLabel>Buyer or Seller</FormLabel>
                    <Select onValueChange={v => field.onChange(v === "none" ? null : v)} value={field.value ?? "none"}>
                      <FormControl><SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="none">Not specified</SelectItem>
                        <SelectItem value="buyer">Buyer</SelectItem>
                        <SelectItem value="seller">Seller</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )} />
                {clientInfoForm.watch("clientType") === "seller" && (
                  <FormField control={clientInfoForm.control} name="propertyAddress" render={({ field }) => (
                    <FormItem><FormLabel>Property Address</FormLabel><FormControl><Input placeholder="123 Main St, City, State 00000" {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                  )} />
                )}
                {clientInfoForm.watch("clientType") === "buyer" && (
                  <FormField control={clientInfoForm.control} name="desiredArea" render={({ field }) => (
                    <FormItem><FormLabel>Desired Area / Neighborhood</FormLabel><FormControl><Input placeholder="e.g. Downtown, Eastside, zip code..." {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                  )} />
                )}
                <div className="grid grid-cols-2 gap-3">
                  <FormField control={clientInfoForm.control} name="priceRangeMin" render={({ field }) => (
                    <FormItem><FormLabel>Price Range Min ($)</FormLabel><FormControl><Input type="number" {...field} value={field.value ?? ""} onChange={e => field.onChange(e.target.value === "" ? null : Number(e.target.value))} /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField control={clientInfoForm.control} name="priceRangeMax" render={({ field }) => (
                    <FormItem><FormLabel>Price Range Max ($)</FormLabel><FormControl><Input type="number" {...field} value={field.value ?? ""} onChange={e => field.onChange(e.target.value === "" ? null : Number(e.target.value))} /></FormControl><FormMessage /></FormItem>
                  )} />
                </div>
                <DialogFooter className="pt-1">
                  <Button type="button" variant="outline" onClick={() => setClientInfoEditOpen(false)}>Cancel</Button>
                  <Button type="submit" disabled={updateReferral.isPending}>{updateReferral.isPending ? "Saving..." : "Save"}</Button>
                </DialogFooter>
              </form>
            </Form>
          </div>
        </DialogContent>
      </Dialog>

      {/* Decline assignment dialog */}
      <Dialog open={declineOpen} onOpenChange={open => { setDeclineOpen(open); if (!open) setDeclineReason(""); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Decline Assignment</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">This will unassign the agent and log the decline. Please provide a reason.</p>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Reason <span className="text-red-500">*</span></label>
              <textarea
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-ring"
                rows={3}
                placeholder="e.g. Outside my service area, not available..."
                value={declineReason}
                onChange={e => setDeclineReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeclineOpen(false)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={!declineReason.trim() || declineAssignment.isPending}
              onClick={() => {
                declineAssignment.mutate({ id, data: { agentId: referral.agentId!, reason: declineReason.trim() } }, {
                  onSuccess: () => {
                    queryClient.invalidateQueries({ queryKey: getGetReferralQueryKey(id) });
                    queryClient.invalidateQueries({ queryKey: getListAssignmentHistoryQueryKey(id) });
                    queryClient.invalidateQueries({ queryKey: getGetNotificationUnreadCountQueryKey() });
                    setDeclineOpen(false);
                    setDeclineReason("");
                    toast({ title: "Assignment declined" });
                  },
                  onError: () => toast({ title: "Failed to decline", variant: "destructive" }),
                });
              }}
            >
              {declineAssignment.isPending ? "Declining..." : "Decline Assignment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Accounting Sheet Email Dialog */}
      <Dialog open={accountingSheetOpen} onOpenChange={open => { setAccountingSheetOpen(open); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="w-4 h-4" /> Send Accounting Sheet
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              This will email a full accounting sheet for <span className="font-medium text-foreground">{referral?.title}</span> to the specified recipients.
            </p>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
                Recipients <span className="text-red-500">*</span>
                <span className="ml-1 font-normal text-muted-foreground">(comma-separated)</span>
              </label>
              <textarea
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-ring font-mono"
                rows={3}
                placeholder="agent@example.com, accounting@example.com"
                value={sheetRecipients}
                onChange={e => setSheetRecipients(e.target.value)}
              />
            </div>
            <div className="bg-muted/50 rounded-md px-3 py-2 text-xs text-muted-foreground space-y-0.5">
              <p className="font-medium text-foreground/70 mb-1">Email will include:</p>
              <p>• Agent &amp; office information</p>
              <p>• Client details &amp; transaction address</p>
              <p>• Financial breakdown (sale price, commissions, referral fees)</p>
              <p>• Closing dates &amp; service companies</p>
              {referral?.specialInstructions && <p>• Special instructions</p>}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAccountingSheetOpen(false)}>Cancel</Button>
            <Button
              disabled={!sheetRecipients.trim() || sendAccountingSheet.isPending}
              onClick={() => {
                const recipients = sheetRecipients.split(",").map(e => e.trim()).filter(Boolean);
                if (!recipients.length) return;
                sendAccountingSheet.mutate(
                  { data: { referralId: id, recipients } },
                  {
                    onSuccess: () => {
                      setAccountingSheetOpen(false);
                      toast({ title: "Accounting sheet sent", description: `Sent to ${recipients.join(", ")}` });
                    },
                    onError: (err: any) => {
                      toast({ title: "Failed to send", description: err?.message ?? "An error occurred", variant: "destructive" });
                    },
                  }
                );
              }}
            >
              {sendAccountingSheet.isPending ? "Sending…" : "Send Email"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete referral?</AlertDialogTitle>
            <AlertDialogDescription>This will permanently delete "{referral.title}".</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Referral Meta edit dialog */}
      <Dialog open={referralMetaOpen} onOpenChange={setReferralMetaOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit Referral Details</DialogTitle></DialogHeader>
          <Form {...referralMetaForm}>
            <form onSubmit={referralMetaForm.handleSubmit(onSaveReferralMeta)} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <FormField control={referralMetaForm.control} name="leadSource" render={({ field }) => (
                  <FormItem><FormLabel>Lead Source</FormLabel>
                    <Select onValueChange={v => field.onChange(v === "none" ? null : v)} value={field.value ?? "none"}>
                      <FormControl><SelectTrigger><SelectValue placeholder="Select source" /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="none">Not specified</SelectItem>
                        {LEAD_SOURCES.map(s => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <FormMessage /></FormItem>
                )} />
                <FormField control={referralMetaForm.control} name="leadType" render={({ field }) => (
                  <FormItem><FormLabel>Lead Type</FormLabel>
                    <Select onValueChange={v => field.onChange(v === "none" ? null : v)} value={field.value ?? "none"}>
                      <FormControl><SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="none">Not specified</SelectItem>
                        <SelectItem value="buyer">Buyer</SelectItem>
                        <SelectItem value="seller">Seller</SelectItem>
                        <SelectItem value="renter">Renter</SelectItem>
                        <SelectItem value="relocation">Relocation</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage /></FormItem>
                )} />
              </div>
              <FormField control={referralMetaForm.control} name="feePercent" render={({ field }) => (
                <FormItem><FormLabel>Referral Fee %</FormLabel>
                  <FormControl>
                    <Input type="number" step="0.01" min="0" max="100" placeholder="e.g. 25"
                      {...field} value={field.value ?? ""}
                      onChange={e => field.onChange(e.target.value === "" ? null : Number(e.target.value))} />
                  </FormControl>
                  <FormMessage /></FormItem>
              )} />
              <div className="grid grid-cols-2 gap-3">
                <FormField control={referralMetaForm.control} name="originMarket" render={({ field }) => (
                  <FormItem><FormLabel>Origin Market</FormLabel>
                    <FormControl><Input placeholder="e.g. Boise, ID" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage /></FormItem>
                )} />
                <FormField control={referralMetaForm.control} name="destinationMarket" render={({ field }) => (
                  <FormItem><FormLabel>Destination Market</FormLabel>
                    <FormControl><Input placeholder="e.g. Spokane, WA" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage /></FormItem>
                )} />
              </div>
              <FormField control={referralMetaForm.control} name="timeline" render={({ field }) => (
                <FormItem><FormLabel>Timeline</FormLabel>
                  <FormControl><Input placeholder="e.g. 30–60 days, Immediate, Spring 2026" {...field} value={field.value ?? ""} /></FormControl>
                  <FormMessage /></FormItem>
              )} />
              <div className="pt-1 border-t border-border">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Key Dates</p>
                <div className="grid grid-cols-2 gap-3">
                  <FormField control={referralMetaForm.control} name="receivedAt" render={({ field }) => (
                    <FormItem><FormLabel>Received</FormLabel><FormControl><Input type="date" {...field} value={field.value ?? ""} /></FormControl></FormItem>
                  )} />
                  <FormField control={referralMetaForm.control} name="assignedAt" render={({ field }) => (
                    <FormItem><FormLabel>Assigned</FormLabel><FormControl><Input type="date" {...field} value={field.value ?? ""} /></FormControl></FormItem>
                  )} />
                  <FormField control={referralMetaForm.control} name="firstContactAt" render={({ field }) => (
                    <FormItem><FormLabel>First Contact</FormLabel><FormControl><Input type="date" {...field} value={field.value ?? ""} /></FormControl></FormItem>
                  )} />
                  <FormField control={referralMetaForm.control} name="acceptedAt" render={({ field }) => (
                    <FormItem><FormLabel>Accepted</FormLabel><FormControl><Input type="date" {...field} value={field.value ?? ""} /></FormControl></FormItem>
                  )} />
                  <FormField control={referralMetaForm.control} name="projectedCloseDate" render={({ field }) => (
                    <FormItem><FormLabel>Projected Close</FormLabel><FormControl><Input type="date" {...field} value={field.value ?? ""} /></FormControl></FormItem>
                  )} />
                  <FormField control={referralMetaForm.control} name="deadDate" render={({ field }) => (
                    <FormItem><FormLabel>Dead Date</FormLabel><FormControl><Input type="date" {...field} value={field.value ?? ""} /></FormControl></FormItem>
                  )} />
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setReferralMetaOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={updateReferral.isPending}>{updateReferral.isPending ? "Saving…" : "Save"}</Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>



      {/* Request Update dialog */}
      <Dialog open={requestUpdateOpen} onOpenChange={v => { setRequestUpdateOpen(v); if (!v) setUpdateDelivery("link"); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Request Progress Update</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <p className="text-sm text-muted-foreground">
              Send <span className="font-medium text-foreground">{referral.agentName}</span> a link to a structured update form.
            </p>

            {/* Delivery picker */}
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">Send via</p>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { key: "link", label: "Copy Link", Icon: Copy, avail: true, hint: "Copy to clipboard" },
                  { key: "sms", label: "SMS", Icon: MessageCircle, avail: agentHasPhone, hint: agentHasPhone ? assignedAgent?.phone : "No phone on file" },
                  { key: "email", label: "Email", Icon: Mail, avail: agentHasEmail, hint: agentHasEmail ? assignedAgent?.email : "No email on file" },
                ] as const).map(({ key, label, Icon, avail, hint }) => (
                  <button
                    key={key}
                    type="button"
                    disabled={!avail}
                    onClick={() => setUpdateDelivery(key)}
                    className={`flex flex-col items-center gap-1.5 py-3 px-2 rounded-lg border-2 text-xs font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                      updateDelivery === key
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border text-muted-foreground hover:border-primary/40"
                    }`}
                    title={hint ?? ""}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                  </button>
                ))}
              </div>
              {updateDelivery === "sms" && assignedAgent?.phone && (
                <p className="text-xs text-muted-foreground mt-1.5">To: {assignedAgent.phone}</p>
              )}
              {updateDelivery === "email" && assignedAgent?.email && (
                <p className="text-xs text-muted-foreground mt-1.5">To: {assignedAgent.email}</p>
              )}
              {updateDelivery === "link" && (
                <p className="text-xs text-muted-foreground mt-1.5">Link will be copied to your clipboard</p>
              )}
            </div>
          </div>
          <Form {...requestUpdateForm}>
            <form onSubmit={requestUpdateForm.handleSubmit(onRequestUpdate)} className="space-y-4">
              {updateDelivery === "link" && (
                <FormField control={requestUpdateForm.control} name="message" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Message to agent (optional)</FormLabel>
                    <FormControl>
                      <Textarea
                        {...field}
                        rows={3}
                        data-testid="input-update-request-message"
                        placeholder="e.g. Please provide an update on the current status and any blockers you're facing..."
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setRequestUpdateOpen(false)}>Cancel</Button>
                <Button
                  data-testid="button-create-update-request"
                  type="submit"
                  disabled={createUpdateRequest.isPending || sendUpdateSms.isPending || sendUpdateEmail.isPending}
                >
                  {(createUpdateRequest.isPending || sendUpdateSms.isPending || sendUpdateEmail.isPending) ? "Sending…"
                    : updateDelivery === "link" ? "Copy Link"
                    : updateDelivery === "sms" ? "Send via SMS"
                    : "Send via Email"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Overwrite Confirmation Dialog */}
      <AlertDialog open={overwriteConfirmOpen} onOpenChange={setOverwriteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Overwrite existing fee?</AlertDialogTitle>
            <AlertDialogDescription>
              This referral already has a fee of{" "}
              <strong>
                {existingFeeAmount != null
                  ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(existingFeeAmount)
                  : "a non-zero amount"}
              </strong>. Saving will recalculate and overwrite it with the new values. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => { setOverwriteConfirmOpen(false); setPendingClosingData(null); }}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={onConfirmOverwrite}
              disabled={closeReferral.isPending}
              data-testid="button-confirm-overwrite-fee"
            >
              {closeReferral.isPending ? "Saving..." : "Yes, overwrite"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Combined Financials Dialog — Transaction Details + Commission & Fees in two tabs */}
      <Dialog open={financialsOpen} onOpenChange={setFinancialsOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Financials</DialogTitle>
          </DialogHeader>

          {/* Tab switcher */}
          <div className="flex gap-1 p-1 bg-muted rounded-lg">
            <button type="button"
              onClick={() => setFinancialsTab("transaction")}
              className={`flex-1 py-1.5 px-3 rounded-md text-xs font-medium transition-colors ${financialsTab === "transaction" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              Transaction Details
            </button>
            <button type="button"
              onClick={() => setFinancialsTab("commission")}
              className={`flex-1 py-1.5 px-3 rounded-md text-xs font-medium transition-colors ${financialsTab === "commission" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              Commission &amp; Fees
            </button>
          </div>

          {/* Tab: Transaction Details */}
          {financialsTab === "transaction" && (
            <Form {...transactionForm}>
              <form onSubmit={transactionForm.handleSubmit(onSaveTransaction)} className="space-y-4">
                <FormField control={transactionForm.control} name="transactionAddress" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Transaction Address</FormLabel>
                    <FormControl><Input placeholder="e.g. 935 NW Bryant St, Pullman, WA 99163" {...field} value={field.value ?? ""} /></FormControl>
                  </FormItem>
                )} />
                <div className="grid grid-cols-2 gap-3">
                  <FormField control={transactionForm.control} name="fileNumber" render={({ field }) => (
                    <FormItem><FormLabel>File #</FormLabel><FormControl><Input placeholder="e.g. 6969" {...field} value={field.value ?? ""} /></FormControl></FormItem>
                  )} />
                  <FormField control={transactionForm.control} name="referralType" render={({ field }) => (
                    <FormItem><FormLabel>Referral Type</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value ?? ""}>
                        <FormControl><SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger></FormControl>
                        <SelectContent>
                          <SelectItem value="Out-List">Out-List</SelectItem>
                          <SelectItem value="Out-Buyer">Out-Buyer</SelectItem>
                          <SelectItem value="In-List">In-List</SelectItem>
                          <SelectItem value="In-Buyer">In-Buyer</SelectItem>
                          <SelectItem value="Broker to Broker">Broker to Broker</SelectItem>
                          <SelectItem value="Other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )} />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <FormField control={transactionForm.control} name="contractDate" render={({ field }) => (
                    <FormItem><FormLabel>Contract Date</FormLabel><FormControl><Input type="date" {...field} value={field.value ?? ""} /></FormControl></FormItem>
                  )} />
                  <FormField control={transactionForm.control} name="estClosingDate" render={({ field }) => (
                    <FormItem><FormLabel>Est. Closing</FormLabel><FormControl><Input type="date" {...field} value={field.value ?? ""} /></FormControl></FormItem>
                  )} />
                  <FormField control={transactionForm.control} name="w9OnFile" render={({ field }) => (
                    <FormItem><FormLabel>W-9 on File</FormLabel>
                      <Select
                        onValueChange={v => field.onChange(v === "yes" ? true : v === "no" ? false : null)}
                        value={field.value === true ? "yes" : field.value === false ? "no" : "unknown"}
                      >
                        <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>
                          <SelectItem value="unknown">Unknown</SelectItem>
                          <SelectItem value="yes">Yes</SelectItem>
                          <SelectItem value="no">No</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )} />
                </div>
                <FormField control={transactionForm.control} name="listPrice" render={({ field }) => (
                  <FormItem><FormLabel>List Price ($)</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.01" min="0" placeholder="0.00"
                        {...field} value={field.value ?? ""}
                        onChange={e => field.onChange(e.target.value === "" ? null : Number(e.target.value))} />
                    </FormControl>
                  </FormItem>
                )} />
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Service Companies</p>
                  <div className="grid grid-cols-2 gap-3">
                    <FormField control={transactionForm.control} name="preferredMortgageCo" render={({ field }) => (
                      <FormItem><FormLabel>Preferred Mortgage Co</FormLabel><FormControl><Input {...field} value={field.value ?? ""} /></FormControl></FormItem>
                    )} />
                    <FormField control={transactionForm.control} name="actualMortgageCo" render={({ field }) => (
                      <FormItem><FormLabel>Actual Mortgage Co</FormLabel><FormControl><Input {...field} value={field.value ?? ""} /></FormControl></FormItem>
                    )} />
                    <FormField control={transactionForm.control} name="preferredTitleCo" render={({ field }) => (
                      <FormItem><FormLabel>Preferred Title Co</FormLabel><FormControl><Input {...field} value={field.value ?? ""} /></FormControl></FormItem>
                    )} />
                    <FormField control={transactionForm.control} name="actualTitleCo" render={({ field }) => (
                      <FormItem><FormLabel>Actual Title Co</FormLabel><FormControl><Input {...field} value={field.value ?? ""} /></FormControl></FormItem>
                    )} />
                    <FormField control={transactionForm.control} name="preferredEscrowCo" render={({ field }) => (
                      <FormItem><FormLabel>Preferred Escrow Co</FormLabel><FormControl><Input {...field} value={field.value ?? ""} /></FormControl></FormItem>
                    )} />
                    <FormField control={transactionForm.control} name="actualEscrowCo" render={({ field }) => (
                      <FormItem><FormLabel>Actual Escrow Co</FormLabel><FormControl><Input {...field} value={field.value ?? ""} /></FormControl></FormItem>
                    )} />
                  </div>
                </div>
                <FormField control={transactionForm.control} name="specialInstructions" render={({ field }) => (
                  <FormItem><FormLabel>Special Instructions</FormLabel>
                    <FormControl><Textarea rows={2} {...field} value={field.value ?? ""} /></FormControl>
                  </FormItem>
                )} />
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setFinancialsOpen(false)}>Cancel</Button>
                  <Button type="submit" disabled={updateReferral.isPending}>
                    {updateReferral.isPending ? "Saving..." : "Save Transaction Details"}
                  </Button>
                </DialogFooter>
              </form>
            </Form>
          )}

          {/* Tab: Commission & Fees */}
          {financialsTab === "commission" && (
            <form onSubmit={closingDetailsForm.handleSubmit(onSaveClosingDetails)} className="space-y-4">
              {/* Sale Price */}
              <div>
                <label className="text-xs font-medium text-muted-foreground">Sale / Transaction Price ($) *</label>
                <Input
                  type="number" step="0.01" min="0" className="mt-1 h-9"
                  placeholder="e.g. 450000"
                  {...closingDetailsForm.register("salePrice", { valueAsNumber: true })}
                />
                {closingDetailsForm.formState.errors.salePrice && (
                  <p className="text-xs text-destructive mt-0.5">{closingDetailsForm.formState.errors.salePrice.message}</p>
                )}
              </div>

              {/* Commission grid */}
              <div className="rounded-lg border border-border overflow-hidden">
                <div className="bg-muted px-3 py-2 border-b border-border">
                  <p className="text-xs font-semibold text-foreground uppercase tracking-wider">Commission Percentages</p>
                </div>
                <div className="p-3 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-muted-foreground">Gross Commission %</label>
                      <Input type="number" step="0.001" min="0" max="100" className="mt-0.5 h-8 text-xs"
                        {...closingDetailsForm.register("grossCommissionPercent", { valueAsNumber: true })} />
                      {closingGrossAmt != null && (
                        <p className="text-xs text-muted-foreground mt-0.5">= {fmt(closingGrossAmt)}</p>
                      )}
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground">Transaction Commission %</label>
                      <Input type="number" step="0.001" min="0" max="100" className="mt-0.5 h-8 text-xs"
                        {...closingDetailsForm.register("transactionCommissionPercent", { valueAsNumber: true })} />
                      {closingTransAmt != null && (
                        <p className="text-xs text-muted-foreground mt-0.5">= {fmt(closingTransAmt)}</p>
                      )}
                    </div>
                  </div>

                  {/* Referral Fee 1 */}
                  <div className="rounded border border-primary/20 bg-primary/5 p-3 space-y-2">
                    <p className="text-xs font-semibold text-foreground uppercase tracking-wider">Referral Fee 1</p>
                    {referral.feePercent != null && (
                      <p className="text-xs text-primary/80 font-medium flex items-center gap-1">
                        <span>Agreed rate:</span>
                        <strong>{referral.feePercent}%</strong>
                        <span className="text-muted-foreground font-normal">— pre-filled below</span>
                      </p>
                    )}
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-xs font-medium text-foreground">Fee % *</label>
                        <Input type="number" step="0.001" min="0" max="100" className="mt-0.5 h-8 text-xs"
                          {...closingDetailsForm.register("referralFeePercent", { valueAsNumber: true })} />
                        {closingRefAmt != null && (
                          <p className="text-xs font-semibold text-primary mt-0.5">= {fmt(closingRefAmt)}</p>
                        )}
                      </div>
                      <div>
                        <label className="text-xs font-medium text-foreground">Written To *</label>
                        <Input className="mt-0.5 h-8 text-xs" placeholder="Payee name"
                          {...closingDetailsForm.register("payableTo")} />
                        {closingDetailsForm.formState.errors.payableTo && (
                          <p className="text-xs text-destructive mt-0.5">{closingDetailsForm.formState.errors.payableTo.message}</p>
                        )}
                      </div>
                      <div>
                        <label className="text-xs font-medium text-foreground">Pay To Address</label>
                        <Input className="mt-0.5 h-8 text-xs" placeholder="123 Main St"
                          {...closingDetailsForm.register("payToAddress")} />
                      </div>
                    </div>
                  </div>

                  {/* Referral Fee 2 */}
                  <div className="rounded border border-border bg-muted/30 p-3 space-y-2">
                    <p className="text-xs font-semibold text-foreground uppercase tracking-wider">Referral Fee 2 <span className="normal-case font-normal text-muted-foreground">(optional — second source)</span></p>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-xs text-muted-foreground">Fee %</label>
                        <Input type="number" step="0.001" min="0" max="100" className="mt-0.5 h-8 text-xs"
                          {...closingDetailsForm.register("referralFeePercent2", { valueAsNumber: true })} />
                        {closingRefAmt2 != null && (
                          <p className="text-xs font-semibold text-muted-foreground mt-0.5">= {fmt(closingRefAmt2)}</p>
                        )}
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground">Written To</label>
                        <Input className="mt-0.5 h-8 text-xs" placeholder="Payee name"
                          {...closingDetailsForm.register("payableTo2")} />
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground">Pay To Address</label>
                        <Input className="mt-0.5 h-8 text-xs" placeholder="123 Main St"
                          {...closingDetailsForm.register("payToAddress2")} />
                      </div>
                    </div>
                  </div>

                  {/* Upcharge */}
                  <div className="rounded border border-amber-200 bg-amber-50/50 p-3 space-y-2">
                    <p className="text-xs font-semibold text-foreground uppercase tracking-wider">Upcharge % <span className="normal-case font-normal text-muted-foreground">(optional — extra % of trans. commission to department)</span></p>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-xs text-muted-foreground">Upcharge %</label>
                        <Input type="number" step="0.001" min="0" max="100" className="mt-0.5 h-8 text-xs"
                          {...closingDetailsForm.register("upchargePercent", { valueAsNumber: true })} />
                        {closingUpchargeAmt != null && (
                          <p className="text-xs font-semibold text-amber-700 mt-0.5">= {fmt(closingUpchargeAmt)}</p>
                        )}
                      </div>
                      <div className="col-span-2 flex items-end">
                        <div>
                          <label className="text-xs text-muted-foreground">AGCI (net to company)</label>
                          <div className="mt-0.5 h-8 flex items-center px-2 rounded border border-border bg-muted text-xs font-bold">
                            {closingAgci != null ? fmt(closingAgci) : "—"}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Advance Stage */}
              {referral.stage !== "closed won" && (
                <div className="flex items-center gap-3 rounded-lg border border-green-200 bg-green-50 px-3 py-3">
                  <input
                    type="checkbox"
                    id="advanceStage"
                    className="w-4 h-4 rounded accent-primary"
                    {...closingDetailsForm.register("advanceStage")}
                  />
                  <label htmlFor="advanceStage" className="text-sm font-medium text-green-800 cursor-pointer select-none">
                    Mark referral as <strong>Closed Won</strong> and set status to "closed"
                  </label>
                </div>
              )}

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setFinancialsOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={closeReferral.isPending} data-testid="button-save-closing-details">
                  {closeReferral.isPending ? "Saving..." : "Save Commission & Fees"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Send Message to Client dialog */}
      <Dialog open={sendMsgOpen} onOpenChange={v => { setSendMsgOpen(v); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Send Message to Client</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            {/* Channel picker */}
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">Channel</p>
              <div className="grid grid-cols-2 gap-2">
                {(["email", "sms"] as const).map(ch => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setMsgChannel(ch)}
                    className={`flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${msgChannel === ch ? "border-primary bg-primary/5 text-primary" : "border-border bg-background text-muted-foreground hover:bg-muted"}`}
                  >
                    {ch === "email" ? <Mail className="w-3.5 h-3.5" /> : <MessageCircle className="w-3.5 h-3.5" />}
                    {ch === "email" ? "Email" : "SMS / Text"}
                  </button>
                ))}
              </div>
              {msgChannel === "email" && !referral?.clientEmail && (
                <p className="text-xs text-destructive mt-1.5">No email address on file for this client.</p>
              )}
              {msgChannel === "sms" && !referral?.clientPhone && (
                <p className="text-xs text-destructive mt-1.5">No phone number on file for this client.</p>
              )}
            </div>

            {/* Template picker */}
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">Template</p>
              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={msgTemplateId}
                onChange={e => {
                  const tpl = CLIENT_MESSAGE_TEMPLATES.find(t => t.id === e.target.value);
                  if (tpl) {
                    setMsgTemplateId(tpl.id);
                    const clientName = referral ? `${referral.clientFirstName ?? ""} ${referral.clientLastName ?? ""}`.trim() : "";
                    setMsgSubject(tpl.subject);
                    setMsgBody(tpl.body.replace(/\{clientName\}/g, clientName || "there"));
                  }
                }}
              >
                {CLIENT_MESSAGE_TEMPLATES.map(t => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </div>

            {/* Subject (email only) */}
            {msgChannel === "email" && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1.5">Subject</p>
                <input
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                  placeholder="Email subject"
                  value={msgSubject}
                  onChange={e => setMsgSubject(e.target.value)}
                />
              </div>
            )}

            {/* Body */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-xs font-medium text-muted-foreground">Message</p>
                {msgChannel === "sms" && (
                  <p className={`text-xs ${msgBody.length > 160 ? "text-amber-600" : "text-muted-foreground"}`}>{msgBody.length} chars</p>
                )}
              </div>
              <textarea
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring min-h-[140px] resize-y"
                placeholder="Type your message here..."
                value={msgBody}
                onChange={e => setMsgBody(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSendMsgOpen(false)}>Cancel</Button>
            <Button
              disabled={
                sendMessageToClient.isPending ||
                !msgBody.trim() ||
                (msgChannel === "email" && !referral?.clientEmail) ||
                (msgChannel === "sms" && !referral?.clientPhone)
              }
              onClick={() => {
                if (!referral) return;
                sendMessageToClient.mutate(
                  { id: referral.id, data: { channel: msgChannel, subject: msgChannel === "email" ? msgSubject || undefined : undefined, body: msgBody } },
                  {
                    onSuccess: () => {
                      queryClient.invalidateQueries({ queryKey: getListCommunicationsQueryKey({ referralId: id }) });
                      toast({ title: `${msgChannel === "email" ? "Email" : "SMS"} sent to client` });
                      setSendMsgOpen(false);
                    },
                    onError: (err: unknown) => {
                      const msg = (err as { message?: string })?.message ?? "Failed to send message";
                      toast({ title: msg, variant: "destructive" });
                    },
                  }
                );
              }}
            >
              {sendMessageToClient.isPending ? "Sending..." : `Send ${msgChannel === "email" ? "Email" : "SMS"}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
