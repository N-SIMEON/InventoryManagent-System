require("dotenv").config();
const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/authRoutes");
const supplierRoutes = require("./routes/supplierRoutes");
const purchaseOrderRoutes = require("./routes/purchaseOrderRoutes");
const categoryRoutes = require("./routes/categoryRoutes");  
const unitRoutes = require("./routes/unitRoutes");
const uomConversionRoutes = require("./routes/uomConversionRoutes");
const productRoutes = require("./routes/productRoutes");
const stockRoutes = require("./routes/stockRoutes");
const locationRoutes = require("./routes/locationRoutes");
const customerRoutes = require("./routes/customerRoutes");
const salesOrderRoutes = require("./routes/salesOrderRoutes");
const searchRoutes = require("./routes/searchRoutes");

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN || "http://localhost:3000" }));
app.use(express.json());
const PORT = process.env.PORT || 4000;

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/", authRoutes);
app.use("/suppliers", supplierRoutes);
app.use("/purchase-orders", purchaseOrderRoutes);
app.use("/categories", categoryRoutes);
app.use("/units", unitRoutes);
app.use("/uom-conversions", uomConversionRoutes);
app.use("/products", productRoutes);
app.use("/stock", stockRoutes);
app.use("/locations", locationRoutes);
app.use("/customers", customerRoutes);
app.use("/sales-orders", salesOrderRoutes);
app.use("/search", searchRoutes);
app.listen(PORT, (err) => {
    if (err) {
    console.error(`API could not start: ${err.message}`);
    process.exit(1);
  }
  console.log(`API running on port ${PORT}`);
});
