import Joi from "joi";

export const generateForecastSchema = Joi.object({
  weeksAhead: Joi.number().integer().min(1).max(12).default(4),
  startDate: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .allow(null, "")
    .optional(),
  schoolLevel: Joi.string().max(80).allow(null, "").optional(),
  category: Joi.string().max(100).allow(null, "").optional(),
});

const chatHistoryMessageSchema = Joi.object({
  role: Joi.string().valid("user", "assistant").required(),
  content: Joi.string().trim().min(1).max(4000).required(),
});

export const chatbotSchema = Joi.object({
  question: Joi.string().trim().min(1).max(1000).required(),
  sessionId: Joi.string().trim().min(1).max(100).optional(),
  messages: Joi.array().items(chatHistoryMessageSchema).max(30).optional(),
});
