-- ============================================================================
-- Amdvex School SaaS — Atomic Notification Dispatch & Credit Accounting RPC
-- PostgreSQL / Supabase Migration 0006
-- ============================================================================

-- 1. Update billing guard trigger so direct updates to tenant credit balances
--    remain blocked for non-super-admins EXCEPT within the transaction-local
--    context of public.finalize_notification_dispatch().
CREATE OR REPLACE FUNCTION public.guard_tenant_billing_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_internal_dispatch text := pg_catalog.current_setting('app.internal_credit_dispatch', true);
BEGIN
  IF (select auth.uid()) IS NOT NULL AND NOT private.is_super_admin() THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.subscription_plan_id IS DISTINCT FROM OLD.subscription_plan_id
       OR NEW.subscription_starts_at IS DISTINCT FROM OLD.subscription_starts_at
       OR NEW.subscription_ends_at IS DISTINCT FROM OLD.subscription_ends_at
       OR NEW.trial_ends_at IS DISTINCT FROM OLD.trial_ends_at
       OR NEW.max_students_override IS DISTINCT FROM OLD.max_students_override THEN
      RAISE EXCEPTION 'Only super admins can modify tenant subscription or credit balances.';
    END IF;

    IF (NEW.sms_credits_balance IS DISTINCT FROM OLD.sms_credits_balance
        OR NEW.whatsapp_credits_balance IS DISTINCT FROM OLD.whatsapp_credits_balance)
       AND COALESCE(v_internal_dispatch, '') <> 'true' THEN
      RAISE EXCEPTION 'Only super admins can modify tenant subscription or credit balances.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 2. Atomic dispatch finalization RPC
--    Applies gateway delivery outcomes, deducts SMS/WhatsApp credits safely
--    without underflowing below zero, logs credit ledger batch summary, and
--    writes an immutable audit_logs entry.
CREATE OR REPLACE FUNCTION public.finalize_notification_dispatch(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_results jsonb
)
RETURNS TABLE (
  sent_count integer,
  failed_count integer,
  sms_credits_balance integer,
  whatsapp_credits_balance integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_sms integer;
  v_wa integer;
  v_sms_used integer := 0;
  v_wa_used integer := 0;
  v_sent integer := 0;
  v_failed integer := 0;
  v_item jsonb;
  v_log public.notification_logs%ROWTYPE;
  v_requested_status text;
  v_provider_msg_id text;
  v_err text;
  v_allow_retry boolean;
  v_cost integer;
BEGIN
  IF (select auth.uid()) IS NOT NULL
     AND NOT private.is_super_admin()
     AND NOT private.has_tenant_role(p_tenant_id, ARRAY['school_admin', 'accountant', 'teacher']::public.app_role[]) THEN
    RAISE EXCEPTION 'Insufficient permissions to dispatch tenant notifications.';
  END IF;

  IF p_results IS NULL OR pg_catalog.jsonb_typeof(p_results) <> 'array' THEN
    RAISE EXCEPTION 'Dispatch results payload must be a JSON array.';
  END IF;

  SELECT t.sms_credits_balance, t.whatsapp_credits_balance
  INTO v_sms, v_wa
  FROM public.tenants t
  WHERE t.id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tenant not found.';
  END IF;

  PERFORM pg_catalog.set_config('app.internal_credit_dispatch', 'true', true);

  FOR v_item IN SELECT * FROM pg_catalog.jsonb_array_elements(p_results)
  LOOP
    v_allow_retry := COALESCE((v_item ->> 'allow_retry')::boolean, false);

    SELECT nl.*
    INTO v_log
    FROM public.notification_logs nl
    WHERE nl.id = (v_item ->> 'log_id')::uuid
      AND nl.tenant_id = p_tenant_id
      AND (
        nl.status = 'queued'
        OR (v_allow_retry AND nl.status = 'failed')
      )
    FOR UPDATE;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    v_requested_status := COALESCE(v_item ->> 'status', 'sent');
    v_provider_msg_id := NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'provider_message_id', '')), '');
    v_err := NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'error_message', '')), '');
    v_cost := GREATEST(1, COALESCE(NULLIF(v_log.credits_used, 0), 1));

    IF v_requested_status IN ('sent', 'delivered') THEN
      IF v_log.channel = 'sms' THEN
        IF v_sms >= v_cost THEN
          v_sms := v_sms - v_cost;
          v_sms_used := v_sms_used + v_cost;
          UPDATE public.notification_logs
          SET status = v_requested_status::public.notification_status,
              provider_message_id = v_provider_msg_id,
              error_message = NULL,
              credits_used = v_cost,
              sent_by = COALESCE(p_actor_id, sent_by)
          WHERE id = v_log.id;
          v_sent := v_sent + 1;
        ELSE
          UPDATE public.notification_logs
          SET status = 'failed',
              provider_message_id = NULL,
              error_message = 'Insufficient SMS credits balance. Top up SMS quota in Super Admin.',
              credits_used = 0
          WHERE id = v_log.id;
          v_failed := v_failed + 1;
        END IF;
      ELSE
        IF v_wa >= v_cost THEN
          v_wa := v_wa - v_cost;
          v_wa_used := v_wa_used + v_cost;
          UPDATE public.notification_logs
          SET status = v_requested_status::public.notification_status,
              provider_message_id = v_provider_msg_id,
              error_message = NULL,
              credits_used = v_cost,
              sent_by = COALESCE(p_actor_id, sent_by)
          WHERE id = v_log.id;
          v_sent := v_sent + 1;
        ELSE
          UPDATE public.notification_logs
          SET status = 'failed',
              provider_message_id = NULL,
              error_message = 'Insufficient WhatsApp credits balance. Top up WhatsApp quota in Super Admin.',
              credits_used = 0
          WHERE id = v_log.id;
          v_failed := v_failed + 1;
        END IF;
      END IF;
    ELSE
      UPDATE public.notification_logs
      SET status = 'failed',
          provider_message_id = v_provider_msg_id,
          error_message = COALESCE(v_err, 'Notification delivery failed at gateway.'),
          credits_used = 0
      WHERE id = v_log.id;
      v_failed := v_failed + 1;
    END IF;
  END LOOP;

  IF v_sms_used > 0 OR v_wa_used > 0 THEN
    UPDATE public.tenants
    SET sms_credits_balance = v_sms,
        whatsapp_credits_balance = v_wa
    WHERE id = p_tenant_id;

    IF v_sms_used > 0 THEN
      INSERT INTO public.credit_allocations (
        tenant_id, channel, credits_delta, balance_after, reason, allocated_by
      ) VALUES (
        p_tenant_id,
        'sms',
        -v_sms_used,
        v_sms,
        pg_catalog.format('Dispatched %s Branded SMS alert(s)', v_sms_used),
        p_actor_id
      );
    END IF;

    IF v_wa_used > 0 THEN
      INSERT INTO public.credit_allocations (
        tenant_id, channel, credits_delta, balance_after, reason, allocated_by
      ) VALUES (
        p_tenant_id,
        'whatsapp',
        -v_wa_used,
        v_wa,
        pg_catalog.format('Dispatched %s WhatsApp alert(s)', v_wa_used),
        p_actor_id
      );
    END IF;
  END IF;

  INSERT INTO public.audit_logs (
    tenant_id, actor_user_id, action, entity_type, details
  ) VALUES (
    p_tenant_id,
    p_actor_id,
    'comms.batch.dispatched',
    'notification_log',
    pg_catalog.jsonb_build_object(
      'sent_count', v_sent,
      'failed_count', v_failed,
      'sms_credits_deducted', v_sms_used,
      'whatsapp_credits_deducted', v_wa_used
    )
  );

  RETURN QUERY SELECT v_sent, v_failed, v_sms, v_wa;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_notification_dispatch(uuid, uuid, jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalize_notification_dispatch(uuid, uuid, jsonb)
  TO authenticated, service_role;

-- 3. Helpful FK indexes on actor/sender columns
CREATE INDEX IF NOT EXISTS audit_logs_actor_user_idx
  ON public.audit_logs (actor_user_id) WHERE actor_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS notification_logs_sent_by_idx
  ON public.notification_logs (sent_by) WHERE sent_by IS NOT NULL;

