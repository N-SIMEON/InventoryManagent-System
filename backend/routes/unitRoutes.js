const express = require("express");
const router = express.Router();
const { authenticate } = require("../middleware/auth");
const { authorize } = require("../middleware/rbac");
const uomController = require("../controllers/uomController");

router.use(authenticate);

router.post("/", authorize("uom:create"), uomController.createUnit);
router.get("/", authorize("uom:read"), uomController.getUnits);
router.get("/:id", authorize("uom:read"), uomController.getUnitById);
router.put("/:id", authorize("uom:update"), uomController.updateUnit);
router.delete("/:id", authorize("uom:delete"), uomController.deleteUnit);

module.exports = router;