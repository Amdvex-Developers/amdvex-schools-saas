-- ============================================================================
-- Amdvex School SaaS — Per-School Automated WhatsApp Integration
-- PostgreSQL / Supabase Migration 0007
-- ============================================================================

CREATE TYPE public.whatsapp_provider_mode AS ENUM (
  'meta_cloud_api',
  'custom_gateway',
  'platform_managed'
);

CREATE TABLE public.tenant_whatsapp_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
  provider_mode public.whatsapp_provider_mode NOT NULL DEFAULT 'platform_managed',
  whatsapp_phone_number text,
  meta_phone_number_id text,
  meta_waba_id text,
  custom_gateway_url text,
  encrypted_access_token text,
  token_last4 text,
  auto_send_enabled boolean NOT NULL DEFAULT true,
  auto_on_absent boolean NOT NULL DEFAULT true,
  auto_on_challan boolean NOT NULL DEFAULT true,
  auto_on_receipt boolean NOT NULL DEFAULT true,
  auto_on_exam_publish boolean NOT NULL DEFAULT true,
  auto_on_birthday boolean NOT NULL DEFAULT true,
  verified_at timestamptz,
  last_test_status text,
  last_test_error text,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tenant_whatsapp_configs_updated_by_idx
  ON public.tenant_whatsapp_configs (updated_by) WHERE updated_by IS NOT NULL;

CREATE TRIGGER trg_tenant_whatsapp_configs_updated_at
  BEFORE UPDATE ON public.tenant_whatsapp_configs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.tenant_whatsapp_configs ENABLE ROW LEVEL SECURITY;

-- Strict RLS: only platform Super Admins and the campus Principal/School Admin
-- can read or configure encrypted WhatsApp credentials. Staff actions dispatch
-- securely via server-side runtime config lookups.
CREATE POLICY "tenant_whatsapp_configs_select"
  ON public.tenant_whatsapp_configs FOR SELECT TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[])))
  );

CREATE POLICY "tenant_whatsapp_configs_insert"
  ON public.tenant_whatsapp_configs FOR INSERT TO authenticated
  WITH CHECK (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[])))
  );

CREATE POLICY "tenant_whatsapp_configs_update"
  ON public.tenant_whatsapp_configs FOR UPDATE TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[])))
  )
  WITH CHECK (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[])))
  );

CREATE POLICY "tenant_whatsapp_configs_delete"
  ON public.tenant_whatsapp_configs FOR DELETE TO authenticated
  USING (
    (select private.is_super_admin())
    OR tenant_id = ANY (ARRAY(SELECT private.tenant_ids_for_roles(ARRAY['school_admin']::public.app_role[])))
  );

-- Backfill automated WhatsApp defaults for already onboarded schools
INSERT INTO public.tenant_whatsapp_configs (
  tenant_id,
  provider_mode,
  whatsapp_phone_number,
  auto_send_enabled
)
SELECT
  t.id,
  'platform_managed'::public.whatsapp_provider_mode,
  t.phone,
  true
FROM public.tenants t
ON CONFLICT (tenant_id) DO NOTHING;

