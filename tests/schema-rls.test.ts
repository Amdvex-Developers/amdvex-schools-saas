import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("PostgreSQL Multi-Tenant Schema & RLS Integrity", () => {
  const schemaSql = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/0001_initial_schema.sql"),
    "utf8"
  );
  const rlsSql = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/0002_rls_policies.sql"),
    "utf8"
  );
  const fnSql = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/0003_functions_and_triggers.sql"),
    "utf8"
  );
  const brokerSql = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/0008_brokers_and_restricted_portal.sql"),
    "utf8"
  );

  it("enables Row-Level Security and defines policies on every public table", () => {
    const tableMatches = [
      ...schemaSql.matchAll(/CREATE TABLE public\.([a-z0-9_]+)\s*\(/g),
    ].map((m) => m[1]);

    expect(tableMatches.length).toBeGreaterThanOrEqual(30);

    for (const table of tableMatches) {
      expect(rlsSql).toContain(
        `ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`
      );
      const policyRegex = new RegExp(`ON public\\.${table}\\s+FOR\\s+`, "i");
      expect(rlsSql).toMatch(policyRegex);
    }

    for (const brokerTable of ["brokers", "broker_leads"]) {
      expect(brokerSql).toContain(
        `ALTER TABLE public.${brokerTable} ENABLE ROW LEVEL SECURITY;`
      );
      expect(brokerSql).toMatch(
        new RegExp(`ON public\\.${brokerTable}\\s+FOR\\s+`, "i")
      );
    }
  });

  it("keeps RLS SECURITY DEFINER helpers in non-exposed private schema with empty search_path", () => {
    expect(rlsSql).toContain("CREATE SCHEMA IF NOT EXISTS private;");
    expect(rlsSql).not.toMatch(/CREATE OR REPLACE FUNCTION public\.(is_super_admin|has_tenant_access)/);
    expect(rlsSql).not.toMatch(/auth\.role\(\)/);
    expect(fnSql).toContain("SET search_path = ''");
    expect(brokerSql).toContain("CREATE OR REPLACE FUNCTION private.current_broker_id()");
    expect(brokerSql).toContain("SET search_path = ''");
  });
});
