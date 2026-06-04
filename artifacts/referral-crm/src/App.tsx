import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppLayout } from "@/components/layout/AppLayout";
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
import Reminders from "@/pages/Reminders";
import FollowUpPlans from "@/pages/FollowUpPlans";
import PendingAssignments from "@/pages/PendingAssignments";
import Reports from "@/pages/Reports";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

function Router() {
  return (
    <Switch>
      <Route path="/update/:token" component={AgentUpdateForm} />
      <Route path="/accept/:token" component={AgentAcceptanceForm} />
      <Route>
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
            <Route path="/settings" component={Settings} />
            <Route component={NotFound} />
          </Switch>
        </AppLayout>
      </Route>
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
