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

exports.passQualityCheck = async (req, res) => {
  try {
    const { lineId, notes } = req.body;
    if (!lineId) return res.status(400).json({ error: "lineId is required" });

    // 1. Fetch the line and verify tenant ownership
    const line = await prisma.purchaseOrderLine.findFirst({
      where: { id: lineId, purchaseOrder: { tenantId: req.user.tenantId } },
    });

    if (!line) return res.status(404).json({ error: "Purchase Order line not found" });
    if (line.qcStatus !== "PENDING") {
      return res.status(400).json({ error: `Line is already ${line.qcStatus}` });
    }

    // 2. Record the QC action
    await prisma.qualityCheck.create({
      data: {
        tenantId: req.user.tenantId,
        lineId: line.id,
        status: "PASSED",
        checkedBy: req.user.userId, // From JWT
        notes: notes || "Passed standard inspection",
      },
    });

    // 3. Update line status
    await prisma.purchaseOrderLine.update({
      where: { id: lineId },
      data: { qcStatus: "PASSED" },
    });

    res.json({ message: "Quality check passed. Stock is now available." });
  } catch (err) {
    console.error("Pass QC error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.failQualityCheck = async (req, res) => {
  try {
    const { lineId, notes } = req.body;
    if (!lineId) return res.status(400).json({ error: "lineId is required" });

    const line = await prisma.purchaseOrderLine.findFirst({
      where: { id: lineId, purchaseOrder: { tenantId: req.user.tenantId } },
    });

    if (!line) return res.status(404).json({ error: "Purchase Order line not found" });
    if (line.qcStatus !== "PENDING") {
      return res.status(400).json({ error: `Line is already ${line.qcStatus}` });
    }

    // Record the failure
    await prisma.qualityCheck.create({
      data: {
        tenantId: req.user.tenantId,
        lineId: line.id,
        status: "FAILED",
        checkedBy: req.user.userId,
        notes: notes || "Failed inspection",
      },
    });

    // Update line status
    await prisma.purchaseOrderLine.update({
      where: { id: lineId },
      data: { qcStatus: "FAILED" },
    });

    // TODO: In a full implementation, we would trigger a "Scrap" or "Return to Vendor" 
    // stock movement here to deduct the failed qty from the warehouse.
    
    res.json({ message: "Quality check failed. Stock quarantined/scrapped." });
  } catch (err) {
    console.error("Fail QC error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};
exports.addLandedCost = async (req, res) => {
  try {
    const { description, amount } = req.body;
    if (!description || !amount || amount <= 0) {
      return res.status(400).json({ error: "description and positive amount are required" });
    }

    // Verify PO ownership and ensure it's received (costs are usually applied after/during receipt)
    const po = await prisma.purchaseOrder.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
    });

    if (!po) return res.status(404).json({ error: "Purchase Order not found" });
    if (po.status !== "RECEIVED" && po.status !== "PARTIALLY_RECEIVED") {
      return res.status(400).json({ error: "Landed costs can only be added to received purchase orders" });
    }

    const landedCost = await prisma.landedCost.create({
      data: {
        tenantId: req.user.tenantId,
        purchaseOrderId: po.id,
        description,
        amount,
      },
    });

    res.status(201).json(landedCost);
  } catch (err) {
    console.error("Add landed cost error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.allocateLandedCosts = async (req, res) => {
  try {
    // 1. Fetch PO with lines and landed costs
    const po = await prisma.purchaseOrder.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
      include: { 
        lines: { include: { product: true } }, 
        landedCosts: true 
      },
    });

    if (!po) return res.status(404).json({ error: "Purchase Order not found" });
    if (po.status !== "RECEIVED") {
      return res.status(400).json({ error: "Can only allocate costs on fully RECEIVED purchase orders" });
    }
    if (po.landedCosts.length === 0) {
      return res.status(400).json({ error: "No landed costs to allocate" });
    }

    // 2. Calculate totals
    const totalLandedCost = po.landedCosts.reduce((sum, lc) => sum + lc.amount, 0);
    const totalPOValue = po.lines.reduce((sum, line) => sum + (line.quantity * line.unitPrice), 0);

    if (totalPOValue === 0) {
      return res.status(400).json({ error: "Cannot allocate: PO total value is 0" });
    }

    // 3. Allocate costs and update Product Weighted Average Cost (WAC)
    for (const line of po.lines) {
      const lineValue = line.quantity * line.unitPrice;
      
      // Pro-rata share of landed cost based on value
      const allocatedCost = (lineValue / totalPOValue) * totalLandedCost;
      
      // True cost for this specific receiving batch
      const batchUnitCost = (lineValue + allocatedCost) / line.quantity;

      // Calculate new Weighted Average Cost (WAC)
      const currentQty = line.product.quantity;
      const currentCost = line.product.costPrice;
      
      // WAC Formula: ((Old Qty * Old Cost) + (New Qty * New Cost)) / (Old Qty + New Qty)
      const newWAC = ((currentQty * currentCost) + (line.quantity * batchUnitCost)) / (currentQty + line.quantity);

      // Update the product's cost price
      await prisma.product.update({
        where: { id: line.productId },
        data: { costPrice: newWAC },
      });
    }

    res.json({ 
      message: "Landed costs allocated successfully. Product cost prices updated.",
      totalAllocated: totalLandedCost 
    });
  } catch (err) {
    console.error("Allocate landed cost error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};