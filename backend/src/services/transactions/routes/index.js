import { Router } from "express";
import authenticateToken from "../../../middlewares/auth.js";
import validate from "../../../middlewares/validate.js";
import { createTransactionSchema } from "../validator/schema.js";
import { create, findAll, findById } from "../controllers/transaction-controller.js";

const router = Router();

router.use(authenticateToken);

router.get("/", findAll);
router.get("/:id", findById);
router.post("/", validate(createTransactionSchema), create);

export default router;
