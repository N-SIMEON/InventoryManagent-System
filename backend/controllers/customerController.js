const { forTenant } = require("../tenantDb");

exports.createCustomer = async (req, res) => {
  try {
    const { email, phone, address } = req.body;
    const name = String(req.body.name || "").trim();
    if (!name) return res.status(400).json({ error: "Customer name is required" });

    const customer = await forTenant(req.user.tenantId).customer.create({
      data: { name, email, phone, address, tenantId: req.user.tenantId },
    });
    res.status(201).json(customer);
  } catch (err) {
    console.error("Create customer error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

exports.getCustomers = async (req, res) => {
  try {
    const customers = await forTenant(req.user.tenantId).customer.findMany({
      where: { tenantId: req.user.tenantId },
      orderBy: { name: "asc" },
    });
    res.json(customers);
  } catch (err) {
    console.error("List customers error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

// Also used to deactivate and reactivate: send { isActive: false } or { isActive: true }
exports.updateCustomer = async (req, res) => {
  try {
    const { name, email, phone, address, isActive } = req.body;
    if (name !== undefined && !String(name || "").trim()) return res.status(400).json({ error: "Customer name is required" });

    const existing = await forTenant(req.user.tenantId).customer.findFirst({
      where: { id: req.params.id, tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: "Customer not found" });

    const updated = await forTenant(req.user.tenantId).customer.update({
      where: { id: req.params.id },
      data: { name, email, phone, address, isActive },
    });
    res.json(updated);
  } catch (err) {
    console.error("Update customer error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};