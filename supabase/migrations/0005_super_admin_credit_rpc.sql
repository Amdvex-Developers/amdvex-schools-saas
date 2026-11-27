-- ============================================================================
-- Amdvex School SaaS — Atomic Super Admin Credit Allocation RPC
-- PostgreSQL / Supabase Migration 0005
-- ============================================================================

CREATE OR REPLACE FUNCTION public.allocate_tenant_credits(
  p_tenant_id uuid,
  p_channel public.notification_channel,
  p_credits_delta integer,
  p_reason text,
  p_actor_id uuid
)
RETURNS TABLE (
  sms_credits_balance integer,
  whatsapp_credits_balance integer,
  balance_after integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_sms integer;
  v_wa integer;
  v_balance_after integer;
BEGIN
  IF p_credits_delta = 0 THEN
    RAISE EXCEPTION 'Credit adjustment cannot be zero.';
  END IF;

  IF p_channel = 'sms' THEN
    UPDATE public.tenants
    SET sms_credits_balance = public.tenants.sms_credits_balance + p_credits_delta
    WHERE id = p_tenant_id
    RETURNING public.tenants.sms_credits_balance, public.tenants.whatsapp_credits_balance
    INTO v_sms, v_wa;
    v_balance_after := v_sms;
  ELSE
    UPDATE public.tenants
    SET whatsapp_credits_balance = public.tenants.whatsapp_credits_balance + p_credits_delta
    WHERE id = p_tenant_id
    RETURNING public.tenants.sms_credits_balance, public.tenants.whatsapp_credits_balance
    INTO v_sms, v_wa;
    v_balance_after := v_wa;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tenant not found.';
  END IF;

  INSERT INTO public.credit_allocations (
    tenant_id,
    channel,
    credits_delta,
    balance_after,
    reason,
    allocated_by
  ) VALUES (
    p_tenant_id,
    p_channel,
    p_credits_delta,
    v_balance_after,
    pg_catalog.btrim(p_reason),
    p_actor_id
  );

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_user_id,
    action,
    entity_type,
    entity_id,
    details
  ) VALUES (
    p_tenant_id,
    p_actor_id,
    'tenant.credits_allocated',
    'tenant',
    p_tenant_id,
    pg_catalog.jsonb_build_object(
      'channel', p_channel::text,
      'credits_delta', p_credits_delta,
      'balance_after', v_balance_after,
      'reason', pg_catalog.btrim(p_reason)
    )
  );

  RETURN QUERY SELECT v_sms, v_wa, v_balance_after;
END;
$$;

REVOKE ALL ON FUNCTION public.allocate_tenant_credits(uuid, public.notification_channel, integer, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_tenant_credits(uuid, public.notification_channel, integer, text, uuid)
  TO service_role;

