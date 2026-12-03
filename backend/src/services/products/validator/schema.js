import Joi from "joi";

export const createProductSchema = Joi.object({
  sku_code: Joi.string().min(2).max(50).required(),
  category: Joi.string().min(2).max(100).required(),
  variant_name: Joi.string().min(1).max(100).required(),
  full_name: Joi.string().min(2).max(255).optional(),
  school_level: Joi.string().min(2).max(80).required(),
  size: Joi.string().min(1).max(50).required(),
  unit: Joi.string().valid("pcs", "bks").default("pcs"),
  current_stock: Joi.number().integer().min(0).default(0),
  min_stock_threshold: Joi.number().integer().min(0).default(10),
  wholesale_price: Joi.number().integer().min(0).allow(null).optional(),
});

export const updateProductSchema = Joi.object({
  sku_code: Joi.string().min(2).max(50).optional(),
  category: Joi.string().min(2).max(100).optional(),
  variant_name: Joi.string().min(1).max(100).optional(),
  full_name: Joi.string().min(2).max(255).optional(),
  school_level: Joi.string().min(2).max(80).optional(),
  size: Joi.string().min(1).max(50).optional(),
  unit: Joi.string().valid("pcs", "bks").optional(),
  min_stock_threshold: Joi.number().integer().min(0).optional(),
  wholesale_price: Joi.number().integer().min(0).allow(null).optional(),
}).min(1);
