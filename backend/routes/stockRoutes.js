const express = require("express");
const router = express.Router();
const { authenticate } = require("../middleware/auth");
const { authorize } = require("../middleware/rbac");
const stockController = require("../controllers/stockController");

router.use(authenticate);

router.get("/", authorize("stock:read"), stockController.getStock);
router.get("/movements", authorize("stock:read"), stockController.getMovements);
router.post("/adjust", authorize("stock:adjust"), stockController.adjustStock);
router.post("/transfer", authorize("stock:transfer"), stockController.transferStock);

module.exports = router;