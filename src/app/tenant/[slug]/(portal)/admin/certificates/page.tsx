import { Suspense } from "react";
import { connection } from "next/server";
import { CertificatesManager } from "@/components/admissions/certificates-manager";
import { generateCertificateQrSvg } from "@/lib/admissions/certificate-pdf";
import { getCertificatesPageData } from "@/lib/admissions/queries";
import { buildCertificateVerificationUrl } from "@/lib/admissions/schemas";
import { requireTenantSession } from "@/lib/auth/dal";

async function CertificatesContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const ctx = await requireTenantSession(slug, {
    allowedRoles: ["school_admin"],
    nextPath: "/admin/certificates",
  });

  const data = await getCertificatesPageData(ctx);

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
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          QR Verification Certificates
        </h1>
        <p className="text-sm text-muted-foreground">
          Issue tamper-proof School Leaving Certificates (SLC), Character
          Certificates, and Bonafide Letters for {ctx.tenant.name}.
        </p>
      </div>

      <CertificatesManager
        slug={ctx.tenant.slug}
        tenant={ctx.tenant}
        data={data}
        qrSvgByCertId={Object.fromEntries(qrEntries)}
      />
    </div>
  );
}

export default function CertificatesPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-xl border border-border bg-card" />
      }
    >
      <CertificatesContent params={props.params} />
    </Suspense>
  );
}

