import { Router } from "express";
import authenticateToken, { authorizeRoles } from "../../../middlewares/auth.js";
import validate from "../../../middlewares/validate.js";
import { createUserSchema } from "../validator/schema.js";
import { getProfile, findAll, create, destroy } from "../controllers/user-controller.js";

const router = Router();

router.use(authenticateToken);

router.get("/me", getProfile);
router.get("/", authorizeRoles("owner"), findAll);
router.post("/", authorizeRoles("owner"), validate(createUserSchema), create);
router.delete("/:id", authorizeRoles("owner"), destroy);

export default router;
