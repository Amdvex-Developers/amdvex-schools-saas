-- ============================================================================
-- Amdvex School SaaS — Seed Data (Monthly Subscription Plans & Demo Tenant)
-- ============================================================================

INSERT INTO public.subscription_plans (
  code,
  name,
  description,
  monthly_price_pkr,
  max_students,
  max_staff,
  monthly_sms_quota,
  monthly_whatsapp_quota,
  features,
  is_active,
  sort_order
)
VALUES
  (
    'starter',
    'Starter Campus',
    'Built for emerging primary & middle schools getting off paper registers.',
    4500.00,
    250,
    25,
    1000,
    500,
    '{"qr_certificates": true, "counter_cash_pos": true, "jazzcash_easypaisa": false, "evening_shift": false}'::jsonb,
    true,
    1
  ),
  (
    'growth',
    'Growth Academy',
    'Full Morning/Evening shifts, JazzCash & EasyPaisa online challan collection, and kinship discounts.',
    9500.00,
    800,
    75,
    4000,
    2500,
    '{"qr_certificates": true, "counter_cash_pos": true, "jazzcash_easypaisa": true, "evening_shift": true}'::jsonb,
    true,
    2
  ),
  (
    'enterprise',
    'Flagship Network',
    'High-volume campuses with priority WhatsApp/Branded SMS routing and expanded student limits.',
    18000.00,
    2500,
    200,
    12000,
    8000,
    '{"qr_certificates": true, "counter_cash_pos": true, "jazzcash_easypaisa": true, "evening_shift": true, "priority_support": true}'::jsonb,
    true,
    3
  )
ON CONFLICT (code) DO UPDATE
SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  monthly_price_pkr = EXCLUDED.monthly_price_pkr,
  max_students = EXCLUDED.max_students,
  max_staff = EXCLUDED.max_staff,
  monthly_sms_quota = EXCLUDED.monthly_sms_quota,
  monthly_whatsapp_quota = EXCLUDED.monthly_whatsapp_quota,
  features = EXCLUDED.features,
  sort_order = EXCLUDED.sort_order;

