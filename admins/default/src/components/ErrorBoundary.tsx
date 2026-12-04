import { Component, type ErrorInfo, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { AlertTriangle, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface BoundaryProps {
  children: ReactNode;
  /** Changing this (the current path) clears a caught error, so navigating away recovers. */
  resetKey?: string;
}

interface BoundaryState {
  failed: boolean;
}

/**
 * Catches a screen that crashes while rendering and shows a calm fallback with Reload. The error
 * itself (stack traces, internals) is logged to the console for developers, never shown.
 */
export class ErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("OvertCMS Admin crashed while rendering", error, info.componentStack);
  }

  componentDidUpdate(prev: BoundaryProps) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex min-h-[60vh] items-center justify-center p-6">
        <div className="flex max-w-sm flex-col items-center text-center">
          <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg border border-destructive/25 bg-card text-destructive">
            <AlertTriangle className="h-4 w-4" />
          </div>
          <h1 className="text-base font-medium text-foreground">Something went wrong on this page</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your saved content is safe. Reload to try again, or go back to Home.
          </p>
          <div className="mt-4 flex gap-2">
            <Button size="sm" onClick={() => window.location.reload()}>
              <RotateCw />
              Reload page
            </Button>
            <Button size="sm" variant="outline" onClick={() => window.location.assign(`${window.location.pathname.startsWith("/admin") ? "/admin" : ""}/`)}>
              Back to Home
            </Button>
          </div>
        </div>
      </div>
    );
  }
}

/** The app-wide boundary, reset whenever the route changes. */
export function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const location = useLocation();
  return <ErrorBoundary resetKey={location.pathname}>{children}</ErrorBoundary>;
}
