import TransactionRepository from "../repositories/transaction-repository.js";
import { queueStockAlert } from "../../notifications/notification-service.js";
import response from "../../../utils/response.js";

export const create = async (req, res) => {
  const result = await TransactionRepository.create({
    ...req.validated,
    userId: req.user.id,
  });
  const { stockChanges = [], ...data } = result;
  if (stockChanges.length) {
    await queueStockAlert({
      eventKey: `sale:${data.transaction.id}`,
      source: "SALE",
      reference: data.transaction.transaction_code,
      items: stockChanges,
    });
  }
  return response(res, 201, "Transaksi penjualan berhasil dicatat", data);
};

export const findAll = async (req, res) => {
  const { customerType, customerCode, paymentMethod, startDate, endDate, limit, offset } = req.query;
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const safeOffset = Math.max(Number(offset) || 0, 0);
  const filters = {
    customerType: ["umum", "mitra"].includes(customerType) ? customerType : undefined,
    customerCode: customerCode ? String(customerCode).toUpperCase() : undefined,
    paymentMethod,
    startDate,
    endDate,
  };

  const [transactions, summary] = await Promise.all([
    TransactionRepository.findAll({ ...filters, limit: safeLimit, offset: safeOffset }),
    TransactionRepository.getSummary(filters),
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
