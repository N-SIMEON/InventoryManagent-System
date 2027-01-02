const { forTenant, tenantTransaction } = require("../tenantDb");
const { addMovement } = require("../stockService");

const MAX_QUANTITY = 1000000;

// ---------- Locations ----------

exports.getLocations = async (req, res) => {
  try {
    const locations = await forTenant(req.user.tenantId).location.findMany({
      where: { tenantId: req.user.tenantId },
      orderBy: { createdAt: "asc" },
    });
    res.json(locations);
  } catch (err) {
    console.error("List locations error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.createLocation = async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    if (!name) return res.status(400).json({ error: "Location name is required" });

    const location = await forTenant(req.user.tenantId).location.create({
      data: { name, tenantId: req.user.tenantId },
    });
    res.status(201).json(location);
  } catch (err) {
    if (err.code === "P2002") return res.status(409).json({ error: "A location with this name already exists" });
    console.error("Create location error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.updateLocation = async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    if (!name) return res.status(400).json({ error: "Location name is required" });

    const existing = await forTenant(req.user.tenantId).location.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: "Location not found" });

    const updated = await forTenant(req.user.tenantId).location.update({
      where: { id: req.params.id },
      data: { name },
    });
    res.json(updated);
  } catch (err) {
    if (err.code === "P2002") return res.status(409).json({ error: "A location with this name already exists" });
    console.error("Update location error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

// ---------- Stock ----------

// Every active product, with how many are in each location
exports.getStock = async (req, res) => {
  try {
    const tenantId = req.user.tenantId;
    const products = await forTenant(tenantId).product.findMany({
      where: { tenantId, isActive: true },
      include: { unit: true },
      orderBy: { name: "asc" },
    });
    const totals = await forTenant(tenantId).stockMovement.groupBy({
      by: ["productId", "locationId"],
      where: { tenantId },
      _sum: { quantity: true },
    });

    const result = products.map((product) => ({
      id: product.id,
      name: product.name,
      sku: product.sku,
      trackingType: product.trackingType,
      quantity: product.quantity,
      unit: product.unit,
      levels: totals
        .filter((t) => t.productId === product.id)
        .map((t) => ({ locationId: t.locationId, quantity: t._sum.quantity })),
    }));
    res.json(result);
  } catch (err) {
    console.error("Get stock error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

// The newest 100 lines of the ledger, for all products or for one
exports.getMovements = async (req, res) => {
  try {
    const where = { tenantId: req.user.tenantId };
    if (req.query.productId) where.productId = req.query.productId;

      const { tenantId } = req.user;
    const movements = await forTenant(tenantId).stockMovement.findMany({
      where,
      include: {
        product: { select: { name: true, sku: true } },
        location: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    // The note of a sale or a receipt is its order number.
    // Use it to find the customer we sold to, or the supplier we bought from.
    const saleNumbers = movements.filter((m) => m.type === "SALE").map((m) => m.note);
    const receiptNumbers = movements.filter((m) => m.type === "RECEIPT").map((m) => m.note);

    const sales = await forTenant(tenantId).salesOrder.findMany({
      where: { tenantId, orderNumber: { in: saleNumbers } },
      select: { id: true, orderNumber: true, customer: { select: { name: true } } },
    });
    const purchases = await forTenant(tenantId).purchaseOrder.findMany({
      where: { tenantId, orderNumber: { in: receiptNumbers } },
      select: { id: true, orderNumber: true, supplier: { select: { name: true } } },
    });

    const result = movements.map((m) => {
      const sale = m.type === "SALE" ? sales.find((o) => o.orderNumber === m.note) : null;
      const purchase = m.type === "RECEIPT" ? purchases.find((o) => o.orderNumber === m.note) : null;
      return {
        ...m,
        partner: sale?.customer.name || purchase?.supplier.name || null,
        orderId: sale?.id || purchase?.id || null,
      };
    });
    res.json(result);
  } catch (err) {
    console.error("List movements error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

// Correct the stock by hand: +5 found, -2 damaged
exports.adjustStock = async (req, res) => {
  try {
    const { tenantId, userId } = req.user;
    const { productId, locationId } = req.body;
    const quantity = Number(req.body.quantity);
    const note = String(req.body.note || "").trim();

    if (!productId || !locationId) return res.status(400).json({ error: "productId and locationId are required" });
    if (!Number.isInteger(quantity) || quantity === 0 || Math.abs(quantity) > MAX_QUANTITY) {
      return res.status(400).json({ error: "quantity must be a whole number, and not 0" });
    }
    if (!note) return res.status(400).json({ error: "Please write a reason" });

    const product = await forTenant(tenantId).product.findFirst({ where: { id: productId, tenantId } });
    if (!product) return res.status(404).json({ error: "Product not found" });
    if (product.trackingType !== "NONE") {
      return res.status(400).json({ error: "Products with lots or serial numbers cannot be adjusted here yet" });
    }

    const movement = await tenantTransaction(tenantId, (tx) =>
      addMovement(tx, { tenantId, userId, productId, locationId, type: "ADJUSTMENT", quantity, note })
    );
    res.status(201).json(movement);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error("Adjust stock error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

// Move stock from one location to another
exports.transferStock = async (req, res) => {
  try {
    const { tenantId, userId } = req.user;
    const { productId, fromLocationId, toLocationId, note } = req.body;
    const quantity = Number(req.body.quantity);

    if (!productId || !fromLocationId || !toLocationId) {
      return res.status(400).json({ error: "productId, fromLocationId and toLocationId are required" });
    }
    if (fromLocationId === toLocationId) return res.status(400).json({ error: "Choose two different locations" });
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > MAX_QUANTITY) {
      return res.status(400).json({ error: "quantity must be a whole number above 0" });
    }

    // Two movements in one transaction: both are saved, or none
    await tenantTransaction(tenantId, async (tx) => {
      const shared = { tenantId, userId, productId, note };
      await addMovement(tx, { ...shared, locationId: fromLocationId, type: "TRANSFER_OUT", quantity: -quantity });
      await addMovement(tx, { ...shared, locationId: toLocationId, type: "TRANSFER_IN", quantity });
    });
    res.status(201).json({ message: "Stock moved successfully" });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error("Transfer stock error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};