const prisma = require("../db");
const { forTenant, tenantTransaction } = require("../tenantDb");
const { addMovement, stockError } = require("../stockService");

// Checks the lines of a new or edited order. Returns an error message, or null.
async function checkLines(tenantId, lines) {
  for (const line of lines) {
    if (!line.productId) return "Every line needs a product";
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) return "Quantity must be a whole number above 0";
    if (typeof line.unitPrice !== "number" || !(line.unitPrice >= 0)) return "Unit price must be 0 or more";
  }
  // All products must belong to this company
  const ids = [...new Set(lines.map((line) => line.productId))];
  const count = await forTenant(tenantId).product.count({ where: { id: { in: ids }, tenantId } });
  if (count !== ids.length) return "Product not found";
  return null;
}

exports.createPurchaseOrder = async (req, res) => {
  try {
    const { supplierId, orderNumber, notes, lines, isDropship } = req.body;
    if (!supplierId || !orderNumber || !Array.isArray(lines) || lines.length === 0) {
      return res.status(400).json({ error: "supplierId, orderNumber, and at least one line are required" });
    }

    // Verify supplier belongs to tenant
    const supplier = await prisma.supplier.findFirst({
      where: { id: supplierId, tenantId: req.user.tenantId },
    });
    if (!supplier) return res.status(400).json({ error: "Invalid supplier for this tenant" });

    const lineError = await checkLines(req.user.tenantId, lines);
    if (lineError) return res.status(400).json({ error: lineError });

    // Calculate totals
    let totalAmount = 0;
    const formattedLines = lines.map(line => {
      const lineTotal = line.quantity * line.unitPrice;
      totalAmount += lineTotal;
      return {
        productId: line.productId,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        lineTotal: lineTotal,
      };
    });

    const po = await prisma.purchaseOrder.create({
      data: {
        tenantId: req.user.tenantId,
        supplierId,
        orderNumber,
        notes,
        isDropship: isDropship === true,
        totalAmount,
        lines: { create: formattedLines },
      },
      include: { lines: true, supplier: { select: { name: true } } },
    });

    res.status(201).json(po);
  } catch (err) {
    console.error("Create PO error:", err);
    // Handle unique constraint violation for orderNumber
    if (err.code === 'P2002') return res.status(409).json({ error: "Order number already exists for this tenant" });
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.getPurchaseOrders = async (req, res) => {
  try {
    const { status } = req.query;
    const whereClause = { tenantId: req.user.tenantId };
    if (status) whereClause.status = status;

    const pos = await prisma.purchaseOrder.findMany({
      where: whereClause,
      include: { supplier: { select: { name: true } }, lines: true },
      orderBy: { createdAt: "desc" },
    });
    res.json(pos);
  } catch (err) {
    console.error("List POs error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.getPurchaseOrderById = async (req, res) => {
  try {
    const po = await forTenant(req.user.tenantId).purchaseOrder.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
      include: {
        lines: { include: { product: true }, orderBy: { id: "asc" } },
        supplier: true,
        landedCosts: true,
      },
    });
    if (!po) return res.status(404).json({ error: "Purchase Order not found" });
    res.json(po);
  } catch (err) {
    console.error("Get PO error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.updatePurchaseOrder = async (req, res) => {
  try {
    const { notes, lines } = req.body;
    
    const existing = await prisma.purchaseOrder.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
      include: { lines: true },
    });
    if (!existing) return res.status(404).json({ error: "Purchase Order not found" });

    // 🔒 Business Logic: Only DRAFT orders can be modified
    if (existing.status !== "DRAFT") {
      return res.status(400).json({ error: "Only DRAFT purchase orders can be updated" });
    }

    let totalAmount = existing.totalAmount;
    let lineUpdateData = {};

    if (lines && Array.isArray(lines)) {
      const lineError = await checkLines(req.user.tenantId, lines);
      if (lineError) return res.status(400).json({ error: lineError });

      let newTotal = 0;
      const formattedLines = lines.map(line => {
        const lineTotal = line.quantity * line.unitPrice;
        newTotal += lineTotal;
        return {
          id: line.id, // Include ID to update existing lines
          productId: line.productId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineTotal: lineTotal,
        };
      });
      totalAmount = newTotal;
      lineUpdateData = {
        update: formattedLines.map(({ id, ...data }) => ({ where: { id }, data })),
      };
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id: req.params.id },
      data: {
        notes,
        totalAmount,
        lines: lineUpdateData,
      },
      include: { lines: true },
    });

    res.json(updated);
  } catch (err) {
    console.error("Update PO error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.submitPurchaseOrder = async (req, res) => {
  try {
    const existing = await prisma.purchaseOrder.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: "Purchase Order not found" });

    if (existing.status !== "DRAFT") {
      return res.status(400).json({ error: "Only DRAFT purchase orders can be submitted" });
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id: req.params.id },
      data: { status: "SUBMITTED" },
      include: { lines: true },
    });

    res.json({ message: "Purchase Order submitted successfully", po: updated });
  } catch (err) {
    console.error("Submit PO error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.cancelPurchaseOrder = async (req, res) => {
  try {
    const existing = await prisma.purchaseOrder.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: "Purchase Order not found" });

    if (existing.status === "RECEIVED" || existing.status === "PARTIALLY_RECEIVED") {
      return res.status(400).json({ error: "Cannot cancel a PO that has already been received" });
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id: req.params.id },
      data: { status: "CANCELLED" },
    });

    res.json({ message: "Purchase Order cancelled successfully", po: updated });
  } catch (err) {
    console.error("Cancel PO error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};
// Saves the lot or serial numbers of the goods that arrived
async function saveTracking(tx, tenantId, line, lineUpdate) {
  const receivedQty = lineUpdate.receivedQty;

  if (line.product.trackingType === "LOT") {
    const lots = lineUpdate.lots;
    if (!Array.isArray(lots) || lots.length === 0) throw stockError(400, "Lot information is required for LOT tracked products");
    for (const lot of lots) {
      if (!lot.lotNumber || !Number.isInteger(lot.quantity) || lot.quantity <= 0) {
        throw stockError(400, "Every lot needs a number and a quantity above 0");
      }
    }
    const lotTotal = lots.reduce((sum, l) => sum + l.quantity, 0);
    if (lotTotal !== receivedQty) throw stockError(400, "Sum of lot quantities must equal receivedQty");

    for (const lot of lots) {
      const key = { tenantId, productId: line.productId, lotNumber: lot.lotNumber };
      await tx.lot.upsert({
        where: { tenantId_productId_lotNumber: key },
        update: { quantity: { increment: lot.quantity } },
        create: { ...key, quantity: lot.quantity, expiryDate: lot.expiryDate ? new Date(lot.expiryDate) : null },
      });
    }
  }

  if (line.product.trackingType === "SERIAL") {
    const serials = Array.isArray(lineUpdate.serials) ? lineUpdate.serials.map((s) => String(s).trim()).filter(Boolean) : [];
    if (serials.length !== receivedQty) throw stockError(400, "Number of serials must exactly match receivedQty");

    // A serial number that already exists gives error P2002, and nothing is saved
    await tx.serialNumber.createMany({
      data: serials.map((serialNumber) => ({ tenantId, productId: line.productId, serialNumber })),
    });
  }
}

// Weighted average cost: mixes the price of the old stock with the price of the new goods.
// Example: 10 pieces at $2 + 10 new pieces at $4 = 20 pieces at $3
async function updateAverageCost(tx, line, receivedQty) {
  const product = await tx.product.findUnique({ where: { id: line.productId } });
  const oldCost = Number(product.costPrice);
  const oldQty = product.quantity - receivedQty; // the new goods are already counted

  let newCost = line.unitPrice; // no old stock, or no old price: use the new price
  if (oldQty > 0 && oldCost > 0) {
    newCost = (oldQty * oldCost + receivedQty * line.unitPrice) / product.quantity;
  }
  await tx.product.update({
    where: { id: line.productId },
    data: { costPrice: newCost.toFixed(4) },
  });
}

exports.receivePurchaseOrder = async (req, res) => {
  try {
    const { tenantId, userId } = req.user;
    const { lines, locationId } = req.body;

    if (!Array.isArray(lines) || lines.length === 0) {
      return res.status(400).json({ error: "lines array is required" });
    }

    // Everything below is saved together, or not at all
    const updatedPo = await tenantTransaction(tenantId, async (tx) => {
      // 1. Lock the order, so two people cannot receive it at the same moment
      await tx.$queryRaw`SELECT "id" FROM "PurchaseOrder" WHERE "id" = ${req.params.id}::uuid AND "tenantId" = ${tenantId}::uuid FOR UPDATE`;

      const po = await tx.purchaseOrder.findFirst({
        where: { id: req.params.id, tenantId },
        include: { lines: { include: { product: true } } },
      });
      if (!po) throw stockError(404, "Purchase Order not found");
      if (po.status !== "SUBMITTED" && po.status !== "PARTIALLY_RECEIVED") {
        throw stockError(400, `Cannot receive items on a ${po.status} purchase order`);
      }
      if (!po.isDropship && !locationId) throw stockError(400, "Choose where to put the goods");

      // 2. Process each line
      for (const lineUpdate of lines) {
        const line = po.lines.find((l) => l.id === lineUpdate.lineId);
        if (!line) throw stockError(400, `Line ${lineUpdate.lineId} not found`);

        const receivedQty = lineUpdate.receivedQty;
        if (!Number.isInteger(receivedQty) || receivedQty <= 0) throw stockError(400, "receivedQty must be a whole number above 0");
        if (line.receivedQty + receivedQty > line.quantity) {
          throw stockError(400, `Only ${line.quantity - line.receivedQty} left to receive for ${line.product.name}`);
        }

        // Dropship goods go straight to the customer, so they never enter our stock
        if (!po.isDropship) {
          await saveTracking(tx, tenantId, line, lineUpdate);
          await addMovement(tx, {
            tenantId, userId, locationId,
            productId: line.productId,
            type: "RECEIPT",
            quantity: receivedQty,
            note: po.orderNumber,
          });
          await updateAverageCost(tx, line, receivedQty);
        }

        await tx.purchaseOrderLine.update({
          where: { id: line.id },
          data: { receivedQty: { increment: receivedQty } },
        });
        line.receivedQty += receivedQty; // remember it for step 3
      }

      // 3. The order is finished only when every line is complete
      const allReceived = po.lines.every((l) => l.receivedQty >= l.quantity);
      return tx.purchaseOrder.update({
        where: { id: po.id },
        data: { status: allReceived ? "RECEIVED" : "PARTIALLY_RECEIVED" },
        include: { lines: true, supplier: { select: { name: true } } },
      });
    });

    res.json({ message: "Items received successfully", po: updatedPo });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    if (err.code === "P2002") return res.status(409).json({ error: "One of these serial numbers already exists" });
    console.error("Receive PO error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

// The supplier will not send the rest: finish the order with what arrived
exports.closePurchaseOrder = async (req, res) => {
  try {
    const existing = await prisma.purchaseOrder.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
      include: { lines: true },
    });
    if (!existing) return res.status(404).json({ error: "Purchase Order not found" });
    if (existing.status !== "PARTIALLY_RECEIVED") {
      return res.status(400).json({ error: "Only partially received orders can be closed" });
    }

    const missing = existing.lines.reduce((sum, l) => sum + (l.quantity - l.receivedQty), 0);
    const closeNote = `Closed early: ${missing} not delivered`;
    const updated = await prisma.purchaseOrder.update({
      where: { id: req.params.id },
      data: {
        status: "RECEIVED",
        notes: existing.notes ? `${existing.notes} | ${closeNote}` : closeNote,
      },
    });
    res.json({ message: "Purchase Order closed", po: updated });
  } catch (err) {
    console.error("Close PO error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

// Sends the right answer for an error. Used by the functions below.
function sendError(res, err, where) {
  if (err.status) return res.status(err.status).json({ error: err.message });
  console.error(`${where} error:`, err);
  res.status(500).json({ error: "Internal server error" });
}

// Locks the line and checks that it is ready for a quality check
async function getLineToCheck(tx, tenantId, lineId) {
  if (!lineId) throw stockError(400, "lineId is required");
  await tx.$queryRaw`SELECT "id" FROM "PurchaseOrderLine" WHERE "id" = ${lineId}::uuid FOR UPDATE`;
  const line = await tx.purchaseOrderLine.findFirst({
    where: { id: lineId, purchaseOrder: { tenantId } },
    include: { product: true, purchaseOrder: true },
  });
  if (!line) throw stockError(404, "Purchase Order line not found");
  if (line.qcStatus !== "PENDING") throw stockError(400, "This line is already checked");

  // Wait until all the goods are here, so nothing arrives unchecked later
  const allHere = line.receivedQty >= line.quantity || line.purchaseOrder.status === "RECEIVED";
  if (line.receivedQty === 0 || !allHere) throw stockError(400, "Check the quality after all the goods have arrived");
  return line;
}

exports.passQualityCheck = async (req, res) => {
  try {
    const { tenantId, userId } = req.user;
    await tenantTransaction(tenantId, async (tx) => {
      const line = await getLineToCheck(tx, tenantId, req.body.lineId);
      await tx.qualityCheck.create({
        data: { tenantId, lineId: line.id, status: "PASSED", checkedBy: userId, notes: req.body.notes || "All good" },
      });
      await tx.purchaseOrderLine.update({ where: { id: line.id }, data: { qcStatus: "PASSED" } });
    });
    res.json({ message: "Quality check passed" });
  } catch (err) {
    sendError(res, err, "Pass QC");
  }
};

// Some goods are damaged: take them out of the stock
exports.failQualityCheck = async (req, res) => {
  try {
    const { tenantId, userId } = req.user;
    const { lineId, quantity, locationId, lotNumber } = req.body;
    const reason = String(req.body.notes || "").trim() || "Damaged on arrival";

    await tenantTransaction(tenantId, async (tx) => {
      const line = await getLineToCheck(tx, tenantId, lineId);
      if (!Number.isInteger(quantity) || quantity <= 0) throw stockError(400, "Damaged quantity must be a whole number above 0");
      if (quantity > line.receivedQty) throw stockError(400, `Only ${line.receivedQty} arrived`);

      // Dropship goods never entered our stock, so there is nothing to take out
      if (!line.purchaseOrder.isDropship) {
        if (!locationId) throw stockError(400, "Choose where the damaged goods are");

        if (line.product.trackingType === "LOT") {
          const result = await tx.lot.updateMany({
            where: { tenantId, productId: line.productId, lotNumber: String(lotNumber || "").trim(), quantity: { gte: quantity } },
            data: { quantity: { decrement: quantity } },
          });
          if (result.count === 0) throw stockError(400, "This lot does not exist, or it has fewer items");
        }
        if (line.product.trackingType === "SERIAL") {
          const serials = Array.isArray(req.body.serials) ? [...new Set(req.body.serials.map((s) => String(s).trim()).filter(Boolean))] : [];
          if (serials.length !== quantity) throw stockError(400, `Give ${quantity} different serial number(s)`);
          const result = await tx.serialNumber.updateMany({
            where: { tenantId, productId: line.productId, serialNumber: { in: serials }, status: "IN_STOCK" },
            data: { status: "SCRAPPED" },
          });
          if (result.count !== quantity) throw stockError(400, "One of the serial numbers is not in stock");
        }

        await addMovement(tx, {
          tenantId, userId, locationId,
          productId: line.productId,
          type: "ADJUSTMENT",
          quantity: -quantity,
          note: `${line.purchaseOrder.orderNumber}: ${reason}`,
        });
      }

      await tx.qualityCheck.create({
        data: { tenantId, lineId: line.id, status: "FAILED", checkedBy: userId, notes: `${quantity} damaged. ${reason}` },
      });
      await tx.purchaseOrderLine.update({ where: { id: line.id }, data: { qcStatus: "FAILED" } });
    });
    res.json({ message: "Damaged goods were taken out of the stock" });
  } catch (err) {
    sendError(res, err, "Fail QC");
  }
};

// Adds an extra cost, like transport, and spreads it over the products of the order.
// Example: $10 transport for goods worth $60 and $40 adds $6 and $4.
exports.addLandedCost = async (req, res) => {
  try {
    const { tenantId } = req.user;
    const description = String(req.body.description || "").trim();
    const amount = Number(req.body.amount);
    if (!description || !(amount > 0)) return res.status(400).json({ error: "Description and an amount above 0 are required" });

    const landedCost = await tenantTransaction(tenantId, async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "PurchaseOrder" WHERE "id" = ${req.params.id}::uuid AND "tenantId" = ${tenantId}::uuid FOR UPDATE`;
      const po = await tx.purchaseOrder.findFirst({
        where: { id: req.params.id, tenantId },
        include: { lines: { orderBy: { productId: "asc" } } },
      });
      if (!po) throw stockError(404, "Purchase Order not found");
      if (po.status !== "RECEIVED") throw stockError(400, "Add extra costs after the order is finished");

      const totalValue = po.lines.reduce((sum, l) => sum + l.receivedQty * l.unitPrice, 0);
      const totalQty = po.lines.reduce((sum, l) => sum + l.receivedQty, 0);

      for (const line of po.lines) {
        if (po.isDropship || line.receivedQty === 0) continue;
        await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${line.productId}::uuid FOR UPDATE`;
        const product = await tx.product.findUnique({ where: { id: line.productId } });
        if (product.quantity <= 0) continue; // everything is already sold

        // This line's part of the cost: by value, or by quantity if the goods were free
        const part = totalValue > 0 ? (line.receivedQty * line.unitPrice) / totalValue : line.receivedQty / totalQty;
        const costPerItem = (amount * part) / line.receivedQty;

        // Only the items that are still here get the extra cost
        const stillHere = Math.min(product.quantity, line.receivedQty);
        const newCost = Number(product.costPrice) + (costPerItem * stillHere) / product.quantity;
        await tx.product.update({ where: { id: product.id }, data: { costPrice: newCost.toFixed(4) } });
      }
      return tx.landedCost.create({ data: { tenantId, purchaseOrderId: po.id, description, amount } });
    });
    res.status(201).json(landedCost);
  } catch (err) {
    sendError(res, err, "Add landed cost");
  }
};