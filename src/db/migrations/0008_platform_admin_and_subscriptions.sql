-- 0008_platform_admin_and_subscriptions.sql
-- Platform Super-Admin console, SaaS tenant governance, and flexible subscription plans

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'pro',
  ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS subscription_interval TEXT NOT NULL DEFAULT 'monthly',
  ADD COLUMN IF NOT EXISTS subscription_price_minor BIGINT NOT NULL DEFAULT 35000,
  ADD COLUMN IF NOT EXISTS subscription_currency TEXT NOT NULL DEFAULT 'XOF',
  ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS current_period_ends_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '30 days'),
  ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS max_farms INT NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS max_users INT NOT NULL DEFAULT 50;

CREATE TABLE IF NOT EXISTS platform_settings (
  id TEXT PRIMARY KEY DEFAULT 'global',
  subscriptions_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  default_trial_days INT NOT NULL DEFAULT 30,
  plans_json JSONB NOT NULL DEFAULT '[
    {
      "code": "free",
      "nameFr": "Découverte / Essai",
      "nameEn": "Discovery / Trial",
      "priceXof": 0,
      "priceEur": 0,
      "priceUsd": 0,
      "maxFarms": 1,
      "maxUsers": 2,
      "badgeFr": "Gratuit",
      "badgeEn": "Free",
      "featuresFr": ["1 site agricole", "Jusqu’à 2 utilisateurs", "Suivi des lots & vaccins par âge"],
      "featuresEn": ["1 farm site", "Up to 2 users", "Lot tracking & age vaccines"]
    },
    {
      "code": "starter",
      "nameFr": "Starter Élevage",
      "nameEn": "Starter Farm",
      "priceXof": 15000,
      "priceEur": 25,
      "priceUsd": 29,
      "maxFarms": 1,
      "maxUsers": 8,
      "badgeFr": "Essentiel",
      "badgeEn": "Essential",
      "featuresFr": ["1 site agricole", "Jusqu’à 8 employés (connexion pseudo)", "Plan illustré, QR & mode hors-ligne", "Factures PDF & Stocks"],
      "featuresEn": ["1 farm site", "Up to 8 workers (username login)", "Illustrated map, QR & offline mode", "PDF invoices & Inventory"]
    },
    {
      "code": "pro",
      "nameFr": "Pro Multi-Espèces",
      "nameEn": "Pro Multi-Species",
      "priceXof": 35000,
      "priceEur": 55,
      "priceUsd": 59,
      "maxFarms": 5,
      "maxUsers": 30,
      "badgeFr": "Recommandé",
      "badgeEn": "Recommended",
      "featuresFr": ["Jusqu’à 5 fermes / sites", "Jusqu’à 30 employés & vétérinaires", "6 espèces, programmes intelligents & GMQ", "11 rapports PDF / Excel / CSV & Finances"],
      "featuresEn": ["Up to 5 farm sites", "Up to 30 workers & vets", "6 species, smart programs & ADG", "11 PDF / Excel / CSV reports & Finance"]
    },
    {
      "code": "enterprise",
      "nameFr": "Entreprise & Coopérative",
      "nameEn": "Enterprise & Cooperative",
      "priceXof": 85000,
      "priceEur": 130,
      "priceUsd": 140,
      "maxFarms": 50,
      "maxUsers": 250,
      "badgeFr": "Illimité",
      "badgeEn": "Unlimited",
      "featuresFr": ["Multi-fermes étendu (50 sites)", "Jusqu’à 250 utilisateurs & rôles sur mesure", "Audit complet, MFA & accompagnement prioritaire"],
      "featuresEn": ["Extended multi-farm (50 sites)", "Up to 250 users & custom roles", "Full audit trail, MFA & priority onboarding"]
    }
  ]'::jsonb,
  payment_instructions_fr TEXT NOT NULL DEFAULT 'Paiement accepté par Mobile Money (Wave, Orange Money, MTN MoMo), Carte bancaire ou Virement.',
  payment_instructions_en TEXT NOT NULL DEFAULT 'Payment accepted via Mobile Money (Wave, Orange Money, MTN MoMo), Card, or Bank Transfer.',
  support_phone TEXT NOT NULL DEFAULT '+225 07 00 00 00 00',
  support_email TEXT NOT NULL DEFAULT 'contact@fermaone.com',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO platform_settings (id)
VALUES ('global')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS subscription_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  requested_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  requested_plan TEXT NOT NULL,
  billing_interval TEXT NOT NULL DEFAULT 'monthly',
  payment_method TEXT NOT NULL DEFAULT 'mobile_money',
  payment_reference TEXT,
  amount_minor BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'XOF',
  status TEXT NOT NULL DEFAULT 'pending',
  notes TEXT,
  reviewed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fermaone_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE platform_settings TO fermaone_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE subscription_requests TO fermaone_app;
  END IF;
END $$;

UPDATE users
SET is_platform_admin = TRUE
WHERE email IN ('owner@soleildor.demo', 'admin@fermaone.com')
   OR username IN ('superadmin');
