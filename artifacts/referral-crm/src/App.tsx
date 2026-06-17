import { useEffect } from "react";
import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppLayout } from "@/components/layout/AppLayout";
import { SessionProvider, useSession } from "@/context/SessionContext";
import NotFound from "@/pages/not-found";
import Dashboard from "@/pages/Dashboard";
import Contacts from "@/pages/Contacts";
import ContactDetail from "@/pages/ContactDetail";
import Referrals from "@/pages/Referrals";
import ReferralDetail from "@/pages/ReferralDetail";
import Communications from "@/pages/Communications";
import Finances from "@/pages/Finances";
import Settings from "@/pages/Settings";
import AgentUpdateForm from "@/pages/AgentUpdateForm";
import AgentAcceptanceForm from "@/pages/AgentAcceptanceForm";
import AgentFormFill from "@/pages/AgentFormFill";
import AgentLiveUpdateForm from "@/pages/AgentLiveUpdateForm";
import FormBuilder from "@/pages/FormBuilder";
import IntakeQueue from "@/pages/IntakeQueue";
import LeadPipeline from "@/pages/LeadPipeline";
import Reminders from "@/pages/Reminders";
import FollowUpPlans from "@/pages/FollowUpPlans";
import PendingAssignments from "@/pages/PendingAssignments";
import Reports from "@/pages/Reports";
import ReplyProcessing from "@/pages/ReplyProcessing";
import EmailParsers from "@/pages/EmailParsers";
import Login from "@/pages/Login";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

const AGENT_FORBIDDEN_PATHS = ["/contacts", "/finances", "/reports", "/settings", "/follow-up-plans", "/update-processing"];

function SessionGuard({ children }: { children: React.ReactNode }) {
  const { session, loading } = useSession();
  const [location, setLocation] = useLocation();

  useEffect(() => {
    if (loading) return;
    if (!session) {
      if (location !== "/login") setLocation("/login");
      return;
    }
    // Agent route guard: redirect agent away from admin-only pages
    if (session.role === "agent") {
      const isAdminPage = AGENT_FORBIDDEN_PATHS.some(p => location === p || location.startsWith(p + "/"));
      if (isAdminPage) {
        setLocation("/referrals");
      }
    }
  }, [loading, session, location, setLocation]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-sm text-muted-foreground">Loading…</div>
      </div>
    );
  }

  if (!session) {
    return null;
  }

  return <>{children}</>;
}

function Router() {
  return (
    <Switch>
      <Route path="/update/:token" component={AgentUpdateForm} />
      <Route path="/accept/:token" component={AgentAcceptanceForm} />
      <Route path="/form/:token" component={AgentFormFill} />
      <Route path="/live/:token" component={AgentLiveUpdateForm} />
      <Route path="/login" component={Login} />
      <Route>
        <SessionGuard>
          <AppLayout>
            <Switch>
              <Route path="/" component={Dashboard} />
              <Route path="/contacts" component={Contacts} />
              <Route path="/contacts/:id" component={ContactDetail} />
              <Route path="/referrals" component={Referrals} />
              <Route path="/referrals/:id" component={ReferralDetail} />
              <Route path="/communications" component={Communications} />
              <Route path="/reminders" component={Reminders} />
              <Route path="/follow-up-plans" component={FollowUpPlans} />
              <Route path="/notifications" component={PendingAssignments} />
              <Route path="/finances" component={Finances} />
              <Route path="/reports" component={Reports} />
              <Route path="/form-builder" component={FormBuilder} />
              <Route path="/intake" component={IntakeQueue} />
              <Route path="/leads" component={LeadPipeline} />
              <Route path="/update-processing" component={ReplyProcessing} />
              <Route path="/email-parsers" component={EmailParsers} />
              <Route path="/settings" component={Settings} />
              <Route component={NotFound} />
            </Switch>
          </AppLayout>
        </SessionGuard>
      </Route>
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <SessionProvider>
            <Router />
          </SessionProvider>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
