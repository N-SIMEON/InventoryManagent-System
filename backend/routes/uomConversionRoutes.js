const express = require("express");
const router = express.Router();
const { authenticate } = require("../middleware/auth");
const { authorize } = require("../middleware/rbac");
const uomController = require("../controllers/uomController");

router.use(authenticate);

router.post("/", authorize("uom:create"), uomController.createConversion);
router.get("/", authorize("uom:read"), uomController.getConversions);
router.put("/:id", authorize("uom:update"), uomController.updateConversion);
router.delete("/:id", authorize("uom:delete"), uomController.deleteConversion);

module.exports = router;  