# Amdvex School SaaS

Multi-tenant School Management SaaS built with **Next.js 16.4.6** (`App Router`, `Turbopack`, `cacheComponents`, `partialPrefetching`), **Supabase PostgreSQL + Auth + Strict RLS**, **`pdf-lib` + `qrcode`**, and **Per-School Automated WhatsApp Integration**.

## Core Modules

1. **Multi-Tenant Subdomain Routing & Platform Super Admin (`/super-admin`, `/onboarding`)**
   - Campus subdomain isolation (`<slug>.yourdomain.com`), 14-day trial onboarding, subscription plans (PKR), SMS/WhatsApp credit ledger, and platform audit logs.
2. **Campus Administration (`/admin/*`)**
   - Branding & Morning/Evening shifts, Academic Years/Classes/Sections/Subjects, Staff RBAC (`school_admin`, `accountant`, `teacher`, `parent`).
3. **Admissions, Kinship & QR Certificates (`/admin/admissions`, `/admin/students`, `/verify/[token]`)**
   - Inquiry -> Entry Test -> Enrollment, Father CNIC sibling concessions, bulk class promotion, and QR-verified SLC/Character/Bonafide PDF certificates.
4. **Fees, Barcoded Challans & Counter POS (`/accountant/*`, `/parent`)**
   - Dual-copy Code 128 A4 PDF challans, arrears rollover, scholarships, Counter Cash POS, JazzCash/EasyPaisa proof reconciliation + HMAC webhook settlement (`/api/webhooks/payments/[provider]`).
5. **Teacher Hub & Exams (`/teacher/*`)**
   - Shift attendance roll call with automated absent alerts, conflict-free Mon-Sat timetables, BISE grading scales, marks grid, rank computation, and single/bulk A4 Result Card PDFs.
6. **Automated WhatsApp, Communications, Reports & Audit (`/admin/communications`, `/admin/reports`)**
   - Per-school Meta Cloud API or WhatsApp Bridge webhook credentials encrypted at rest with AES-256-GCM, zero-click auto-dispatch across attendance/fees/exams/birthdays, template editor, daily cron (`/api/cron/whatsapp-auto`), formula-safe CSV exports (`/api/reports/export`), and immutable audit trail.

## Environment Setup

Copy `.env.example` to `.env.local` and configure:

- `NEXT_PUBLIC_ROOT_DOMAIN` (`localhost:3000` locally, or `yourdomain.com` in production)
- `NEXT_PUBLIC_APP_PROTOCOL` (`http` locally, `https` in production)
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `CREDENTIALS_ENCRYPTION_KEY` (random 64-char hex key for per-school encrypted WhatsApp tokens)
- Optional: `R2_*` (Cloudflare R2 logos), `SMS_PROVIDER_*`, `WHATSAPP_*`, `CRON_SECRET`, `DATABASE_URL`

## Local Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Database Migrations & Super Admin

```bash
npm run db:migrate -- --seed
npm run db:create-super-admin -- --email owner@amdvex.com --password <strong-password> --name "Platform Owner"
```

## Production Deployment (Vercel)

1. Set Node.js runtime to `24.x` (`engines.node` configured in `package.json`).
2. Add all environment variables from `.env.example` into Vercel Project Settings.
3. Attach a wildcard custom domain (`*.yourdomain.com`) with `NEXT_PUBLIC_ROOT_DOMAIN="yourdomain.com"` and `NEXT_PUBLIC_APP_PROTOCOL="https"`.
4. Add `https://*.yourdomain.com/**` and `https://yourdomain.com/**` to Supabase Authentication Redirect URLs.
5. `vercel.json` schedules `/api/cron/whatsapp-auto` daily at `03:00 UTC` (`08:00 AM PKT`).
