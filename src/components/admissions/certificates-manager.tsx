"use client";

import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { TenantLink } from "@/components/tenant/tenant-link";
import {
  Award,
  Download,
  ExternalLink,
  Plus,
  QrCode,
  Search,
  ShieldAlert,
} from "lucide-react";
import {
  CertificatePreviewDialog,
  IssueCertificateFormBody,
  type CertificatePrintableData,
} from "@/components/admissions/certificate-preview-dialog";
import { SchoolActionFeedback } from "@/components/school-admin/action-feedback";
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
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  revokeCertificateAction,
  type AdmissionsActionState,
} from "@/lib/admissions/actions";
import type {
  CertificateListRow,
  CertificatesPageData,
} from "@/lib/admissions/queries";
import {
  buildCertificateVerificationUrl,
  CERTIFICATE_TYPE_LABELS,
} from "@/lib/admissions/schemas";
import type { Tenant } from "@/types/database";

export function CertificatesManager({
  slug,
  tenant,
  data,
  qrSvgByCertId,
}: {
  slug: string;
  tenant: Tenant;
  data: CertificatesPageData;
  qrSvgByCertId: Record<string, string>;
}) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const [issueOpen, setIssueOpen] = useState(false);
  const [issueSession, setIssueSession] = useState(0);
  const [previewCert, setPreviewCert] = useState<CertificateListRow | null>(
    null
  );
  const [actionState, setActionState] = useState<AdmissionsActionState>({});
  const [revokingId, setRevokingId] = useState<string | null>(null);

  useLayoutEffect(() => {
    return () => {
      setIssueOpen(false);
      setPreviewCert(null);
    };
  }, []);

  const closeIssue = useCallback(() => setIssueOpen(false), []);

  const studentMap = useMemo(
    () => new Map(data.students.map((s) => [s.id, s])),
    [data.students]
  );

  const filteredCertificates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.certificates.filter((cert) => {
      if (typeFilter !== "all" && cert.certificate_type !== typeFilter) {
        return false;
      }
      if (statusFilter === "valid" && cert.revoked_at) return false;
      if (statusFilter === "revoked" && !cert.revoked_at) return false;
      if (!q) return true;
      return (
        cert.certificate_no.toLowerCase().includes(q) ||
        cert.verification_token.toLowerCase().includes(q) ||
        (cert.student?.full_name.toLowerCase().includes(q) ?? false) ||
        (cert.student?.admission_no.toLowerCase().includes(q) ?? false) ||
        (cert.family?.father_name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [data.certificates, search, typeFilter, statusFilter]);

  const previewData: CertificatePrintableData | null = useMemo(() => {
    if (!previewCert) return null;
    const st = studentMap.get(previewCert.student_id);
    return {
      cert: previewCert,
      studentName: st?.full_name ?? previewCert.student?.full_name ?? "Student",
      admissionNo:
        st?.admission_no ?? previewCert.student?.admission_no ?? "—",
      dateOfBirth:
        st?.date_of_birth ?? previewCert.student?.date_of_birth ?? "—",
      admissionDate: st?.admission_date ?? previewCert.issue_date,
      bFormNo: st?.b_form_no ?? null,
      fatherName:
        st?.family?.father_name ?? previewCert.family?.father_name ?? "—",
      fatherCnic:
        st?.family?.father_cnic ?? previewCert.family?.father_cnic ?? "—",
      qrSvg: qrSvgByCertId[previewCert.id] ?? "",
      verificationUrl: buildCertificateVerificationUrl(
        previewCert.verification_token,
        data.rootDomain,
        data.protocol
      ),
      tenant,
    };
  }, [
    previewCert,
    studentMap,
    qrSvgByCertId,
    data.rootDomain,
    data.protocol,
    tenant,
  ]);

  async function handleRevoke(certId: string) {
    setRevokingId(certId);
    const res = await revokeCertificateAction(slug, certId);
    setActionState(res);
    setRevokingId(null);
  }

  return (
    <div className="space-y-6">
      <SchoolActionFeedback state={actionState} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Total Certificates Issued
            </CardDescription>
            <CardTitle className="text-2xl">
              {data.certificates.length}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Active Verified QR Records
            </CardDescription>
            <CardTitle className="text-2xl text-emerald-700">
              {data.certificates.filter((c) => !c.revoked_at).length}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Revoked Certificates
            </CardDescription>
            <CardTitle className="text-2xl text-destructive">
              {data.certificates.filter((c) => Boolean(c.revoked_at)).length}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Award className="h-4 w-4 text-primary" />
              SLC, Character & Bonafide Registry
            </CardTitle>
            <CardDescription className="text-xs">
              Every certificate embeds a public QR link that parents and
              receiving schools can verify without logging in.
            </CardDescription>
          </div>

          <Dialog
            open={issueOpen}
            onOpenChange={(next) => {
              setIssueOpen(next);
              if (next) setIssueSession((s) => s + 1);
            }}
          >
            <DialogTrigger asChild>
              <Button size="sm" disabled={data.students.length === 0}>
                <Plus className="h-4 w-4" />
                Issue Certificate
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-xl">
              <DialogHeader>
                <DialogTitle>Issue QR-Verified Certificate</DialogTitle>
                <DialogDescription>
                  Select an enrolled student and certificate template to assign a
                  sequential reference code and live verification QR.
                </DialogDescription>
              </DialogHeader>
              <IssueCertificateFormBody
                key={issueSession}
                slug={slug}
                students={data.students}
                classes={data.classes}
                onCancel={closeIssue}
                onSucceeded={closeIssue}
              />
            </DialogContent>
          </Dialog>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search certificate #, student name, ADM code, or token..."
                className="pl-9"
              />
            </div>

            <Select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="sm:w-52"
            >
              <option value="all">All Certificate Types</option>
              <option value="slc">School Leaving (SLC)</option>
              <option value="character">Character Certificate</option>
              <option value="bonafide">Bonafide Letter</option>
            </Select>

            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="sm:w-40"
            >
              <option value="all">All Statuses</option>
              <option value="valid">Valid QR</option>
              <option value="revoked">Revoked</option>
            </Select>
          </div>

          {filteredCertificates.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              {data.students.length === 0
                ? "Admit students first in Admissions or Students before issuing certificates."
                : "No certificates match your current filter."}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Certificate #</TableHead>
                  <TableHead>Type & Class</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Issue Date</TableHead>
                  <TableHead>QR Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredCertificates.map((cert) => (
                  <TableRow key={cert.id}>
                    <TableCell className="font-mono text-xs font-medium">
                      {cert.certificate_no}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium">
                        {CERTIFICATE_TYPE_LABELS[cert.certificate_type]}
                      </div>
                      <div className="text-muted-foreground">
                        {cert.last_class_name || "—"} • Conduct:{" "}
                        {cert.conduct_rating || "Good"}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      {cert.student ? (
                        <TenantLink
                          href={`/admin/students/${cert.student.id}`}
                          className="font-medium hover:text-primary hover:underline"
                        >
                          {cert.student.full_name}
                        </TenantLink>
                      ) : (
                        "—"
                      )}
                      <div className="text-muted-foreground">
                        {cert.student?.admission_no ?? ""} • S/O{" "}
                        {cert.family?.father_name ?? "—"}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">{cert.issue_date}</TableCell>
                    <TableCell>
                      <Badge
                        variant={cert.revoked_at ? "destructive" : "success"}
                      >
                        {cert.revoked_at ? "Revoked" : "Authentic QR"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setPreviewCert(cert)}
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          QR & Print
                        </Button>
                        <Button asChild size="sm" variant="outline">
                          <a
                            href={`/api/certificates/${cert.id}/pdf?download=1`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Download className="h-3.5 w-3.5" />
                            PDF
                          </a>
                        </Button>
                        <Button asChild size="sm" variant="ghost">
                          <Link
                            href={`/verify/${cert.verification_token}`}
                            target="_blank"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Verify
                          </Link>
                        </Button>
                        {!cert.revoked_at ? (
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={revokingId === cert.id}
                            onClick={() => handleRevoke(cert.id)}
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            {revokingId === cert.id ? "..." : "Revoke"}
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <CertificatePreviewDialog
        data={previewData}
        open={Boolean(previewCert)}
        onOpenChange={(next) => {
          if (!next) setPreviewCert(null);
        }}
      />
    </div>
  );
}

