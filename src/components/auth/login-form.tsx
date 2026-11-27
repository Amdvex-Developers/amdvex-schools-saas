"use client";

import { useActionState, useState } from "react";
import { AlertCircle, ArrowRight, Lock, Mail } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AuthFormState } from "@/lib/auth/actions";

interface LoginFormProps {
  action: (prevState: AuthFormState, formData: FormData) => Promise<AuthFormState>;
  nextPath?: string;
  submitLabel?: string;
  accentColor?: string;
}

const INITIAL_STATE: AuthFormState = {};

export function LoginForm({
  action,
  nextPath,
  submitLabel = "Sign In",
  accentColor,
}: LoginFormProps) {
  const [email, setEmail] = useState("");
  const [state, formAction, isPending] = useActionState(action, INITIAL_STATE);

  return (
    <form action={formAction} className="space-y-4">
      {nextPath ? <input type="hidden" name="next" value={nextPath} /> : null}

      {state.error ? (
        <Alert variant="destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="text-sm">{state.error}</p>
        </Alert>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="email">Email Address</Label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="principal@school.edu.pk"
            className="pl-9"
            required
          />
        </div>
        {state.fieldErrors?.email ? (
          <p className="text-xs text-destructive">
            {state.fieldErrors.email[0]}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            className="pl-9"
            required
          />
        </div>
        {state.fieldErrors?.password ? (
          <p className="text-xs text-destructive">
            {state.fieldErrors.password[0]}
          </p>
        ) : null}
      </div>

      <Button
        type="submit"
        disabled={isPending}
        className="w-full"
        style={accentColor ? { backgroundColor: accentColor } : undefined}
      >
        {isPending ? "Signing in..." : submitLabel}
        <ArrowRight className="h-4 w-4" />
      </Button>
    </form>
  );
}

