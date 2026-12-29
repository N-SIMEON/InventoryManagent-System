const express = require("express");
const router = express.Router();
const { authenticate } = require("../middleware/auth");
const { authorize } = require("../middleware/rbac");
const productController = require("../controllers/productController");

router.use(authenticate);

router.post("/", authorize("product:create"), productController.createProduct);
router.get("/", authorize("product:read"), productController.getProducts);
router.get("/:id", authorize("product:read"), productController.getProductById);
router.put("/:id", authorize("product:update"), productController.updateProduct);
router.delete("/:id", authorize("product:delete"), productController.archiveProduct);

module.exports = router;