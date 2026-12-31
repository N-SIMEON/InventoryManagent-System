const { forTenant } = require("../tenantDb");

const TRACKING_TYPES = ["NONE", "LOT", "SERIAL"];

// Category and unit must belong to this company.
// Returns an error message, or null if everything is fine.
async function checkCategoryAndUnit(tenantId, categoryId, unitId) {
  if (categoryId) {
    const category = await forTenant(tenantId).category.findFirst({ where: { id: categoryId, tenantId } });
    if (!category) return "Category not found";
  }
  if (unitId) {
    const unit = await forTenant(tenantId).unitOfMeasure.findFirst({ where: { id: unitId, tenantId } });
    if (!unit) return "Unit not found";
  }
  return null;
}

exports.createProduct = async (req, res) => {
  try {
    const { name, description, categoryId, unitId } = req.body;
    const sku = String(req.body.sku || "").trim().toUpperCase();
    const barcode = String(req.body.barcode || "").trim();
    const costPrice = Number(req.body.costPrice || 0);
    const sellingPrice = Number(req.body.sellingPrice || 0);
    const trackingType = req.body.trackingType || "NONE";

    if (!name || !sku) return res.status(400).json({ error: "Name and SKU are required" });
    if (!(costPrice >= 0)) return res.status(400).json({ error: "costPrice must be 0 or more" });
    if (!(sellingPrice >= 0)) return res.status(400).json({ error: "sellingPrice must be 0 or more" });
    if (!TRACKING_TYPES.includes(trackingType)) return res.status(400).json({ error: "trackingType must be NONE, LOT or SERIAL" });

    const linkError = await checkCategoryAndUnit(req.user.tenantId, categoryId, unitId);
    if (linkError) return res.status(404).json({ error: linkError });

    // quantity is not accepted here: stock only changes by receiving or selling
    const product = await forTenant(req.user.tenantId).product.create({
      data: {
        name,
        sku,
        description,
        costPrice,        
        sellingPrice,
        trackingType,
        barcode: barcode || null,
        categoryId: categoryId || null,
        unitId: unitId || null,
        tenantId: req.user.tenantId,
      },
      include: { category: true, unit: true },
    });
    res.status(201).json(product);
  } catch (err) {
    if (err.code === "P2002") return res.status(409).json({ error: "A product with this SKU or barcode already exists" });
    console.error("Create product error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.getProducts = async (req, res) => {
  try {
    const { status, search } = req.query; // status: active | archived | all (default)
    const where = { tenantId: req.user.tenantId };
    if (status === "active") where.isActive = true;
    if (status === "archived") where.isActive = false;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { sku: { contains: search, mode: "insensitive" } },
        { barcode: search },
      ];
    }

    const products = await forTenant(req.user.tenantId).product.findMany({
      where,
      include: { category: true, unit: true },
      orderBy: { name: "asc" },
    });
    res.json(products);
  } catch (err) {
    console.error("List products error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.getProductById = async (req, res) => {
  try {
    const product = await forTenant(req.user.tenantId).product.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
      include: { category: true, unit: true },
    });
    if (!product) return res.status(404).json({ error: "Product not found" });
    res.json(product);
  } catch (err) {
    console.error("Get product error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.updateProduct = async (req, res) => {
  try {
    const existing = await forTenant(req.user.tenantId).product.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: "Product not found" });

    // Only change the fields that were sent
    const { name, description, sku, barcode, costPrice,sellingPrice, trackingType, categoryId, unitId, isActive } = req.body;
    const data = {};

    if (name !== undefined) {
      if (!name) return res.status(400).json({ error: "Name cannot be empty" });
      data.name = name;
    }
    if (sku !== undefined) {
      data.sku = String(sku || "").trim().toUpperCase();
      if (!data.sku) return res.status(400).json({ error: "SKU cannot be empty" });
    }
    if (costPrice !== undefined) {
      data.costPrice = Number(costPrice);
      if (!(data.costPrice >= 0)) return res.status(400).json({ error: "costPrice must be 0 or more" });
    }
    if (sellingPrice !== undefined) {
      data.sellingPrice = Number(sellingPrice);
      if (!(data.sellingPrice >= 0)) return res.status(400).json({ error: "sellingPrice must be 0 or more" });
    }
    if (trackingType !== undefined && trackingType !== existing.trackingType) {
      if (!TRACKING_TYPES.includes(trackingType)) return res.status(400).json({ error: "trackingType must be NONE, LOT or SERIAL" });
      if (existing.quantity !== 0) return res.status(400).json({ error: "Cannot change trackingType while the product has stock" });
      data.trackingType = trackingType;
    }
    if (isActive !== undefined) {
      if (typeof isActive !== "boolean") return res.status(400).json({ error: "isActive must be true or false" });
      data.isActive = isActive;
    }
    if (description !== undefined) data.description = description;
    if (barcode !== undefined) data.barcode = String(barcode || "").trim() || null;
    if (categoryId !== undefined) data.categoryId = categoryId || null;
    if (unitId !== undefined) data.unitId = unitId || null;

    const linkError = await checkCategoryAndUnit(req.user.tenantId, categoryId, unitId);
    if (linkError) return res.status(404).json({ error: linkError });

    const updated = await forTenant(req.user.tenantId).product.update({
      where: { id: req.params.id },
      data,
      include: { category: true, unit: true },
    });
    res.json(updated);
  } catch (err) {
    if (err.code === "P2002") return res.status(409).json({ error: "A product with this SKU or barcode already exists" });
    console.error("Update product error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.archiveProduct = async (req, res) => {
  try {
    const existing = await forTenant(req.user.tenantId).product.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: "Product not found" });

    // Archive instead of delete, so old purchase orders still work
    await forTenant(req.user.tenantId).product.update({
      where: { id: req.params.id },
      data: { isActive: false },
    });
    res.json({ message: "Product archived successfully" });
  } catch (err) {
    console.error("Archive product error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};