"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import {
  BellRing,
  Cake,
  CheckCircle2,
  Megaphone,
  MessageSquare,
  MessageSquareCode,
  Pencil,
  RotateCcw,
  Send,
  Sparkles,
  WalletCards,
} from "lucide-react";
import { WhatsAppIntegrationCard } from "@/components/comms/whatsapp-integration-card";
import { SchoolActionFeedback } from "@/components/school-admin/action-feedback";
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
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  dispatchQueuedNotificationsAction,
  queueBirthdayWishesAction,
  queueBulkAnnouncementAction,
  queueFeeDefaulterRemindersAction,
  retrySingleNotificationAction,
  seedDefaultNotificationTemplatesAction,
  updateNotificationTemplateAction,
  type CommsActionState,
} from "@/lib/comms/actions";
import type { CommunicationsWorkspaceData } from "@/lib/comms/queries";
import {
  NOTIFICATION_CHANNEL_LABELS,
  NOTIFICATION_EVENT_DESCRIPTIONS,
  NOTIFICATION_EVENT_LABELS,
  NOTIFICATION_STATUS_LABELS,
  renderNotificationTemplate,
  TEMPLATE_PLACEHOLDERS,
} from "@/lib/comms/schemas";
import { formatPKR, SHIFT_LABELS } from "@/lib/pk-format";
import { usePreservedAction } from "@/lib/use-preserved-action";
import type {
  NotificationChannel,
  NotificationStatus,
  NotificationTemplate,
  Tenant,
} from "@/types/database";

const INITIAL_STATE: CommsActionState = {};

const STATUS_BADGE: Record<
  NotificationStatus,
  "warning" | "secondary" | "success" | "destructive"
> = {
  queued: "warning",
  sent: "secondary",
  delivered: "success",
  failed: "destructive",
};

function TemplateEditFormBody({
  slug,
  template,
  schoolName,
  onCancel,
  onSucceeded,
}: {
  slug: string;
  template: NotificationTemplate;
  schoolName: string;
  onCancel: () => void;
  onSucceeded: () => void;
}) {
  const [bodyDraft, setBodyDraft] = useState(template.body_template);
  const boundAction = updateNotificationTemplateAction.bind(null, slug);
  const { formRef, state, pending, handleSubmit } = usePreservedAction(
    boundAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.success) {
      const timer = setTimeout(onSucceeded, 650);
      return () => clearTimeout(timer);
    }
  }, [state.success, onSucceeded]);

  const samplePreview = renderNotificationTemplate(bodyDraft, {
    student_name: "Bilal Ahmed",
    father_name: "Muhammad Tariq",
    class_name: "Class 5 - A",
    amount: "4,500",
    due_date: "2026-12-10",
    challan_no: "CHL-2026-0012",
    receipt_no: "RCP-2026-0008",
    marks: "460/500 (92.0%, Grade A+, Pos #1)",
    date: "2026-11-26",
    shift: "Morning Shift",
    school_name: schoolName,
    message: "Winter uniform starts Monday.",
  });

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
      <SchoolActionFeedback state={state} />
      <input type="hidden" name="eventType" value={template.event_type} />
      <input type="hidden" name="channel" value={template.channel} />

      <div className="space-y-1.5">
        <Label htmlFor="tpl-name">Template Title</Label>
        <Input
          id="tpl-name"
          name="name"
          defaultValue={template.name}
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="tpl-body">Message Body</Label>
        <Textarea
          id="tpl-body"
          name="bodyTemplate"
          rows={4}
          value={bodyDraft}
          onChange={(e) => setBodyDraft(e.target.value)}
          required
        />
        <div className="flex flex-wrap gap-1 pt-1">
          {TEMPLATE_PLACEHOLDERS.map((token) => (
            <button
              key={token}
              type="button"
              onClick={() =>
                setBodyDraft((prev) =>
                  prev.endsWith(" ") || prev.length === 0
                    ? `${prev}${token}`
                    : `${prev} ${token}`
                )
              }
              className="rounded border border-border bg-secondary/70 px-1.5 py-0.5 font-mono text-[11px] hover:bg-secondary"
            >
              +{token}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-border bg-secondary/40 p-3 text-xs space-y-1">
        <p className="font-semibold text-foreground">Live Parent Preview:</p>
        <p className="text-muted-foreground">{samplePreview}</p>
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
        <input
          type="checkbox"
          name="isActive"
          defaultChecked={template.is_active}
          className="h-4 w-4 accent-primary"
        />
        Template active (auto-enabled for triggers)
      </label>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save Template"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CommunicationsHub({
  slug,
  tenant,
  data,
}: {
  slug: string;
  tenant: Tenant;
  data: CommunicationsWorkspaceData;
}) {
  const [editingTemplate, setEditingTemplate] =
    useState<NotificationTemplate | null>(null);
  const [tplSession, setTplSession] = useState(0);
  const [seedState, setSeedState] = useState<CommsActionState>({});
  const [seeding, setSeeding] = useState(false);
  const [retryState, setRetryState] = useState<CommsActionState>({});
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const [bulkScope, setBulkScope] = useState<"all_active" | "class" | "section">(
    "all_active"
  );
  const [logSearch, setLogSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | NotificationStatus>(
    "all"
  );
  const [channelFilter, setChannelFilter] = useState<"all" | NotificationChannel>(
    "all"
  );

  useLayoutEffect(() => {
    return () => setEditingTemplate(null);
  }, []);

  const closeEditor = useCallback(() => setEditingTemplate(null), []);

  const dispatchAction = dispatchQueuedNotificationsAction.bind(null, slug);
  const {
    formRef: dispatchFormRef,
    state: dispatchState,
    pending: dispatchPending,
    handleSubmit: handleDispatchSubmit,
  } = usePreservedAction(dispatchAction, INITIAL_STATE);

  const bulkAction = queueBulkAnnouncementAction.bind(null, slug);
  const {
    formRef: bulkFormRef,
    state: bulkState,
    pending: bulkPending,
    handleSubmit: handleBulkSubmit,
  } = usePreservedAction(bulkAction, INITIAL_STATE);

  const defaulterAction = queueFeeDefaulterRemindersAction.bind(null, slug);
  const {
    formRef: defaulterFormRef,
    state: defaulterState,
    pending: defaulterPending,
    handleSubmit: handleDefaulterSubmit,
  } = usePreservedAction(defaulterAction, INITIAL_STATE);

  const birthdayAction = queueBirthdayWishesAction.bind(null, slug);
  const {
    formRef: birthdayFormRef,
    state: birthdayState,
    pending: birthdayPending,
    handleSubmit: handleBirthdaySubmit,
  } = usePreservedAction(birthdayAction, INITIAL_STATE);

  async function handleSeedTemplates() {
    setSeeding(true);
    const res = await seedDefaultNotificationTemplatesAction(slug);
    setSeedState(res);
    setSeeding(false);
  }

  async function handleRetrySingle(logId: string) {
    setRetryingId(logId);
    setRetryState({});
    const res = await retrySingleNotificationAction(slug, logId);
    setRetryState(res);
    setRetryingId(null);
  }

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return data.logs.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (channelFilter !== "all" && row.channel !== channelFilter) return false;
      if (!q) return true;
      return (
        (row.studentName ?? "").toLowerCase().includes(q) ||
        row.recipient_phone.toLowerCase().includes(q) ||
        (row.recipient_name ?? "").toLowerCase().includes(q) ||
        row.rendered_body.toLowerCase().includes(q)
      );
    });
  }, [data.logs, logSearch, statusFilter, channelFilter]);

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <SchoolActionFeedback state={seedState} />
      <SchoolActionFeedback state={dispatchState} />

      {/* Quota & Gateway KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs">
              <span>Branded SMS Credits</span>
              <Badge
                variant={
                  data.providerStatus.smsConfigured ? "success" : "secondary"
                }
              >
                {data.providerStatus.smsConfigured ? "Live API" : "Sandbox"}
              </Badge>
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {tenant.sms_credits_balance.toLocaleString("en-PK")}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Mask: {tenant.short_name || data.providerStatus.smsSenderMask}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs">
              <span>WhatsApp Credits</span>
              <Badge
                variant={
                  data.whatsappConfig.providerMode === "qr_gateway"
                    ? data.whatsappConfig.connectionStatus === "connected"
                      ? "success"
                      : "warning"
                    : data.whatsappConfig.providerMode !== "platform_managed" ||
                        data.providerStatus.whatsappConfigured
                      ? "success"
                      : "secondary"
                }
              >
                {data.whatsappConfig.providerMode === "qr_gateway"
                  ? data.whatsappConfig.connectionStatus === "connected"
                    ? "QR Connected"
                    : "QR Unlinked"
                  : data.whatsappConfig.providerMode === "meta_cloud_api"
                    ? "School Meta API"
                    : data.whatsappConfig.providerMode === "custom_gateway"
                      ? "School Bridge"
                      : data.providerStatus.whatsappConfigured
                        ? "Platform API"
                        : "Sandbox"}
              </Badge>
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {tenant.whatsapp_credits_balance.toLocaleString("en-PK")}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {data.whatsappConfig.whatsappPhoneNumber || tenant.phone || "No number"}{" "}
            •{" "}
            <span className="font-medium text-foreground">
              {data.whatsappConfig.autoSendEnabled
                ? "Auto-Send ON"
                : "Auto-Send Paused"}
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Pending Dispatch Queue
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.stats.queuedCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {data.stats.failedCount} failed alert(s) retryable
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Delivered / Sent Alerts
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.stats.sentOrDeliveredCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {data.templates.length} configured SMS &amp; WA templates
          </CardContent>
        </Card>
      </div>

      {/* Global Queue Dispatcher Bar */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Send className="h-4 w-4 text-primary" />
                Dispatch Queued SMS &amp; WhatsApp Outbox
              </CardTitle>
              <CardDescription className="text-xs">
                Processes pending attendance absence notices, challan alerts,
                exam result announcements, and fee reminders atomically against
                your campus credits.
              </CardDescription>
            </div>
            {data.templates.length < 14 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={seeding}
                onClick={handleSeedTemplates}
              >
                <Sparkles className="h-4 w-4" />
                {seeding ? "Seeding..." : "Seed 14 Default Templates"}
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          <form
            ref={dispatchFormRef}
            onSubmit={handleDispatchSubmit}
            className="flex flex-wrap items-end gap-3"
          >
            <div className="space-y-1">
              <Label htmlFor="disp-channel" className="text-xs">
                Channel
              </Label>
              <Select
                id="disp-channel"
                name="channel"
                defaultValue="all"
                className="h-9 text-xs"
              >
                <option value="all">All Channels (SMS &amp; WhatsApp)</option>
                <option value="whatsapp">WhatsApp Only</option>
                <option value="sms">Branded SMS Only</option>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="disp-limit" className="text-xs">
                Batch Size
              </Label>
              <Select
                id="disp-limit"
                name="limit"
                defaultValue="100"
                className="h-9 text-xs"
              >
                <option value="25">Up to 25</option>
                <option value="100">Up to 100</option>
                <option value="200">Up to 200</option>
              </Select>
            </div>

            <label className="flex h-9 cursor-pointer items-center gap-2 rounded-md border border-border px-3 text-xs">
              <input
                type="checkbox"
                name="includeFailedRetry"
                className="h-3.5 w-3.5 accent-primary"
              />
              Retry Failed Alerts
            </label>

            <Button
              type="submit"
              size="sm"
              disabled={dispatchPending}
              className="h-9"
            >
              <Send className="h-3.5 w-3.5" />
              {dispatchPending ? "Dispatching..." : "Dispatch Queue Now"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Tabs defaultValue="campaigns" className="space-y-4">
        <TabsList>
          <TabsTrigger value="campaigns">
            <Megaphone className="mr-1.5 h-3.5 w-3.5" />
            Broadcasts, Defaulters &amp; Birthdays
          </TabsTrigger>
          <TabsTrigger value="whatsapp">
            <MessageSquareCode className="mr-1.5 h-3.5 w-3.5" />
            WhatsApp Automation
          </TabsTrigger>
          <TabsTrigger value="templates">
            <MessageSquare className="mr-1.5 h-3.5 w-3.5" />
            Templates ({data.templates.length})
          </TabsTrigger>
          <TabsTrigger value="logs">
            <BellRing className="mr-1.5 h-3.5 w-3.5" />
            Delivery Logs &amp; Ledger ({data.logs.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="whatsapp">
          <WhatsAppIntegrationCard
            slug={slug}
            schoolName={tenant.name}
            schoolPhone={tenant.phone}
            config={data.whatsappConfig}
          />
        </TabsContent>

        <TabsContent value="campaigns" className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Bulk Announcement Card */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Megaphone className="h-4 w-4 text-primary" />
                  Bulk Campus / Class Announcement
                </CardTitle>
                <CardDescription className="text-xs">
                  Deduplicates by father mobile number so households with
                  multiple siblings receive one clear broadcast.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  ref={bulkFormRef}
                  onSubmit={handleBulkSubmit}
                  className="space-y-4"
                >
                  <SchoolActionFeedback state={bulkState} />

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="bulk-channel">Channel</Label>
                      <Select
                        id="bulk-channel"
                        name="channel"
                        defaultValue="whatsapp"
                      >
                        <option value="whatsapp">WhatsApp</option>
                        <option value="sms">Branded SMS</option>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="bulk-scope">Audience Scope</Label>
                      <Select
                        id="bulk-scope"
                        name="targetScope"
                        value={bulkScope}
                        onChange={(e) =>
                          setBulkScope(
                            e.target.value as "all_active" | "class" | "section"
                          )
                        }
                      >
                        <option value="all_active">All Active Families</option>
                        <option value="class">Specific Class</option>
                        <option value="section">Specific Section</option>
                      </Select>
                    </div>

                    {bulkScope === "class" ? (
                      <div className="space-y-1.5">
                        <Label htmlFor="bulk-classId">Class</Label>
                        <Select id="bulk-classId" name="classId" defaultValue="">
                          <option value="">Select class</option>
                          {data.classes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </Select>
                      </div>
                    ) : null}

                    {bulkScope === "section" ? (
                      <div className="space-y-1.5">
                        <Label htmlFor="bulk-sectionId">Section</Label>
                        <Select
                          id="bulk-sectionId"
                          name="sectionId"
                          defaultValue=""
                        >
                          <option value="">Select section</option>
                          {data.sections.map((sec) => {
                            const clsName =
                              data.classes.find((c) => c.id === sec.class_id)
                                ?.name ?? "Class";
                            return (
                              <option key={sec.id} value={sec.id}>
                                {clsName} - {sec.name} ({SHIFT_LABELS[sec.shift]})
                              </option>
                            );
                          })}
                        </Select>
                      </div>
                    ) : null}

                    <div className="space-y-1.5">
                      <Label htmlFor="bulk-shift">Shift Filter</Label>
                      <Select id="bulk-shift" name="shift" defaultValue="all">
                        <option value="all">All Shifts</option>
                        {tenant.shifts_enabled.map((sh) => (
                          <option key={sh} value={sh}>
                            {SHIFT_LABELS[sh]}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="bulk-message">Announcement Message</Label>
                    <Textarea
                      id="bulk-message"
                      name="messageBody"
                      rows={3}
                      placeholder="Respected parents, campus will observe Parent-Teacher Meeting on Saturday 10:00 AM."
                      required
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                      <input
                        type="checkbox"
                        name="dispatchNow"
                        defaultChecked
                        className="h-4 w-4 accent-primary"
                      />
                      Dispatch immediately (deduct 1 credit per sent message)
                    </label>
                    <Button type="submit" disabled={bulkPending}>
                      <Megaphone className="h-4 w-4" />
                      {bulkPending ? "Processing..." : "Send Broadcast"}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            {/* Fee Defaulter Reminders */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <WalletCards className="h-4 w-4 text-primary" />
                  Overdue Fee Defaulter Reminders
                </CardTitle>
                <CardDescription className="text-xs">
                  {data.defaulterPreview.overdueCount} overdue •{" "}
                  {data.defaulterPreview.openCount} total open challans (
                  {formatPKR(data.defaulterPreview.totalDuePkr)} pending).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  ref={defaulterFormRef}
                  onSubmit={handleDefaulterSubmit}
                  className="space-y-3"
                >
                  <SchoolActionFeedback state={defaulterState} />

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="def-channel">Channel</Label>
                      <Select
                        id="def-channel"
                        name="channel"
                        defaultValue="whatsapp"
                      >
                        <option value="whatsapp">WhatsApp</option>
                        <option value="sms">Branded SMS</option>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="def-classId">Class Filter (Optional)</Label>
                      <Select id="def-classId" name="classId" defaultValue="">
                        <option value="">All Classes</option>
                        {data.classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-4 text-xs">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        name="onlyOverdue"
                        defaultChecked
                        className="h-4 w-4 accent-primary"
                      />
                      Only overdue past due date
                    </label>
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        name="dispatchNow"
                        defaultChecked
                        className="h-4 w-4 accent-primary"
                      />
                      Dispatch immediately (auto-send)
                    </label>
                  </div>

                  <Button
                    type="submit"
                    size="sm"
                    disabled={defaulterPending}
                    className="w-full"
                  >
                    {defaulterPending
                      ? "Queueing Reminders..."
                      : "Queue Fee Defaulter Reminders"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Student Birthday Wishes */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Cake className="h-4 w-4 text-primary" />
                  Student Birthday Wishes
                </CardTitle>
                <CardDescription className="text-xs">
                  {data.birthdayTodayCount > 0
                    ? `${data.birthdayTodayCount} birthday(s) today: ${data.birthdayStudentNames.join(", ")}`
                    : "No enrolled students have a birthday recorded for today."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  ref={birthdayFormRef}
                  onSubmit={handleBirthdaySubmit}
                  className="space-y-3"
                >
                  <SchoolActionFeedback state={birthdayState} />

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="bday-channel">Channel</Label>
                      <Select
                        id="bday-channel"
                        name="channel"
                        defaultValue="whatsapp"
                      >
                        <option value="whatsapp">WhatsApp</option>
                        <option value="sms">Branded SMS</option>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="bday-date">Match Date (MM-DD)</Label>
                      <Input
                        id="bday-date"
                        name="targetDate"
                        type="date"
                        defaultValue={todayIso}
                        required
                      />
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      name="dispatchNow"
                      className="h-4 w-4 accent-primary"
                    />
                    Dispatch immediately
                  </label>

                  <Button
                    type="submit"
                    size="sm"
                    variant="outline"
                    disabled={birthdayPending}
                    className="w-full"
                  >
                    {birthdayPending
                      ? "Queueing Wishes..."
                      : "Queue Birthday Wishes"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="templates" className="space-y-4">
          <Alert variant="info" className="text-xs">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div>
              <p className="font-semibold">Dynamic Template Placeholders</p>
              <p className="text-muted-foreground">
                Use placeholders like{" "}
                <span className="font-mono">{"{student_name}"}</span>,{" "}
                <span className="font-mono">{"{father_name}"}</span>,{" "}
                <span className="font-mono">{"{class_name}"}</span>,{" "}
                <span className="font-mono">{"{amount}"}</span>,{" "}
                <span className="font-mono">{"{due_date}"}</span>,{" "}
                <span className="font-mono">{"{challan_no}"}</span>,{" "}
                <span className="font-mono">{"{marks}"}</span>, and{" "}
                <span className="font-mono">{"{school_name}"}</span>.
              </p>
            </div>
          </Alert>

          {data.templates.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
                <p className="text-sm font-medium">
                  No custom notification templates seeded yet for this campus.
                </p>
                <Button onClick={handleSeedTemplates} disabled={seeding}>
                  <Sparkles className="h-4 w-4" />
                  {seeding ? "Seeding..." : "Seed 14 Default SMS & WhatsApp Templates"}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Event Trigger</TableHead>
                      <TableHead>Channel</TableHead>
                      <TableHead>Template Message</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Edit</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.templates.map((tpl) => (
                      <TableRow key={tpl.id}>
                        <TableCell className="text-xs">
                          <div className="font-semibold">
                            {NOTIFICATION_EVENT_LABELS[tpl.event_type]}
                          </div>
                          <div className="text-[11px] text-muted-foreground max-w-xs">
                            {NOTIFICATION_EVENT_DESCRIPTIONS[tpl.event_type]}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">
                            {NOTIFICATION_CHANNEL_LABELS[tpl.channel]}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-md text-xs text-muted-foreground">
                          <div className="font-medium text-foreground">
                            {tpl.name}
                          </div>
                          <div className="line-clamp-2">{tpl.body_template}</div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={tpl.is_active ? "success" : "secondary"}
                          >
                            {tpl.is_active ? "Active" : "Paused"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingTemplate(tpl);
                              setTplSession((s) => s + 1);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="logs" className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base">
                    SMS &amp; WhatsApp Delivery Outbox ({filteredLogs.length})
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Tracks queued, delivered, and failed alerts with gateway
                    receipt IDs.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Input
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    placeholder="Search student, mobile or message..."
                    className="h-9 w-56 text-xs"
                  />
                  <Select
                    value={channelFilter}
                    onChange={(e) =>
                      setChannelFilter(
                        e.target.value as "all" | NotificationChannel
                      )
                    }
                    className="h-9 text-xs"
                  >
                    <option value="all">All Channels</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="sms">Branded SMS</option>
                  </Select>
                  <Select
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(
                        e.target.value as "all" | NotificationStatus
                      )
                    }
                    className="h-9 text-xs"
                  >
                    <option value="all">All Statuses</option>
                    <option value="queued">Queued</option>
                    <option value="delivered">Delivered</option>
                    <option value="sent">Sent</option>
                    <option value="failed">Failed</option>
                  </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <SchoolActionFeedback state={retryState} />
              {filteredLogs.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No notification logs match the selected filters.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Recipient</TableHead>
                      <TableHead>Event &amp; Channel</TableHead>
                      <TableHead>Message Body</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Credits</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredLogs.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="text-xs">
                          <div className="font-medium">
                            {row.studentName || row.recipient_name || "Parent"}
                          </div>
                          <div className="font-mono text-[11px] text-muted-foreground">
                            {row.recipient_phone}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-medium">
                            {NOTIFICATION_EVENT_LABELS[row.event_type]}
                          </div>
                          <Badge variant="outline" className="mt-1 uppercase">
                            {row.channel}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-md text-xs">
                          <div>{row.rendered_body}</div>
                          {row.provider_message_id ? (
                            <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                              Ref: {row.provider_message_id}
                            </div>
                          ) : null}
                          {row.sent_at ? (
                            <div className="mt-0.5 text-[10px] text-muted-foreground">
                              Sent:{" "}
                              {new Date(row.sent_at).toLocaleString("en-PK", {
                                dateStyle: "short",
                                timeStyle: "short",
                              })}
                            </div>
                          ) : null}
                          {row.error_message ? (
                            <div className="mt-0.5 text-[11px] text-destructive">
                              {row.error_message}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <Badge variant={STATUS_BADGE[row.status]}>
                            {NOTIFICATION_STATUS_LABELS[row.status]}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {row.credits_used}
                        </TableCell>
                        <TableCell className="text-right">
                          {row.status === "failed" || row.status === "queued" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={retryingId === row.id}
                              onClick={() => void handleRetrySingle(row.id)}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              {retryingId === row.id ? "Retrying..." : "Retry"}
                            </Button>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">
                              —
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Campus Credit Allocation &amp; Usage Ledger
              </CardTitle>
              <CardDescription className="text-xs">
                Combined platform top-ups (+) and message dispatch deductions (-).
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.recentCredits.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No credit ledger entries recorded yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {data.recentCredits.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="uppercase">
                          {entry.channel}
                        </Badge>
                        <span className="font-medium">{entry.reason}</span>
                      </div>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span
                          className={
                            entry.credits_delta >= 0
                              ? "font-semibold text-emerald-700"
                              : "font-semibold text-amber-700"
                          }
                        >
                          {entry.credits_delta >= 0
                            ? `+${entry.credits_delta}`
                            : entry.credits_delta}
                        </span>
                        <span className="text-muted-foreground">
                          Bal: {entry.balance_after}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog
        open={Boolean(editingTemplate)}
        onOpenChange={(next) => {
          if (!next) setEditingTemplate(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Edit{" "}
              {editingTemplate
                ? `${NOTIFICATION_EVENT_LABELS[editingTemplate.event_type]} (${NOTIFICATION_CHANNEL_LABELS[editingTemplate.channel]})`
                : "Template"}
            </DialogTitle>
            <DialogDescription>
              Customize the message delivered to parents via SMS or WhatsApp.
            </DialogDescription>
          </DialogHeader>
          {editingTemplate ? (
            <TemplateEditFormBody
              key={`${editingTemplate.id}-${tplSession}`}
              slug={slug}
              template={editingTemplate}
              schoolName={tenant.name}
              onCancel={closeEditor}
              onSucceeded={closeEditor}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

