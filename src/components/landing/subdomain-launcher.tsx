"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowUpRight, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  buildTenantPortalEntryUrl,
  isValidTenantSlug,
  supportsWildcardSubdomains,
} from "@/lib/tenant/host";

interface SubdomainLauncherProps {
  rootDomain: string;
  protocol: "http" | "https";
}

const emptySubscribe = () => () => {};

function getClientOriginSnapshot(): string {
  return `${window.location.protocol === "https:" ? "https" : "http"}|${window.location.host}`;
}

export function SubdomainLauncher({
  rootDomain,
  protocol,
}: SubdomainLauncherProps) {
  const [slug, setSlug] = useState("al-noor-academy");
  const [error, setError] = useState<string | null>(null);
  const originSnapshot = useSyncExternalStore(
    emptySubscribe,
    getClientOriginSnapshot,
    () => ""
  );

  const [snapshotProto, snapshotHost] = originSnapshot
    ? (originSnapshot.split("|") as ["http" | "https", string])
    : [protocol, rootDomain];
  const activeHost = snapshotHost || rootDomain;
  const activeProtocol = snapshotProto || protocol;
  const usesSubdomains = supportsWildcardSubdomains(activeHost, rootDomain);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const normalized = slug.trim().toLowerCase();
    if (!isValidTenantSlug(normalized)) {
      setError(
        "Enter a valid subdomain slug (lowercase letters, numbers, and hyphens, 3–50 chars)."
      );
      return;
    }
    setError(null);
    window.location.href = buildTenantPortalEntryUrl({
      slug: normalized,
      path: "/login",
      activeHost,
      configuredRootDomain: rootDomain,
      protocol: activeProtocol,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="flex flex-1 items-center gap-2">
          {!usesSubdomains ? (
            <span className="shrink-0 font-mono text-xs text-muted-foreground">
              /tenant/
            </span>
          ) : null}
          <div className="relative flex-1">
            <Globe className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="school-slug"
              aria-label="School Subdomain Slug"
              className="pl-9 font-mono text-sm"
            />
          </div>
          {usesSubdomains ? (
            <span className="shrink-0 font-mono text-xs text-muted-foreground">
              .{rootDomain}
            </span>
          ) : null}
        </div>
        <Button type="submit" variant="outline" className="shrink-0">
          Open School Portal
          <ArrowUpRight className="h-4 w-4" />
        </Button>
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </form>
  );
}

