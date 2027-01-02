const { forTenant } = require("../tenantDb");

// Searches everything for the box in the top bar. At most 5 results of each kind.
exports.search = async (req, res) => {
  try {
    const { tenantId } = req.user;
    const q = String(req.query.q || "").trim();
    if (q.length < 2) return res.json([]);

    const db = forTenant(tenantId);
    const text = { contains: q, mode: "insensitive" }; // insensitive: "rice" also finds "Rice"

    // Promise.all runs the five searches at the same time
    const [products, suppliers, customers, purchases, sales] = await Promise.all([
      db.product.findMany({ where: { tenantId, isActive: true, OR: [{ name: text }, { sku: text }, { barcode: q }] }, take: 5, orderBy: { name: "asc" } }),
      db.supplier.findMany({ where: { tenantId, name: text }, take: 5, orderBy: { name: "asc" } }),
      db.customer.findMany({ where: { tenantId, OR: [{ name: text }, { phone: text }] }, take: 5, orderBy: { name: "asc" } }),
      db.purchaseOrder.findMany({ where: { tenantId, OR: [{ orderNumber: text }, { supplier: { name: text } }] }, include: { supplier: true }, take: 5, orderBy: { createdAt: "desc" } }),
      db.salesOrder.findMany({ where: { tenantId, OR: [{ orderNumber: text }, { customer: { name: text } }] }, include: { customer: true }, take: 5, orderBy: { createdAt: "desc" } }),
    ]);

    res.json([
      ...products.map((p) => ({ id: p.id, kind: "Product", title: p.name, detail: `${p.sku} · ${p.quantity} in stock`, link: `/products?q=${encodeURIComponent(p.sku)}` })),
      ...customers.map((c) => ({ id: c.id, kind: "Customer", title: c.name, detail: c.phone || "", link: `/customers?q=${encodeURIComponent(c.name)}` })),
      ...sales.map((o) => ({ id: o.id, kind: "Sales order", title: o.orderNumber, detail: o.customer.name, link: `/sales-orders/${o.id}` })),
      ...suppliers.map((s) => ({ id: s.id, kind: "Supplier", title: s.name, detail: "", link: `/suppliers?q=${encodeURIComponent(s.name)}` })),
      ...purchases.map((o) => ({ id: o.id, kind: "Purchase order", title: o.orderNumber, detail: o.supplier.name, link: `/purchase-orders/${o.id}` })),
    ]);
  } catch (err) {
    console.error("Search error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};