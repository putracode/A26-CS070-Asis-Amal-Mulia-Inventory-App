import ProductRepository from "../repositories/product-repository.js";
import response from "../../../utils/response.js";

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
