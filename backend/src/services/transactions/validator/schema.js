import Joi from "joi";

// Harga TIDAK dikirim klien: server memakai harga grosir bila quantity >= min_wholesale_qty
// produk, selain itu harga eceran.
export const createTransactionSchema = Joi.object({
  customerCode: Joi.string()
    .trim()
    .uppercase()
    .pattern(/^(UMUM|[A-Z]{2,4}-\d{2,3})$/)
    .default("UMUM")
    .messages({ "string.pattern.base": "Kode pelanggan harus UMUM atau berformat PG-01 / SEK-01" }),
  paymentMethod: Joi.string().valid("Tunai", "Transfer", "Debit", "QRIS").default("Tunai"),
  transactionDate: Joi.date().iso().optional(),
  notes: Joi.string().max(500).allow(null, "").optional(),
  items: Joi.array()
    .items(
      Joi.object({
        productId: Joi.string().required(),
        quantity: Joi.number().integer().min(1).required(),
      })
    )
    .min(1)
    .unique("productId")
    .required()
    .messages({ "array.unique": "Produk yang sama tidak boleh muncul dua kali; gabungkan jumlahnya" }),
});
