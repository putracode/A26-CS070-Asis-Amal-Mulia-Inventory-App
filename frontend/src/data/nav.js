import { ChartPie, House, Package, PackagePlus, ReceiptText, TrendingUp, Users } from "lucide-react";

/**
 * App navigation. `label` is the desktop tab, `drawerLabel` the mobile drawer
 * item (design "Mobile · Variasi Navigasi" E), `group` its drawer section.
 */
export const appNav = [
  { to: "/dasbor", label: "Dasbor", icon: House, title: "Dasbor Toko", group: "Utama" },
  {
    to: "/produk",
    label: "Produk & Stok",
    icon: Package,
    title: "Produk & Stok",
    group: "Utama",
    // badge: set at runtime from the low-stock count (AppLayout).
  },
  { to: "/stok-masuk", label: "Stok Masuk", icon: PackagePlus, title: "Stok Masuk", group: "Utama" },
  { to: "/penjualan", label: "Penjualan", icon: ReceiptText, title: "Penjualan", group: "Utama" },
  { to: "/insight", label: "Insight", drawerLabel: "Insight Bisnis", icon: ChartPie, title: "Insight Bisnis", group: "Analisis" },
  {
    to: "/prediksi",
    label: "Prediksi",
    drawerLabel: "Prediksi & Restock",
    icon: TrendingUp,
    title: "Prediksi & Restock",
    group: "Analisis",
    badge: { text: "Baru", tone: "brand", srText: "fitur baru" },
  },
  { to: "/pengguna", label: "Pengguna", icon: Users, title: "Kelola Pengguna", group: "Pengaturan", ownerOnly: true },
];

export const navGroups = ["Utama", "Analisis", "Pengaturan"];

export function navFor(role) {
  return appNav.filter((item) => !item.ownerOnly || role === "owner");
}
