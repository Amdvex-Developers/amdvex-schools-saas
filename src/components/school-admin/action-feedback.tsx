"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import type { SchoolActionState } from "@/lib/school-admin/actions";

export function SchoolActionFeedback({
  state,
}: {
  state: SchoolActionState;
}) {
  if (state.error) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="space-y-1 text-xs">
          <p className="text-sm font-medium">{state.error}</p>
          {state.fieldErrors
            ? Object.entries(state.fieldErrors).map(([field, messages]) =>
                messages?.[0] ? (
                  <p key={field}>
                    <span className="font-mono">{field}:</span> {messages[0]}
                  </p>
                ) : null
              )
            : null}
        </div>
      </Alert>
    );
  }

  if (state.success && state.message) {
    return (
      <Alert variant="info">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p className="text-sm">{state.message}</p>
      </Alert>
    );
  }

  return null;
}

