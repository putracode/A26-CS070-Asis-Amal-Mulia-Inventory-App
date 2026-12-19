import { Router } from "express";
import authenticationsRouter from "../services/authentications/routes/index.js";
import usersRouter from "../services/users/routes/index.js";
import productsRouter from "../services/products/routes/index.js";
import stockMovementsRouter from "../services/stock-movements/routes/index.js";
import transactionsRouter from "../services/transactions/routes/index.js";
import predictionsRouter from "../services/predictions/routes/index.js";
import publicChatbotRouter from "../services/public-chatbot/routes/index.js";
import notificationsRouter from "../services/notifications/routes/index.js";
import response from "../utils/response.js";

const router = Router();

router.get("/health", (req, res) => {
  return response(res, 200, "Asis Amal Mulia Inventory API is running", {
    timestamp: new Date().toISOString(),
  });
});

router.use("/authentications", authenticationsRouter);
router.use("/users", usersRouter);
router.use("/products", productsRouter);
router.use("/stock-movements", stockMovementsRouter);
router.use("/transactions", transactionsRouter);
router.use("/chatbot/public", publicChatbotRouter);
router.use("/notifications", notificationsRouter);
router.use("/", predictionsRouter);

export default router;
