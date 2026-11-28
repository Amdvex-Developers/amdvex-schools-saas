import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnv(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  for (const raw of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

function getArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

async function main() {
  loadEnv(path.resolve(process.cwd(), ".env.local"));
  loadEnv(path.resolve(process.cwd(), ".env"));

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceKey) {
    console.error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local."
    );
    process.exit(1);
  }

  const email = getArg("--email");
  const password = getArg("--password");
  const fullName = getArg("--name") || "Platform Super Admin";

  if (!email || !password) {
    console.error(
      "Usage: npm run db:create-super-admin -- --email owner@amdvex.com --password <strong-password> --name \"Platform Owner\""
    );
    process.exit(1);
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: listRes } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  const existing = listRes?.users.find(
    (u) => u.email?.toLowerCase() === email.toLowerCase()
  );

  let userId: string;
  if (existing) {
    userId = existing.id;
    console.log(`Found existing user ${email} (${userId}). Promoting to Super Admin...`);
  } else {
    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error || !created.user) {
      console.error("Failed to create auth user:", error?.message);
      process.exit(1);
    }
    userId = created.user.id;
    console.log(`Created auth user ${email} (${userId}).`);
  }

  const { error: profileErr } = await admin.from("profiles").upsert({
    id: userId,
    full_name: fullName,
    email,
    is_super_admin: true,
    role: "super_admin",
    default_tenant_id: null,
  });

  if (profileErr) {
    console.error("Failed to promote profile:", profileErr.message);
    process.exit(1);
  }

  console.log(`SUCCESS: ${email} is now a Platform Super Admin.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

