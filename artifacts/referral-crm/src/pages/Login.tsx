import { useState } from "react";
import { useLocation } from "wouter";
import { TrendingUp, Shield, User } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCreateSession } from "@workspace/api-client-react";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/context/SessionContext";
import { useToast } from "@/hooks/use-toast";

interface AgentOption { id: number; firstName: string; lastName: string; }

function useAgents() {
  return useQuery<AgentOption[]>({
    queryKey: ["session-agents"],
    queryFn: async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}api/session/agents`);
      if (!res.ok) throw new Error("Failed to load agents");
      return res.json() as Promise<AgentOption[]>;
    },
    staleTime: 60_000,
  });
}

function useAdminContacts() {
  return useQuery<AgentOption[]>({
    queryKey: ["session-admins"],
    queryFn: async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}api/session/admins`);
      if (!res.ok) throw new Error("Failed to load admin contacts");
      return res.json() as Promise<AgentOption[]>;
    },
    staleTime: 60_000,
  });
}

export default function Login() {
  const [, setLocation] = useLocation();
  const { refetch } = useSession();
  const { toast } = useToast();
  const createSession = useCreateSession();
  const { data: agents, isLoading: agentsLoading } = useAgents();
  const { data: adminContacts, isLoading: adminsLoading } = useAdminContacts();
  const [selectedAgent, setSelectedAgent] = useState<string>("");
  const [selectedAdmin, setSelectedAdmin] = useState<string>("");

  const hasAdminContacts = (adminContacts?.length ?? 0) > 0;

  function loginAdmin() {
    const contactId = selectedAdmin ? parseInt(selectedAdmin) : undefined;
    createSession.mutate({ data: { role: "admin", contactId } }, {
      onSuccess: () => {
        refetch();
        setLocation("/");
      },
      onError: () => toast({ title: "Login failed", variant: "destructive" }),
    });
  }

  function loginAgent() {
    if (!selectedAgent) {
      toast({ title: "Please select an agent", variant: "destructive" });
      return;
    }
    createSession.mutate({ data: { role: "agent", contactId: parseInt(selectedAgent) } }, {
      onSuccess: () => {
        refetch();
        setLocation("/");
      },
      onError: () => toast({ title: "Login failed", variant: "destructive" }),
    });
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="w-full max-w-md space-y-8">
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary mb-5 shadow-lg">
            <TrendingUp className="w-7 h-7 text-primary-foreground" />
          </div>
          <h1 className="text-2xl font-bold text-foreground">Tomlinson Leads</h1>
          <p className="text-muted-foreground text-sm mt-1.5">Referral CRM · Select your role to continue</p>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {/* Admin login */}
          {hasAdminContacts ? (
            <Card className="border-2 hover:border-primary/50 transition-colors">
              <CardContent className="pt-5 pb-5">
                <div className="flex items-start gap-4">
                  <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-primary/10 shrink-0">
                    <Shield className="w-5 h-5 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-foreground">Admin</p>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      Full access — view all referrals, agents, reports, and settings
                    </p>
                    <div className="flex gap-2 mt-3">
                      <Select value={selectedAdmin} onValueChange={setSelectedAdmin}>
                        <SelectTrigger className="flex-1">
                          <SelectValue placeholder={adminsLoading ? "Loading…" : "Select your name"} />
                        </SelectTrigger>
                        <SelectContent>
                          {(adminContacts ?? []).map(a => (
                            <SelectItem key={String(a.id)} value={String(a.id)}>
                              {a.firstName} {a.lastName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button onClick={loginAdmin} disabled={!selectedAdmin || createSession.isPending}>
                        {createSession.isPending ? "Signing in…" : "Sign in"}
                      </Button>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="border-2 hover:border-primary/50 transition-colors cursor-pointer group" onClick={loginAdmin}>
              <CardContent className="pt-5 pb-5">
                <div className="flex items-start gap-4">
                  <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-primary/10 group-hover:bg-primary/20 transition-colors shrink-0">
                    <Shield className="w-5 h-5 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-foreground">Admin</p>
                      {createSession.isPending && <span className="text-xs text-muted-foreground">Signing in…</span>}
                    </div>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      Full access — view all referrals, agents, reports, and settings
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Agent login */}
          <Card className="border-2 hover:border-primary/50 transition-colors">
            <CardContent className="pt-5 pb-5 space-y-3">
              <div className="flex items-start gap-4">
                <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-blue-500/10 shrink-0">
                  <User className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <p className="font-semibold text-foreground">Agent</p>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    Access your assigned referrals, log activity, and advance stages
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <Select value={selectedAgent} onValueChange={setSelectedAgent}>
                  <SelectTrigger className="flex-1">
                    <SelectValue placeholder={agentsLoading ? "Loading agents…" : "Select your name"} />
                  </SelectTrigger>
                  <SelectContent>
                    {(agents ?? []).map(a => (
                      <SelectItem key={String(a.id)} value={String(a.id)}>
                        {a.firstName} {a.lastName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button onClick={loginAgent} disabled={!selectedAgent || createSession.isPending}>
                  Sign in
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <p className="text-center text-xs text-muted-foreground">
          Tomlinson Real Estate Group · Internal CRM
        </p>
      </div>
    </div>
  );
}
