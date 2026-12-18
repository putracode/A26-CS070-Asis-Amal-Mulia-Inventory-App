import UserRepository from "../repositories/user-repository.js";
import NotFoundError from "../../../exceptions/not-found-error.js";
import InvariantError from "../../../exceptions/invariant-error.js";
import response from "../../../utils/response.js";

export const getProfile = async (req, res, next) => {
  const user = await UserRepository.findById(req.user.id);
  if (!user) {
    return next(new NotFoundError("Pengguna tidak ditemukan"));
  }
  return response(res, 200, "Profil pengguna berhasil diambil", user);
};

export const findAll = async (req, res) => {
  const users = await UserRepository.findAll();
  return response(res, 200, "Daftar pengguna berhasil diambil", users);
};

export const create = async (req, res) => {
  const user = await UserRepository.createUser(req.validated);
  return response(res, 201, "Akun pengguna berhasil dibuat", user);
};

export const update = async (req, res, next) => {
  if (req.params.id === req.user.id && req.validated.role && req.validated.role !== "owner") {
    return next(new InvariantError("Tidak dapat menurunkan peran akun yang sedang login"));
  }
  const user = await UserRepository.updateById(req.params.id, req.validated);
  return response(res, 200, "Akun pengguna berhasil diperbarui", user);
};

export const destroy = async (req, res, next) => {
  if (req.params.id === req.user.id) {
    return next(new InvariantError("Tidak dapat menghapus akun yang sedang login"));
  }
  await UserRepository.deleteById(req.params.id);
  return response(res, 200, "Akun pengguna berhasil dihapus", null);
};
