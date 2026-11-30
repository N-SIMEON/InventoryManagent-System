const { forTenant } = require("../tenantDb");

exports.createCategory = async (req, res) => {
  try {
    const { name, description } = req.body;
    if (!name) return res.status(400).json({ error: "Category name is required" });

    const category = await forTenant(req.user.tenantId).category.create({
      data: { name, description, tenantId: req.user.tenantId },
    });
    res.status(201).json(category);
  } catch (err) {
    if (err.code === "P2002") return res.status(409).json({ error: "A category with this name already exists" });
    console.error("Create category error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.getCategories = async (req, res) => {
  try {
    const categories = await forTenant(req.user.tenantId).category.findMany({
      where: { tenantId: req.user.tenantId },
      orderBy: { name: "asc" },
    });
    res.json(categories);
  } catch (err) {
    console.error("List categories error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.getCategoryById = async (req, res) => {
  try {
    const category = await forTenant(req.user.tenantId).category.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
    });
    if (!category) return res.status(404).json({ error: "Category not found" });
    res.json(category);
  } catch (err) {
    console.error("Get category error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.updateCategory = async (req, res) => {
  try {
    const { name, description } = req.body;
    const existing = await forTenant(req.user.tenantId).category.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: "Category not found" });

    const updated = await forTenant(req.user.tenantId).category.update({
      where: { id: req.params.id },
      data: { name, description },
    });
    res.json(updated);
  } catch (err) {
    if (err.code === "P2002") return res.status(409).json({ error: "A category with this name already exists" });
    console.error("Update category error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.deleteCategory = async (req, res) => {
  try {
    const existing = await forTenant(req.user.tenantId).category.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: "Category not found" });

    await forTenant(req.user.tenantId).category.delete({ where: { id: req.params.id } });
    res.json({ message: "Category deleted successfully" });
  } catch (err) {
    console.error("Delete category error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};