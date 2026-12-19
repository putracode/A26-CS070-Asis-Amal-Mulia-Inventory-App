import { Router } from "express";
import validate from "../../../middlewares/validate.js";
import { publicChatbotSchema } from "../validator/schema.js";
import { askPublicChatbot } from "../controllers/public-chatbot-controller.js";

const router = Router();

router.post("/", validate(publicChatbotSchema), askPublicChatbot);

export default router;
