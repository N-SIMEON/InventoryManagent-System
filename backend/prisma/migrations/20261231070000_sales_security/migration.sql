-- Repair: the security part of "add_sales" did not run.
-- Safe to run even if some of it is already there.

-- 1. Tenant security: each company sees only its own rows
ALTER TABLE "Customer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SalesOrder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SalesOrderLine" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "Customer";
CREATE POLICY tenant_isolation ON "Customer"
  USING ("tenantId" = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK ("tenantId" = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

DROP POLICY IF EXISTS tenant_isolation ON "SalesOrder";
CREATE POLICY tenant_isolation ON "SalesOrder"
  USING ("tenantId" = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK ("tenantId" = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

DROP POLICY IF EXISTS tenant_isolation ON "SalesOrderLine";
CREATE POLICY tenant_isolation ON "SalesOrderLine"
  USING ("tenantId" = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
  WITH CHECK ("tenantId" = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- 2. You cannot sell 0 or fewer items
ALTER TABLE "SalesOrderLine" DROP CONSTRAINT IF EXISTS "SalesOrderLine_quantity_positive";
ALTER TABLE "SalesOrderLine" ADD CONSTRAINT "SalesOrderLine_quantity_positive" CHECK ("quantity" > 0);

-- 3. Access for the app
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "Customer", "SalesOrder", "SalesOrderLine" TO app_user;
  END IF;
END
$$;