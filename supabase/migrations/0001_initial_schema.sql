-- ============================================================================
-- Amdvex School SaaS (Phase 1 MVP) — Complete Multi-Tenant Database Schema
-- PostgreSQL / Supabase Migration 0001
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;

-- ----------------------------------------------------------------------------
-- 1. Domain Enums
-- ----------------------------------------------------------------------------
CREATE TYPE public.tenant_status AS ENUM (
  'trial',
  'active',
  'past_due',
  'suspended',
  'cancelled'
);

CREATE TYPE public.billing_cycle AS ENUM (
  'monthly',
  'quarterly',
  'annual'
);

CREATE TYPE public.app_role AS ENUM (
  'super_admin',
  'school_admin',
  'accountant',
  'teacher',
  'parent'
);

CREATE TYPE public.shift_type AS ENUM (
  'morning',
  'evening'
);

CREATE TYPE public.gender_type AS ENUM (
  'male',
  'female',
  'other'
);

CREATE TYPE public.inquiry_status AS ENUM (
  'new',
  'entry_test_scheduled',
  'entry_test_passed',
  'entry_test_failed',
  'converted',
  'rejected'
);

CREATE TYPE public.student_status AS ENUM (
  'active',
  'promoted',
  'graduated',
  'left',
  'expelled'
);

CREATE TYPE public.lifecycle_event_type AS ENUM (
  'admitted',
  'promoted',
  'transferred',
  'warning',
  'slc_issued',
  'character_cert_issued',
  'bonafide_issued',
  'left'
);

CREATE TYPE public.certificate_type AS ENUM (
  'slc',
  'character',
  'bonafide'
);

CREATE TYPE public.fee_frequency AS ENUM (
  'monthly',
  'annual',
  'one_time',
  'exam'
);

CREATE TYPE public.voucher_status AS ENUM (
  'unpaid',
  'partial',
  'paid',
  'overdue',
  'cancelled'
);

CREATE TYPE public.payment_method AS ENUM (
  'cash',
  'jazzcash',
  'easypaisa',
  'bank_transfer'
);

CREATE TYPE public.payment_status AS ENUM (
  'pending',
  'verified',
  'failed',
  'reversed'
);

CREATE TYPE public.attendance_status AS ENUM (
  'present',
  'absent',
  'late',
  'leave'
);

CREATE TYPE public.exam_term_type AS ENUM (
  'monthly',
  'mid_term',
  'final',
  'custom'
);

CREATE TYPE public.notification_channel AS ENUM (
  'sms',
  'whatsapp'
);

CREATE TYPE public.notification_event AS ENUM (
  'student_absent',
  'fee_challan_generated',
  'fee_paid_receipt',
  'fee_defaulter_reminder',
  'exam_results_published',
  'student_birthday',
  'bulk_announcement'
);

CREATE TYPE public.notification_status AS ENUM (
  'queued',
  'sent',
  'delivered',
  'failed'
);

-- ----------------------------------------------------------------------------
-- 2. Platform SaaS Tables (Plans, Tenants, Subscriptions, Credits)
-- ----------------------------------------------------------------------------
CREATE TABLE public.subscription_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  monthly_price_pkr numeric(12, 2) NOT NULL CHECK (monthly_price_pkr >= 0),
  max_students integer NOT NULL CHECK (max_students > 0),
  max_staff integer NOT NULL DEFAULT 50 CHECK (max_staff > 0),
  monthly_sms_quota integer NOT NULL DEFAULT 0 CHECK (monthly_sms_quota >= 0),
  monthly_whatsapp_quota integer NOT NULL DEFAULT 0 CHECK (monthly_whatsapp_quota >= 0),
  features jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  short_name text,
  registration_no text,
  emis_code text,
  city text NOT NULL DEFAULT 'Lahore',
  province text NOT NULL DEFAULT 'Punjab',
  address text,
  phone text,
  email text,
  logo_url text,
  primary_color text NOT NULL DEFAULT '#0f766e',
  shifts_enabled public.shift_type[] NOT NULL DEFAULT ARRAY['morning']::public.shift_type[],
  status public.tenant_status NOT NULL DEFAULT 'trial',
  subscription_plan_id uuid REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  subscription_starts_at timestamptz NOT NULL DEFAULT now(),
  subscription_ends_at timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  trial_ends_at timestamptz DEFAULT (now() + interval '14 days'),
  max_students_override integer CHECK (max_students_override IS NULL OR max_students_override > 0),
  sms_credits_balance integer NOT NULL DEFAULT 0 CHECK (sms_credits_balance >= 0),
  whatsapp_credits_balance integer NOT NULL DEFAULT 0 CHECK (whatsapp_credits_balance >= 0),
  suspension_reason text,
  onboarded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenants_slug_format_chk CHECK (
    slug ~ '^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$'
    AND slug NOT IN (
      'www', 'app', 'api', 'admin', 'super-admin', 'auth', 'verify',
      'static', 'cdn', 'mail', 'support', 'billing', 'docs', 'status'
    )
  ),
  CONSTRAINT tenants_primary_color_chk CHECK (primary_color ~ '^#[0-9a-fA-F]{6}$')
);

CREATE TABLE public.tenant_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  status public.tenant_status NOT NULL DEFAULT 'active',
  billing_cycle public.billing_cycle NOT NULL DEFAULT 'monthly',
  price_pkr numeric(12, 2) NOT NULL CHECK (price_pkr >= 0),
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  paid_at timestamptz,
  payment_reference text,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenant_subscriptions_period_chk CHECK (period_end > period_start)
);

CREATE TABLE public.credit_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  channel public.notification_channel NOT NULL,
  credits_delta integer NOT NULL,
  balance_after integer NOT NULL CHECK (balance_after >= 0),
  reason text NOT NULL,
  allocated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 3. Users, Profiles & Tenant Role Memberships
-- ----------------------------------------------------------------------------
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  email text,
  phone text,
  cnic text,
  avatar_url text,
  is_super_admin boolean NOT NULL DEFAULT false,
  default_tenant_id uuid REFERENCES public.tenants(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_cnic_format_chk CHECK (cnic IS NULL OR cnic ~ '^\d{5}-\d{7}-\d$')
);

CREATE TABLE public.tenant_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL CHECK (role <> 'super_admin'),
  is_active boolean NOT NULL DEFAULT true,
  employee_code text,
  designation text,
  invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id)
);

-- ----------------------------------------------------------------------------
-- 4. Academic Structure & Kinship Families (Module 2, 3, 4, 5)
-- ----------------------------------------------------------------------------
CREATE TABLE public.academic_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  is_current boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name),
  CONSTRAINT academic_years_dates_chk CHECK (end_date > start_date)
);

CREATE UNIQUE INDEX academic_years_one_current_idx
  ON public.academic_years (tenant_id)
  WHERE is_current = true;

CREATE TABLE public.classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  level_order integer NOT NULL DEFAULT 1,
  default_monthly_fee_pkr numeric(12, 2) NOT NULL DEFAULT 0 CHECK (default_monthly_fee_pkr >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);

CREATE TABLE public.sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  name text NOT NULL,
  shift public.shift_type NOT NULL DEFAULT 'morning',
  capacity integer NOT NULL DEFAULT 40 CHECK (capacity > 0),
  class_teacher_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, class_id, name, shift)
);

CREATE TABLE public.subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);

CREATE TABLE public.class_subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  total_marks numeric(6, 2) NOT NULL DEFAULT 100 CHECK (total_marks > 0),
  passing_marks numeric(6, 2) NOT NULL DEFAULT 33 CHECK (passing_marks >= 0),
  teacher_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, class_id, subject_id)
);

CREATE TABLE public.families (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  family_code text NOT NULL,
  father_name text NOT NULL,
  father_cnic text NOT NULL CHECK (father_cnic ~ '^\d{5}-\d{7}-\d$'),
  father_phone text NOT NULL,
  mother_name text,
  mother_cnic text CHECK (mother_cnic IS NULL OR mother_cnic ~ '^\d{5}-\d{7}-\d$'),
  mother_phone text,
  guardian_name text,
  guardian_phone text,
  email text,
  address text,
  city text,
  parent_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  sibling_discount_percent numeric(5, 2) NOT NULL DEFAULT 0 CHECK (sibling_discount_percent >= 0 AND sibling_discount_percent <= 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, family_code),
  UNIQUE (tenant_id, father_cnic)
);

-- ----------------------------------------------------------------------------
-- 5. Admissions, Students, Lifecycle History & QR Certificates (Module 2)
-- ----------------------------------------------------------------------------
CREATE TABLE public.admission_inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  inquiry_no text NOT NULL,
  student_name text NOT NULL,
  father_name text NOT NULL,
  father_cnic text CHECK (father_cnic IS NULL OR father_cnic ~ '^\d{5}-\d{7}-\d$'),
  father_phone text NOT NULL,
  date_of_birth date,
  gender public.gender_type,
  desired_class_id uuid REFERENCES public.classes(id) ON DELETE SET NULL,
  preferred_shift public.shift_type NOT NULL DEFAULT 'morning',
  previous_school text,
  entry_test_date timestamptz,
  entry_test_total_marks numeric(6, 2) CHECK (entry_test_total_marks IS NULL OR entry_test_total_marks > 0),
  entry_test_obtained_marks numeric(6, 2) CHECK (entry_test_obtained_marks IS NULL OR entry_test_obtained_marks >= 0),
  entry_test_remarks text,
  status public.inquiry_status NOT NULL DEFAULT 'new',
  converted_student_id uuid,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, inquiry_no)
);

CREATE TABLE public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE RESTRICT,
  admission_no text NOT NULL,
  roll_no text,
  full_name text NOT NULL,
  date_of_birth date NOT NULL,
  gender public.gender_type NOT NULL,
  b_form_no text CHECK (b_form_no IS NULL OR b_form_no ~ '^\d{5}-\d{7}-\d$'),
  photo_r2_key text,
  academic_year_id uuid REFERENCES public.academic_years(id) ON DELETE SET NULL,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  section_id uuid REFERENCES public.sections(id) ON DELETE SET NULL,
  shift public.shift_type NOT NULL DEFAULT 'morning',
  admission_date date NOT NULL DEFAULT current_date,
  status public.student_status NOT NULL DEFAULT 'active',
  blood_group text,
  medical_notes text,
  address text,
  sibling_order integer NOT NULL DEFAULT 1 CHECK (sibling_order >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, admission_no)
);

ALTER TABLE public.admission_inquiries
  ADD CONSTRAINT admission_inquiries_converted_student_fk
  FOREIGN KEY (converted_student_id) REFERENCES public.students(id) ON DELETE SET NULL;

CREATE TABLE public.student_lifecycle_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  event_type public.lifecycle_event_type NOT NULL,
  from_class_id uuid REFERENCES public.classes(id) ON DELETE SET NULL,
  to_class_id uuid REFERENCES public.classes(id) ON DELETE SET NULL,
  from_section_id uuid REFERENCES public.sections(id) ON DELETE SET NULL,
  to_section_id uuid REFERENCES public.sections(id) ON DELETE SET NULL,
  academic_year_id uuid REFERENCES public.academic_years(id) ON DELETE SET NULL,
  description text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  performed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.student_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  certificate_type public.certificate_type NOT NULL,
  certificate_no text NOT NULL,
  verification_token text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  issue_date date NOT NULL DEFAULT current_date,
  last_class_name text,
  conduct_rating text DEFAULT 'Good',
  remarks text,
  pdf_r2_key text,
  issued_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, certificate_no)
);

-- ----------------------------------------------------------------------------
-- 6. Fees Management, Barcoded Vouchers & Hybrid Payments (Module 3)
-- ----------------------------------------------------------------------------
CREATE TABLE public.fee_heads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  frequency public.fee_frequency NOT NULL,
  is_refundable boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);

CREATE TABLE public.fee_structures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  academic_year_id uuid NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  fee_head_id uuid NOT NULL REFERENCES public.fee_heads(id) ON DELETE CASCADE,
  amount_pkr numeric(12, 2) NOT NULL CHECK (amount_pkr >= 0),
  due_day_of_month smallint NOT NULL DEFAULT 10 CHECK (due_day_of_month BETWEEN 1 AND 28),
  late_fee_pkr numeric(12, 2) NOT NULL DEFAULT 0 CHECK (late_fee_pkr >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, academic_year_id, class_id, fee_head_id)
);

CREATE TABLE public.student_scholarships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  title text NOT NULL,
  discount_mode text NOT NULL CHECK (discount_mode IN ('percent', 'fixed_pkr')),
  discount_value numeric(12, 2) NOT NULL CHECK (discount_value >= 0),
  applies_to_fee_head_id uuid REFERENCES public.fee_heads(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.fee_vouchers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE RESTRICT,
  academic_year_id uuid REFERENCES public.academic_years(id) ON DELETE SET NULL,
  challan_no text NOT NULL,
  barcode_value text NOT NULL UNIQUE,
  billing_month date NOT NULL,
  issue_date date NOT NULL DEFAULT current_date,
  due_date date NOT NULL,
  subtotal_pkr numeric(12, 2) NOT NULL CHECK (subtotal_pkr >= 0),
  discount_pkr numeric(12, 2) NOT NULL DEFAULT 0 CHECK (discount_pkr >= 0),
  arrears_pkr numeric(12, 2) NOT NULL DEFAULT 0 CHECK (arrears_pkr >= 0),
  late_fee_pkr numeric(12, 2) NOT NULL DEFAULT 0 CHECK (late_fee_pkr >= 0),
  write_off_pkr numeric(12, 2) NOT NULL DEFAULT 0 CHECK (write_off_pkr >= 0),
  total_payable_pkr numeric(12, 2) NOT NULL CHECK (total_payable_pkr >= 0),
  paid_amount_pkr numeric(12, 2) NOT NULL DEFAULT 0 CHECK (paid_amount_pkr >= 0),
  status public.voucher_status NOT NULL DEFAULT 'unpaid',
  pdf_r2_key text,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, challan_no)
);

CREATE TABLE public.fee_voucher_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  voucher_id uuid NOT NULL REFERENCES public.fee_vouchers(id) ON DELETE CASCADE,
  fee_head_id uuid REFERENCES public.fee_heads(id) ON DELETE SET NULL,
  description text NOT NULL,
  amount_pkr numeric(12, 2) NOT NULL CHECK (amount_pkr >= 0)
);

CREATE TABLE public.fee_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  voucher_id uuid NOT NULL REFERENCES public.fee_vouchers(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  receipt_no text NOT NULL,
  amount_pkr numeric(12, 2) NOT NULL CHECK (amount_pkr > 0),
  payment_method public.payment_method NOT NULL,
  status public.payment_status NOT NULL DEFAULT 'verified',
  gateway_txn_ref text,
  gateway_response_code text,
  gateway_raw_payload jsonb,
  collected_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  paid_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, receipt_no)
);

CREATE TABLE public.payment_gateway_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('jazzcash', 'easypaisa')),
  is_enabled boolean NOT NULL DEFAULT false,
  is_sandbox boolean NOT NULL DEFAULT true,
  merchant_id text,
  store_id text,
  encrypted_password text,
  encrypted_integrity_salt text,
  webhook_secret text,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, provider)
);

CREATE TABLE public.payment_webhook_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('jazzcash', 'easypaisa')),
  gateway_txn_ref text,
  signature_valid boolean NOT NULL DEFAULT false,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processing_status text NOT NULL DEFAULT 'received',
  error_message text,
  received_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 7. Attendance Management (Module 4)
-- ----------------------------------------------------------------------------
CREATE TABLE public.attendance_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  academic_year_id uuid REFERENCES public.academic_years(id) ON DELETE SET NULL,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  section_id uuid NOT NULL REFERENCES public.sections(id) ON DELETE CASCADE,
  shift public.shift_type NOT NULL,
  attendance_date date NOT NULL,
  marked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, class_id, section_id, shift, attendance_date)
);

CREATE TABLE public.attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.attendance_sessions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  attendance_date date NOT NULL,
  shift public.shift_type NOT NULL,
  status public.attendance_status NOT NULL DEFAULT 'present',
  leave_reason text,
  parent_notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, student_id, attendance_date, shift)
);

-- ----------------------------------------------------------------------------
-- 8. Timetable, Date Sheet & Examinations (Module 5)
-- ----------------------------------------------------------------------------
CREATE TABLE public.timetable_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  academic_year_id uuid NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  section_id uuid NOT NULL REFERENCES public.sections(id) ON DELETE CASCADE,
  shift public.shift_type NOT NULL,
  day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 1 AND 6),
  period_number smallint NOT NULL CHECK (period_number >= 1),
  start_time time NOT NULL,
  end_time time NOT NULL,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  teacher_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  room_label text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT timetable_time_chk CHECK (end_time > start_time),
  UNIQUE (tenant_id, academic_year_id, class_id, section_id, shift, day_of_week, period_number)
);

CREATE UNIQUE INDEX timetable_teacher_conflict_idx
  ON public.timetable_slots (tenant_id, academic_year_id, shift, day_of_week, period_number, teacher_user_id)
  WHERE teacher_user_id IS NOT NULL;

CREATE TABLE public.grading_scales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  rules jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);

CREATE TABLE public.exam_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  academic_year_id uuid NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
  name text NOT NULL,
  term_type public.exam_term_type NOT NULL DEFAULT 'mid_term',
  weightage_percent numeric(5, 2) NOT NULL CHECK (weightage_percent > 0 AND weightage_percent <= 100),
  grading_scale_id uuid REFERENCES public.grading_scales(id) ON DELETE SET NULL,
  start_date date,
  end_date date,
  is_published boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, academic_year_id, name)
);

CREATE TABLE public.exam_date_sheet_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  exam_term_id uuid NOT NULL REFERENCES public.exam_terms(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  exam_date date NOT NULL,
  shift public.shift_type NOT NULL DEFAULT 'morning',
  start_time time NOT NULL,
  end_time time NOT NULL,
  total_marks numeric(6, 2) NOT NULL DEFAULT 100 CHECK (total_marks > 0),
  passing_marks numeric(6, 2) NOT NULL DEFAULT 33 CHECK (passing_marks >= 0),
  room_label text,
  UNIQUE (tenant_id, exam_term_id, class_id, subject_id)
);

CREATE TABLE public.exam_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  exam_term_id uuid NOT NULL REFERENCES public.exam_terms(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  max_marks numeric(6, 2) NOT NULL CHECK (max_marks > 0),
  obtained_marks numeric(6, 2) CHECK (obtained_marks IS NULL OR (obtained_marks >= 0 AND obtained_marks <= max_marks)),
  is_absent boolean NOT NULL DEFAULT false,
  remarks text,
  entered_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, exam_term_id, student_id, subject_id)
);

CREATE TABLE public.exam_result_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  exam_term_id uuid NOT NULL REFERENCES public.exam_terms(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  section_id uuid REFERENCES public.sections(id) ON DELETE SET NULL,
  total_marks numeric(8, 2) NOT NULL,
  obtained_marks numeric(8, 2) NOT NULL,
  percentage numeric(5, 2) NOT NULL,
  grade text NOT NULL,
  class_position integer,
  attendance_percentage numeric(5, 2),
  teacher_narrative_remarks text,
  result_card_r2_key text,
  generated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, exam_term_id, student_id)
);

-- ----------------------------------------------------------------------------
-- 9. Branded SMS & WhatsApp Notifications + Audit Logs (Module 6)
-- ----------------------------------------------------------------------------
CREATE TABLE public.notification_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  event_type public.notification_event NOT NULL,
  channel public.notification_channel NOT NULL,
  name text NOT NULL,
  body_template text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, event_type, channel)
);

CREATE TABLE public.notification_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  event_type public.notification_event NOT NULL,
  channel public.notification_channel NOT NULL,
  recipient_phone text NOT NULL,
  recipient_name text,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  rendered_body text NOT NULL,
  status public.notification_status NOT NULL DEFAULT 'queued',
  provider_message_id text,
  credits_used integer NOT NULL DEFAULT 1 CHECK (credits_used >= 0),
  error_message text,
  sent_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 10. Performance & Foreign-Key Indexes for Multi-Tenant Queries
-- ----------------------------------------------------------------------------
CREATE INDEX tenants_status_idx ON public.tenants (status);
CREATE INDEX tenants_plan_idx ON public.tenants (subscription_plan_id);
CREATE INDEX tenant_subscriptions_tenant_idx ON public.tenant_subscriptions (tenant_id, period_end DESC);
CREATE INDEX tenant_subscriptions_plan_idx ON public.tenant_subscriptions (plan_id);
CREATE INDEX credit_allocations_tenant_idx ON public.credit_allocations (tenant_id, created_at DESC);
CREATE INDEX profiles_default_tenant_idx ON public.profiles (default_tenant_id) WHERE default_tenant_id IS NOT NULL;
CREATE INDEX tenant_memberships_user_idx ON public.tenant_memberships (user_id, is_active);
CREATE INDEX tenant_memberships_tenant_role_idx ON public.tenant_memberships (tenant_id, role, is_active);
CREATE INDEX sections_class_idx ON public.sections (tenant_id, class_id);
CREATE INDEX sections_teacher_idx ON public.sections (class_teacher_user_id) WHERE class_teacher_user_id IS NOT NULL;
CREATE INDEX class_subjects_class_idx ON public.class_subjects (tenant_id, class_id, subject_id);
CREATE INDEX class_subjects_teacher_idx ON public.class_subjects (teacher_user_id) WHERE teacher_user_id IS NOT NULL;
CREATE INDEX families_tenant_phone_idx ON public.families (tenant_id, father_phone);
CREATE INDEX families_parent_user_idx ON public.families (parent_user_id) WHERE parent_user_id IS NOT NULL;
CREATE INDEX admission_inquiries_tenant_status_idx ON public.admission_inquiries (tenant_id, status, created_at DESC);
CREATE INDEX admission_inquiries_class_idx ON public.admission_inquiries (desired_class_id) WHERE desired_class_id IS NOT NULL;
CREATE INDEX students_tenant_class_idx ON public.students (tenant_id, class_id, section_id, status);
CREATE INDEX students_tenant_family_idx ON public.students (tenant_id, family_id);
CREATE INDEX students_year_idx ON public.students (academic_year_id) WHERE academic_year_id IS NOT NULL;
CREATE INDEX student_lifecycle_events_student_idx ON public.student_lifecycle_events (tenant_id, student_id, occurred_at DESC);
CREATE INDEX student_certificates_student_idx ON public.student_certificates (tenant_id, student_id);
CREATE INDEX fee_structures_lookup_idx ON public.fee_structures (tenant_id, academic_year_id, class_id, fee_head_id);
CREATE INDEX student_scholarships_student_idx ON public.student_scholarships (tenant_id, student_id, is_active);
CREATE INDEX fee_vouchers_tenant_status_idx ON public.fee_vouchers (tenant_id, status, due_date);
CREATE INDEX fee_vouchers_tenant_student_idx ON public.fee_vouchers (tenant_id, student_id, billing_month DESC);
CREATE INDEX fee_vouchers_tenant_family_idx ON public.fee_vouchers (tenant_id, family_id, status);
CREATE INDEX fee_voucher_items_voucher_idx ON public.fee_voucher_items (tenant_id, voucher_id);
CREATE INDEX fee_payments_tenant_paid_idx ON public.fee_payments (tenant_id, paid_at DESC);
CREATE INDEX fee_payments_voucher_idx ON public.fee_payments (tenant_id, voucher_id);
CREATE INDEX fee_payments_student_idx ON public.fee_payments (tenant_id, student_id);
CREATE INDEX payment_webhook_logs_tenant_idx ON public.payment_webhook_logs (tenant_id, received_at DESC);
CREATE INDEX attendance_sessions_lookup_idx ON public.attendance_sessions (tenant_id, attendance_date DESC, class_id, section_id);
CREATE INDEX attendance_records_tenant_date_idx ON public.attendance_records (tenant_id, attendance_date, status);
CREATE INDEX attendance_records_student_idx ON public.attendance_records (tenant_id, student_id, attendance_date DESC);
CREATE INDEX attendance_records_session_idx ON public.attendance_records (session_id);
CREATE INDEX timetable_slots_lookup_idx ON public.timetable_slots (tenant_id, academic_year_id, class_id, section_id, shift);
CREATE INDEX exam_terms_year_idx ON public.exam_terms (tenant_id, academic_year_id);
CREATE INDEX exam_date_sheet_term_idx ON public.exam_date_sheet_entries (tenant_id, exam_term_id, class_id);
CREATE INDEX exam_marks_term_student_idx ON public.exam_marks (tenant_id, exam_term_id, student_id);
CREATE INDEX exam_result_summaries_term_idx ON public.exam_result_summaries (tenant_id, exam_term_id, class_id);
CREATE INDEX notification_logs_tenant_created_idx ON public.notification_logs (tenant_id, created_at DESC);
CREATE INDEX notification_logs_student_idx ON public.notification_logs (student_id) WHERE student_id IS NOT NULL;
CREATE INDEX audit_logs_tenant_created_idx ON public.audit_logs (tenant_id, created_at DESC);

