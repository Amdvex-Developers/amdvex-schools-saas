"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Pencil, Plus } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatPKR } from "@/lib/pk-format";
import {
  superAdminUpsertPlanAction,
  type ActionResultState,
} from "@/lib/super-admin/actions";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type { SubscriptionPlan } from "@/types/database";

const INITIAL_STATE: ActionResultState = {};

function PlanUpsertFormBody({
  plan,
  onCancel,
  onSucceeded,
}: {
  plan?: SubscriptionPlan;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    superAdminUpsertPlanAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      const t = setTimeout(onSucceeded, 500);
      return () => clearTimeout(t);
    }
  }, [state.success, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      {plan ? <input type="hidden" name="planId" value={plan.id} /> : null}

      {state.error ? (
        <Alert variant="destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="text-sm">{state.error}</p>
        </Alert>
      ) : null}
      {state.success && state.message ? (
        <Alert variant="info">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p className="text-sm">{state.message}</p>
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Plan Code</Label>
          <Input
            name="code"
            defaultValue={plan?.code ?? ""}
            placeholder="campus-pro"
            className="font-mono"
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label>Display Name</Label>
          <Input
            name="name"
            defaultValue={plan?.name ?? ""}
            placeholder="Campus Pro"
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label>Monthly Price (PKR)</Label>
          <Input
            name="monthlyPricePkr"
            type="number"
            min={0}
            defaultValue={plan?.monthly_price_pkr ?? 12000}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label>Sort Order</Label>
          <Input
            name="sortOrder"
            type="number"
            defaultValue={plan?.sort_order ?? 10}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Max Students</Label>
          <Input
            name="maxStudents"
            type="number"
            min={1}
            defaultValue={plan?.max_students ?? 500}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label>Max Staff</Label>
          <Input
            name="maxStaff"
            type="number"
            min={1}
            defaultValue={plan?.max_staff ?? 50}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label>Monthly SMS Quota</Label>
          <Input
            name="monthlySmsQuota"
            type="number"
            min={0}
            defaultValue={plan?.monthly_sms_quota ?? 2000}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label>Monthly WhatsApp Quota</Label>
          <Input
            name="monthlyWhatsappQuota"
            type="number"
            min={0}
            defaultValue={plan?.monthly_whatsapp_quota ?? 1000}
            required
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Description</Label>
          <Textarea
            name="description"
            defaultValue={plan?.description ?? ""}
            placeholder="Target campus size and included modules..."
          />
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={plan ? plan.is_active : true}
            className="h-4 w-4 accent-primary"
          />
          Visible for onboarding
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="jazzcashEasypaisa"
            defaultChecked={
              plan ? Boolean(plan.features?.jazzcash_easypaisa) : true
            }
            className="h-4 w-4 accent-primary"
          />
          JazzCash &amp; EasyPaisa
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="eveningShift"
            defaultChecked={plan ? Boolean(plan.features?.evening_shift) : true}
            className="h-4 w-4 accent-primary"
          />
          Evening Shift Support
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="qrCertificates"
            defaultChecked={
              plan ? Boolean(plan.features?.qr_certificates) : true
            }
            className="h-4 w-4 accent-primary"
          />
          QR Certificates
        </label>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save Plan"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function PlanUpsertDialog({ plan }: { plan?: SubscriptionPlan }) {
  const [open, setOpen] = useState(false);
  const [sessionKey, setSessionKey] = useState(0);
  const closeDialog = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    return () => setOpen(false);
  }, []);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setSessionKey((k) => k + 1);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        {plan ? (
          <Button variant="outline" size="sm">
            <Pencil className="h-3.5 w-3.5" />
            Edit Plan
          </Button>
        ) : (
          <Button size="sm">
            <Plus className="h-4 w-4" />
            New Monthly Plan
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {plan ? `Edit ${plan.name}` : "Create Monthly Subscription Plan"}
          </DialogTitle>
          <DialogDescription>
            Configure student limits, monthly SMS/WhatsApp quotas, and PKR pricing.
          </DialogDescription>
        </DialogHeader>

        <PlanUpsertFormBody
          key={sessionKey}
          plan={plan}
          onCancel={closeDialog}
          onSucceeded={closeDialog}
        />
      </DialogContent>
    </Dialog>
  );
}

export function PlansManager({ plans }: { plans: SubscriptionPlan[] }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Monthly Subscription Plans</h2>
          <p className="text-xs text-muted-foreground">
            Changes sync immediately to public pricing and campus assignments.
          </p>
        </div>
        <PlanUpsertDialog />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((plan) => (
          <Card key={plan.id}>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="outline" className="font-mono text-xs">
                  {plan.code}
                </Badge>
                <Badge variant={plan.is_active ? "success" : "secondary"}>
                  {plan.is_active ? "Active" : "Hidden"}
                </Badge>
              </div>
              <CardTitle className="pt-2">{plan.name}</CardTitle>
              <CardDescription>{plan.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-2xl font-bold tabular-nums">
                {formatPKR(plan.monthly_price_pkr)}
                <span className="text-xs font-normal text-muted-foreground">
                  {" "}
                  / month
                </span>
              </p>
              <div className="space-y-1 text-xs text-muted-foreground">
                <p>
                  Student Limit:{" "}
                  <strong className="text-foreground">{plan.max_students}</strong>{" "}
                  • Staff:{" "}
                  <strong className="text-foreground">{plan.max_staff}</strong>
                </p>
                <p>
                  SMS Quota:{" "}
                  <strong className="text-foreground">
                    {plan.monthly_sms_quota.toLocaleString("en-PK")}
                  </strong>{" "}
                  • WA:{" "}
                  <strong className="text-foreground">
                    {plan.monthly_whatsapp_quota.toLocaleString("en-PK")}
                  </strong>
                </p>
              </div>
              <PlanUpsertDialog plan={plan} />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
