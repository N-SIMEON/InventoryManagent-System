const express = require("express");
const router = express.Router();
const { authenticate } = require("../middleware/auth");
const { authorize } = require("../middleware/rbac");
const salesOrderController = require("../controllers/salesOrderController");

router.use(authenticate);

router.post("/", authorize("so:create"), salesOrderController.createSalesOrder);
router.get("/", authorize("so:read"), salesOrderController.getSalesOrders);
router.get("/:id", authorize("so:read"), salesOrderController.getSalesOrderById);
router.post("/:id/confirm", authorize("so:confirm"), salesOrderController.confirmSalesOrder);
router.post("/:id/ship", authorize("so:ship"), salesOrderController.shipSalesOrder);
router.post("/:id/cancel", authorize("so:cancel"), salesOrderController.cancelSalesOrder);

module.exports = router;