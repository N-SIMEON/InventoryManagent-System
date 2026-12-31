const { forTenant, tenantTransaction } = require("../tenantDb");
const { addMovement, stockError } = require("../stockService");

// Sends the right answer for an error. Used by every function below.
function sendError(res, err, where) {
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err.code === "P2002") return res.status(409).json({ error: "This order number already exists" });
  console.error(`${where} error:`, err);
  res.status(500).json({ error: "Internal server error" });
}

// Locks the order and reads it, so two people cannot change it at the same moment
async function lockOrder(tx, tenantId, id) {
  await tx.$queryRaw`SELECT "id" FROM "SalesOrder" WHERE "id" = ${id}::uuid FOR UPDATE`;
  const order = await tx.salesOrder.findFirst({
    where: { id, tenantId },
    include: { lines: { include: { product: true }, orderBy: { productId: "asc" } } },
  });
  if (!order) throw stockError(404, "Sales order not found");
  return order;
}

exports.createSalesOrder = async (req, res) => {
  try {
    const { tenantId } = req.user;
    const { customerId, notes, lines } = req.body;
    const orderNumber = String(req.body.orderNumber || "").trim();

    if (!customerId || !orderNumber || !Array.isArray(lines) || lines.length === 0) {
      return res.status(400).json({ error: "customerId, orderNumber and at least one line are required" });
    }
    for (const line of lines) {
      if (!line.productId) return res.status(400).json({ error: "Every line needs a product" });
      if (!Number.isInteger(line.quantity) || line.quantity <= 0) return res.status(400).json({ error: "Quantity must be a whole number above 0" });
      if (typeof line.unitPrice !== "number" || !(line.unitPrice >= 0)) return res.status(400).json({ error: "Unit price must be 0 or more" });
    }

    // The customer and all products must belong to this company
    const customer = await forTenant(tenantId).customer.findFirst({ where: { id: customerId, tenantId, isActive: true } });
    if (!customer) return res.status(404).json({ error: "Customer not found" });
    const ids = [...new Set(lines.map((line) => line.productId))];
    const count = await forTenant(tenantId).product.count({ where: { id: { in: ids }, tenantId, isActive: true } });
    if (count !== ids.length) return res.status(404).json({ error: "Product not found" });

    let total = 0;
    const newLines = lines.map((line) => {
      const lineTotal = Number((line.quantity * line.unitPrice).toFixed(2));
      total += lineTotal;
      return { tenantId, productId: line.productId, quantity: line.quantity, unitPrice: line.unitPrice, lineTotal };
    });

    const order = await forTenant(tenantId).salesOrder.create({
      data: { tenantId, customerId, orderNumber, notes, totalAmount: total.toFixed(2), lines: { create: newLines } },
      include: { lines: true, customer: true },
    });
    res.status(201).json(order);
  } catch (err) {
    sendError(res, err, "Create sales order");
  }
};

exports.getSalesOrders = async (req, res) => {
  try {
    const orders = await forTenant(req.user.tenantId).salesOrder.findMany({
      where: { tenantId: req.user.tenantId },
      include: { customer: { select: { id: true, name: true } }, lines: true },
      orderBy: { createdAt: "desc" },
    });
    res.json(orders);
  } catch (err) {
    sendError(res, err, "List sales orders");
  }
};

exports.getSalesOrderById = async (req, res) => {
  try {
    const order = await forTenant(req.user.tenantId).salesOrder.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
      include: { customer: true, lines: { include: { product: true }, orderBy: { id: "asc" } } },
    });
    if (!order) return res.status(404).json({ error: "Sales order not found" });
    res.json(order);
  } catch (err) {
    sendError(res, err, "Get sales order");
  }
};

// DRAFT -> CONFIRMED. The stock is promised to this customer, but has not left yet.
exports.confirmSalesOrder = async (req, res) => {
  try {
    const { tenantId } = req.user;
    const updated = await tenantTransaction(tenantId, async (tx) => {
      const order = await lockOrder(tx, tenantId, req.params.id);
      if (order.status !== "DRAFT") throw stockError(400, "Only DRAFT orders can be confirmed");

      // The same product can be on two lines, so add them up first
      const wanted = {};
      for (const line of order.lines) wanted[line.productId] = (wanted[line.productId] || 0) + line.quantity;

      for (const productId of Object.keys(wanted)) {
        await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${productId}::uuid FOR UPDATE`;
        const product = await tx.product.findUnique({ where: { id: productId } });

        // Already promised to other customers
        const promised = await tx.salesOrderLine.aggregate({
          where: { tenantId, productId, salesOrder: { status: "CONFIRMED" } },
          _sum: { quantity: true },
        });
        const free = product.quantity - (promised._sum.quantity || 0);
        if (wanted[productId] > free) {
          throw stockError(400, `Not enough ${product.name}: you need ${wanted[productId]}, but only ${Math.max(0, free)} free to sell`);
        }
      }
      return tx.salesOrder.update({ where: { id: order.id }, data: { status: "CONFIRMED" } });
    });
    res.json({ message: "Sales order confirmed", order: updated });
  } catch (err) {
    sendError(res, err, "Confirm sales order");
  }
};

// Marks the lots or serial numbers that leave
async function takeTracking(tx, tenantId, line, serials) {
  if (line.product.trackingType === "LOT") {
    // Take from the lot that expires first. Lots without a date come last.
    const lots = await tx.lot.findMany({
      where: { tenantId, productId: line.productId, quantity: { gt: 0 } },
      orderBy: [{ expiryDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    });
    let left = line.quantity;
    for (const lot of lots) {
      if (left === 0) break;
      const take = Math.min(left, lot.quantity);
      await tx.lot.update({ where: { id: lot.id }, data: { quantity: { decrement: take } } });
      left -= take;
    }
    if (left > 0) throw stockError(400, `Not enough lots of ${line.product.name}`);
  }

  if (line.product.trackingType === "SERIAL") {
    const list = Array.isArray(serials) ? [...new Set(serials.map((s) => String(s).trim()).filter(Boolean))] : [];
    if (list.length !== line.quantity) throw stockError(400, `Give ${line.quantity} different serial numbers for ${line.product.name}`);
    const result = await tx.serialNumber.updateMany({
      where: { tenantId, productId: line.productId, serialNumber: { in: list }, status: "IN_STOCK" },
      data: { status: "SOLD" },
    });
    if (result.count !== list.length) throw stockError(400, `One of the serial numbers for ${line.product.name} is not in stock`);
  }
}

// CONFIRMED -> SHIPPED. Now the stock really leaves.
exports.shipSalesOrder = async (req, res) => {
  try {
    const { tenantId, userId } = req.user;
    const { locationId, serials } = req.body || {}; // serials: { lineId: ["SN-1", "SN-2"] }
    if (!locationId) return res.status(400).json({ error: "Choose where the goods leave from" });

    const updated = await tenantTransaction(tenantId, async (tx) => {
      const order = await lockOrder(tx, tenantId, req.params.id);
      if (order.status !== "CONFIRMED") throw stockError(400, "Only CONFIRMED orders can be shipped");

      for (const line of order.lines) {
        await addMovement(tx, {
          tenantId, userId, locationId,
          productId: line.productId,
          type: "SALE",
          quantity: -line.quantity,
          note: order.orderNumber,
        });
        await takeTracking(tx, tenantId, line, serials?.[line.id]);

        // Remember our cost today, so we can calculate the profit later
        const product = await tx.product.findUnique({ where: { id: line.productId } });
        await tx.salesOrderLine.update({ where: { id: line.id }, data: { unitCost: product.costPrice } });
      }
      return tx.salesOrder.update({
        where: { id: order.id },
        data: { status: "SHIPPED", shippedAt: new Date() },
      });
    });
    res.json({ message: "Sales order shipped", order: updated });
  } catch (err) {
    sendError(res, err, "Ship sales order");
  }
};

exports.cancelSalesOrder = async (req, res) => {
  try {
    const { tenantId } = req.user;
    const updated = await tenantTransaction(tenantId, async (tx) => {
      const order = await lockOrder(tx, tenantId, req.params.id);
      if (order.status !== "DRAFT" && order.status !== "CONFIRMED") {
        throw stockError(400, `A ${order.status} order cannot be cancelled`);
      }
      return tx.salesOrder.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
    });
    res.json({ message: "Sales order cancelled", order: updated });
  } catch (err) {
    sendError(res, err, "Cancel sales order");
  }
};