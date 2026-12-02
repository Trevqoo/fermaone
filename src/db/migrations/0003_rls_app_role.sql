-- Create non-superuser NOBYPASSRLS role so PostgreSQL RLS is strictly enforced
-- even when the connection originates from postgres / table owner.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fermaone_app') THEN
    CREATE ROLE fermaone_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO fermaone_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO fermaone_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO fermaone_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO fermaone_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO fermaone_app;
