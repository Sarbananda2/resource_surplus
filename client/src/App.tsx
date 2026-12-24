import { lazy, Suspense, useEffect } from "react";
import { Switch, Route } from "wouter";
import { ApiError, queryClient } from "./lib/queryClient";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/hooks/use-theme";
import { useAuth } from "@/hooks/use-auth";
import Landing from "@/pages/landing";
import NotFound from "@/pages/not-found";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import type { UserProfile, NgoProfile, DeliveryAgentProfile } from "@shared/schema";

// Loaded on demand, so that visitors only download the pages they open
const AuthPage = lazy(() => import("@/pages/auth-page"));
const RoleSelector = lazy(() => import("@/pages/role-selector"));
const DonorDashboard = lazy(() => import("@/pages/donor-dashboard"));
const NgoDashboard = lazy(() => import("@/pages/ngo-dashboard"));
const NgoOnboarding = lazy(() => import("@/pages/ngo-onboarding"));
const DeliveryAgentDashboard = lazy(() => import("@/pages/delivery-agent-dashboard"));
const DeliveryAgentOnboarding = lazy(() => import("@/pages/delivery-agent-onboarding"));
const AgentStatusPage = lazy(() => import("@/pages/agent-status"));
const JoinVolunteer = lazy(() => import("@/pages/join-volunteer"));
const ProfilePage = lazy(() => import("@/pages/profile"));
const StripeConnectReturn = lazy(() =>
  import("@/pages/stripe-connect-return").then((m) => ({ default: m.StripeConnectReturn })));
const StripeConnectRefresh = lazy(() =>
  import("@/pages/stripe-connect-return").then((m) => ({ default: m.StripeConnectRefresh })));

function PageLoader() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center" role="status" aria-label="Loading">
      <div className="space-y-4 w-64">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    </div>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="text-center space-y-4" role="alert">
        <h1 className="text-xl font-medium">We could not load your account</h1>
        <p className="text-muted-foreground">Please check your connection and try again.</p>
        <Button onClick={onRetry} data-testid="button-retry">Try again</Button>
      </div>
    </div>
  );
}

interface ProfileData {
  userProfile: UserProfile | null;
  ngoProfile?: NgoProfile | null;
  deliveryAgentProfile?: DeliveryAgentProfile | null;
}

function AppContent() {
  const { user, isLoading: authLoading, isAuthenticated, logout } = useAuth();

  const { data: profileData, isLoading: profileLoading, error: profileError, refetch: refetchProfile } = useQuery<ProfileData>({
    queryKey: ["/api/profile"],
    enabled: isAuthenticated,
    retry: false,
    // Applicants see the NGO's decision without reloading the page
    refetchInterval: (query) =>
      query.state.data?.deliveryAgentProfile?.approvalStatus === "pending" ? 30000 : false,
  });

  // The session ended on the server while the app still had the user
  const sessionEnded = isAuthenticated && profileError instanceof ApiError && profileError.status === 401;
  useEffect(() => {
    if (sessionEnded) logout();
  }, [sessionEnded, logout]);

  if (authLoading || (isAuthenticated && profileLoading) || sessionEnded) {
    return <PageLoader />;
  }

  if (isAuthenticated && profileError && !profileData) {
    return <LoadError onRetry={() => refetchProfile()} />;
  }

  if (!isAuthenticated || !user) {
    return <Landing />;
  }

  const userProfile = profileData?.userProfile;

  if (!userProfile) {
    return (
      <RoleSelector 
        onRoleSelected={() => refetchProfile()} 
      />
    );
  }

  if (userProfile.role === "ngo" && !userProfile.isOnboarded) {
    return <NgoOnboarding onComplete={() => refetchProfile()} />;
  }

  if (userProfile.role === "delivery_agent" && !userProfile.isOnboarded) {
    return <DeliveryAgentOnboarding onComplete={() => refetchProfile()} />;
  }

  switch (userProfile.role) {
    case "donor":
      return <DonorDashboard user={user} />;
    case "ngo":
      return <NgoDashboard user={user} />;
    case "delivery_agent": {
      const agentProfile = profileData?.deliveryAgentProfile;
      const needsStatusPage = !agentProfile?.affiliatedNgoId || agentProfile?.approvalStatus !== "approved";
      
      if (needsStatusPage) {
        return (
          <AgentStatusPage 
            user={user} 
            agentProfile={agentProfile || null} 
            onProfileUpdated={() => refetchProfile()} 
          />
        );
      }
      return <DeliveryAgentDashboard user={user} />;
    }
    default:
      return <NotFound />;
  }
}

function JoinWrapper() {
  const { user, isLoading } = useAuth();
  
  if (isLoading) {
    return <PageLoader />;
  }
  
  return <JoinVolunteer user={user || null} />;
}

function ProfileWrapper() {
  const { user, isLoading, isAuthenticated } = useAuth();

  if (isLoading) {
    return <PageLoader />;
  }

  if (!isAuthenticated || !user) {
    return <Landing />;
  }

  return <ProfilePage user={user} />;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <Toaster />
          <Suspense fallback={<PageLoader />}>
            <Switch>
              <Route path="/auth" component={AuthPage} />
              <Route path="/join/:code" component={JoinWrapper} />
              <Route path="/profile" component={ProfileWrapper} />
              <Route path="/ngo/stripe-connect/return" component={StripeConnectReturn} />
              <Route path="/ngo/stripe-connect/refresh" component={StripeConnectRefresh} />
              <Route path="/donor" component={AppContent} />
              <Route path="/ngo" component={AppContent} />
              <Route path="/delivery-agent" component={AppContent} />
              <Route path="/" component={AppContent} />
              <Route component={NotFound} />
            </Switch>
          </Suspense>
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
