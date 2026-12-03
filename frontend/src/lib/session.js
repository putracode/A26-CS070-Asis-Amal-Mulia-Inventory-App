import api from "../services/api";

export const roleLabel = { owner: "Pemilik toko", staff: "Karyawan" };
export const roleShort = { owner: "Pemilik", staff: "Karyawan" };

/** Where each role lands after signing in. */
export const homeFor = (role) => (role === "owner" ? "/dasbor" : "/penjualan");

export function initials(name = "") {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase();
}

/** The signed-in user, or null when there is no session. */
export function getSessionUser() {
  if (!localStorage.getItem("accessToken")) return null;
  try {
    const user = JSON.parse(localStorage.getItem("user"));
    if (!user?.role) return null;
    const name = user.fullname || user.email || "Pengguna";
    return {
      id: user.id,
      email: user.email,
      name,
      role: user.role,
      roleLabel: roleLabel[user.role] ?? user.role,
      initials: initials(name),
      signedInAt: localStorage.getItem("signedInAt"),
    };
  } catch {
    // Corrupt value: treat as signed out.
    return null;
  }
}

export function saveSession({ accessToken, refreshToken, user }) {
  localStorage.setItem("accessToken", accessToken);
  localStorage.setItem("refreshToken", refreshToken);
  localStorage.setItem("user", JSON.stringify(user));
  localStorage.setItem("signedInAt", new Date().toISOString());
}

export function clearSession() {
  localStorage.removeItem("accessToken");
  localStorage.removeItem("refreshToken");
  localStorage.removeItem("user");
  localStorage.removeItem("signedInAt");
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const key = sessionStorage.key(i);
      if (key?.startsWith("amalmulia.assistant.")) {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    // Storage may be unavailable in restricted contexts.
  }
}

export async function signOut() {
  const refreshToken = localStorage.getItem("refreshToken");
  try {
    if (refreshToken) await api.delete("/authentications", { data: { refreshToken } });
  } catch {
    // The token may already be expired; the local sign-out below still applies.
  } finally {
    clearSession();
  }
}
