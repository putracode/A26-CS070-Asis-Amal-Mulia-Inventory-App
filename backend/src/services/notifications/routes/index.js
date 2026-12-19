import { Router } from "express";
import authenticateToken, { authorizeRoles } from "../../../middlewares/auth.js";
import validate from "../../../middlewares/validate.js";
import { updateTelegramAlertsSchema } from "../validator/schema.js";
import {
  telegramStatus,
  testTelegram,
  sendLowStockTelegram,
  updateTelegramAlerts,
} from "../controllers/notification-controller.js";

const router = Router();

router.use(authenticateToken);
router.use(authorizeRoles("owner"));

router.get("/telegram/status", telegramStatus);
router.put("/telegram/alerts", validate(updateTelegramAlertsSchema), updateTelegramAlerts);
router.post("/telegram/test", testTelegram);
router.post("/telegram/low-stock", sendLowStockTelegram);

export default router;
