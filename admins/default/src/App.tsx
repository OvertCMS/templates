import { BrowserRouter, HashRouter, Link, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { Toaster } from "sonner";
import { EmptyState } from "@/components/EmptyState";
import { RouteErrorBoundary } from "@/components/ErrorBoundary";
import { AppShell } from "@/components/layout/AppShell";
import { StepUpMfaProvider } from "@/components/StepUpMfaDialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { SiteProvider } from "@/contexts/SiteContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { CAPABILITIES, isUnrestrictedAccount, type Capability } from "@/lib/rbac";
import { AcceptInvitePage } from "@/pages/AcceptInvitePage";
import { AccountSecurityPage } from "@/pages/AccountSecurityPage";
import { AgentsPage } from "@/pages/AgentsPage";
import { ApiKeysPage } from "@/pages/ApiKeysPage";
import { AuthPage } from "@/pages/AuthPage";
import { ContentListPage } from "@/pages/ContentListPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { EntryEditorPage } from "@/pages/EntryEditorPage";
import { ForgotPasswordPage } from "@/pages/ForgotPasswordPage";
import { FormInboxPage } from "@/pages/FormInboxPage";
import { FormsPage } from "@/pages/FormsPage";
import { MediaLibraryPage } from "@/pages/MediaLibraryPage";
import { OperationsPage } from "@/pages/OperationsPage";
import { ResetPasswordPage } from "@/pages/ResetPasswordPage";
import { SchemaStudioPage } from "@/pages/SchemaStudioPage";
import { SiteSettingsPage } from "@/pages/SiteSettingsPage";
import { TeamPage } from "@/pages/TeamPage";
import { VisibilityPage } from "@/pages/VisibilityPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function FullPageLoader() {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-canvas p-6"
      aria-busy="true"
      aria-label="Loading OvertCMS"
    >
      <div className="flex flex-col items-center gap-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground shadow-sm">
          O
        </div>
        <div className="w-40 space-y-2">
          <Skeleton className="mx-auto h-2 w-full rounded-full" />
          <Skeleton className="mx-auto h-2 w-2/3 rounded-full" />
        </div>
      </div>
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <FullPageLoader />;
  if (!isAuthenticated) return <Navigate to="/auth" replace />;
  return <>{children}</>;
}

function RedirectIfAuthed({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <FullPageLoader />;
  if (isAuthenticated) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function RequireCapability({
  anyOf,
  unrestrictedOnly = false,
  children,
}: {
  anyOf: Capability[];
  /** Also require an account that isn't limited to specific collections (Core enforces the same). */
  unrestrictedOnly?: boolean;
  children: React.ReactNode;
}) {
  const { can, isLoading, user } = useAuth();
  if (isLoading) return <FullPageLoader />;
  const hasRole = anyOf.some((cap) => can(cap));
  const restricted = unrestrictedOnly && !isUnrestrictedAccount(user);
  const allowed = hasRole && !restricted;
  if (!allowed) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <EmptyState
          icon={Lock}
          title="You don't have access to this area"
          description={
            hasRole && restricted
              ? "Your account is limited to specific collections, and this section covers the whole site. Contact an administrator if you think this is a mistake."
              : "Your workspace role does not include permission to view or manage this section. Contact an administrator if you think this is a mistake."
          }
          action={
            <Button asChild variant="outline">
              <Link to="/">Back to Home</Link>
            </Button>
          }
        />
      </div>
    );
  }
  return <>{children}</>;
}

/**
 * Detects whether the Admin SPA is mounted under `/admin` (when sharing a domain
 * with a Hosted Client at `/`) or at the domain root `/`.
 */
export function detectAdminBasename(pathname?: string): string {
  const p = pathname ?? (typeof window !== "undefined" ? window.location.pathname : "");
  return p === "/admin" || p.startsWith("/admin/") ? "/admin" : "";
}

const IS_DEMO_MODE = import.meta.env.VITE_DEMO_MODE === "true";

function DemoBanner() {
  if (!IS_DEMO_MODE) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-border bg-muted/80 px-3 py-1.5 text-xs text-muted-foreground">
      <span>
        <strong className="font-medium text-foreground">Interactive Preview</strong> · Running with in-memory sample
        data (Acme Docs)
      </span>
      <a
        href="https://github.com/OvertCMS/templates/tree/main/admins/default"
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-foreground underline underline-offset-4 hover:opacity-80"
      >
        Use this template →
      </a>
    </div>
  );
}

function AppRouter({ children }: { children: React.ReactNode }) {
  if (IS_DEMO_MODE) {
    return <HashRouter>{children}</HashRouter>;
  }
  return <BrowserRouter basename={detectAdminBasename()}>{children}</BrowserRouter>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <DemoBanner />
          <AppRouter>
            <AuthProvider>
              <SiteProvider>
                <StepUpMfaProvider>
                  <RouteErrorBoundary>
                    <Routes>
                      <Route
                        path="/auth"
                        element={
                          <RedirectIfAuthed>
                            <AuthPage />
                          </RedirectIfAuthed>
                        }
                      />
                      <Route path="/accept-invite" element={<AcceptInvitePage />} />
                      {/* Public, like /accept-invite: reset emails link to {admin base}/reset-password?token=… */}
                      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                      <Route path="/reset-password" element={<ResetPasswordPage />} />

                      <Route
                        element={
                          <RequireAuth>
                            <AppShell />
                          </RequireAuth>
                        }
                      >
                        <Route index element={<DashboardPage />} />
                        <Route
                          path="settings"
                          element={
                            <RequireCapability anyOf={[CAPABILITIES.SITE_MANAGE, CAPABILITIES.ORG_MANAGE]}>
                              <SiteSettingsPage />
                            </RequireCapability>
                          }
                        />
                        <Route path="account" element={<AccountSecurityPage />} />
                        <Route
                          path="team"
                          element={
                            <RequireCapability anyOf={[CAPABILITIES.USER_MANAGE]}>
                              <TeamPage />
                            </RequireCapability>
                          }
                        />
                        <Route
                          path="agents"
                          element={
                            <RequireCapability anyOf={[CAPABILITIES.API_KEY_MANAGE]}>
                              <AgentsPage />
                            </RequireCapability>
                          }
                        />
                        <Route
                          path="api-keys"
                          element={
                            <RequireCapability anyOf={[CAPABILITIES.API_KEY_MANAGE]}>
                              <ApiKeysPage />
                            </RequireCapability>
                          }
                        />
                        <Route
                          path="schema"
                          element={
                            <RequireCapability anyOf={[CAPABILITIES.SCHEMA_MANAGE]}>
                              <SchemaStudioPage />
                            </RequireCapability>
                          }
                        />
                        <Route path="media" element={<MediaLibraryPage />} />
                        <Route
                          path="forms"
                          element={
                            <RequireCapability anyOf={[CAPABILITIES.FORM_READ]} unrestrictedOnly>
                              <RouteErrorBoundary>
                                <FormsPage />
                              </RouteErrorBoundary>
                            </RequireCapability>
                          }
                        />
                        <Route
                          path="forms/:formSlug"
                          element={
                            <RequireCapability anyOf={[CAPABILITIES.FORM_SUBMISSION_READ]} unrestrictedOnly>
                              <RouteErrorBoundary>
                                <FormInboxPage />
                              </RouteErrorBoundary>
                            </RequireCapability>
                          }
                        />
                        <Route path="content/:postType" element={<ContentListPage />} />
                        <Route path="content/:postType/new" element={<EntryEditorPage />} />
                        <Route path="content/:postType/:entryId" element={<EntryEditorPage />} />
                        <Route
                          path="visibility"
                          element={
                            <RequireCapability anyOf={[CAPABILITIES.SITE_MANAGE]}>
                              <VisibilityPage />
                            </RequireCapability>
                          }
                        />
                        <Route
                          path="operations"
                          element={
                            <RequireCapability anyOf={[CAPABILITIES.SITE_MANAGE, CAPABILITIES.AUDIT_READ]}>
                              <OperationsPage />
                            </RequireCapability>
                          }
                        />
                        <Route path="*" element={<Navigate to="/" replace />} />
                      </Route>
                    </Routes>
                  </RouteErrorBoundary>
                  <Toaster
                    position="bottom-right"
                    toastOptions={{
                      classNames: {
                        toast:
                          "!rounded-lg !border !border-border !bg-popover !text-popover-foreground !shadow-popover !font-sans !text-sm !gap-2.5 !px-3.5 !py-3",
                        title: "!font-medium !text-foreground",
                        description: "!text-muted-foreground",
                        actionButton: "!bg-primary !text-primary-foreground !rounded-md !text-xs !font-medium",
                        cancelButton: "!bg-muted !text-foreground !rounded-md !text-xs",
                        success: "[&_[data-icon]]:!text-success",
                        error: "[&_[data-icon]]:!text-destructive",
                        warning: "[&_[data-icon]]:!text-warning",
                        info: "[&_[data-icon]]:!text-info",
                      },
                    }}
                  />
                </StepUpMfaProvider>
              </SiteProvider>
            </AuthProvider>
          </AppRouter>
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
