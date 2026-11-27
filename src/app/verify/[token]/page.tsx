import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { CheckCircle2, QrCode, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { hasSupabaseEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CERTIFICATE_TYPE_LABELS } from "@/lib/admissions/schemas";

interface CertificateVerificationRow {
  is_valid: boolean;
  certificate_no: string;
  certificate_type: "slc" | "character" | "bonafide";
  issue_date: string;
  revoked_at: string | null;
  student_name: string;
  admission_no: string;
  last_class_name: string | null;
  conduct_rating: string | null;
  school_name: string;
  school_city: string;
  school_slug: string;
}

async function VerifyCertificateContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;

  if (!hasSupabaseEnv()) {
    return (
      <Card className="max-w-lg w-full">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-primary" />
            QR Certificate Verification
          </CardTitle>
          <CardDescription>
            Verification token: <code className="font-mono">{token}</code>
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Connect Supabase credentials in <code>.env.local</code> to verify issued school
          certificates live against <code>verify_certificate_by_token</code>.
        </CardContent>
      </Card>
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("verify_certificate_by_token", {
    p_token: token,
  });

  const cert = (data?.[0] ?? null) as CertificateVerificationRow | null;

  if (!cert) {
    return (
      <Card className="max-w-lg w-full text-center">
        <CardHeader>
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-destructive">
            <XCircle className="h-6 w-6" />
          </div>
          <CardTitle>Certificate Not Found</CardTitle>
          <CardDescription>
            No valid school record matched verification code{" "}
            <code className="font-mono">{token}</code>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href="/">Return Home</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="max-w-lg w-full">
      <CardHeader className="space-y-2">
        <div className="flex items-center justify-between">
          <Badge variant={cert.is_valid ? "success" : "destructive"}>
            {cert.is_valid ? "Authentic Certificate" : "Revoked Certificate"}
          </Badge>
          <span className="font-mono text-xs text-muted-foreground">
            {cert.certificate_no}
          </span>
        </div>
        <CardTitle className="flex items-center gap-2">
          {cert.is_valid ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          ) : (
            <XCircle className="h-5 w-5 text-destructive" />
          )}
          {CERTIFICATE_TYPE_LABELS[cert.certificate_type]}
        </CardTitle>
        <CardDescription>
          Issued by {cert.school_name} ({cert.school_city})
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <div className="flex justify-between border-b border-border py-2">
          <span className="text-muted-foreground">Student Name</span>
          <span className="font-medium">{cert.student_name}</span>
        </div>
        <div className="flex justify-between border-b border-border py-2">
          <span className="text-muted-foreground">Admission No.</span>
          <span className="font-mono">{cert.admission_no}</span>
        </div>
        {cert.last_class_name ? (
          <div className="flex justify-between border-b border-border py-2">
            <span className="text-muted-foreground">Class / Last Class</span>
            <span>{cert.last_class_name}</span>
          </div>
        ) : null}
        {cert.conduct_rating ? (
          <div className="flex justify-between border-b border-border py-2">
            <span className="text-muted-foreground">Conduct / Character</span>
            <span>{cert.conduct_rating}</span>
          </div>
        ) : null}
        <div className="flex justify-between border-b border-border py-2">
          <span className="text-muted-foreground">Issue Date</span>
          <span>{cert.issue_date}</span>
        </div>
        {cert.revoked_at ? (
          <div className="flex justify-between py-2 text-destructive">
            <span className="font-medium">Revoked On</span>
            <span className="font-mono">{cert.revoked_at.slice(0, 10)}</span>
          </div>
        ) : (
          <div className="pt-2 text-xs text-muted-foreground">
            Verification Token: <code className="font-mono">{token}</code>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function VerifyCertificatePage(
  props: PageProps<"/verify/[token]">
) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Suspense
        fallback={
          <Card className="h-72 w-full max-w-lg animate-pulse bg-card" />
        }
      >
        <VerifyCertificateContent params={props.params} />
      </Suspense>
    </main>
  );
}

