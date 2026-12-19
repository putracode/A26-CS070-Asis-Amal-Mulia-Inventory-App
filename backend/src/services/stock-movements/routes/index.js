import { Router } from "express";
import authenticateToken from "../../../middlewares/auth.js";
import validate from "../../../middlewares/validate.js";
import { createStockMovementSchema } from "../validator/schema.js";
import { create, findAll } from "../controllers/stock-movement-controller.js";

const router = Router();

router.use(authenticateToken);

router.get("/", findAll);
router.post("/", validate(createStockMovementSchema), create);

export default router;
