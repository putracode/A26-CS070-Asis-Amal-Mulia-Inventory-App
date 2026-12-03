import pool from "../config/database.js";
import TokenManager from "../security/token-manager.js";
import response from "../utils/response.js";

async function authenticateToken(req, res, next) {
  const token = req.headers.authorization;
  if (token && token.indexOf("Bearer ") !== -1) {
    try {
      const payload = await TokenManager.verify(
        token.split("Bearer ")[1],
        process.env.ACCESS_TOKEN_KEY
      );
      const userRes = await pool.query(
        "SELECT id, email, fullname, role FROM users WHERE id = $1",
        [payload.id]
      );
      if (!userRes.rows.length) {
        return response(res, 401, "Sesi sudah tidak berlaku. Silakan masuk ulang.", null);
      }
      req.user = userRes.rows[0];
      return next();
    } catch (error) {
      return response(res, 401, error.message, null);
    }
  }

  return response(res, 401, "Unauthorized", null);
}

export function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return response(res, 403, "Anda tidak memiliki akses untuk aksi ini", null);
    }
    return next();
  };
}

export default authenticateToken;
