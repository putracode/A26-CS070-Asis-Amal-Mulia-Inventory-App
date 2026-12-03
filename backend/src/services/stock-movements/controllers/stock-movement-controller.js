import StockMovementRepository from "../repositories/stock-movement-repository.js";
import response from "../../../utils/response.js";

export const create = async (req, res) => {
  const result = await StockMovementRepository.create({
    ...req.validated,
    userId: req.user.id,
  });
  return response(res, 201, "Pencatatan stok berhasil disimpan", result);
};

export const findAll = async (req, res) => {
  const { productId, movementType, type, startDate, endDate, limit } = req.query;
  const movements = await StockMovementRepository.findAll({
    productId,
    movementType: movementType || type,
    startDate,
    endDate,
    limit,
  });
  return response(res, 200, "Riwayat pergerakan stok berhasil diambil", movements);
};
