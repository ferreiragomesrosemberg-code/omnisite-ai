import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Clock,
  Heart,
  MapPin,
  Scissors,
  Search,
  ShoppingBag,
  Sparkles,
  Stethoscope,
  Store,
  UtensilsCrossed,
  Wrench,
  X,
} from "lucide-react";
import { fetchCompanies } from "../services/api";
import InstallAppButton from "../components/InstallAppButton";
import { getFavoriteSlugs, toggleFavoriteSlug } from "../utils/favoriteStores";

const CATEGORY_META = {
  delivery: {
    label: "Delivery & Comida",
    icon: UtensilsCrossed,
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    gradient: "from-amber-600/80 via-orange-600/70 to-slate-900",
  },
  salon: {
    label: "Barbearias & Salões",
    icon: Scissors,
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    gradient: "from-rose-600/80 via-pink-600/70 to-slate-900",
  },
  clinic: {
    label: "Clínicas & Saúde",
    icon: Stethoscope,
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    gradient: "from-sky-600/80 via-cyan-600/70 to-slate-900",
  },
  workshop: {
    label: "Oficinas & Auto",
    icon: Wrench,
    badgeClass: "bg-orange-500/15 text-orange-300 border-orange-500/30",
    gradient: "from-orange-600/80 via-amber-700/70 to-slate-900",
  },
  retail: {
    label: "Comércio & Lojas",
    icon: ShoppingBag,
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    gradient: "from-emerald-600/80 via-teal-600/70 to-slate-900",
  },
};

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function isStoreOpen(company) {
  if (!company) return false;
  if (company.effective_is_open !== undefined) return Boolean(company.effective_is_open);
  return company.is_open !== false;
}

export default function Marketplace() {
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [favoriteSlugs, setFavoriteSlugs] = useState(() => getFavoriteSlugs());

  useEffect(() => {
    document.title = "Lojas Cadastradas — CiberCosmos IA";
    fetchCompanies()
      .then((list) => {
        const active = (Array.isArray(list) ? list : []).filter(
          (c) =>
            !c.is_subscription_blocked &&
            c.subscription_status !== "suspended" &&
            c.business_type !== "platform" &&
            c.slug !== "cibercosmos-ia"
        );
        setCompanies(active);
      })
      .catch(() => setError("Não foi possível carregar as lojas agora. Tente atualizar a página."))
      .finally(() => setLoading(false));
  }, []);

  function handleToggleFavorite(e, slug) {
    e.preventDefault();
    e.stopPropagation();
    setFavoriteSlugs(toggleFavoriteSlug(slug));
  }

  const favoriteCompanies = useMemo(
    () => companies.filter((c) => favoriteSlugs.includes(c.slug)),
    [companies, favoriteSlugs]
  );

  const categoryCounts = useMemo(() => {
    const counts = { all: companies.length, favorites: favoriteCompanies.length };
    for (const c of companies) {
      const bt = CATEGORY_META[c.business_type] ? c.business_type : "retail";
      counts[bt] = (counts[bt] || 0) + 1;
    }
    return counts;
  }, [companies, favoriteCompanies]);

  const filteredCompanies = useMemo(() => {
    const q = normalizeText(query);
    return companies
      .filter((c) => {
        const bt = CATEGORY_META[c.business_type] ? c.business_type : "retail";
        if (category === "favorites" && !favoriteSlugs.includes(c.slug)) return false;
        if (category !== "all" && category !== "favorites" && bt !== category) return false;
        if (onlyOpen && !isStoreOpen(c)) return false;
        if (!q) return true;

        const metaLabel = CATEGORY_META[bt]?.label || "";
        const servicesText = (c.services || [])
          .filter((s) => s && s.is_available !== false)
          .map((s) => `${s.title || ""} ${s.category || ""} ${s.description || ""}`)
          .join(" ");
        const haystack = normalizeText(
          `${c.name || ""} ${c.tagline || ""} ${c.address || ""} ${metaLabel} ${servicesText}`
        );
        return haystack.includes(q);
      })
      .sort((a, b) => {
        const aFav = favoriteSlugs.includes(a.slug) ? 1 : 0;
        const bFav = favoriteSlugs.includes(b.slug) ? 1 : 0;
        if (aFav !== bFav) return bFav - aFav;
        const aOpen = isStoreOpen(a) ? 1 : 0;
        const bOpen = isStoreOpen(b) ? 1 : 0;
        if (aOpen !== bOpen) return bOpen - aOpen;
        return String(a.name || "").localeCompare(String(b.name || ""), "pt-BR");
      });
  }, [companies, query, category, onlyOpen, favoriteSlugs]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col selection:bg-emerald-500/30">
      {/* Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <Link to="/" className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-600 flex items-center justify-center shadow-lg shadow-emerald-500/25 shrink-0">
              <svg
                viewBox="0 0 24 24"
                className="w-5 h-5 text-slate-950"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
                <ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(-24 12 12)" />
                <circle cx="19.2" cy="8.8" r="1.4" fill="currentColor" stroke="none" />
              </svg>
            </div>
            <div className="min-w-0">
              <span className="font-black text-sm sm:text-base tracking-tight text-white block leading-none truncate">
                CiberCosmos IA
              </span>
              <span className="hidden sm:block text-[10px] font-semibold uppercase tracking-widest text-emerald-400">
                Marketplace • Lojas & Serviços
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <InstallAppButton
              appName="CiberCosmos IA"
              className="border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300"
            />
            <Link
              to="/admin"
              className="px-2.5 sm:px-3.5 py-2 rounded-xl border border-slate-700 hover:border-slate-500 text-xs sm:text-sm font-semibold text-slate-200 hover:text-white transition whitespace-nowrap"
            >
              <span className="sm:hidden">Entrar</span>
              <span className="hidden sm:inline">Área do Cliente</span>
            </Link>
            <Link
              to="/#teste-gratis"
              className="px-3 sm:px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-extrabold shadow-lg shadow-emerald-500/20 transition whitespace-nowrap"
            >
              Cadastrar Loja
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero + Busca */}
        <section className="relative overflow-hidden border-b border-slate-800/70">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.16),_transparent_65%)] pointer-events-none" />
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 relative space-y-6">
            <div className="max-w-2xl space-y-2.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5" /> Um único App • Todas as lojas parceiras com IA 24h
              </div>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
                Encontre lojas, deliveries e serviços perto de você
              </h1>
              <p className="text-sm sm:text-base text-slate-300">
                Peça comida, agende corte, consulta ou revisão direto no app — favorite suas lojas preferidas com{" "}
                <strong className="text-rose-300">❤️</strong> pra abrir em 1 toque!
              </p>
            </div>

            {/* Barra de Busca */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar loja, prato, serviço ou cidade (ex: espeto, barbearia, clínica, oficina)..."
                  className="w-full pl-12 pr-10 py-3.5 rounded-2xl bg-slate-900 border border-slate-700 focus:border-emerald-400 text-white placeholder-slate-400 text-sm sm:text-base outline-none shadow-lg transition"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                    aria-label="Limpar busca"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setOnlyOpen((prev) => !prev)}
                className={`px-4 py-3.5 rounded-2xl border text-xs sm:text-sm font-bold transition cursor-pointer whitespace-nowrap flex items-center justify-center gap-2 ${
                  onlyOpen
                    ? "bg-emerald-500/20 border-emerald-400 text-emerald-200 shadow-lg shadow-emerald-500/10"
                    : "bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500"
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${onlyOpen ? "bg-emerald-400 animate-pulse" : "bg-slate-500"}`} />
                Apenas abertos agora
              </button>
            </div>

            {/* Filtros de Categoria */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCategory("all")}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  category === "all"
                    ? "bg-emerald-500 text-slate-950 border-emerald-400"
                    : "bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600"
                }`}
              >
                Todas ({categoryCounts.all || 0})
              </button>

              <button
                type="button"
                onClick={() => setCategory("favorites")}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                  category === "favorites"
                    ? "bg-rose-500 text-white border-rose-400"
                    : "bg-slate-900 text-rose-300 border-slate-800 hover:border-rose-500/50"
                }`}
              >
                <Heart className="w-3.5 h-3.5 fill-current" /> Favoritas ({categoryCounts.favorites || 0})
              </button>

              {Object.entries(CATEGORY_META).map(([key, meta]) => {
                const Icon = meta.icon;
                const count = categoryCounts[key] || 0;
                const active = category === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCategory(key)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                      active
                        ? "bg-white text-slate-950 border-white"
                        : "bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" /> {meta.label} ({count})
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Faixa de Acesso Rápido: Minhas Lojas Favoritas */}
        {favoriteCompanies.length > 0 && category !== "favorites" && !query && (
          <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-7">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-black uppercase tracking-wider text-rose-300 flex items-center gap-2">
                <Heart className="w-4 h-4 fill-rose-400 text-rose-400" /> Suas Lojas Preferidas (Acesso Rápido)
              </h2>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-2">
              {favoriteCompanies.map((c) => {
                const open = isStoreOpen(c);
                return (
                  <Link
                    key={c.slug}
                    to={`/loja/${encodeURIComponent(c.slug)}`}
                    className="shrink-0 flex items-center gap-3 px-4 py-3 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-rose-500/30 transition min-w-[220px]"
                  >
                    <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 overflow-hidden flex items-center justify-center shrink-0">
                      {c.logo_url ? (
                        <img src={c.logo_url} alt={c.name} className="w-full h-full object-cover" />
                      ) : (
                        <Store className="w-5 h-5 text-emerald-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-white truncate">{c.name}</p>
                      <p className={`text-[11px] font-semibold ${open ? "text-emerald-400" : "text-rose-400"}`}>
                        {open ? "🟢 Aberto agora" : "🔴 Fechado"}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Grade de Lojas */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-72 rounded-3xl bg-slate-900/70 border border-slate-800 animate-pulse" />
              ))}
            </div>
          ) : error ? (
            <div className="p-6 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-center text-sm font-semibold">
              {error}
            </div>
          ) : filteredCompanies.length === 0 ? (
            <div className="p-10 rounded-3xl bg-slate-900/60 border border-slate-800 text-center space-y-3">
              <Store className="w-10 h-10 text-slate-500 mx-auto" />
              <h3 className="text-lg font-extrabold text-white">
                {category === "favorites"
                  ? "Você ainda não favoritou nenhuma loja"
                  : "Nenhuma loja encontrada com esse filtro"}
              </h3>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                {category === "favorites"
                  ? "Toque no coração ❤️ em qualquer loja da lista para fixar ela no topo do seu App CiberCosmos!"
                  : "Tente buscar por outro termo ou limpar os filtros pra ver todas as lojas cadastradas."}
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setCategory("all");
                  setOnlyOpen(false);
                }}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm transition cursor-pointer"
              >
                Ver todas as lojas
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredCompanies.map((c) => {
                const bt = CATEGORY_META[c.business_type] ? c.business_type : "retail";
                const meta = CATEGORY_META[bt];
                const Icon = meta.icon;
                const open = isStoreOpen(c);
                const isFav = favoriteSlugs.includes(c.slug);
                const topServices = (c.services || []).filter((s) => s && s.is_available !== false).slice(0, 3);

                return (
                  <Link
                    key={c.slug}
                    to={`/loja/${encodeURIComponent(c.slug)}`}
                    className="group rounded-3xl bg-slate-900/85 hover:bg-slate-900 border border-slate-800 hover:border-emerald-500/50 overflow-hidden flex flex-col shadow-xl transition"
                  >
                    {/* Banner / Capa */}
                    <div className={`relative h-32 bg-gradient-to-br ${meta.gradient} overflow-hidden`}>
                      {c.banner_url && (
                        <img
                          src={c.banner_url}
                          alt={c.name}
                          className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition duration-500"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent" />

                      {/* Status Aberto / Fechado */}
                      <div className="absolute top-3 left-3">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold backdrop-blur-md border ${
                            open
                              ? "bg-emerald-950/80 text-emerald-300 border-emerald-500/40"
                              : "bg-rose-950/80 text-rose-300 border-rose-500/40"
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full ${open ? "bg-emerald-400" : "bg-rose-400"}`} />
                          {open ? "Aberto agora" : "Fechado"}
                        </span>
                      </div>

                      {/* Botão Favoritar */}
                      <button
                        type="button"
                        onClick={(e) => handleToggleFavorite(e, c.slug)}
                        className={`absolute top-3 right-3 p-2 rounded-full backdrop-blur-md border transition cursor-pointer ${
                          isFav
                            ? "bg-rose-500 text-white border-rose-400 shadow-lg shadow-rose-500/30"
                            : "bg-slate-950/70 text-slate-200 border-slate-700 hover:border-rose-400 hover:text-rose-300"
                        }`}
                        title={isFav ? "Remover dos favoritos" : "Favoritar esta loja"}
                        aria-label={isFav ? "Remover dos favoritos" : "Favoritar esta loja"}
                      >
                        <Heart className={`w-4 h-4 ${isFav ? "fill-current" : ""}`} />
                      </button>

                      {/* Logo */}
                      <div className="absolute -bottom-5 left-4 w-14 h-14 rounded-2xl bg-slate-900 border-2 border-slate-800 shadow-lg overflow-hidden flex items-center justify-center">
                        {c.logo_url ? (
                          <img src={c.logo_url} alt={c.name} className="w-full h-full object-cover" />
                        ) : (
                          <Icon className="w-6 h-6 text-emerald-400" />
                        )}
                      </div>
                    </div>

                    {/* Corpo do Card */}
                    <div className="pt-7 px-5 pb-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                          >
                            <Icon className="w-3 h-3" /> {meta.label}
                          </span>
                          {c.effective_delivery_time && bt === "delivery" && (
                            <span className="text-[11px] font-semibold text-slate-400 inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 text-emerald-400" /> {c.effective_delivery_time}
                            </span>
                          )}
                        </div>

                        <h3 className="text-lg font-black text-white group-hover:text-emerald-300 transition leading-snug">
                          {c.name}
                        </h3>

                        {c.tagline && (
                          <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">{c.tagline}</p>
                        )}

                        {c.address && (
                          <p className="text-[11px] text-slate-400 flex items-center gap-1.5 truncate">
                            <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" /> {c.address}
                          </p>
                        )}

                        {topServices.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {topServices.map((s) => (
                              <span
                                key={s.id || s.title}
                                className="px-2 py-0.5 rounded-lg bg-slate-800/90 text-slate-300 text-[11px] font-medium truncate max-w-[160px]"
                              >
                                {s.title}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="pt-3 border-t border-slate-800/90 flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-400">
                          {bt === "delivery"
                            ? "Cardápio & Pedido IA"
                            : bt === "retail"
                            ? "Catálogo & IA 24h"
                            : "Agenda & IA 24h"}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-400 group-hover:translate-x-0.5 transition">
                          Abrir Loja <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Banner para Comerciantes */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-14">
          <div className="rounded-3xl bg-gradient-to-r from-emerald-950/80 via-slate-900 to-cyan-950/70 border border-emerald-500/30 p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-lg sm:text-xl font-black text-white">
                Tem uma loja, delivery, barbearia, clínica ou oficina?
              </h2>
              <p className="text-xs sm:text-sm text-slate-300">
                Coloque sua empresa no App CiberCosmos com site próprio + atendente IA 24h no WhatsApp e{" "}
                <strong className="text-emerald-300">0% de comissão por pedido</strong>.
              </p>
            </div>
            <Link
              to="/#teste-gratis"
              className="shrink-0 px-5 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm shadow-lg shadow-emerald-500/20 transition inline-flex items-center gap-2"
            >
              Testar 15 Dias Grátis <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
