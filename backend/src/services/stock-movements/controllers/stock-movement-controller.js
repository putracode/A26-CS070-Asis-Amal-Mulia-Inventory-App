import StockMovementRepository from "../repositories/stock-movement-repository.js";
import { queueStockAlert } from "../../notifications/notification-service.js";
import response from "../../../utils/response.js";

export const create = async (req, res) => {
  const result = await StockMovementRepository.create({
    ...req.validated,
    userId: req.user.id,
  });
  const { stockChange, ...data } = result;
  if (stockChange) {
    await queueStockAlert({
      eventKey: `movement:${data.movement.id}`,
      source: "STOCK_MOVEMENT",
      reference: data.movement.movement_type,
      items: [stockChange],
    });
  }
  return response(res, 201, "Pencatatan stok berhasil disimpan", data);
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
