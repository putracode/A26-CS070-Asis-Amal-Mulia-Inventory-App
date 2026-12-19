import Joi from "joi";

const loginSchema = Joi.object({
  email: Joi.string()
    .trim()
    .email({ tlds: { allow: false } })
    .max(254)
    .required()
    .messages({
      "string.empty": "Email wajib diisi.",
      "string.email": "Format email tidak valid.",
      "string.max": "Email terlalu panjang.",
      "any.required": "Email wajib diisi.",
    }),
  password: Joi.string().min(1).required().messages({
    "string.empty": "Kata sandi wajib diisi.",
    "any.required": "Kata sandi wajib diisi.",
  }),
});

const refreshSchema = Joi.object({
  refreshToken: Joi.string().required(),
});

const logoutSchema = Joi.object({
  refreshToken: Joi.string().required(),
});

export { loginSchema, refreshSchema, logoutSchema };
