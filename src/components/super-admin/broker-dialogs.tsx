"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Pencil, Plus } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { Select } from "@/components/ui/select";
import {
  superAdminCreateBrokerAction,
  superAdminUpdateBrokerAction,
  type BrokerActionState,
} from "@/lib/brokers/actions";
import type { BrokerSummaryRow } from "@/lib/brokers/queries";
import { suggestReferralCode } from "@/lib/brokers/schemas";
import { usePreservedAction } from "@/lib/use-preserved-action";

const INITIAL_STATE: BrokerActionState = {};

function BrokerActionFeedback({ state }: { state: BrokerActionState }) {
  if (state.error) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="space-y-1 text-xs">
          <p className="font-medium text-sm">{state.error}</p>
          {state.fieldErrors
            ? Object.entries(state.fieldErrors).map(([field, msgs]) =>
                msgs?.[0] ? (
                  <p key={field}>
                    <span className="font-mono">{field}:</span> {msgs[0]}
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

function CreateBrokerFormBody({
  onCancel,
  onSucceeded,
}: {
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const [fullName, setFullName] = useState("");
  const [city, setCity] = useState("Lahore");
  const [referralCode, setReferralCode] = useState("");
  const [codeEdited, setCodeEdited] = useState(false);

  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    superAdminCreateBrokerAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      formRef.current?.reset();
      const t = setTimeout(onSucceeded, 500);
      return () => clearTimeout(t);
    }
  }, [state.success, formRef, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <BrokerActionFeedback state={state} />

      <div className="grid gap-3.5 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="cb-fullName">Broker Full Name</Label>
          <Input
            id="cb-fullName"
            name="fullName"
            value={fullName}
            onChange={(e) => {
              const next = e.target.value;
              setFullName(next);
              if (!codeEdited) {
                setReferralCode(suggestReferralCode(next, city));
              }
            }}
            placeholder="Hamza Raza"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cb-email">Login Email</Label>
          <Input
            id="cb-email"
            name="email"
            type="email"
            placeholder="broker@amdvex.pk"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cb-password">Initial Password</Label>
          <Input
            id="cb-password"
            name="password"
            type="password"
            minLength={8}
            placeholder="Minimum 8 characters"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cb-phone">Mobile Number</Label>
          <Input
            id="cb-phone"
            name="phone"
            placeholder="0300-1234567"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cb-city">City</Label>
          <Input
            id="cb-city"
            name="city"
            value={city}
            onChange={(e) => {
              const next = e.target.value;
              setCity(next);
              if (!codeEdited) {
                setReferralCode(suggestReferralCode(fullName, next));
              }
            }}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cb-referralCode">Unique Referral Code</Label>
          <Input
            id="cb-referralCode"
            name="referralCode"
            value={referralCode}
            onChange={(e) => {
              setCodeEdited(true);
              setReferralCode(e.target.value.toUpperCase());
            }}
            placeholder="HAMZA-LHR"
            className="font-mono uppercase"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cb-commission">Commission %</Label>
          <Input
            id="cb-commission"
            name="commissionPercent"
            type="number"
            min={0}
            max={100}
            step="0.5"
            defaultValue="10"
            className="font-mono tabular-nums"
            required
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="cb-cnic">CNIC (Optional)</Label>
          <Input
            id="cb-cnic"
            name="cnic"
            placeholder="35202-1234567-1"
            className="font-mono"
          />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Provisioning..." : "Create Broker Account"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CreateBrokerDialog() {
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
        <Button size="sm">
          <Plus className="h-4 w-4" />
          Create Broker Account
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Provision Partner Broker</DialogTitle>
          <DialogDescription>
            Creates a strictly restricted `/broker` login. Brokers can only
            submit school onboarding leads and view read-only statuses.
          </DialogDescription>
        </DialogHeader>
        <CreateBrokerFormBody
          key={sessionKey}
          onCancel={closeDialog}
          onSucceeded={closeDialog}
        />
      </DialogContent>
    </Dialog>
  );
}

function EditBrokerFormBody({
  broker,
  onCancel,
  onSucceeded,
}: {
  broker: BrokerSummaryRow;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    superAdminUpdateBrokerAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      const t = setTimeout(onSucceeded, 450);
      return () => clearTimeout(t);
    }
  }, [state.success, onSucceeded]);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <input type="hidden" name="brokerId" value={broker.id} />
      <BrokerActionFeedback state={state} />

      <div className="grid gap-3.5 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Broker Name</Label>
          <Input name="fullName" defaultValue={broker.full_name} required />
        </div>

        <div className="space-y-1.5">
          <Label>Phone</Label>
          <Input name="phone" defaultValue={broker.phone} required />
        </div>

        <div className="space-y-1.5">
          <Label>City</Label>
          <Input name="city" defaultValue={broker.city} required />
        </div>

        <div className="space-y-1.5">
          <Label>Referral Code</Label>
          <Input
            name="referralCode"
            defaultValue={broker.referral_code}
            className="font-mono uppercase"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label>Commission %</Label>
          <Input
            name="commissionPercent"
            type="number"
            min={0}
            max={100}
            step="0.5"
            defaultValue={broker.commission_percent}
            className="font-mono tabular-nums"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label>CNIC (Optional)</Label>
          <Input
            name="cnic"
            defaultValue={broker.cnic ?? ""}
            placeholder="35202-1234567-1"
            className="font-mono"
          />
        </div>

        <div className="space-y-1.5">
          <Label>Account Status</Label>
          <Select name="status" defaultValue={broker.status}>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </Select>
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Update Broker"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function EditBrokerDialog({ broker }: { broker: BrokerSummaryRow }) {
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
        <Button variant="outline" size="sm">
          <Pencil className="h-3.5 w-3.5" />
          Edit
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Partner Broker</DialogTitle>
          <DialogDescription>
            Login email <code>{broker.email}</code>
          </DialogDescription>
        </DialogHeader>
        <EditBrokerFormBody
          key={sessionKey}
          broker={broker}
          onCancel={closeDialog}
          onSucceeded={closeDialog}
        />
      </DialogContent>
    </Dialog>
  );
}

