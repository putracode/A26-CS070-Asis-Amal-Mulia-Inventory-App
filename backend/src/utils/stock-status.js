// Status stok terhadap stok minimum hasil model forecasting (products.min_stock).
// Harus sama dengan ai-service/forecasting/pipeline.py: stock_status().
//   KRITIS  : stok <= setengah stok minimum (dibulatkan ke bawah)
//   MENIPIS : stok <= stok minimum
//   AMAN    : selain itu
// Saran pesan: bila stok <= stok minimum, pesan sampai order_up_to.

export const statusSql = (alias = "") => {
  const p = alias ? `${alias}.` : "";
  return `CASE
      WHEN ${p}current_stock <= (${p}min_stock / 2) THEN 'KRITIS'
      WHEN ${p}current_stock <= ${p}min_stock THEN 'MENIPIS'
      ELSE 'AMAN'
    END`;
};

export const restockQtySql = (alias = "") => {
  const p = alias ? `${alias}.` : "";
  return `CASE
      WHEN ${p}current_stock <= ${p}min_stock THEN GREATEST(${p}order_up_to - ${p}current_stock, 0)
      ELSE 0
    END`;
};

export const STOCK_STATUS_COLUMNS = `${statusSql()} AS alert_status, ${restockQtySql()} AS recommended_restock_qty`;

export const STATUS_FILTER_SQL = {
  KRITIS: "current_stock <= (min_stock / 2)",
  MENIPIS: "current_stock > (min_stock / 2) AND current_stock <= min_stock",
  AMAN: "current_stock > min_stock",
  LOW: "current_stock <= min_stock",
};

export const STATUS_SEVERITY = { AMAN: 0, MENIPIS: 1, KRITIS: 2 };

/** True only when stock moves to a more urgent status (e.g. AMAN -> MENIPIS -> KRITIS). */
export const isStatusWorse = (previousStatus, nextStatus) =>
  (STATUS_SEVERITY[nextStatus] ?? 0) > (STATUS_SEVERITY[previousStatus] ?? 0);

export const computeStatus = (currentStock, minStock) => {
  if (currentStock <= Math.floor(minStock / 2)) return "KRITIS";
  if (currentStock <= minStock) return "MENIPIS";
  return "AMAN";
};

export const computeRestockQty = (currentStock, minStock, orderUpTo) =>
  currentStock <= minStock ? Math.max(orderUpTo - currentStock, 0) : 0;
