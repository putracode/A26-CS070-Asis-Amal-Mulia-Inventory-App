import Joi from "joi";

export const createTransactionSchema = Joi.object({
  channel: Joi.string().valid("offline", "whatsapp", "shopee").default("offline"),
  paymentMethod: Joi.string().valid("Tunai", "Transfer", "Debit", "QRIS").default("Tunai"),
  transactionCategory: Joi.string().max(120).default("Penjualan Seragam Eceran / Paket"),
  transactionDate: Joi.date().iso().optional(),
  notes: Joi.string().max(500).allow(null, "").optional(),
  items: Joi.array()
    .items(
      Joi.object({
        productId: Joi.string().required(),
        quantity: Joi.number().integer().min(1).required(),
        unitPrice: Joi.number().integer().min(0).optional(),
      })
    )
    .min(1)
    .required(),
});
