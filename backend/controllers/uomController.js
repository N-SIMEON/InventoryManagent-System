const { forTenant } = require("../tenantDb");

// ---------- Units of measure ----------

exports.createUnit = async (req, res) => {
  try {
    const { name, abbreviation } = req.body;
    if (!name || !abbreviation) return res.status(400).json({ error: "Name and abbreviation are required" });

    const unit = await forTenant(req.user.tenantId).unitOfMeasure.create({
      data: { name, abbreviation, tenantId: req.user.tenantId },
    });
    res.status(201).json(unit);
  } catch (err) {
    if (err.code === "P2002") return res.status(409).json({ error: "A unit with this name already exists" });
    console.error("Create unit error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.getUnits = async (req, res) => {
  try {
    const units = await forTenant(req.user.tenantId).unitOfMeasure.findMany({
      where: { tenantId: req.user.tenantId },
      orderBy: { name: "asc" },
    });
    res.json(units);
  } catch (err) {
    console.error("List units error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.getUnitById = async (req, res) => {
  try {
    const unit = await forTenant(req.user.tenantId).unitOfMeasure.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
    });
    if (!unit) return res.status(404).json({ error: "Unit not found" });
    res.json(unit);
  } catch (err) {
    console.error("Get unit error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.updateUnit = async (req, res) => {
  try {
    const { name, abbreviation } = req.body;
    const existing = await forTenant(req.user.tenantId).unitOfMeasure.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: "Unit not found" });

    const updated = await forTenant(req.user.tenantId).unitOfMeasure.update({
      where: { id: req.params.id },
      data: { name, abbreviation },
    });
    res.json(updated);
  } catch (err) {
    if (err.code === "P2002") return res.status(409).json({ error: "A unit with this name already exists" });
    console.error("Update unit error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.deleteUnit = async (req, res) => {
  try {
    const existing = await forTenant(req.user.tenantId).unitOfMeasure.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: "Unit not found" });

    // Its conversions are deleted automatically (onDelete: Cascade)
    await forTenant(req.user.tenantId).unitOfMeasure.delete({ where: { id: req.params.id } });
    res.json({ message: "Unit deleted successfully" });
      } catch (err) {
    if (err.code === "P2003") return res.status(409).json({ error: "This unit is used by a product, so it cannot be deleted" });
    console.error("Delete unit error:", err);
    res.status(500).json({ error: "Internal server error" });
  
  }
};

// ---------- Conversions (e.g. 1 box = 12 pcs) ----------

exports.createConversion = async (req, res) => {
  try {
    const { fromUnitId, toUnitId } = req.body;
    const factor = Number(req.body.factor);

    if (!fromUnitId || !toUnitId) return res.status(400).json({ error: "fromUnitId and toUnitId are required" });
    if (fromUnitId === toUnitId) return res.status(400).json({ error: "A unit cannot convert to itself" });
    if (!(factor > 0)) return res.status(400).json({ error: "factor must be a number greater than 0" });

    // Both units must belong to this company
    const count = await forTenant(req.user.tenantId).unitOfMeasure.count({
      where: { id: { in: [fromUnitId, toUnitId] }, tenantId: req.user.tenantId },
    });
    if (count !== 2) return res.status(404).json({ error: "Unit not found" });

    const conversion = await forTenant(req.user.tenantId).uomConversion.create({
      data: { fromUnitId, toUnitId, factor, tenantId: req.user.tenantId },
      include: { fromUnit: true, toUnit: true },
    });
    res.status(201).json(conversion);
  } catch (err) {
    if (err.code === "P2002") return res.status(409).json({ error: "This conversion already exists" });
    console.error("Create conversion error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.getConversions = async (req, res) => {
  try {
    const conversions = await forTenant(req.user.tenantId).uomConversion.findMany({
      where: { tenantId: req.user.tenantId },
      include: { fromUnit: true, toUnit: true },
      orderBy: { createdAt: "desc" },
    });
    res.json(conversions);
  } catch (err) {
    console.error("List conversions error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.updateConversion = async (req, res) => {
  try {
    const factor = Number(req.body.factor);
    if (!(factor > 0)) return res.status(400).json({ error: "factor must be a number greater than 0" });

    const existing = await forTenant(req.user.tenantId).uomConversion.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: "Conversion not found" });

    const updated = await forTenant(req.user.tenantId).uomConversion.update({
      where: { id: req.params.id },
      data: { factor },
      include: { fromUnit: true, toUnit: true },
    });
    res.json(updated);
  } catch (err) {
    console.error("Update conversion error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.deleteConversion = async (req, res) => {
  try {
    const existing = await forTenant(req.user.tenantId).uomConversion.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: "Conversion not found" });

    await forTenant(req.user.tenantId).uomConversion.delete({ where: { id: req.params.id } });
    res.json({ message: "Conversion deleted successfully" });
  } catch (err) {
    console.error("Delete conversion error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};
