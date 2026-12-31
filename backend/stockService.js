// The only place in the backend that changes stock.
// Receiving, selling, adjusting and transferring all use addMovement().

// An error with a status number, so the controller knows what to answer
function stockError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// Must run inside tenantTransaction(). quantity: +10 = came in, -3 = went out
async function addMovement(tx, { tenantId, userId, productId, locationId, type, quantity, note }) {
  const location = await tx.location.findFirst({ where: { id: locationId, tenantId, isActive: true } });
  if (!location) throw stockError(404, "Location not found");

  // Lock this product, so two people cannot change its stock at the same moment.
  // The second person waits here until the first one is finished.
  const locked = await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${productId}::uuid FOR UPDATE`;
  if (locked.length === 0) throw stockError(404, "Product not found");

  // How many are in this location now? Add up all its movements.
  const total = await tx.stockMovement.aggregate({
    where: { tenantId, productId, locationId },
    _sum: { quantity: true },
  });
  const inStock = total._sum.quantity || 0;
  if (inStock + quantity < 0) {
    throw stockError(400, `Not enough stock: only ${inStock} in ${location.name}`);
  }

  const movement = await tx.stockMovement.create({
    data: { tenantId, productId, locationId, type, quantity, note: note || null, createdBy: userId },
  });

  // Keep the total on the product the same as the ledger
  await tx.product.update({
    where: { id: productId },
    data: { quantity: { increment: quantity } },
  });
  return movement;
}

module.exports = { addMovement, stockError };