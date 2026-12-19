import Joi from "joi";

export const createStockMovementSchema = Joi.object({
  productId: Joi.string().required(),
  movementType: Joi.string().uppercase().valid("IN", "OUT", "ADJUSTMENT").required(),
  quantity: Joi.number().integer().min(1).required(),
  notes: Joi.string().max(500).allow(null, "").optional(),
});
