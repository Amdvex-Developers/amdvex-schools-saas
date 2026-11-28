-- ============================================================================
-- Amdvex School SaaS — Brokers & Restricted Broker Lead Portal
-- PostgreSQL / Supabase Migration 0008
-- ============================================================================

-- Ensure public.app_role enum includes 'broker' and profiles supports explicit role metadata
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'broker';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_role_chk'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_chk
      CHECK (
        role IS NULL OR role IN (
          'super_admin',
          'broker',
          'school_admin',
          'accountant',
          'teacher',
          'parent'
        )
      );
  END IF;
END
$$;

UPDATE public.profiles p
SET role = CASE
  WHEN p.is_super_admin THEN 'super_admin'
  ELSE (
    SELECT tm.role::text
    FROM public.tenant_memberships tm
    WHERE tm.user_id = p.id
      AND tm.is_active = true
    ORDER BY tm.created_at DESC
    LIMIT 1
  )
END
WHERE p.role IS NULL;

CREATE OR REPLACE FUNCTION public.guard_profile_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (select auth.uid()) IS NOT NULL AND NOT private.is_super_admin() THEN
    IF NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin
       OR NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Only platform super admins can modify profile roles or privilege flags.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
BEGIN
  v_role := NULLIF(NEW.raw_app_meta_data ->> 'role', '');
  IF v_role NOT IN ('super_admin', 'broker', 'school_admin', 'accountant', 'teacher', 'parent') THEN
    v_role := NULL;
  END IF;

  INSERT INTO public.profiles (id, full_name, email, phone, role)
  VALUES (
    NEW.id,
    COALESCE(
      NEW.raw_user_meta_data ->> 'full_name',
      pg_catalog.split_part(COALESCE(NEW.email, 'User'), '@', 1)
    ),
    NEW.email,
    NEW.phone,
    v_role
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        role = COALESCE(public.profiles.role, EXCLUDED.role);
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. Brokers & Broker Leads Tables + Tenants Attribution Columns
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brokers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  email text NOT NULL UNIQUE,
  phone text NOT NULL,
  cnic text,
  city text NOT NULL DEFAULT 'Lahore',
  referral_code text NOT NULL UNIQUE,
  commission_percent numeric(5, 2) NOT NULL DEFAULT 10.00 CHECK (commission_percent >= 0 AND commission_percent <= 100),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brokers_cnic_format_chk CHECK (cnic IS NULL OR cnic ~ '^\d{5}-\d{7}-\d$'),
  CONSTRAINT brokers_referral_code_chk CHECK (referral_code ~ '^[A-Z0-9-]{3,32}$')
);

CREATE TABLE IF NOT EXISTS public.broker_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broker_id uuid NOT NULL REFERENCES public.brokers(id) ON DELETE CASCADE,
  school_name text NOT NULL,
  city text NOT NULL,
  principal_name text NOT NULL,
  principal_phone text NOT NULL,
  approx_students integer CHECK (approx_students IS NULL OR approx_students > 0),
  notes text,
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'registered', 'rejected')),
  converted_tenant_id uuid REFERENCES public.tenants(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS referred_by_broker_id uuid REFERENCES public.brokers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS referral_code_used text;

-- Indexes on foreign keys & common lookup patterns
CREATE INDEX IF NOT EXISTS brokers_status_idx
  ON public.brokers (status);

CREATE INDEX IF NOT EXISTS brokers_created_by_idx
  ON public.brokers (created_by) WHERE created_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS broker_leads_broker_status_idx
  ON public.broker_leads (broker_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS broker_leads_converted_tenant_idx
  ON public.broker_leads (converted_tenant_id) WHERE converted_tenant_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS broker_leads_reviewed_by_idx
  ON public.broker_leads (reviewed_by) WHERE reviewed_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS tenants_referred_by_broker_idx
  ON public.tenants (referred_by_broker_id) WHERE referred_by_broker_id IS NOT NULL;

-- Automatic updated_at triggers
DROP TRIGGER IF EXISTS trg_brokers_updated_at ON public.brokers;
CREATE TRIGGER trg_brokers_updated_at
  BEFORE UPDATE ON public.brokers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_broker_leads_updated_at ON public.broker_leads;
CREATE TRIGGER trg_broker_leads_updated_at
  BEFORE UPDATE ON public.broker_leads
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Private Schema Helpers for Broker Identity Isolation
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.current_broker_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT b.id
  FROM public.brokers b
  WHERE (select auth.uid()) IS NOT NULL
    AND b.user_id = (select auth.uid())
    AND b.status = 'active'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.own_broker_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT b.id
  FROM public.brokers b
  WHERE (select auth.uid()) IS NOT NULL
    AND b.user_id = (select auth.uid())
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.is_broker_account()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (select auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.brokers b
      WHERE b.user_id = (select auth.uid())
    );
$$;

REVOKE ALL ON FUNCTION private.current_broker_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.own_broker_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_broker_account() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.current_broker_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.own_broker_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_broker_account() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Strict Row-Level Security & Least-Privilege Guards
-- ----------------------------------------------------------------------------
REVOKE ALL ON public.brokers FROM PUBLIC, anon;
REVOKE ALL ON public.broker_leads FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.brokers TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.broker_leads TO authenticated, service_role;

ALTER TABLE public.brokers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.broker_leads ENABLE ROW LEVEL SECURITY;

-- Brokers: users can ONLY read their own broker record; all writes restricted to Super Admin
DROP POLICY IF EXISTS "brokers_select" ON public.brokers;
CREATE POLICY "brokers_select"
  ON public.brokers FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR user_id = (select auth.uid())
  );

DROP POLICY IF EXISTS "brokers_insert" ON public.brokers;
CREATE POLICY "brokers_insert"
  ON public.brokers FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()));

DROP POLICY IF EXISTS "brokers_update" ON public.brokers;
CREATE POLICY "brokers_update"
  ON public.brokers FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()))
  WITH CHECK ((select private.is_super_admin()));

DROP POLICY IF EXISTS "brokers_delete" ON public.brokers;
CREATE POLICY "brokers_delete"
  ON public.brokers FOR DELETE TO authenticated
  USING ((select private.is_super_admin()));

-- Broker Leads: active brokers can ONLY SELECT own leads & INSERT new pending leads; zero UPDATE/DELETE for brokers
DROP POLICY IF EXISTS "broker_leads_select" ON public.broker_leads;
CREATE POLICY "broker_leads_select"
  ON public.broker_leads FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR broker_id = (select private.own_broker_id())
  );

DROP POLICY IF EXISTS "broker_leads_insert" ON public.broker_leads;
CREATE POLICY "broker_leads_insert"
  ON public.broker_leads FOR INSERT TO authenticated
  WITH CHECK (
    (select private.is_super_admin())
    OR (
      broker_id = (select private.current_broker_id())
      AND status = 'pending_review'
      AND converted_tenant_id IS NULL
      AND reviewed_by IS NULL
      AND reviewed_at IS NULL
    )
  );

DROP POLICY IF EXISTS "broker_leads_update" ON public.broker_leads;
CREATE POLICY "broker_leads_update"
  ON public.broker_leads FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()))
  WITH CHECK ((select private.is_super_admin()));

DROP POLICY IF EXISTS "broker_leads_delete" ON public.broker_leads;
CREATE POLICY "broker_leads_delete"
  ON public.broker_leads FOR DELETE TO authenticated
  USING ((select private.is_super_admin()));

-- Block brokers from mutating even their own profiles record
DROP POLICY IF EXISTS "profiles_update" ON public.profiles;
CREATE POLICY "profiles_update"
  ON public.profiles FOR UPDATE TO authenticated
  USING (
    (select private.is_super_admin())
    OR (
      id = (select auth.uid())
      AND NOT (select private.is_broker_account())
    )
  )
  WITH CHECK (
    (select private.is_super_admin())
    OR (
      id = (select auth.uid())
      AND NOT (select private.is_broker_account())
    )
  );

-- ----------------------------------------------------------------------------
-- 4. Scoped Non-Sensitive Read-Only RPC for Referred School Status
-- ----------------------------------------------------------------------------
-- Brokers do not have direct SELECT access on public.tenants (protecting billing,
-- SMS/WA balances, and contact PII). This authenticated RPC returns ONLY
-- non-sensitive attribution summary columns scoped strictly to auth.uid().
CREATE OR REPLACE FUNCTION public.get_broker_referred_schools(p_broker_id uuid DEFAULT NULL)
RETURNS TABLE (
  id uuid,
  school_name text,
  city text,
  plan_name text,
  status public.tenant_status,
  referral_code_used text,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    t.id,
    t.name AS school_name,
    t.city,
    COALESCE(sp.name, 'Standard') AS plan_name,
    t.status,
    t.referral_code_used,
    t.created_at
  FROM public.tenants t
  JOIN public.brokers b
    ON b.id = t.referred_by_broker_id
  LEFT JOIN public.subscription_plans sp
    ON sp.id = t.subscription_plan_id
  WHERE (select auth.uid()) IS NOT NULL
    AND (
      ((select private.is_super_admin()) AND (p_broker_id IS NULL OR b.id = p_broker_id))
      OR b.user_id = (select auth.uid())
    )
  ORDER BY t.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_broker_referred_schools(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_broker_referred_schools(uuid) TO authenticated, service_role;

-- Reload PostgREST schema cache immediately so REST/Supabase clients detect new tables & columns
NOTIFY pgrst, 'reload schema';
