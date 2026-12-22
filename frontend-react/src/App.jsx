import { BrowserRouter, Routes, Route } from "react-router-dom";
import Landing from "./pages/Landing";
import Storefront from "./pages/Storefront";
import TVDisplay from "./pages/TVDisplay";
import Admin from "./pages/Admin";
import Legal from "./pages/Legal";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/loja/:slug" element={<Storefront />} />
        <Route path="/tv/:slug" element={<TVDisplay />} />
        <Route path="/termos" element={<Legal />} />
        <Route path="/privacidade" element={<Legal />} />
      </Routes>
    </BrowserRouter>
  );
}
