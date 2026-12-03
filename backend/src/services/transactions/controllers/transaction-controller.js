import TransactionRepository from "../repositories/transaction-repository.js";
import response from "../../../utils/response.js";

export const create = async (req, res) => {
  const result = await TransactionRepository.create({
    ...req.validated,
    userId: req.user.id,
  });
  return response(res, 201, "Transaksi penjualan berhasil dicatat", result);
};

export const findAll = async (req, res) => {
  const { channel, paymentMethod, startDate, endDate, limit, offset } = req.query;
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const safeOffset = Math.max(Number(offset) || 0, 0);

  const [transactions, summary] = await Promise.all([
    TransactionRepository.findAll({
      channel,
      paymentMethod,
      startDate,
      endDate,
      limit: safeLimit,
      offset: safeOffset,
    }),
    TransactionRepository.getSummary({
      channel,
      paymentMethod,
      startDate,
      endDate,
    }),
  ]);

  return response(res, 200, "Daftar transaksi berhasil diambil", transactions, {
    ...summary,
    limit: safeLimit,
    offset: safeOffset,
  });
};

export const findById = async (req, res) => {
  const transaction = await TransactionRepository.findById(req.params.id);
  return response(res, 200, "Detail transaksi berhasil diambil", transaction);
};
