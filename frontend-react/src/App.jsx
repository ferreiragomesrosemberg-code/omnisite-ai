import { BrowserRouter, Routes, Route } from "react-router-dom";
import Storefront from "./pages/Storefront";
import Admin from "./pages/Admin";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Storefront />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/loja/:slug" element={<Storefront />} />
        <Route
          path="/admin"
          element={
            <div className="min-h-screen flex items-center justify-center bg-slate-100 text-slate-700 font-semibold">
              Painel Admin em construção — próximo passo!
            </div>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}