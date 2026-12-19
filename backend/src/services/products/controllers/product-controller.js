import ProductRepository from "../repositories/product-repository.js";
import response from "../../../utils/response.js";
import InvariantError from "../../../exceptions/invariant-error.js";

export const create = async (req, res) => {
  const product = await ProductRepository.create(req.validated);
  return response(res, 201, "Produk berhasil ditambahkan", product);
};

export const findAll = async (req, res) => {
  const { search, category, school_level, size, alert_status, lowStockOnly, limit, offset } =
    req.query;
  const products = await ProductRepository.findAll({
    search,
    category,
    school_level,
    size,
    alert_status,
    lowStockOnly,
    limit,
    offset,
  });
  return response(res, 200, "Daftar produk berhasil diambil", products);
};

export const search = async (req, res) => {
  const q = String(req.query.q ?? req.query.search ?? "").trim();
  if (!q) throw new InvariantError("Kata kunci pencarian wajib diisi");
  const startedAt = performance.now();
  const { products, engine } = await ProductRepository.search(q, { limit: req.query.limit });
  const tookMs = Math.max(0, Math.round(performance.now() - startedAt));
  return response(res, 200, "Hasil pencarian produk berhasil diambil", products, {
    engine,
    count: products.length,
    query: q,
    tookMs,
  });
};

export const getLowStock = async (req, res) => {
  const products = await ProductRepository.findAll({ lowStockOnly: true, limit: 200 });
  return response(res, 200, "Daftar produk stok menipis & kritis berhasil diambil", products);
};

export const findById = async (req, res) => {
  const product = await ProductRepository.findById(req.params.id);
  return response(res, 200, "Detail produk berhasil diambil", product);
};

export const update = async (req, res) => {
  const product = await ProductRepository.update(req.params.id, req.validated);
  return response(res, 200, "Produk berhasil diperbarui", product);
};

export const destroy = async (req, res) => {
  await ProductRepository.deleteById(req.params.id);
  return response(res, 200, "Produk berhasil dihapus", null);
};
