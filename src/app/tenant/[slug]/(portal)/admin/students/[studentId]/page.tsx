import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import * as z from "zod";
import { StudentProfileView } from "@/components/admissions/student-profile-view";
import { generateCertificateQrSvg } from "@/lib/admissions/certificate-pdf";
import { getStudentProfileData } from "@/lib/admissions/queries";
import { buildCertificateVerificationUrl } from "@/lib/admissions/schemas";
import { requireTenantSession } from "@/lib/auth/dal";

async function StudentProfileContent({
  params,
}: {
  params: Promise<{ slug: string; studentId: string }>;
}) {
  await connection();
  const { slug, studentId } = await params;

  if (!z.uuid().safeParse(studentId).success) {
    notFound();
  }

  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: `/admin/students/${studentId}`,
  });

  const data = await getStudentProfileData(ctx, studentId);
  if (!data) {
    notFound();
  }

  const qrEntries = await Promise.all(
    data.certificates.map(async (cert) => {
      const url = buildCertificateVerificationUrl(
        cert.verification_token,
        data.rootDomain,
        data.protocol
      );
      const svg = await generateCertificateQrSvg(url);
      return [cert.id, svg] as const;
    })
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <StudentProfileView
        slug={ctx.tenant.slug}
        tenant={ctx.tenant}
        data={data}
        qrSvgByCertId={Object.fromEntries(qrEntries)}
      />
    </div>
  );
}

export default function StudentProfilePage(props: {
  params: Promise<{ slug: string; studentId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      }
    >
      <StudentProfileContent params={props.params} />
    </Suspense>
  );
}

