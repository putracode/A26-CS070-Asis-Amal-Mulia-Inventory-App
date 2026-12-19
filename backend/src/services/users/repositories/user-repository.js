import pool from "../../../config/database.js";
import bcrypt from "bcrypt";
import { nanoid } from "nanoid";
import AuthenticationError from "../../../exceptions/authentication-error.js";
import InvariantError from "../../../exceptions/invariant-error.js";
import NotFoundError from "../../../exceptions/not-found-error.js";

class UserRepository {
  constructor() {
    this._pool = pool;
  }

  async verifyCredentials(email, password) {
    const query = {
      text: "SELECT id, email, fullname, role, password FROM users WHERE email = $1",
      values: [email],
    };

    const result = await this._pool.query(query);

    if (!result.rows.length) {
      throw new AuthenticationError("Kredensial yang anda berikan salah");
    }

    const user = result.rows[0];
    const match = await bcrypt.compare(password, user.password);

    if (!match) {
      throw new AuthenticationError("Kredensial yang anda berikan salah");
    }

    return {
      id: user.id,
      email: user.email,
      fullname: user.fullname,
      role: user.role,
    };
  }

  async findById(id) {
    const query = {
      text: 'SELECT id, email, fullname, role, "createdAt", "updatedAt" FROM users WHERE id = $1',
      values: [id],
    };

    const result = await this._pool.query(query);
    return result.rows[0] || null;
  }

  async findAll() {
    const result = await this._pool.query(
      'SELECT id, email, fullname, role, "createdAt", "updatedAt" FROM users ORDER BY "createdAt" DESC'
    );
    return result.rows;
  }

  async createUser({ email, password, fullname, role = "staff" }) {
    const existing = await this._pool.query("SELECT id FROM users WHERE email = $1", [email]);
    if (existing.rows.length) {
      throw new InvariantError("Email sudah terdaftar");
    }

    const id = `user-${nanoid(16)}`;
    const hashedPassword = await bcrypt.hash(password, 10);

    const query = {
      text: `INSERT INTO users (id, email, password, fullname, role)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id, email, fullname, role, "createdAt"`,
      values: [id, email, hashedPassword, fullname, role],
    };

    const result = await this._pool.query(query);
    return result.rows[0];
  }

  async updateById(id, { email, password, fullname, role }) {
    const current = await this.findById(id);
    if (!current) {
      throw new NotFoundError("Pengguna tidak ditemukan");
    }

    if (email && email !== current.email) {
      const existing = await this._pool.query(
        "SELECT id FROM users WHERE email = $1 AND id <> $2",
        [email, id]
      );
      if (existing.rows.length) {
        throw new InvariantError("Email sudah terdaftar");
      }
    }

    const fields = [];
    const values = [];
    let idx = 1;

    if (fullname !== undefined) {
      fields.push(`fullname = $${idx++}`);
      values.push(fullname);
    }
    if (email !== undefined) {
      fields.push(`email = $${idx++}`);
      values.push(email);
    }
    if (role !== undefined) {
      fields.push(`role = $${idx++}`);
      values.push(role);
    }
    if (password !== undefined) {
      const hashedPassword = await bcrypt.hash(password, 10);
      fields.push(`password = $${idx++}`);
      values.push(hashedPassword);
    }

    fields.push('"updatedAt" = current_timestamp');
    values.push(id);

    const query = {
      text: `UPDATE users
             SET ${fields.join(", ")}
             WHERE id = $${idx}
             RETURNING id, email, fullname, role, "createdAt", "updatedAt"`,
      values,
    };

    const result = await this._pool.query(query);
    return result.rows[0];
  }

  async deleteById(id) {
    try {
      const result = await this._pool.query(
        "DELETE FROM users WHERE id = $1 RETURNING id",
        [id]
      );
      if (!result.rows.length) {
        throw new NotFoundError("Pengguna tidak ditemukan");
      }
      return result.rows[0];
    } catch (err) {
      if (err?.code === "23503") {
        throw new InvariantError(
          "Pengguna tidak dapat dihapus karena masih memiliki riwayat transaksi atau stok"
        );
      }
      throw err;
    }
  }
}

export default new UserRepository();
