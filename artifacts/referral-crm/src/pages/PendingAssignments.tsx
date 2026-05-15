import { Link } from "wouter";
import { UserCheck, Clock, CheckCircle, ThumbsUp, ThumbsDown } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  useListNotifications,
  getListNotificationsQueryKey,
  useAcceptAssignment,
  useDeclineAssignment,
  getGetReferralQueryKey,
  getListAssignmentHistoryQueryKey,
  getGetNotificationUnreadCountQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

export default function PendingAssignments() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: notifications, isLoading } = useListNotifications(
    undefined,
    { query: { queryKey: getListNotificationsQueryKey() } },
  );
  const acceptAssignment = useAcceptAssignment();
  const declineAssignment = useDeclineAssignment();
  const [declineTarget, setDeclineTarget] = useState<{ id: number; agentId: number } | null>(null);
  const [declineReason, setDeclineReason] = useState("");

  const invalidate = (id: number) => {
    queryClient.invalidateQueries({ queryKey: getListNotificationsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetReferralQueryKey(id) });
    queryClient.invalidateQueries({ queryKey: getListAssignmentHistoryQueryKey(id) });
    queryClient.invalidateQueries({ queryKey: getGetNotificationUnreadCountQueryKey() });
  };

  return (
    <div className="p-6 space-y-5">
      <div>
        <h1 className="text-xl font-bold text-foreground">Pending Assignments</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Referrals assigned to agents but not yet accepted
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full rounded-lg" />)}</div>
      ) : !notifications?.length ? (
        <Card>
          <CardContent className="py-12 text-center">
            <CheckCircle className="w-8 h-8 text-green-500 mx-auto mb-3" />
            <p className="text-sm font-medium text-foreground">All caught up!</p>
            <p className="text-xs text-muted-foreground mt-1">No referrals are pending agent acceptance.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {notifications.map(item => {
            const daysAgo = item.assignedAt
              ? Math.floor((Date.now() - new Date(item.assignedAt).getTime()) / 86_400_000)
              : null;

            return (
              <div
                key={item.id}
                className="flex items-center gap-4 px-5 py-4 bg-card border border-card-border rounded-lg"
              >
                <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-amber-100 shrink-0">
                  <Clock className="w-4 h-4 text-amber-600" />
                </div>
                <Link href={`/referrals/${item.id}`} className="flex-1 min-w-0 cursor-pointer">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-foreground hover:underline">{item.title}</p>
                    {item.leadSource === "internet/e-commerce" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium border border-orange-300 bg-orange-50 text-orange-700">
                        Internet Lead
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1.5">
                    <UserCheck className="w-3 h-3" />
                    <span>{item.agentName ?? "Unknown agent"}</span>
                    {daysAgo !== null && (
                      <>
                        <span className="text-muted-foreground/40">·</span>
                        <span>Assigned {daysAgo === 0 ? "today" : `${daysAgo}d ago`}</span>
                      </>
                    )}
                  </p>
                </Link>
                <div className="flex gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs border-green-400 text-green-700 hover:bg-green-50"
                    disabled={acceptAssignment.isPending}
                    onClick={() => {
                      acceptAssignment.mutate({ id: item.id, data: { agentId: item.agentId } }, {
                        onSuccess: () => { invalidate(item.id); toast({ title: "Assignment accepted" }); },
                        onError: () => toast({ title: "Failed to accept", variant: "destructive" }),
                      });
                    }}
                  >
                    <ThumbsUp className="w-3 h-3 mr-1" /> Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs border-red-300 text-red-700 hover:bg-red-50"
                    onClick={() => { setDeclineTarget({ id: item.id, agentId: item.agentId }); setDeclineReason(""); }}
                  >
                    <ThumbsDown className="w-3 h-3 mr-1" /> Decline
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Decline dialog */}
      <Dialog
        open={declineTarget !== null}
        onOpenChange={open => { if (!open) { setDeclineTarget(null); setDeclineReason(""); } }}
      >

        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Decline Assignment</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">
              This will unassign the agent and log the decline. Please provide a reason.
            </p>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">
                Reason <span className="text-red-500">*</span>
              </label>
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
            <Button variant="outline" onClick={() => setDeclineTarget(null)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={!declineReason.trim() || declineAssignment.isPending}
              onClick={() => {
                if (declineTarget === null) return;
                declineAssignment.mutate({ id: declineTarget.id, data: { agentId: declineTarget.agentId, reason: declineReason.trim() } }, {
                  onSuccess: () => {
                    invalidate(declineTarget.id);
                    setDeclineTarget(null);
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
    </div>
  );
}
