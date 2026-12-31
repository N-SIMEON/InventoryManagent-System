const prisma = require("./db");

// Returns a Prisma client that tells Postgres which company is asking,
// so the row-level security policies allow the query.
function forTenant(tenantId) {
  return prisma.$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          const [, result] = await prisma.$transaction([
            prisma.$executeRaw`SELECT set_config('app.current_tenant', ${tenantId}, TRUE)`,
            query(args),
          ]);
          return result;
        },
      },
    },
  });
}
// Runs several queries as one group: all of them are saved, or none.
function tenantTransaction(tenantId, work) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_tenant', ${tenantId}, TRUE)`;
    return work(tx);
  });
}
module.exports = { forTenant, tenantTransaction };