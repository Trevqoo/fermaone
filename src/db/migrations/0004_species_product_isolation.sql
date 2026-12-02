ALTER TABLE stock_products
  ADD COLUMN IF NOT EXISTS target_species_codes JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE stock_products
SET target_species_codes = '["pig"]'::jsonb
WHERE sku IN ('ALIM-PORC-01', 'VAC-DEMO-01') AND target_species_codes = '[]'::jsonb;

UPDATE stock_products
SET target_species_codes = '["poultry"]'::jsonb
WHERE sku IN ('ALIM-VOL-01', 'VTE-POULET-01') AND target_species_codes = '[]'::jsonb;
