const express = require("express");
const router = express.Router();
const { authenticate } = require("../middleware/auth");
const { authorize } = require("../middleware/rbac");
const customerController = require("../controllers/customerController");

router.use(authenticate);

router.post("/", authorize("customer:create"), customerController.createCustomer);
router.get("/", authorize("customer:read"), customerController.getCustomers);
router.put("/:id", authorize("customer:update"), customerController.updateCustomer);

module.exports = router;