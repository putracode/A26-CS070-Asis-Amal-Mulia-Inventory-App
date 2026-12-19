import { Router } from "express";
import authenticateToken, { authorizeRoles } from "../../../middlewares/auth.js";
import {
  telegramStatus,
  testTelegram,
  sendLowStockTelegram,
} from "../controllers/notification-controller.js";

const router = Router();

router.use(authenticateToken);
router.use(authorizeRoles("owner"));

router.get("/telegram/status", telegramStatus);
router.post("/telegram/test", testTelegram);
router.post("/telegram/low-stock", sendLowStockTelegram);

export default router;
