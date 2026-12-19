import { BellRing, House, Package, PackagePlus, ReceiptText, Sparkles, TrendingUp, Users } from "lucide-react";

/**
 * App navigation. `label` is the desktop tab, `drawerLabel` the mobile drawer
 * item, `hint` explains what each menu is for (drawer subtitle + desktop title),
 * and `group` the drawer section.
 */
export const appNav = [
  {
    to: "/dasbor",
    label: "Dasbor",
    drawerLabel: "Dasbor & Insight",
    hint: "Ringkasan penjualan, stok, dan restock.",
    icon: House,
    title: "Dasbor Toko",
    group: "Utama",
  },
  {
    to: "/produk",
    label: "Produk & Stok",
    hint: "Cari produk, cek stok, atur harga.",
    icon: Package,
    title: "Produk & Stok",
    group: "Utama",
    // badge: set at runtime from the low-stock count (AppLayout).
  },
  {
    to: "/stok-masuk",
    label: "Stok Masuk",
    hint: "Catat barang masuk.",
    icon: PackagePlus,
    title: "Stok Masuk",
    group: "Utama",
  },
  {
    to: "/penjualan",
    label: "Penjualan",
    hint: "Catat nota dan lihat riwayat.",
    icon: ReceiptText,
    title: "Penjualan",
    group: "Utama",
  },
  {
    to: "/prediksi",
    label: "Prediksi & Restock",
    drawerLabel: "Prediksi & Restock",
    hint: "Hitung prediksi dan daftar restock.",
    icon: TrendingUp,
    title: "Prediksi & Restock",
    group: "Analisis",
  },
  {
    to: "/asisten",
    label: "Asisten AI",
    hint: "Tanya stok, penjualan, dan restock lewat chat.",
    icon: Sparkles,
    title: "Asisten AI",
    group: "Analisis",
  },
  {
    to: "/pengguna",
    label: "Pengguna",
    drawerLabel: "Kelola Pengguna",
    hint: "Tambah, ubah, hapus akun.",
    icon: Users,
    title: "Kelola Pengguna",
    group: "Pengaturan",
    ownerOnly: true,
  },
  {
    to: "/notifikasi-telegram",
    label: "Notifikasi Telegram",
    drawerLabel: "Notifikasi Telegram",
    hint: "Atur peringatan stok ke bot Telegram.",
    icon: BellRing,
    title: "Notifikasi Telegram",
    group: "Pengaturan",
    ownerOnly: true,
  },
];

export const navGroups = ["Utama", "Analisis", "Pengaturan"];

export function navFor(role) {
  return appNav.filter((item) => !item.ownerOnly || role === "owner");
}
