-- Add username-based login support (pseudo + mot de passe), dynamic age anchor, and protected/restricted lifecycle stages

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS username TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower_unique
  ON users (LOWER(username))
  WHERE username IS NOT NULL;

ALTER TABLE animal_lots
  ADD COLUMN IF NOT EXISTS age_recorded_at TIMESTAMPTZ;

UPDATE animal_lots
SET age_recorded_at = COALESCE(created_at, NOW())
WHERE age_recorded_at IS NULL
  AND approximate_age_days IS NOT NULL
  AND birth_date IS NULL;

ALTER TABLE lifecycle_phases
  ADD COLUMN IF NOT EXISTS is_restricted BOOLEAN NOT NULL DEFAULT FALSE;

-- Idempotent backfill of readable usernames for Org A demo users
UPDATE users u
SET username = v.uname
FROM (
  VALUES
    ('worker.porcs@soleildor.demo', 'koffi.porcs'),
    ('worker.volailles@soleildor.demo', 'awa.volailles'),
    ('manager@soleildor.demo', 'fatou.manager'),
    ('vet@soleildor.demo', 'dr.moussa'),
    ('stock@soleildor.demo', 'ibrahim.stock'),
    ('finance@soleildor.demo', 'mariam.finance')
) AS v(uemail, uname)
WHERE LOWER(u.email) = v.uemail
  AND u.username IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM users u2 WHERE LOWER(u2.username) = v.uname
  );
