import Joi from "joi";

const publicChatHistorySchema = Joi.object({
  role: Joi.string().valid("user", "assistant").required(),
  content: Joi.string().trim().min(1).max(500).required(),
});

export const publicChatbotSchema = Joi.object({
  question: Joi.string().trim().min(1).max(300).required(),
  history: Joi.array().items(publicChatHistorySchema).max(6).optional(),
});
