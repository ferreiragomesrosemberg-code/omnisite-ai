import { useState } from "react";
import { Layers } from "lucide-react";
import { API_BASE_URL } from "../../services/api";

export default function LoginForm({ onLoginSuccess }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const body = new URLSearchParams();
    body.append("username", email.trim());
    body.append("password", password);

    try {
      const res = await fetch(`${API_BASE_URL}/auth/login`, { method: "POST", body });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha no login.");

      localStorage.setItem("omnisite_token", data.access_token);
      localStorage.setItem("omnisite_role", data.role);
      localStorage.setItem("omnisite_email", data.email);
      localStorage.setItem("omnisite_company_slug", data.company_slug || "");

      onLoginSuccess({
        token: data.access_token,
        role: data.role,
        email: data.email,
        companySlug: data.company_slug || "",
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-xl border border-slate-200 p-8">
        <div className="flex items-center gap-3 mb-6 justify-center">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow">
            <Layers className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-extrabold text-2xl text-slate-900">CiberCosmos IA</h1>
            <p className="text-xs text-slate-500">Acesso ao Painel Administrativo</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">E-mail</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@omnisite.com"
              className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">Senha</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl shadow transition disabled:opacity-50"
          >
            {loading ? "Entrando..." : "Entrar no Painel"}
          </button>
        </form>
      </div>
    </div>
  );
}
