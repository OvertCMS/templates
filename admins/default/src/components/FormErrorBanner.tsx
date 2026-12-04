import { AlertCircle } from "lucide-react";
import { ApiError } from "@/api/client";
import type { ValidationIssue } from "@/api/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { errorMessage, issueMessage, plainText } from "@/lib/errors";

export function FieldError({ issues }: { issues?: ValidationIssue[] }) {
  if (!issues || issues.length === 0) return null;
  return (
    <div className="mt-1.5 space-y-1" role="alert">
      {issues.map((issue, idx) => (
        <div key={`${issue.code}-${idx}`} className="text-xs text-destructive">
          <p className="font-medium">{issueMessage(issue)}</p>
          {plainText(issue.instruction) ? <p className="mt-0.5 text-muted-foreground">{plainText(issue.instruction)}</p> : null}
        </div>
      ))}
    </div>
  );
}

export function FormErrorBanner({
  error,
  title = "Unable to complete request",
  hideMatchedFieldIssues = false,
}: {
  error: unknown;
  title?: string;
  hideMatchedFieldIssues?: boolean;
}) {
  if (!error) return null;

  const isApi = error instanceof ApiError;
  // Always the plain-language sentence, never the server's raw text or an HTTP status.
  const message = errorMessage(error);

  const issues = isApi ? error.issues : [];
  const visibleIssues = hideMatchedFieldIssues ? issues.filter((i) => !i.field) : issues;

  return (
    <Alert variant="destructive">
      <AlertCircle className="h-4 w-4" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <p>{message}</p>
        {visibleIssues.length > 0 && (
          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs">
            {visibleIssues.map((issue, idx) => (
              <li key={`${issue.field ?? "form"}-${issue.code}-${idx}`}>
                {issue.label || issue.field ? (
                  <span className="font-medium">{issue.label || issue.field}: </span>
                ) : null}
                <span>{issueMessage(issue)}</span>
                {plainText(issue.instruction) ? (
                  <span className="block text-muted-foreground">{plainText(issue.instruction)}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </AlertDescription>
    </Alert>
  );
}
