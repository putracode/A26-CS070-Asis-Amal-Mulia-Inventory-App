import Joi from "joi";

export const createUserSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().min(6).required(),
  fullname: Joi.string().min(2).max(100).required(),
  role: Joi.string().valid("owner", "staff").default("staff"),
});

export const updateUserSchema = Joi.object({
  email: Joi.string().email(),
  password: Joi.string().min(6),
  fullname: Joi.string().min(2).max(100),
  role: Joi.string().valid("owner", "staff"),
}).min(1);
