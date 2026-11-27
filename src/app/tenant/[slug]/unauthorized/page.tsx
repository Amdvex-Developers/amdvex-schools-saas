import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { signOutAction } from "@/lib/auth/actions";

export default function TenantUnauthorizedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="max-w-md w-full text-center">
        <CardHeader className="space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-destructive">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <CardTitle>Campus Access Restricted</CardTitle>
          <CardDescription>
            Your account either belongs to another school tenant or lacks the required
            role for this section.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 sm:flex-row sm:justify-center">
          <form action={signOutAction.bind(null, "/login")}>
            <Button type="submit" variant="outline" className="w-full">
              Sign Out & Switch User
            </Button>
          </form>
          <Button asChild>
            <Link href="/">Back to School Home</Link>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}

