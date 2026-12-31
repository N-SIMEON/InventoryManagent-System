const express = require("express");
const router = express.Router();
const { authenticate } = require("../middleware/auth");
const { authorize } = require("../middleware/rbac");
const stockController = require("../controllers/stockController");

router.use(authenticate);

router.get("/", authorize("location:read"), stockController.getLocations);
router.post("/", authorize("location:create"), stockController.createLocation);
router.put("/:id", authorize("location:update"), stockController.updateLocation);

module.exports = router;