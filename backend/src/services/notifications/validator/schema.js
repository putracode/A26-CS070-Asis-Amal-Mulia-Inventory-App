import Joi from "joi";

export const updateTelegramAlertsSchema = Joi.object({
  enabled: Joi.boolean().required().messages({
    "any.required": "Status peringatan otomatis wajib diisi.",
    "boolean.base": "Status peringatan otomatis harus berupa boolean.",
  }),
});
