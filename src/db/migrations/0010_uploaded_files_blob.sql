-- 0010_uploaded_files_blob.sql
-- Store validated image uploads (<= 5 MB) durably inside PostgreSQL BYTEA so photo
-- uploads work seamlessly on ephemeral serverless platforms (Netlify) with automatic
-- multi-tenant RLS isolation and database backups.

ALTER TABLE uploaded_files
  ADD COLUMN IF NOT EXISTS content_bytes BYTEA;
