import { describe, expect, it } from "vitest";
import {
  buildCsvDocument,
  DispatchNotificationsSchema,
  escapeCsvCell,
  getAuditActionCategory,
  isBirthdayOnMonthDay,
  QueueBulkAnnouncementSchema,
  QueueDefaulterRemindersSchema,
  renderNotificationTemplate,
  UpdateTemplateSchema,
} from "../src/lib/comms/schemas";

describe("Module 6: Branded SMS/WhatsApp Templates, CSV Exports & Audit Helpers", () => {
  it("renders dynamic placeholders accurately for Pakistani parent alerts", () => {
    const template =
      "Assalam-o-Alaikum {father_name}, fee challan {challan_no} for {student_name} ({class_name}) of PKR {amount} is due on {due_date}. - {school_name}";
    const rendered = renderNotificationTemplate(template, {
      father_name: "Tariq Mehmood",
      challan_no: "CHL-2026-0042",
      student_name: "Zainab Tariq",
      class_name: "Class 5 - Morning",
      amount: 4500,
      due_date: "2026-12-10",
      school_name: "Beacon Model Academy",
    });

    expect(rendered).toBe(
      "Assalam-o-Alaikum Tariq Mehmood, fee challan CHL-2026-0042 for Zainab Tariq (Class 5 - Morning) of PKR 4,500 is due on 2026-12-10. - Beacon Model Academy"
    );
  });

  it("neutralizes spreadsheet formula injection and formats RFC 4180 CSV documents", () => {
    expect(escapeCsvCell("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(escapeCsvCell("+923001234567")).toBe("'+923001234567");
    expect(escapeCsvCell("-100")).toBe("'-100");
    expect(escapeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell('Ahmed, "Ali"')).toBe('"Ahmed, ""Ali"""');

    const csv = buildCsvDocument(
      ["Student", "Mobile", "Notes"],
      [["Amina", "+923001112233", "Fee paid, verified"]]
    );
    expect(csv.startsWith("\uFEFFStudent,Mobile,Notes\r\n")).toBe(true);
    expect(csv).toContain("Amina,'+923001112233,\"Fee paid, verified\"");
  });

  it("matches student birthday month-day safely across birth years", () => {
    expect(isBirthdayOnMonthDay("2015-11-26", "2026-11-26")).toBe(true);
    expect(isBirthdayOnMonthDay("2015-11-25", "2026-11-26")).toBe(false);
    expect(isBirthdayOnMonthDay(null, "2026-11-26")).toBe(false);
  });

  it("validates templates, campaign payloads, dispatch schema, and audit categories", () => {
    expect(
      UpdateTemplateSchema.safeParse({
        eventType: "fee_defaulter_reminder",
        channel: "whatsapp",
        name: "Overdue Alert",
        bodyTemplate: "Dear {father_name}, please clear PKR {amount} due on {due_date}.",
        isActive: true,
      }).success
    ).toBe(true);

    expect(
      QueueBulkAnnouncementSchema.safeParse({
        channel: "sms",
        targetScope: "all_active",
        shift: "morning",
        messageBody: "PTM scheduled on Saturday 10:00 AM.",
        dispatchNow: true,
      }).success
    ).toBe(true);

    expect(
      QueueDefaulterRemindersSchema.safeParse({
        channel: "whatsapp",
        onlyOverdue: true,
        dispatchNow: false,
      }).success
    ).toBe(true);

    expect(
      DispatchNotificationsSchema.safeParse({
        channel: "all",
        includeFailedRetry: true,
        limit: 50,
      }).success
    ).toBe(true);

    expect(getAuditActionCategory("fee.payment.collected")).toBe("fees");
    expect(getAuditActionCategory("comms.batch.dispatched")).toBe("comms");
    expect(getAuditActionCategory("exam.term.published")).toBe("academics");
    expect(getAuditActionCategory("student.promoted")).toBe("admissions");
    expect(getAuditActionCategory("staff.member.created")).toBe("campus");
  });
});

