import Joi from "joi";

const price = Joi.number().integer().min(1);

export const createProductSchema = Joi.object({
  sku_code: Joi.string().min(2).max(50).required(),
  category: Joi.string().min(2).max(100).required(),
  variant_name: Joi.string().min(1).max(100).required(),
  full_name: Joi.string().min(2).max(255).optional(),
  school_level: Joi.string().min(2).max(80).required(),
  size: Joi.string().min(1).max(50).required(),
  unit: Joi.string().valid("pcs", "bks").default("pcs"),
  current_stock: Joi.number().integer().min(0).default(0),
  retail_price: price.required(),
  wholesale_price: price.max(Joi.ref("retail_price")).required().messages({
    "number.max": "Harga grosir tidak boleh lebih tinggi dari harga eceran",
  }),
  min_wholesale_qty: Joi.number().integer().min(1).default(11),
});

// Stok minimum (min_stock) tidak bisa diubah manual: dihitung model forecasting.
export const updateProductSchema = Joi.object({
  sku_code: Joi.string().min(2).max(50).optional(),
  category: Joi.string().min(2).max(100).optional(),
  variant_name: Joi.string().min(1).max(100).optional(),
  full_name: Joi.string().min(2).max(255).optional(),
  school_level: Joi.string().min(2).max(80).optional(),
  size: Joi.string().min(1).max(50).optional(),
  unit: Joi.string().valid("pcs", "bks").optional(),
  retail_price: price.optional(),
  wholesale_price: price.optional(),
  min_wholesale_qty: Joi.number().integer().min(1).optional(),
}).min(1);
