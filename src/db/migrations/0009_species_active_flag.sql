-- Allow each organization to keep ONLY its chosen animal species active,
-- while keeping the rest of the catalog ready for 1-click activation at any time.
ALTER TABLE species ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- For existing organizations that already have active animal lots, activate ONLY the species
-- that actually have active lots (other catalog species remain available via "Add species").
UPDATE species s
SET is_active = EXISTS (
  SELECT 1
  FROM animal_lots l
  WHERE l.organization_id = s.organization_id
    AND l.species_id = s.id
    AND l.status = 'active'
)
WHERE EXISTS (
  SELECT 1
  FROM animal_lots l2
  WHERE l2.organization_id = s.organization_id
    AND l2.status = 'active'
);
