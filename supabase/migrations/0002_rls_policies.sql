-- ============================================================================
-- Amdvex School SaaS — Strict Multi-Tenant Row-Level Security (RLS)
-- PostgreSQL / Supabase Migration 0002
-- Follows Supabase RLS & Postgres Best Practices:
--   - SECURITY DEFINER helpers live in non-exposed `private` schema
--   - Empty search_path (`SET search_path = ''`) on every SECURITY DEFINER fn
--   - Explicit `TO authenticated` / `TO anon` targeting on every policy
--   - `(select auth.uid())` & array initPlan caching for indexed RLS scans
--   - Non-overlapping permissive policies per command (SELECT/INSERT/UPDATE/DELETE)
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 1. Private Security Helper Functions (Non-Exposed Schema)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (select auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (select auth.uid())
        AND p.is_super_admin = true
    );
$$;

CREATE OR REPLACE FUNCTION private.accessible_tenant_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT tm.tenant_id
  FROM public.tenant_memberships tm
  WHERE (select auth.uid()) IS NOT NULL
    AND tm.user_id = (select auth.uid())
    AND tm.is_active = true;
$$;

CREATE OR REPLACE FUNCTION private.tenant_ids_for_roles(p_roles public.app_role[])
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT tm.tenant_id
  FROM public.tenant_memberships tm
  WHERE (select auth.uid()) IS NOT NULL
    AND tm.user_id = (select auth.uid())
    AND tm.is_active = true
    AND tm.role = ANY(p_roles);
$$;

CREATE OR REPLACE FUNCTION private.has_tenant_access(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (select auth.uid()) IS NOT NULL
    AND (
      private.is_super_admin()
      OR EXISTS (
        SELECT 1
        FROM public.tenant_memberships tm
        WHERE tm.tenant_id = p_tenant_id
          AND tm.user_id = (select auth.uid())
          AND tm.is_active = true
      )
    );
$$;

CREATE OR REPLACE FUNCTION private.has_tenant_role(p_tenant_id uuid, p_roles public.app_role[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (select auth.uid()) IS NOT NULL
    AND (
      private.is_super_admin()
      OR EXISTS (
        SELECT 1
        FROM public.tenant_memberships tm
        WHERE tm.tenant_id = p_tenant_id
          AND tm.user_id = (select auth.uid())
          AND tm.is_active = true
          AND tm.role = ANY(p_roles)
      )
    );
$$;

CREATE OR REPLACE FUNCTION private.parent_family_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT f.id
  FROM public.families f
  WHERE (select auth.uid()) IS NOT NULL
    AND f.parent_user_id = (select auth.uid());
$$;

CREATE OR REPLACE FUNCTION private.parent_student_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT s.id
  FROM public.students s
  JOIN public.families f
    ON f.id = s.family_id
   AND f.tenant_id = s.tenant_id
  WHERE (select auth.uid()) IS NOT NULL
    AND f.parent_user_id = (select auth.uid());
$$;

REVOKE ALL ON FUNCTION private.is_super_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.accessible_tenant_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.tenant_ids_for_roles(public.app_role[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.has_tenant_access(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.has_tenant_role(uuid, public.app_role[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.parent_family_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.parent_student_ids() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.is_super_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.accessible_tenant_ids() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.tenant_ids_for_roles(public.app_role[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_tenant_access(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_tenant_role(uuid, public.app_role[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.parent_family_ids() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.parent_student_ids() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Least-Privilege Schema & Table Grants + Enable RLS on ALL Public Tables
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon;
GRANT SELECT ON public.subscription_plans TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated, service_role;

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.families ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admission_inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_lifecycle_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_heads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_scholarships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_voucher_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_gateway_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetable_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grading_scales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_date_sheet_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_result_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 3. Platform Tables Policies
-- ----------------------------------------------------------------------------
CREATE POLICY "subscription_plans_select"
  ON public.subscription_plans FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR (select private.is_super_admin()));

CREATE POLICY "subscription_plans_insert"
  ON public.subscription_plans FOR INSERT
  TO authenticated
  WITH CHECK ((select private.is_super_admin()));

CREATE POLICY "subscription_plans_update"
  ON public.subscription_plans FOR UPDATE
  TO authenticated
  USING ((select private.is_super_admin()))
  WITH CHECK ((select private.is_super_admin()));

CREATE POLICY "subscription_plans_delete"
  ON public.subscription_plans FOR DELETE
  TO authenticated
  USING ((select private.is_super_admin()));

CREATE POLICY "tenants_select"
  ON public.tenants FOR SELECT
  TO authenticated
  USING (
    (select private.is_super_admin())
    OR id = ANY (ARRAY(SELECT private.accessible_tenant_ids()))
  );

CREATE POLICY "tenants_insert"
  ON public.tenants FOR INSERT
  TO authenticated
  WITH CHECK ((select private.is_super_admin()));

CREATE POLICY "tenants_update"
  ON public.tenants FOR UPDATE
  TO authenticated
  USING (
    (select private.is_super_admin())
    OR id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[])))
  )
  WITH CHECK (
    (select private.is_super_admin())
    OR id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[])))
  );

CREATE POLICY "tenants_delete"
  ON public.tenants FOR DELETE
  TO authenticated
  USING ((select private.is_super_admin()));

CREATE POLICY "tenant_subscriptions_select"
  ON public.tenant_subscriptions FOR SELECT
  TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[])))
  );

CREATE POLICY "tenant_subscriptions_insert"
  ON public.tenant_subscriptions FOR INSERT
  TO authenticated
  WITH CHECK ((select private.is_super_admin()));

CREATE POLICY "tenant_subscriptions_update"
  ON public.tenant_subscriptions FOR UPDATE
  TO authenticated
  USING ((select private.is_super_admin()))
  WITH CHECK ((select private.is_super_admin()));

CREATE POLICY "tenant_subscriptions_delete"
  ON public.tenant_subscriptions FOR DELETE
  TO authenticated
  USING ((select private.is_super_admin()));

CREATE POLICY "credit_allocations_select"
  ON public.credit_allocations FOR SELECT
  TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[])))
  );

CREATE POLICY "credit_allocations_insert"
  ON public.credit_allocations FOR INSERT
  TO authenticated
  WITH CHECK ((select private.is_super_admin()));

CREATE POLICY "credit_allocations_update"
  ON public.credit_allocations FOR UPDATE
  TO authenticated
  USING ((select private.is_super_admin()))
  WITH CHECK ((select private.is_super_admin()));

CREATE POLICY "credit_allocations_delete"
  ON public.credit_allocations FOR DELETE
  TO authenticated
  USING ((select private.is_super_admin()));

-- ----------------------------------------------------------------------------
-- 4. Profiles & Tenant Memberships
-- ----------------------------------------------------------------------------
CREATE POLICY "profiles_select"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (
    id = (select auth.uid())
    OR (select private.is_super_admin())
    OR EXISTS (
      SELECT 1
      FROM public.tenant_memberships tm_target
      WHERE tm_target.user_id = profiles.id
        AND tm_target.tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant', 'teacher']::public.app_role[])))
    )
  );

CREATE POLICY "profiles_insert"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (id = (select auth.uid()) OR (select private.is_super_admin()));

CREATE POLICY "profiles_update"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = (select auth.uid()) OR (select private.is_super_admin()))
  WITH CHECK (id = (select auth.uid()) OR (select private.is_super_admin()));

CREATE POLICY "tenant_memberships_select"
  ON public.tenant_memberships FOR SELECT
  TO authenticated
  USING (
    user_id = (select auth.uid())
    OR (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[])))
  );

CREATE POLICY "tenant_memberships_insert"
  ON public.tenant_memberships FOR INSERT
  TO authenticated
  WITH CHECK (
    (select private.is_super_admin())
    OR (
      role <> 'super_admin'
      AND tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[])))
    )
  );

CREATE POLICY "tenant_memberships_update"
  ON public.tenant_memberships FOR UPDATE
  TO authenticated
  USING (
    (select private.is_super_admin())
    OR (
      role <> 'super_admin'
      AND tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[])))
    )
  )
  WITH CHECK (
    (select private.is_super_admin())
    OR (
      role <> 'super_admin'
      AND tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[])))
    )
  );

CREATE POLICY "tenant_memberships_delete"
  ON public.tenant_memberships FOR DELETE
  TO authenticated
  USING (
    (select private.is_super_admin())
    OR (
      role <> 'super_admin'
      AND tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[])))
    )
  );

-- ----------------------------------------------------------------------------
-- 5. Academic Structure (Tenant-Wide Read, School Admin Write)
-- ----------------------------------------------------------------------------
CREATE POLICY "academic_years_select"
  ON public.academic_years FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.accessible_tenant_ids())));

CREATE POLICY "academic_years_insert"
  ON public.academic_years FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "academic_years_update"
  ON public.academic_years FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "academic_years_delete"
  ON public.academic_years FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "classes_select"
  ON public.classes FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.accessible_tenant_ids())));

CREATE POLICY "classes_insert"
  ON public.classes FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "classes_update"
  ON public.classes FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "classes_delete"
  ON public.classes FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "sections_select"
  ON public.sections FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.accessible_tenant_ids())));

CREATE POLICY "sections_insert"
  ON public.sections FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "sections_update"
  ON public.sections FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "sections_delete"
  ON public.sections FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "subjects_select"
  ON public.subjects FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.accessible_tenant_ids())));

CREATE POLICY "subjects_insert"
  ON public.subjects FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "subjects_update"
  ON public.subjects FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "subjects_delete"
  ON public.subjects FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "class_subjects_select"
  ON public.class_subjects FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.accessible_tenant_ids())));

CREATE POLICY "class_subjects_insert"
  ON public.class_subjects FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "class_subjects_update"
  ON public.class_subjects FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "class_subjects_delete"
  ON public.class_subjects FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

-- ----------------------------------------------------------------------------
-- 6. Families, Admissions, Students & Certificates (Parent Scoped to Family)
-- ----------------------------------------------------------------------------
CREATE POLICY "families_select"
  ON public.families FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant', 'teacher']::public.app_role[])))
    OR id = ANY (ARRAY(SELECT private.parent_family_ids()))
  );

CREATE POLICY "families_insert"
  ON public.families FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "families_update"
  ON public.families FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "families_delete"
  ON public.families FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "admission_inquiries_select"
  ON public.admission_inquiries FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))));

CREATE POLICY "admission_inquiries_insert"
  ON public.admission_inquiries FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))));

CREATE POLICY "admission_inquiries_update"
  ON public.admission_inquiries FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))));

CREATE POLICY "admission_inquiries_delete"
  ON public.admission_inquiries FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "students_select"
  ON public.students FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant', 'teacher']::public.app_role[])))
    OR family_id = ANY (ARRAY(SELECT private.parent_family_ids()))
  );

CREATE POLICY "students_insert"
  ON public.students FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "students_update"
  ON public.students FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "students_delete"
  ON public.students FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "student_lifecycle_events_select"
  ON public.student_lifecycle_events FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[])))
    OR student_id = ANY (ARRAY(SELECT private.parent_student_ids()))
  );

CREATE POLICY "student_lifecycle_events_insert"
  ON public.student_lifecycle_events FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "student_lifecycle_events_update"
  ON public.student_lifecycle_events FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "student_lifecycle_events_delete"
  ON public.student_lifecycle_events FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "student_certificates_select"
  ON public.student_certificates FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[])))
    OR student_id = ANY (ARRAY(SELECT private.parent_student_ids()))
  );

CREATE POLICY "student_certificates_insert"
  ON public.student_certificates FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "student_certificates_update"
  ON public.student_certificates FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "student_certificates_delete"
  ON public.student_certificates FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

-- ----------------------------------------------------------------------------
-- 7. Fees & Hybrid Payments (Strict Staff / Parent Family Isolation)
-- ----------------------------------------------------------------------------
CREATE POLICY "fee_heads_select"
  ON public.fee_heads FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.accessible_tenant_ids())));

CREATE POLICY "fee_heads_insert"
  ON public.fee_heads FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "fee_heads_update"
  ON public.fee_heads FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "fee_heads_delete"
  ON public.fee_heads FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "fee_structures_select"
  ON public.fee_structures FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.accessible_tenant_ids())));

CREATE POLICY "fee_structures_insert"
  ON public.fee_structures FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "fee_structures_update"
  ON public.fee_structures FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "fee_structures_delete"
  ON public.fee_structures FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "student_scholarships_select"
  ON public.student_scholarships FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[])))
    OR student_id = ANY (ARRAY(SELECT private.parent_student_ids()))
  );

CREATE POLICY "student_scholarships_insert"
  ON public.student_scholarships FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "student_scholarships_update"
  ON public.student_scholarships FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "student_scholarships_delete"
  ON public.student_scholarships FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "fee_vouchers_select"
  ON public.fee_vouchers FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[])))
    OR family_id = ANY (ARRAY(SELECT private.parent_family_ids()))
  );

CREATE POLICY "fee_vouchers_insert"
  ON public.fee_vouchers FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "fee_vouchers_update"
  ON public.fee_vouchers FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "fee_vouchers_delete"
  ON public.fee_vouchers FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "fee_voucher_items_select"
  ON public.fee_voucher_items FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[])))
    OR EXISTS (
      SELECT 1
      FROM public.fee_vouchers fv
      WHERE fv.id = fee_voucher_items.voucher_id
        AND fv.tenant_id = fee_voucher_items.tenant_id
        AND fv.family_id = ANY (ARRAY(SELECT private.parent_family_ids()))
    )
  );

CREATE POLICY "fee_voucher_items_insert"
  ON public.fee_voucher_items FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "fee_voucher_items_update"
  ON public.fee_voucher_items FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "fee_voucher_items_delete"
  ON public.fee_voucher_items FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "fee_payments_select"
  ON public.fee_payments FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[])))
    OR student_id = ANY (ARRAY(SELECT private.parent_student_ids()))
  );

CREATE POLICY "fee_payments_insert"
  ON public.fee_payments FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "fee_payments_update"
  ON public.fee_payments FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "fee_payments_delete"
  ON public.fee_payments FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "payment_gateway_configs_select"
  ON public.payment_gateway_configs FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "payment_gateway_configs_insert"
  ON public.payment_gateway_configs FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "payment_gateway_configs_update"
  ON public.payment_gateway_configs FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "payment_gateway_configs_delete"
  ON public.payment_gateway_configs FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "payment_webhook_logs_select"
  ON public.payment_webhook_logs FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant']::public.app_role[]))));

CREATE POLICY "payment_webhook_logs_insert"
  ON public.payment_webhook_logs FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()));

-- ----------------------------------------------------------------------------
-- 8. Attendance, Timetable & Examinations
-- ----------------------------------------------------------------------------
CREATE POLICY "attendance_sessions_select"
  ON public.attendance_sessions FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))));

CREATE POLICY "attendance_sessions_insert"
  ON public.attendance_sessions FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))));

CREATE POLICY "attendance_sessions_update"
  ON public.attendance_sessions FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))));

CREATE POLICY "attendance_sessions_delete"
  ON public.attendance_sessions FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "attendance_records_select"
  ON public.attendance_records FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher', 'accountant']::public.app_role[])))
    OR student_id = ANY (ARRAY(SELECT private.parent_student_ids()))
  );

CREATE POLICY "attendance_records_insert"
  ON public.attendance_records FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))));

CREATE POLICY "attendance_records_update"
  ON public.attendance_records FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))));

CREATE POLICY "attendance_records_delete"
  ON public.attendance_records FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "timetable_slots_select"
  ON public.timetable_slots FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.accessible_tenant_ids())));

CREATE POLICY "timetable_slots_insert"
  ON public.timetable_slots FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "timetable_slots_update"
  ON public.timetable_slots FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "timetable_slots_delete"
  ON public.timetable_slots FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "grading_scales_select"
  ON public.grading_scales FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.accessible_tenant_ids())));

CREATE POLICY "grading_scales_insert"
  ON public.grading_scales FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "grading_scales_update"
  ON public.grading_scales FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "grading_scales_delete"
  ON public.grading_scales FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "exam_terms_select"
  ON public.exam_terms FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.accessible_tenant_ids())));

CREATE POLICY "exam_terms_insert"
  ON public.exam_terms FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "exam_terms_update"
  ON public.exam_terms FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "exam_terms_delete"
  ON public.exam_terms FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "exam_date_sheet_entries_select"
  ON public.exam_date_sheet_entries FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.accessible_tenant_ids())));

CREATE POLICY "exam_date_sheet_entries_insert"
  ON public.exam_date_sheet_entries FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "exam_date_sheet_entries_update"
  ON public.exam_date_sheet_entries FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "exam_date_sheet_entries_delete"
  ON public.exam_date_sheet_entries FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "exam_marks_select"
  ON public.exam_marks FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[])))
    OR (
      student_id = ANY (ARRAY(SELECT private.parent_student_ids()))
      AND EXISTS (
        SELECT 1
        FROM public.exam_terms et
        WHERE et.id = exam_marks.exam_term_id
          AND et.is_published = true
      )
    )
  );

CREATE POLICY "exam_marks_insert"
  ON public.exam_marks FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))));

CREATE POLICY "exam_marks_update"
  ON public.exam_marks FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))));

CREATE POLICY "exam_marks_delete"
  ON public.exam_marks FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "exam_result_summaries_select"
  ON public.exam_result_summaries FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[])))
    OR (
      student_id = ANY (ARRAY(SELECT private.parent_student_ids()))
      AND EXISTS (
        SELECT 1
        FROM public.exam_terms et
        WHERE et.id = exam_result_summaries.exam_term_id
          AND et.is_published = true
      )
    )
  );

CREATE POLICY "exam_result_summaries_insert"
  ON public.exam_result_summaries FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))));

CREATE POLICY "exam_result_summaries_update"
  ON public.exam_result_summaries FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'teacher']::public.app_role[]))));

CREATE POLICY "exam_result_summaries_delete"
  ON public.exam_result_summaries FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

-- ----------------------------------------------------------------------------
-- 9. Notifications & Audit Logs
-- ----------------------------------------------------------------------------
CREATE POLICY "notification_templates_select"
  ON public.notification_templates FOR SELECT TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant', 'teacher']::public.app_role[]))));

CREATE POLICY "notification_templates_insert"
  ON public.notification_templates FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "notification_templates_update"
  ON public.notification_templates FOR UPDATE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))))
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "notification_templates_delete"
  ON public.notification_templates FOR DELETE TO authenticated
  USING ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))));

CREATE POLICY "notification_logs_select"
  ON public.notification_logs FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant', 'teacher']::public.app_role[])))
    OR (student_id IS NOT NULL AND student_id = ANY (ARRAY(SELECT private.parent_student_ids())))
  );

CREATE POLICY "notification_logs_insert"
  ON public.notification_logs FOR INSERT TO authenticated
  WITH CHECK ((select private.is_super_admin()) OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin', 'accountant', 'teacher']::public.app_role[]))));

CREATE POLICY "audit_logs_select"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR (tenant_id IS NOT NULL AND tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[]))))
  );

CREATE POLICY "audit_logs_insert"
  ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (
    (select private.is_super_admin())
    OR (tenant_id IS NOT NULL AND tenant_id = ANY (ARRAY(SELECT private.accessible_tenant_ids())))
  );
