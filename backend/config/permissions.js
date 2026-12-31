const permissions = {
  // Suppliers
  "supplier:create": ["owner", "manager"],
  "supplier:read":   ["owner", "manager", "staff", "viewer"],
  "supplier:update": ["owner", "manager"],
  "supplier:delete": ["owner", "manager"],

  // Purchase orders
  "po:create": ["owner", "manager"],
  "po:read":   ["owner", "manager", "staff", "viewer"],
  "po:update": ["owner", "manager"],
  "po:submit": ["owner", "manager"],
  "po:cancel": ["owner", "manager"],

  // Receiving and quality checks
  "po:receive": ["owner", "manager", "staff"],
  "qc:pass":    ["owner", "manager", "staff"],
  "qc:fail":    ["owner", "manager", "staff"],

  // Categories (task 1.1)
  "category:create": ["owner", "manager"],
  "category:read":   ["owner", "manager", "staff", "viewer"],
  "category:update": ["owner", "manager"],
  "category:delete": ["owner", "manager"],

  // Units of measure + conversions (task 1.1)
  "uom:create": ["owner", "manager"],
  "uom:read":   ["owner", "manager", "staff", "viewer"],
  "uom:update": ["owner", "manager"],
  "uom:delete": ["owner", "manager"],

  
  // Products (task 1.2)
  "product:create": ["owner", "manager"],
  "product:read":   ["owner", "manager", "staff", "viewer"],
  "product:update": ["owner", "manager"],
  "product:delete": ["owner", "manager"],

  
  // Locations and stock (tasks 1.4 to 1.7)
  "location:read":   ["owner", "manager", "staff", "viewer"],
  "location:create": ["owner", "manager"],
  "location:update": ["owner", "manager"],
  "stock:read":      ["owner", "manager", "staff", "viewer"],
  "stock:adjust":    ["owner", "manager"],
  "stock:transfer":  ["owner", "manager", "staff"],


  
  // Customers and sales orders (phase 3)
  "customer:read":   ["owner", "manager", "staff", "viewer"],
  "customer:create": ["owner", "manager", "staff"],
  "customer:update": ["owner", "manager"],
  "so:read":    ["owner", "manager", "staff", "viewer"],
  "so:create":  ["owner", "manager", "staff"],
  "so:confirm": ["owner", "manager"],
  "so:ship":    ["owner", "manager", "staff"],
  "so:cancel":  ["owner", "manager"],
};

module.exports = { permissions };