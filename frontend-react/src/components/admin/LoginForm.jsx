import { useState } from "react";
import { Link } from "react-router-dom";
import { Layers, Mail, Lock, Eye, EyeOff, ShieldCheck, ArrowLeft, Loader2, Sparkles } from "lucide-react";
import { API_BASE_URL } from "../../services/api";

export default function LoginForm({ onLoginSuccess }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
    <div className="relative min-h-screen bg-[#020617] text-white flex items-center justify-center p-4 sm:p-6 overflow-hidden">
      {/* Fundo Cósmico Futurista (Nebulosas + Grade sutil) */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(6,182,212,0.18),_transparent_52%),radial-gradient(ellipse_at_bottom_right,_rgba(16,185,129,0.16),_transparent_55%)]" />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(34,211,238,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(34,211,238,0.45) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      <div className="relative z-10 w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
        {/* Coluna Esquerda (Desktop): Ayla Holograma de Corpo Inteiro recepcionando no portal */}
        <div className="hidden lg:flex lg:col-span-5 flex-col items-center justify-center text-center">
          <div className="mb-2 inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-slate-900/85 border border-cyan-400/40 text-cyan-300 text-[11px] font-extrabold uppercase tracking-wider shadow-lg">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Central CiberCosmos IA
          </div>

          <div className="relative w-[225px] h-[470px] flex items-center justify-center">
            {/* Aura luminosa atrás da Ayla */}
            <div className="pointer-events-none absolute inset-x-4 inset-y-10 rounded-full bg-cyan-500/20 blur-3xl" />

            {/* Corpo inteiro transparente materializando no feixe laser */}
            <div className="absolute inset-0 ayla-beam-in">
              <video
                preload="auto"
                autoPlay
                loop
                muted
                playsInline
                className="w-full h-full object-contain drop-shadow-[0_16px_32px_rgba(6,182,212,0.34)]"
              >
                <source src="/media/ayla-fullbody-idle.webm?v=2" type="video/webm" />
                <source src="/media/ayla-fullbody-idle.mp4?v=2" type="video/mp4" />
              </video>
            </div>

            {/* Cone e Feixe laser ciano na entrada */}
            <div className="pointer-events-none absolute bottom-1 left-1/2 w-48 h-[95%] bg-gradient-to-t from-cyan-400/30 via-cyan-300/10 to-transparent blur-md ayla-cone-glow" />
            <div className="pointer-events-none absolute left-1/2 w-48 h-1.5 rounded-full bg-gradient-to-r from-transparent via-cyan-200 to-transparent shadow-[0_0_24px_rgba(34,211,238,1)] ayla-scanline" />

            {/* Partículas cósmicas subindo */}
            <div className="pointer-events-none absolute inset-x-4 bottom-2 h-48 overflow-hidden">
              {[
                { left: "20%", delay: "0.1s" },
                { left: "48%", delay: "1.1s" },
                { left: "76%", delay: "0.6s" },
              ].map((pt, i) => (
                <span
                  key={i}
                  style={{ left: pt.left, animationDelay: pt.delay }}
                  className="ayla-particle absolute bottom-0 w-1 h-1 rounded-full bg-cyan-300/85 shadow-[0_0_8px_rgba(34,211,238,0.95)]"
                />
              ))}
            </div>

            {/* Disco de projeção holográfica sob as botas */}
            <div className="pointer-events-none absolute bottom-0 left-1/2 w-40 h-3 rounded-full bg-cyan-400/45 blur-[3px] ayla-disc-ignite" />
            <div className="pointer-events-none absolute bottom-1 left-1/2 w-48 h-[2px] rounded-full bg-gradient-to-r from-transparent via-cyan-300/95 to-transparent ayla-disc-ignite" />
          </div>

          <p className="mt-2 text-xs text-slate-300 max-w-xs leading-relaxed">
            <strong className="text-cyan-300">Bem-vindo de volta!</strong> Sua gerente IA, pedidos ao vivo, WhatsApp 24h e CRM privado te aguardam lá dentro.
          </p>
        </div>

        {/* Coluna Direita: Console de Acesso Vidro Escuro */}
        <div className="lg:col-span-7 w-full max-w-md mx-auto">
          <div className="rounded-3xl bg-slate-900/80 backdrop-blur-xl border border-cyan-500/30 shadow-2xl shadow-cyan-950/50 p-7 sm:p-9 space-y-6 ayla-panel-in">
            {/* Cabeçalho + Mini Avatar da Ayla no Mobile */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-500 text-slate-950 flex items-center justify-center shadow-lg shadow-cyan-500/25 shrink-0">
                  <Layers className="w-6 h-6" />
                </div>
                <div>
                  <h1 className="font-black text-2xl tracking-tight bg-gradient-to-r from-white via-cyan-100 to-emerald-300 bg-clip-text text-transparent">
                    CiberCosmos IA
                  </h1>
                  <p className="text-xs font-semibold text-slate-400 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-cyan-400" /> Acesso ao Painel Administrativo
                  </p>
                </div>
              </div>
              <img
                src="/media/ayla-avatar.jpg"
                alt="Ayla"
                className="lg:hidden w-12 h-12 rounded-full object-cover border-2 border-cyan-400/70 shadow-lg shadow-cyan-500/25 shrink-0"
              />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-cyan-300/90 mb-1.5">
                  E-mail de Acesso
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seuemail@empresa.com"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-950/85 border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-500/25 outline-none transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-cyan-300/90 mb-1.5">
                  Senha
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-11 py-3 rounded-xl bg-slate-950/85 border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-500/25 outline-none transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-cyan-300 transition cursor-pointer p-1"
                    title={showPassword ? "Ocultar senha" : "Ver senha"}
                    aria-label={showPassword ? "Ocultar senha" : "Ver senha"}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs font-bold text-rose-200">
                  ⚠️ {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 hover:from-emerald-400 hover:to-cyan-300 text-slate-950 font-black py-3.5 rounded-xl shadow-xl shadow-cyan-500/25 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Autenticando...
                  </>
                ) : (
                  "Entrar no Painel"
                )}
              </button>
            </form>

            <div className="pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5 text-emerald-300/90 font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" /> Conexão segura • Dados isolados
              </span>
              <Link
                to="/"
                className="inline-flex items-center gap-1 text-slate-400 hover:text-cyan-300 font-semibold transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Voltar ao site
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
