import response from "../utils/response.js";
import { ClientError } from "../exceptions/index.js";

const ErrorHandler = (err, req, res, next) => {
  if (err instanceof ClientError) {
    return response(res, err.statusCode, err.message, null);
  }

  if (err.isJoi) {
    return response(res, 400, err.details[0].message, null);
  }

  if (err.code === "23505") {
    return response(res, 400, "Data sudah terdaftar (duplikat)", null);
  }

  if (err.code === "23503") {
    return response(res, 400, "Data masih direferensikan oleh data lain", null);
  }

  const status = err.statusCode || err.status || 500;
  const message = err.message || "Internal Server Error";

  console.error("Unhandled error:", err);

  return response(res, status, message, null);
};

export default ErrorHandler;
