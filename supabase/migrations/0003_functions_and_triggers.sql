-- ============================================================================
-- Amdvex School SaaS — Triggers, Auth Hooks & Public Verification RPCs
-- PostgreSQL / Supabase Migration 0003
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Automatic updated_at Trigger
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_subscription_plans_updated_at
  BEFORE UPDATE ON public.subscription_plans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_tenants_updated_at
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_tenant_memberships_updated_at
  BEFORE UPDATE ON public.tenant_memberships
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_families_updated_at
  BEFORE UPDATE ON public.families
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_admission_inquiries_updated_at
  BEFORE UPDATE ON public.admission_inquiries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_students_updated_at
  BEFORE UPDATE ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_fee_vouchers_updated_at
  BEFORE UPDATE ON public.fee_vouchers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_attendance_records_updated_at
  BEFORE UPDATE ON public.attendance_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_exam_marks_updated_at
  BEFORE UPDATE ON public.exam_marks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_payment_gateway_configs_updated_at
  BEFORE UPDATE ON public.payment_gateway_configs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_notification_templates_updated_at
  BEFORE UPDATE ON public.notification_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Privilege Escalation Guards on Profiles & Tenants
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_profile_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (select auth.uid()) IS NOT NULL AND NOT private.is_super_admin() THEN
    IF NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin THEN
      RAISE EXCEPTION 'Only platform super admins can modify is_super_admin.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_profile_privilege
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_privilege_escalation();

CREATE OR REPLACE FUNCTION public.guard_tenant_billing_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (select auth.uid()) IS NOT NULL AND NOT private.is_super_admin() THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.subscription_plan_id IS DISTINCT FROM OLD.subscription_plan_id
       OR NEW.subscription_starts_at IS DISTINCT FROM OLD.subscription_starts_at
       OR NEW.subscription_ends_at IS DISTINCT FROM OLD.subscription_ends_at
       OR NEW.trial_ends_at IS DISTINCT FROM OLD.trial_ends_at
       OR NEW.max_students_override IS DISTINCT FROM OLD.max_students_override
       OR NEW.sms_credits_balance IS DISTINCT FROM OLD.sms_credits_balance
       OR NEW.whatsapp_credits_balance IS DISTINCT FROM OLD.whatsapp_credits_balance THEN
      RAISE EXCEPTION 'Only super admins can modify tenant subscription or credit balances.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_tenant_billing
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.guard_tenant_billing_fields();

-- ----------------------------------------------------------------------------
-- 3. Auto-create Profile on Supabase Auth Signup
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, phone)
  VALUES (
    NEW.id,
    COALESCE(
      NEW.raw_user_meta_data ->> 'full_name',
      pg_catalog.split_part(COALESCE(NEW.email, 'User'), '@', 1)
    ),
    NEW.email,
    NEW.phone
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- 4. Public Subdomain Branding & QR Certificate Verification RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_tenant_branding(p_slug text)
RETURNS TABLE (
  id uuid,
  slug text,
  name text,
  short_name text,
  city text,
  province text,
  logo_url text,
  primary_color text,
  status public.tenant_status,
  subscription_ends_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    t.id,
    t.slug,
    t.name,
    t.short_name,
    t.city,
    t.province,
    t.logo_url,
    t.primary_color,
    t.status,
    t.subscription_ends_at
  FROM public.tenants t
  WHERE t.slug = pg_catalog.lower(pg_catalog.btrim(p_slug))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_tenant_branding(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_tenant_branding(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.verify_certificate_by_token(p_token text)
RETURNS TABLE (
  is_valid boolean,
  certificate_no text,
  certificate_type public.certificate_type,
  issue_date date,
  revoked_at timestamptz,
  student_name text,
  admission_no text,
  last_class_name text,
  conduct_rating text,
  school_name text,
  school_city text,
  school_slug text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    (sc.revoked_at IS NULL) AS is_valid,
    sc.certificate_no,
    sc.certificate_type,
    sc.issue_date,
    sc.revoked_at,
    s.full_name AS student_name,
    s.admission_no,
    sc.last_class_name,
    sc.conduct_rating,
    t.name AS school_name,
    t.city AS school_city,
    t.slug AS school_slug
  FROM public.student_certificates sc
  JOIN public.students s ON s.id = sc.student_id AND s.tenant_id = sc.tenant_id
  JOIN public.tenants t ON t.id = sc.tenant_id
  WHERE sc.verification_token = pg_catalog.btrim(p_token)
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.verify_certificate_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_certificate_by_token(text) TO anon, authenticated;
