-- This is an empty migration.
-- The app's database user had no access to LandedCost
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "LandedCost" TO app_user;
  END IF;
END
$$;