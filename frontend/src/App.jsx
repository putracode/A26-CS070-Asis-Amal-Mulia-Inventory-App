import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import AppLayout from "./components/AppLayout";
import { RequireAuth, RequireRole } from "./components/RouteGuards";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Dashboard from "./pages/app/Dashboard";
import Products from "./pages/app/Products";
import StockIn from "./pages/app/StockIn";
import Sales from "./pages/app/Sales";
import Forecast from "./pages/app/Forecast";
import Users from "./pages/app/Users";
import TelegramSettings from "./pages/app/TelegramSettings";
import AiAssistant from "./components/AiAssistant";

export default function App() {
  return (
    <BrowserRouter>
      <Toaster
        position="top-center"
        toastOptions={{
          className: "!rounded-md !text-body !text-fg !shadow-panel",
          success: { iconTheme: { primary: "var(--brand)", secondary: "#fff" } },
        }}
      />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="/dasbor" element={<Dashboard />} />
          <Route path="/produk" element={<Products />} />
          <Route path="/stok-masuk" element={<StockIn />} />
          <Route path="/penjualan" element={<Sales />} />
          {/* Insight sudah digabung ke Dasbor (bagian Analisis). */}
          <Route path="/insight" element={<Navigate to="/dasbor#analisis" replace />} />
          <Route path="/prediksi" element={<Forecast />} />
          <Route path="/asisten" element={<AiAssistant />} />
          <Route element={<RequireRole role="owner" />}>
            <Route path="/pengguna" element={<Users />} />
            <Route path="/notifikasi-telegram" element={<TelegramSettings />} />
          </Route>
        </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
