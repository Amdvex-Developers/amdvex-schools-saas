"use client";

import type { ComponentProps } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getTenantBasePathFromPathname, toTenantHref } from "@/lib/tenant/host";

/**
 * Resolves relative tenant portal routes so links stay cleanly rooted under `/tenant/<slug>`
 * in path mode while staying clean (`/admin`, `/parent`, etc.) in subdomain mode.
 */
export function useTenantHref() {
  const pathname = usePathname();
  const basePath = getTenantBasePathFromPathname(pathname);
  return (href: string) => toTenantHref(href, basePath);
}

export function TenantLink({
  href,
  prefetch = false,
  ...props
}: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const resolveHref = useTenantHref();
  return <Link href={resolveHref(href)} prefetch={prefetch} {...props} />;
}

