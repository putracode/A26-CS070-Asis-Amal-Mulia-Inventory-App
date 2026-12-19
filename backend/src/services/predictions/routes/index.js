import { Router } from "express";
import authenticateToken from "../../../middlewares/auth.js";
import validate from "../../../middlewares/validate.js";
import { generateForecastSchema, chatbotSchema } from "../validator/schema.js";
import {
  findAll,
  findLatest,
  generate,
  getInsights,
  getDsPredictions,
  askChatbot,
  checkChatbotHealth,
} from "../controllers/prediction-controller.js";

const router = Router();

router.use(authenticateToken);

router.get("/forecasts", findAll);
router.get("/forecasts/latest", findLatest);
router.post("/forecasts/generate", validate(generateForecastSchema), generate);
router.get("/predictions", findAll);
router.get("/predictions/latest", findLatest);
router.post("/predictions/generate", validate(generateForecastSchema), generate);
router.get("/insights", getInsights);
router.get("/ds-predictions", getDsPredictions);
router.get("/chatbot/health", checkChatbotHealth);
router.post("/chatbot", validate(chatbotSchema), askChatbot);

export default router;
