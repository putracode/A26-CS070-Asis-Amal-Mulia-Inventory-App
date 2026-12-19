import { Router } from "express";
import authenticateToken, { authorizeRoles } from "../../../middlewares/auth.js";
import validate from "../../../middlewares/validate.js";
import { createProductSchema, updateProductSchema } from "../validator/schema.js";
import {
  create,
  findAll,
  search,
  getLowStock,
  findById,
  update,
  destroy,
} from "../controllers/product-controller.js";

const router = Router();

router.use(authenticateToken);

router.get("/", findAll);
router.get("/search", search);
router.get("/low-stock", getLowStock);
router.get("/:id", findById);
router.post("/", validate(createProductSchema), create);
router.put("/:id", validate(updateProductSchema), update);
router.delete("/:id", authorizeRoles("owner"), destroy);

export default router;
