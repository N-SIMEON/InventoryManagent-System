const express = require("express");
const router = express.Router();
const { authenticate } = require("../middleware/auth");
const { authorize } = require("../middleware/rbac");
const categoryController = require("../controllers/categoryController");

router.use(authenticate);

router.post("/", authorize("category:create"), categoryController.createCategory);
router.get("/", authorize("category:read"), categoryController.getCategories);
router.get("/:id", authorize("category:read"), categoryController.getCategoryById);
router.put("/:id", authorize("category:update"), categoryController.updateCategory);
router.delete("/:id", authorize("category:delete"), categoryController.deleteCategory);

module.exports = router;