import Joi from "joi";

const email = Joi.string()
  .trim()
  .email({ tlds: { allow: false } })
  .max(254)
  .messages({
    "string.empty": "Email wajib diisi.",
    "string.email": "Format email tidak valid.",
    "string.max": "Email terlalu panjang.",
    "any.required": "Email wajib diisi.",
  });

const password = Joi.string().min(6).messages({
  "string.empty": "Kata sandi wajib diisi.",
  "string.min": "Kata sandi minimal 6 karakter.",
  "any.required": "Kata sandi wajib diisi.",
});

const fullname = Joi.string().trim().min(2).max(100).messages({
  "string.empty": "Nama lengkap wajib diisi.",
  "string.min": "Nama lengkap minimal 2 huruf.",
  "string.max": "Nama lengkap paling banyak 100 huruf.",
  "any.required": "Nama lengkap wajib diisi.",
});

const role = Joi.string().valid("owner", "staff").messages({
  "any.only": "Peran harus owner (super admin) atau staff (karyawan).",
});

export const createUserSchema = Joi.object({
  email: email.required(),
  password: password.required(),
  fullname: fullname.required(),
  role: role.default("staff"),
});

export const updateUserSchema = Joi.object({
  email,
  password,
  fullname,
  role,
}).min(1);
