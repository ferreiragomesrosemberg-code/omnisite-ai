import { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { Clock, Phone, MapPin, Store, Settings, Navigation, Info, Flame, Plus, Minus, ShoppingCart, Moon, Sun, CalendarDays, Users, ShieldCheck, Search, X, Heart } from "lucide-react";
import { API_BASE_URL, fetchCompanies, fetchCompanyBySlug } from "../services/api";
import ServiceCard from "../components/ServiceCard";
import ChatWidget from "../components/ChatWidget";
import BookingDrawer from "../components/BookingDrawer";
import InstallAppButton from "../components/InstallAppButton";
import CartDrawer, { parsePrice, formatBRL, formatDisplayPrice } from "../components/CartDrawer";
import { getFavoriteSlugs, toggleFavoriteSlug } from "../utils/favoriteStores";

const COLOR_MAP = {
  blue:    { bg: "bg-blue-600",    badge: "bg-blue-50 text-blue-700" },
  emerald: { bg: "bg-emerald-600", badge: "bg-emerald-50 text-emerald-700" },
  amber:   { bg: "bg-amber-600",   badge: "bg-amber-50 text-amber-800" },
  rose:    { bg: "bg-rose-600",    badge: "bg-rose-50 text-rose-700" },
  purple:  { bg: "bg-purple-600",  badge: "bg-purple-50 text-purple-700" },
  slate:   { bg: "bg-slate-900",   badge: "bg-slate-100 text-slate-800" },
};

const FONT_MAP = {
  sans: "font-sans",
  serif: "font-serif",
  mono: "font-mono",
};

function getThemeStyles(primaryColor) {
  if (primaryColor && primaryColor.startsWith("#")) {
    return {
      bg: "",
      badge: "",
      bgStyle: { backgroundColor: primaryColor },
      badgeStyle: { backgroundColor: `${primaryColor}1a`, color: primaryColor },
    };
  }
  const preset = COLOR_MAP[primaryColor] || COLOR_MAP.blue;
  return { ...preset, bgStyle: {}, badgeStyle: {} };
}

function getYoutubeEmbedUrl(url) {
  if (!url) return null;
  if (url.includes("youtube.com/watch?v=")) {
    const id = url.split("v=")[1].split("&")[0];
    return `https://www.youtube.com/embed/${id}`;
  }
  if (url.includes("youtu.be/")) {
    const id = url.split("youtu.be/")[1].split("?")[0];
    return `https://www.youtube.com/embed/${id}`;
  }
  return null;
}

function getInstagramHref(val) {
  if (!val) return "";
  if (val.startsWith("http")) return val;
  return `https://instagram.com/${val.replace(/^@/, "")}`;
}

function getMapsHref(mapsUrl, address) {
  if (mapsUrl) return mapsUrl;
  if (address) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  return "";
}

export default function Storefront() {
  const { slug: routeSlug } = useParams();
  const [companies, setCompanies] = useState([]);
  const [activeSlug, setActiveSlug] = useState(routeSlug || "");
  const [company, setCompany] = useState(null);
  const [cart, setCart] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState("Todos");
  const [searchQuery, setSearchQuery] = useState("");
  const [darkOverride, setDarkOverride] = useState(null);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingService, setBookingService] = useState("");
  const [bookingProfessional, setBookingProfessional] = useState("");
  const [isFavorite, setIsFavorite] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (routeSlug) {
      setActiveSlug(routeSlug);
      return;
    }

    fetchCompanies()
      .then((list) => {
        setCompanies(list);
        if (list.length > 0) setActiveSlug(list[0].slug);
      })
      .catch(() => setError("Não foi possível conectar ao backend FastAPI."));
  }, [routeSlug]);

  useEffect(() => {
    if (!activeSlug) return;
    setError("");
    fetchCompanyBySlug(activeSlug)
      .then((data) => {
        setCompany(data);
        setCart([]);
        setSelectedCategory("Todos");
        setSearchQuery("");
        setDarkOverride(null);
        document.title = `${data.name} - Site Oficial`;
        setIsFavorite(getFavoriteSlugs().includes(data.slug));
      })
      .catch((err) => setError(err.message));
  }, [activeSlug]);

  function handleUpdateQty(service, newQty) {
    setCart((prev) => {
      if (newQty <= 0) return prev.filter((item) => item.id !== service.id);
      const exists = prev.find((item) => item.id === service.id);
      if (exists) {
        return prev.map((item) => (item.id === service.id ? { ...item, qty: newQty } : item));
      }
      return [...prev, { ...service, qty: newQty, note: service.note || "" }];
    });
  }

  function handleUpdateNote(itemId, noteText) {
    setCart((prev) => prev.map((item) => (item.id === itemId ? { ...item, note: noteText } : item)));
  }

  const cartSummary = cart.length
    ? cart
        .map(
          (i) =>
            `- ${i.qty}x ${i.title}${i.price ? ` (${i.price})` : ""}${
              i.note && i.note.trim() ? ` [Obs: ${i.note.trim()}]` : ""
            }`
        )
        .join("\n") +
      `\nTotal estimado: ${formatBRL(cart.reduce((acc, i) => acc + parsePrice(i.price) * i.qty, 0))}`
    : "";

  const isStoreEffectivelyOpen = company
    ? company.effective_is_open !== undefined
      ? Boolean(company.effective_is_open)
      : company.is_open !== false
    : true;
  const isWorkshop = company?.business_type === "workshop";
  const isSalon = company?.business_type === "salon";
  const isClinic = company?.business_type === "clinic" || isWorkshop || isSalon;
  const activeTeamMembers = (company?.team_members || []).filter((m) => m && m.name && m.is_active !== false);

  function openBookingModal(serviceTitle = "", profName = "") {
    setBookingService(serviceTitle || "");
    setBookingProfessional(profName || "");
    setBookingOpen(true);
  }

  const theme = getThemeStyles(company?.primary_color);
  const fontClass = FONT_MAP[company?.font_family] || "font-sans";
  const layoutStyle = company?.layout_style || "classic";
  const sectionTitle = company?.section_title || "Nossos Produtos & Serviços";
  const youtubeUrl = getYoutubeEmbedUrl(company?.video_url);
  const instagramHref = getInstagramHref(company?.instagram_url);
  const mapsHref = getMapsHref(company?.maps_url, company?.address);

  const rawCategories = company?.services
    ? [...new Set(company.services.map((s) => (s.category || "").trim()).filter(Boolean))]
    : [];
  const activePromotions = (company?.promotions || []).filter(
    (p) => p && p.title && p.is_active !== false
  );
  const categories = rawCategories.length > 0 ? ["Todos", ...rawCategories] : [];
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const matchesSearch = (s) => {
    if (!normalizedSearch) return true;
    const optText = (s.options || []).map((o) => `${o?.name || ""} ${o?.description || ""}`).join(" ");
    const haystack = `${s.title || ""} ${s.description || ""} ${s.category || ""} ${optText}`.toLowerCase();
    return haystack.includes(normalizedSearch);
  };
  const visibleServices = company?.services
    ? (selectedCategory === "Todos"
        ? company.services
        : company.services.filter((s) => (s.category || "").trim() === selectedCategory)
      ).filter(matchesSearch)
    : [];

  const groupedSections = (() => {
    if (!company?.services?.length) return [];
    if (selectedCategory !== "Todos" || rawCategories.length === 0) {
      return visibleServices.length > 0 ? [{ title: null, items: visibleServices }] : [];
    }
    const sections = rawCategories
      .map((cat) => ({
        title: cat,
        items: company.services.filter((s) => (s.category || "").trim() === cat && matchesSearch(s)),
      }))
      .filter((sec) => sec.items.length > 0);
    const uncategorized = company.services.filter((s) => !(s.category || "").trim() && matchesSearch(s));
    if (uncategorized.length > 0) {
      sections.push({ title: "Outros", items: uncategorized });
    }
    return sections;
  })();

  const cardLayoutMode =
    layoutStyle === "hero_cover"
      ? "horizontal"
      : layoutStyle === "compact_menu"
      ? "compact"
      : layoutStyle === "editorial"
      ? "editorial"
      : "classic";
  const servicesGridClass =
    layoutStyle === "classic"
      ? "grid md:grid-cols-3 gap-6"
      : layoutStyle === "compact_menu"
      ? "grid md:grid-cols-2 gap-3.5"
      : layoutStyle === "hero_cover"
      ? "grid md:grid-cols-2 gap-4"
      : "grid md:grid-cols-2 gap-6";

  const isDarkMode = darkOverride !== null ? darkOverride : company?.theme_mode === "dark";

  return (
    <div
      className={`bg-slate-50 text-slate-800 ${fontClass} ${
        isDarkMode ? "theme-dark" : ""
      } antialiased min-h-screen overflow-x-hidden flex flex-col justify-between transition-colors`}
    >
      {!routeSlug && (
        <div className="bg-slate-900 text-white px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4 sticky top-0 z-50 shadow-md">
          <div className="flex items-center gap-2 text-sm">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-400" />
            <span className="font-bold text-slate-200">OmniSite AI</span>
            <span className="text-xs text-slate-400 hidden sm:inline">| Vitrine React Multi-tenant</span>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-xs text-slate-300 font-medium">Acessando como:</label>
            <select
              value={activeSlug}
              onChange={(e) => setActiveSlug(e.target.value)}
              className="bg-slate-800 text-white text-sm font-semibold px-3 py-1.5 rounded-lg border border-slate-700 outline-none cursor-pointer"
            >
              {companies.map((c) => (
                <option key={c.slug} value={c.slug}>
                  🏢 {c.name}
                </option>
              ))}
            </select>
            <Link
              to="/admin"
              className="text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 shadow transition"
            >
              <Settings className="w-3.5 h-3.5" /> Painel Admin
            </Link>
          </div>
        </div>
      )}

      <header className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-sm">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 py-3 sm:py-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div
              style={theme.bgStyle}
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl ${theme.bg} text-white flex items-center justify-center shadow overflow-hidden shrink-0`}
            >
              {company?.logo_url ? (
                <img src={company.logo_url} alt="Logo" className="w-full h-full object-cover" />
              ) : (
                <Store className="w-5 h-5" />
              )}
            </div>
            <span className="font-extrabold text-lg sm:text-xl text-slate-900 tracking-tight truncate">
              {company?.name || "Carregando..."}
            </span>
          </div>
          <nav className="flex items-center gap-2 sm:gap-4 text-sm font-medium text-slate-600 shrink-0">
            <a href="#services" className="hidden sm:inline hover:text-slate-900 transition font-semibold">
              {sectionTitle}
            </a>
            {instagramHref && (
              <a
                href={instagramHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pink-50 text-pink-600 hover:bg-pink-100 text-xs font-bold transition"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2Zm0 1.5A4.25 4.25 0 0 0 3.5 7.75v8.5A4.25 4.25 0 0 0 7.75 20.5h8.5a4.25 4.25 0 0 0 4.25-4.25v-8.5A4.25 4.25 0 0 0 16.25 3.5h-8.5ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 1.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm5.25-2.1a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2Z" />
                </svg>
                <span className="hidden sm:inline">Instagram</span>
              </a>
            )}
            <Link
              to="/lojas"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition whitespace-nowrap"
              title="Ver todas as lojas no App CiberCosmos"
            >
              <Store className="w-3.5 h-3.5 text-emerald-600" />
              <span className="hidden sm:inline">Lojas</span>
            </Link>
            {company?.slug && (
              <button
                type="button"
                onClick={() => {
                  const next = toggleFavoriteSlug(company.slug);
                  setIsFavorite(next.includes(company.slug));
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                  isFavorite
                    ? "bg-rose-50 text-rose-600 border-rose-200"
                    : "bg-slate-100 text-slate-600 border-slate-200 hover:text-rose-500"
                }`}
                title={isFavorite ? "Loja salva nos seus favoritos do CiberCosmos" : "Favoritar esta loja no App CiberCosmos"}
              >
                <Heart className={`w-3.5 h-3.5 ${isFavorite ? "fill-current" : ""}`} />
                <span className="hidden md:inline">{isFavorite ? "Favorita" : "Favoritar"}</span>
              </button>
            )}
            <InstallAppButton
              appName="CiberCosmos IA"
              className="bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200"
            />
            <button
              type="button"
              onClick={() => setDarkOverride(!isDarkMode)}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
              title={isDarkMode ? "Mudar para modo claro" : "Mudar para modo escuro"}
              aria-label="Alternar tema claro ou escuro"
            >
              {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {error && (
          <div className="max-w-xl mx-auto mt-10 p-4 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-center text-sm font-semibold">
            {error}
          </div>
        )}

        {company && (
          <>
            {company.is_subscription_blocked ? (
              <div className="bg-slate-900 text-amber-300 px-4 py-3 text-center text-xs sm:text-sm font-bold shadow-xs">
                ⏸️ Esta loja está temporariamente pausada para pedidos online. Entre em contato diretamente pelo telefone da loja.
              </div>
            ) : (
              !isStoreEffectivelyOpen && (
                <div className="bg-rose-600 text-white px-4 py-3 text-center text-xs sm:text-sm font-bold shadow-xs">
                  🔴 Fechado no momento —{" "}
                  {(company.closed_message || "").trim() ||
                    ((company.auto_hours_status_note || "").includes("automático")
                      ? company.auto_hours_status_note
                      : company.hours
                      ? `Nosso horário: ${company.hours}`
                      : "Voltamos em breve para receber novos pedidos!")}
                </div>
              )
            )}

            {/* LAYOUT 2: CAPA IMPACTO (APP) */}
            {layoutStyle === "hero_cover" ? (
              <>
                <section className="max-w-6xl mx-auto px-3 sm:px-4 pt-4 sm:pt-6">
                  <div className="relative rounded-3xl overflow-hidden shadow-xl border border-slate-200/30 bg-slate-950 min-h-[320px] sm:min-h-[400px] flex items-end">
                    {company.banner_url ? (
                      <img
                        src={company.banner_url}
                        alt={company.name}
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    ) : (
                      <div
                        style={theme.bgStyle}
                        className={`absolute inset-0 ${theme.bg} opacity-85`}
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/65 to-slate-950/25" />

                    <div className="relative z-10 w-full p-6 sm:p-10 text-left text-white space-y-4">
                      <div className="flex flex-wrap items-center gap-2.5">
                        {company.logo_url && (
                          <img
                            src={company.logo_url}
                            alt="Logo"
                            className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-cover border-2 border-white/30 shadow-lg"
                          />
                        )}
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold backdrop-blur-md ${
                            !isStoreEffectivelyOpen
                              ? "bg-rose-600/90 text-white"
                              : "bg-emerald-500/90 text-white"
                          }`}
                        >
                          <span className="w-2 h-2 rounded-full bg-white" />
                          {!isStoreEffectivelyOpen ? "Fechado agora" : "Aberto agora"}
                        </span>
                        {isStoreEffectivelyOpen && company.effective_delivery_time && (
                          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-black/50 backdrop-blur-md text-amber-300 text-xs font-bold border border-white/15">
                            ⏱️ Entrega: {company.effective_delivery_time}
                          </span>
                        )}
                      </div>

                      <div>
                        <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white drop-shadow-sm">
                          {company.name}
                        </h1>
                        <p className="text-sm sm:text-lg text-slate-200 max-w-2xl mt-2 leading-relaxed">
                          {company.tagline || "Soluções completas com atendimento inteligente."}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        {isClinic && !company.is_subscription_blocked && (
                          <button
                            type="button"
                            onClick={() => openBookingModal("", "")}
                            style={theme.bgStyle}
                            className={`inline-flex items-center gap-2 ${theme.bg} hover:opacity-95 text-white px-6 py-3 rounded-xl font-bold shadow-lg transition cursor-pointer`}
                          >
                            <CalendarDays className="w-5 h-5" /> Agendar Horário Online
                          </button>
                        )}
                        <a
                          href="#services"
                          style={!isClinic ? theme.bgStyle : undefined}
                          className={
                            isClinic
                              ? "inline-block bg-white/15 hover:bg-white/25 backdrop-blur-md text-white border border-white/30 px-6 py-3 rounded-xl font-semibold transition"
                              : `inline-block ${theme.bg} hover:opacity-95 text-white px-6 py-3 rounded-xl font-bold shadow-lg transition`
                          }
                        >
                          Ver {sectionTitle}
                        </a>
                      </div>

                      {isClinic && company.insurance_plans && company.insurance_plans.trim() && (
                        <div className="inline-flex flex-wrap items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-xs text-slate-100">
                          <ShieldCheck className="w-4 h-4 text-emerald-400" />
                          <span>Atendemos:</span>
                          <strong className="text-white">{company.insurance_plans}</strong>
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                <section className="max-w-6xl mx-auto px-3 sm:px-4 mt-4 mb-8">
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-4 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs sm:text-sm">
                    <div className="flex items-center gap-2 text-slate-700">
                      <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="font-semibold">{company.hours || "Consulte horário"}</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-700">
                      <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="font-semibold">{company.phone || "Não informado"}</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-700">
                      <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="font-semibold">{company.address || "Atendimento online"}</span>
                      {mapsHref && (
                        <a
                          href={mapsHref}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-blue-600 hover:underline ml-1"
                        >
                          <Navigation className="w-3.5 h-3.5" /> Mapa
                        </a>
                      )}
                    </div>
                  </div>
                </section>
              </>
            ) : layoutStyle === "editorial" ? (
              /* LAYOUT 3: EDITORIAL / VITRINE (2 COLUNAS) */
              <>
                <section className="max-w-6xl mx-auto px-4 py-8 sm:py-12">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
                    <div className="md:col-span-6 space-y-5 text-left">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                            !isStoreEffectivelyOpen
                              ? "bg-rose-50 text-rose-700"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${
                              !isStoreEffectivelyOpen ? "bg-rose-500" : "bg-emerald-500"
                            }`}
                          />
                          {!isStoreEffectivelyOpen ? "Fechado agora" : "Aberto agora"}
                        </span>
                        {isStoreEffectivelyOpen && company.effective_delivery_time && (
                          <span className="px-3 py-1 rounded-full bg-amber-50 text-amber-800 text-xs font-bold">
                            ⏱️ Entrega: {company.effective_delivery_time}
                          </span>
                        )}
                      </div>

                      <h1 className="text-3xl sm:text-5xl font-black text-slate-900 tracking-tight leading-[1.08]">
                        {company.name}
                      </h1>
                      <p className="text-base sm:text-lg text-slate-600 leading-relaxed">
                        {company.tagline || "Soluções completas com atendimento inteligente."}
                      </p>

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        {isClinic && !company.is_subscription_blocked && (
                          <button
                            type="button"
                            onClick={() => openBookingModal("", "")}
                            style={theme.bgStyle}
                            className={`inline-flex items-center gap-2 ${theme.bg} hover:opacity-90 text-white px-6 py-3 rounded-xl font-bold shadow transition cursor-pointer`}
                          >
                            <CalendarDays className="w-5 h-5" /> Agendar Horário Online
                          </button>
                        )}
                        <a
                          href="#services"
                          style={!isClinic ? theme.bgStyle : undefined}
                          className={
                            isClinic
                              ? "inline-block bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 px-6 py-3 rounded-xl font-semibold shadow-xs transition"
                              : `inline-block ${theme.bg} hover:opacity-90 text-white px-6 py-3 rounded-xl font-bold shadow transition`
                          }
                        >
                          Ver {sectionTitle}
                        </a>
                      </div>

                      {isClinic && company.insurance_plans && company.insurance_plans.trim() && (
                        <div className="inline-flex flex-wrap items-center gap-2 px-4 py-2 rounded-2xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 shadow-2xs">
                          <ShieldCheck className="w-4 h-4 text-emerald-600" />
                          <span>Atendemos:</span>
                          <strong className="text-slate-900">{company.insurance_plans}</strong>
                        </div>
                      )}
                    </div>

                    <div className="md:col-span-6">
                      {company.banner_url ? (
                        <img
                          src={company.banner_url}
                          alt={company.name}
                          className="w-full h-64 sm:h-80 md:h-[360px] object-cover rounded-3xl shadow-xl border border-slate-200"
                        />
                      ) : (
                        <div
                          style={theme.bgStyle}
                          className={`w-full h-64 sm:h-80 rounded-3xl ${theme.bg} text-white p-8 flex flex-col items-center justify-center text-center shadow-xl gap-3`}
                        >
                          {company.logo_url ? (
                            <img
                              src={company.logo_url}
                              alt="Logo"
                              className="w-24 h-24 rounded-3xl object-cover border-4 border-white/25 shadow-lg"
                            />
                          ) : (
                            <Store className="w-16 h-16 opacity-90" />
                          )}
                          <p className="text-2xl font-black tracking-tight">{company.name}</p>
                          <p className="text-sm text-white/85 max-w-xs">{company.hours || "Atendimento digital"}</p>
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                <section className="max-w-6xl mx-auto px-4 mb-10">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-start gap-3">
                      <Clock className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-[11px] uppercase font-bold text-slate-400">Horário</h4>
                        <p className="text-sm font-semibold text-slate-800 mt-0.5">{company.hours || "Consulte"}</p>
                      </div>
                    </div>
                    <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-start gap-3">
                      <Phone className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-[11px] uppercase font-bold text-slate-400">WhatsApp / Telefone</h4>
                        <p className="text-sm font-semibold text-slate-800 mt-0.5">{company.phone || "Não informado"}</p>
                      </div>
                    </div>
                    <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-start gap-3">
                      <MapPin className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <h4 className="text-[11px] uppercase font-bold text-slate-400">Endereço</h4>
                        <p className="text-sm font-semibold text-slate-800 mt-0.5">{company.address || "Atendimento online"}</p>
                        {mapsHref && (
                          <a
                            href={mapsHref}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:underline"
                          >
                            <Navigation className="w-3.5 h-3.5" /> Como Chegar
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              </>
            ) : layoutStyle === "compact_menu" ? (
              /* LAYOUT 4: CARDÁPIO RÁPIDO (ENXUTO + BUSCA INSTANTÂNEA) */
              <section className="max-w-5xl mx-auto px-4 pt-5 pb-2">
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  {company.banner_url && (
                    <img
                      src={company.banner_url}
                      alt={company.name}
                      className="w-full h-32 sm:h-40 object-cover border-b border-slate-200"
                    />
                  )}
                  <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                      <div
                        style={theme.bgStyle}
                        className={`w-14 h-14 rounded-2xl ${theme.bg} text-white flex items-center justify-center shadow overflow-hidden shrink-0`}
                      >
                        {company.logo_url ? (
                          <img src={company.logo_url} alt="Logo" className="w-full h-full object-cover" />
                        ) : (
                          <Store className="w-6 h-6" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight truncate">
                            {company.name}
                          </h1>
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              !isStoreEffectivelyOpen
                                ? "bg-rose-50 text-rose-700"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                !isStoreEffectivelyOpen ? "bg-rose-500" : "bg-emerald-500"
                              }`}
                            />
                            {!isStoreEffectivelyOpen ? "Fechado" : "Aberto"}
                          </span>
                        </div>
                        {company.tagline && (
                          <p className="text-xs sm:text-sm text-slate-600 mt-0.5 line-clamp-2">{company.tagline}</p>
                        )}
                      </div>
                    </div>

                    {isClinic && !company.is_subscription_blocked && (
                      <button
                        type="button"
                        onClick={() => openBookingModal("", "")}
                        style={theme.bgStyle}
                        className={`inline-flex items-center justify-center gap-2 ${theme.bg} hover:opacity-90 text-white px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow shrink-0 transition cursor-pointer`}
                      >
                        <CalendarDays className="w-4 h-4" /> Agendar Horário
                      </button>
                    )}
                  </div>

                  <div className="px-4 sm:px-5 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Clock className="w-3.5 h-3.5 text-slate-400" /> {company.hours || "Consulte"}
                    </span>
                    {isStoreEffectivelyOpen && company.effective_delivery_time && (
                      <span className="font-bold text-amber-700">⏱️ {company.effective_delivery_time}</span>
                    )}
                    {company.phone && (
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Phone className="w-3.5 h-3.5 text-slate-400" /> {company.phone}
                      </span>
                    )}
                    {company.address && (
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" /> {company.address}
                        {mapsHref && (
                          <a
                            href={mapsHref}
                            target="_blank"
                            rel="noreferrer"
                            className="text-blue-600 font-bold hover:underline ml-1"
                          >
                            Mapa
                          </a>
                        )}
                      </span>
                    )}
                    {isClinic && company.insurance_plans && company.insurance_plans.trim() && (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                        <ShieldCheck className="w-3.5 h-3.5" /> {company.insurance_plans}
                      </span>
                    )}
                  </div>
                </div>
              </section>
            ) : (
              /* LAYOUT 1: CLÁSSICO CENTRAL (PADRÃO) */
              <>
                {company.banner_url && (
                  <div className="max-w-6xl mx-auto px-4 pt-6">
                    <img
                      src={company.banner_url}
                      alt={company.name}
                      className="w-full h-56 md:h-80 object-cover rounded-2xl shadow-md border border-slate-200"
                    />
                  </div>
                )}

                <section className="max-w-6xl mx-auto px-4 py-8 sm:py-12 text-center">
                  <h1 className="text-3xl sm:text-5xl md:text-6xl font-extrabold text-slate-900 mb-3 sm:mb-4 tracking-tight">
                    {company.name}
                  </h1>
                  <p className="text-base sm:text-lg md:text-xl text-slate-600 max-w-2xl mx-auto mb-6 sm:mb-8">
                    {company.tagline || "Soluções completas com atendimento inteligente."}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    {isClinic && !company.is_subscription_blocked && (
                      <button
                        type="button"
                        onClick={() => openBookingModal("", "")}
                        style={theme.bgStyle}
                        className={`inline-flex items-center gap-2 ${theme.bg} hover:opacity-90 text-white px-6 py-3 rounded-xl font-bold shadow transition cursor-pointer`}
                      >
                        <CalendarDays className="w-5 h-5" /> Agendar Horário Online
                      </button>
                    )}
                    <a
                      href="#services"
                      style={!isClinic ? theme.bgStyle : undefined}
                      className={
                        isClinic
                          ? "inline-block bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 px-6 py-3 rounded-xl font-semibold shadow-xs transition"
                          : `inline-block ${theme.bg} hover:opacity-90 text-white px-6 py-3 rounded-xl font-medium shadow transition`
                      }
                    >
                      Ver {sectionTitle}
                    </a>
                  </div>
                  {isClinic && company.insurance_plans && company.insurance_plans.trim() && (
                    <div className="mt-5 inline-flex flex-wrap items-center justify-center gap-2 px-4 py-2 rounded-full bg-white border border-slate-200 text-xs font-semibold text-slate-700 shadow-2xs">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      <span>Atendemos:</span>
                      <strong className="text-slate-900">{company.insurance_plans}</strong>
                    </div>
                  )}
                </section>

                <section className="max-w-5xl mx-auto px-4 mb-12">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
                    <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-sm">
                      <Clock className="w-5 h-5 text-slate-400 mx-auto mb-2" />
                      <h4 className="text-xs uppercase font-bold text-slate-400">Horário de Funcionamento</h4>
                      <p className="text-sm font-semibold text-slate-800 mt-1">{company.hours || "Consulte"}</p>
                      <span
                        className={`mt-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          !isStoreEffectivelyOpen
                            ? "bg-rose-50 text-rose-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            !isStoreEffectivelyOpen ? "bg-rose-500" : "bg-emerald-500"
                          }`}
                        />
                        {!isStoreEffectivelyOpen ? "Fechado agora" : "Aberto agora"}
                      </span>
                      {isStoreEffectivelyOpen && company.effective_delivery_time && (
                        <p className="mt-1.5 text-[11px] font-bold text-amber-700">
                          ⏱️ Entrega: {company.effective_delivery_time}
                        </p>
                      )}
                    </div>
                    <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-sm">
                      <Phone className="w-5 h-5 text-slate-400 mx-auto mb-2" />
                      <h4 className="text-xs uppercase font-bold text-slate-400">WhatsApp / Telefone</h4>
                      <p className="text-sm font-semibold text-slate-800 mt-1">{company.phone || "Não informado"}</p>
                    </div>
                    <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-sm">
                      <MapPin className="w-5 h-5 text-slate-400 mx-auto mb-2" />
                      <h4 className="text-xs uppercase font-bold text-slate-400">Endereço</h4>
                      <p className="text-sm font-semibold text-slate-800 mt-1">{company.address || "Atendimento online"}</p>
                      {mapsHref && (
                        <a
                          href={mapsHref}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:underline"
                        >
                          <Navigation className="w-3.5 h-3.5" /> Como Chegar
                        </a>
                      )}
                    </div>
                  </div>
                </section>
              </>
            )}

            {company.video_url && (
              <section className="max-w-4xl mx-auto px-4 mt-4 mb-10">
                <div className="rounded-2xl overflow-hidden shadow-lg border border-slate-200 bg-black aspect-video">
                  {youtubeUrl ? (
                    <iframe className="w-full h-full" src={youtubeUrl} allowFullScreen title="Vídeo" />
                  ) : (
                    <video
                      className="w-full h-full object-cover"
                      controls
                      poster={company.banner_url || undefined}
                      src={company.video_url}
                    />
                  )}
                </div>
              </section>
            )}

            {activePromotions.length > 0 && (
              <section className="max-w-6xl mx-auto px-4 pt-2 pb-6">
                <div className="flex items-center justify-center gap-2 mb-5">
                  <Flame className="w-5 h-5 text-orange-500" />
                  <h2 className="text-xl md:text-2xl font-extrabold text-slate-900">
                    Promoções em Destaque
                  </h2>
                </div>
                <div
                  className={`grid gap-5 ${
                    activePromotions.length === 1
                      ? "max-w-2xl mx-auto grid-cols-1"
                      : activePromotions.length === 2
                      ? "max-w-4xl mx-auto md:grid-cols-2"
                      : "md:grid-cols-3"
                  }`}
                >
                  {activePromotions.map((promo, pIdx) => {
                    const promoId = `promo::${pIdx}::${promo.title}`;
                    const promoCartObj = {
                      id: promoId,
                      title: `[${promo.badge || "Promoção"}] ${promo.title}`,
                      price: promo.price || "",
                    };
                    const existing = cart.find((i) => i.id === promoId);
                    const promoQty = existing ? existing.qty : 0;
                    const storeClosed = !isStoreEffectivelyOpen;
                    return (
                      <div
                        key={promoId}
                        className="bg-gradient-to-br from-amber-50 via-white to-orange-50 rounded-2xl border-2 border-orange-200 shadow-sm hover:shadow-md transition overflow-hidden flex flex-col justify-between"
                      >
                        <div>
                          {promo.image_url && (
                            <img
                              src={promo.image_url}
                              alt={promo.title}
                              className="w-full h-44 object-cover border-b border-orange-100"
                            />
                          )}
                          <div className="p-5 space-y-2">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-600 text-white text-[11px] font-extrabold uppercase tracking-wide shadow-xs">
                              <Flame className="w-3 h-3" /> {promo.badge || "Promoção"}
                            </span>
                            <h3 className="text-lg font-extrabold text-slate-900 leading-snug">
                              {promo.title}
                            </h3>
                            {promo.description && (
                              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                                {promo.description}
                              </p>
                            )}
                            <div className="flex items-baseline gap-2 pt-1">
                              {promo.original_price && (
                                <span className="text-xs text-slate-400 line-through font-semibold">
                                  {formatDisplayPrice(promo.original_price)}
                                </span>
                              )}
                              {promo.price && (
                                <span className="text-xl font-black text-orange-600">
                                  {formatDisplayPrice(promo.price)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="px-5 pb-5">
                          {isClinic ? (
                            <button
                              type="button"
                              onClick={() => openBookingModal(promo.title, "")}
                              style={theme.bgStyle}
                              className={`inline-flex items-center justify-center gap-2 w-full py-2.5 rounded-xl ${theme.bg} hover:opacity-90 text-white text-xs font-extrabold shadow transition cursor-pointer`}
                            >
                              <CalendarDays className="w-4 h-4" /> Agendar Pacote
                            </button>
                          ) : storeClosed ? (
                            <button
                              type="button"
                              disabled
                              className="w-full py-2.5 rounded-xl bg-slate-200 text-slate-500 text-xs font-bold cursor-not-allowed"
                            >
                              Loja fechada no momento
                            </button>
                          ) : promoQty === 0 ? (
                            <button
                              type="button"
                              onClick={() => handleUpdateQty(promoCartObj, 1)}
                              style={theme.bgStyle}
                              className={`inline-flex items-center justify-center gap-2 w-full py-2.5 rounded-xl ${theme.bg} hover:opacity-90 text-white text-xs font-extrabold shadow transition cursor-pointer`}
                            >
                              <ShoppingCart className="w-4 h-4" /> Pedir Promoção
                            </button>
                          ) : (
                            <div className="flex items-center justify-between bg-white rounded-xl p-1.5 border border-orange-200">
                              <button
                                type="button"
                                onClick={() => handleUpdateQty(promoCartObj, promoQty - 1)}
                                className="w-8 h-8 rounded-lg bg-orange-50 hover:bg-orange-100 flex items-center justify-center cursor-pointer"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <span className="text-sm font-extrabold text-slate-900">
                                {promoQty} no pedido
                              </span>
                              <button
                                type="button"
                                onClick={() => handleUpdateQty(promoCartObj, promoQty + 1)}
                                className="w-8 h-8 rounded-lg bg-orange-50 hover:bg-orange-100 flex items-center justify-center cursor-pointer"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <section id="services" className={`${layoutStyle === "compact_menu" ? "max-w-5xl py-6" : "max-w-6xl py-8"} mx-auto px-4`}>
              <div className={`${layoutStyle === "editorial" ? "text-left mb-7" : "text-center mb-6"}`}>
                <h2 className="text-2xl md:text-3xl font-bold text-slate-900">{sectionTitle}</h2>
                <p className="text-slate-500 text-sm mt-1">
                  Confira nossas opções ou tire dúvidas com nossa inteligência artificial.
                </p>
              </div>

              {layoutStyle === "compact_menu" && (
                <div className="max-w-xl mx-auto mb-5 relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isWorkshop
                        ? "Buscar serviço, revisão, troca de óleo ou alinhamento..."
                        : isClinic
                        ? "Buscar exame, especialidade ou consulta..."
                        : "Buscar no cardápio (ex: picanha, coca, combo)..."
                    }
                    className="w-full pl-10 pr-10 py-2.5 rounded-full bg-white border border-slate-300 text-sm outline-none shadow-2xs focus:ring-2 focus:ring-blue-500/30"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label="Limpar busca"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}

              {company.menu_note && company.menu_note.trim() && (
                <div className="max-w-3xl mx-auto mb-6 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-950 text-xs sm:text-sm flex items-start gap-2.5 shadow-xs">
                  <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <p className="leading-relaxed whitespace-pre-line font-medium">{company.menu_note}</p>
                </div>
              )}

              {categories.length > 0 && (
                <div className={`flex flex-wrap ${layoutStyle === "editorial" ? "justify-start" : "justify-center"} gap-2 mb-8`}>
                  {categories.map((cat) => {
                    const isActive = selectedCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        style={isActive ? theme.bgStyle : undefined}
                        className={`px-4 py-2 rounded-full text-xs font-bold transition cursor-pointer ${
                          isActive
                            ? `${theme.bg} text-white shadow`
                            : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              )}

              {groupedSections.length === 0 && normalizedSearch ? (
                <div className="text-center py-10 bg-white rounded-2xl border border-slate-200">
                  <p className="text-sm font-semibold text-slate-600">
                    Nenhum item encontrado para "{searchQuery}".
                  </p>
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="mt-3 px-4 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    Limpar busca
                  </button>
                </div>
              ) : (
                <div className="space-y-10">
                  {groupedSections.map((section, secIdx) => (
                    <div key={section.title || `sec-${secIdx}`}>
                      {section.title && (
                        <div className="flex items-center gap-3 mb-5">
                          <span
                            style={theme.bgStyle}
                            className={`w-1.5 h-6 rounded-full ${theme.bg}`}
                          />
                          <h3 className="text-xl font-extrabold text-slate-900 tracking-tight">
                            {section.title}
                          </h3>
                          <span className="text-xs font-semibold text-slate-400">
                            ({section.items.length} {section.items.length === 1 ? "item" : "itens"})
                          </span>
                          <div className="flex-1 h-px bg-slate-200/80" />
                        </div>
                      )}

                      <div className={servicesGridClass}>
                        {section.items.map((srv) => {
                          const cartItem = cart.find((i) => i.id === srv.id);
                          return (
                            <ServiceCard
                              key={srv.id}
                              service={srv}
                              badgeClass={theme.badge}
                              themeBg={theme.bg}
                              themeBgStyle={theme.bgStyle}
                              themeBadgeStyle={theme.badgeStyle}
                              qty={cartItem ? cartItem.qty : 0}
                              cart={cart}
                              storeClosed={!isStoreEffectivelyOpen}
                              isClinic={isClinic}
                              layoutMode={cardLayoutMode}
                              onBook={(title) => openBookingModal(title, "")}
                              onUpdateQty={handleUpdateQty}
                            />
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Seção Nossa Equipe / Especialistas */}
            {activeTeamMembers.length > 0 && (
              <section id="equipe" className="max-w-6xl mx-auto px-4 py-10">
                <div className="text-center mb-7">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold mb-2">
                    <Users className="w-3.5 h-3.5" />{" "}
                    {isWorkshop ? "Conheça quem cuida do seu veículo" : "Conheça quem cuida de você"}
                  </div>
                  <h2 className="text-2xl md:text-3xl font-bold text-slate-900">
                    {isWorkshop ? "Nossa Equipe Técnica" : "Nossa Equipe & Especialistas"}
                  </h2>
                </div>

                <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-6">
                  {activeTeamMembers.map((member, mIdx) => {
                    const initials = String(member.name || "")
                      .split(" ")
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((p) => p[0].toUpperCase())
                      .join("");
                    return (
                      <div
                        key={mIdx}
                        className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 flex flex-col justify-between gap-4 hover:shadow-md transition"
                      >
                        <div className="space-y-3">
                          <div className="flex items-center gap-3.5">
                            {member.photo_url ? (
                              <img
                                src={member.photo_url}
                                alt={member.name}
                                className="w-16 h-16 rounded-2xl object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div
                                style={theme.bgStyle}
                                className={`w-16 h-16 rounded-2xl ${theme.bg} text-white font-black text-xl flex items-center justify-center shrink-0 shadow`}
                              >
                                {initials || "DR"}
                              </div>
                            )}
                            <div className="min-w-0">
                              <h3 className="font-extrabold text-base text-slate-900 leading-tight">{member.name}</h3>
                              {member.specialty && (
                                <p className="text-xs font-bold text-blue-700 mt-0.5">{member.specialty}</p>
                              )}
                              {member.registration && (
                                <p className="text-[11px] font-semibold text-slate-400">{member.registration}</p>
                              )}
                            </div>
                          </div>

                          {member.schedule_note && (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold">
                              <Clock className="w-3.5 h-3.5 text-slate-500" /> {member.schedule_note}
                            </div>
                          )}

                          {member.bio && (
                            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{member.bio}</p>
                          )}
                        </div>

                        {isClinic && !company.is_subscription_blocked && (() => {
                          const parts = String(member.name || "").trim().split(/\s+/).filter(Boolean);
                          const shortName =
                            parts.length >= 2 && /^(dr[.:]?|dra[.:]?|prof[.:]?|profa[.:]?)$/i.test(parts[0])
                              ? `${parts[0].replace(/:$/, ".")} ${parts[1]}`
                              : parts[0] || "Profissional";
                          return (
                            <button
                              type="button"
                              onClick={() => openBookingModal("", member.name)}
                              style={theme.bgStyle}
                              className={`w-full py-2.5 rounded-xl ${theme.bg} hover:opacity-90 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition`}
                            >
                              <CalendarDays className="w-4 h-4" /> Agendar com {shortName}
                            </button>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {company && (
        <>
          {isClinic ? (
            <>
              {!company.is_subscription_blocked && (
                <button
                  type="button"
                  onClick={() => openBookingModal("", "")}
                  style={theme.bgStyle}
                  className={`fixed bottom-4 left-3 sm:bottom-6 sm:left-6 z-50 max-w-[calc(100vw-5.75rem)] sm:max-w-none ${theme.bg} text-white px-4 py-3 sm:px-5 sm:py-3.5 rounded-full shadow-2xl flex items-center gap-2 font-bold text-xs sm:text-sm hover:scale-105 transition cursor-pointer`}
                >
                  <CalendarDays className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                  <span className="truncate">{isWorkshop ? "Agendar Serviço" : "Agendar Horário"}</span>
                </button>
              )}
              <BookingDrawer
                isOpen={bookingOpen}
                onClose={() => setBookingOpen(false)}
                slug={company.slug}
                companyName={company.name}
                phone={company.phone}
                businessType={company.business_type || "clinic"}
                initialServiceTitle={bookingService}
                initialProfessional={bookingProfessional}
                services={company.services || []}
                teamMembers={activeTeamMembers}
                insurancePlans={company.insurance_plans || ""}
                themeBg={theme.bg}
                themeBgStyle={theme.bgStyle}
              />
            </>
          ) : (
            <CartDrawer
              cart={cart}
              onUpdateQty={handleUpdateQty}
              onUpdateNote={handleUpdateNote}
              onClear={() => setCart([])}
              slug={company.slug}
              companyName={company.name}
              phone={company.phone}
              orderChannel={company.order_channel || "both"}
              pixKey={company.pix_key || ""}
              requirePrepaidPix={Boolean(company.require_prepaid_pix_web)}
              webOrderSecurityMode={
                company.web_order_security_mode && company.web_order_security_mode !== "none"
                  ? company.web_order_security_mode
                  : company.require_prepaid_pix_web
                  ? "prepaid_pix"
                  : "none"
              }
              storeOpen={isStoreEffectivelyOpen}
              closedMessage={company.closed_message || company.auto_hours_status_note || ""}
              deliveryFeeMode={company.delivery_fee_mode || "none"}
              deliveryFeeFixed={company.delivery_fee_fixed || ""}
              deliveryZones={company.delivery_zones || []}
              hasActiveCoupons={Boolean(company.has_active_coupons)}
              themeBg={theme.bg}
              themeBgStyle={theme.bgStyle}
            />
          )}
          <ChatWidget
            slug={company.slug}
            companyName={company.name}
            phone={company.phone || ""}
            isClinic={isClinic}
            aiAvatarName={company.ai_avatar_name || ""}
            aiAvatarUrl={company.ai_avatar_url || ""}
            aiAvatarVideoUrl={company.ai_avatar_video_url || ""}
            themeBg={theme.bg}
            themeBgStyle={theme.bgStyle}
            cartSummary={cartSummary}
          />
        </>
      )}

      <footer className="bg-white border-t border-slate-200 pt-6 pb-24 sm:pb-6 px-4 text-xs text-slate-500">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-center sm:text-left">
            <strong className="text-slate-700">{company?.name || "CiberCosmos IA"}</strong>
            {company?.address ? ` • ${company.address}` : ""}
            {company?.hours ? ` • ${company.hours}` : ""}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 text-[11px]">
            <Link to="/termos" className="hover:text-slate-800 underline underline-offset-2">
              Termos de Uso
            </Link>
            <span>•</span>
            <Link to="/privacidade" className="hover:text-slate-800 underline underline-offset-2">
              Privacidade (LGPD)
            </Link>
            <span>•</span>
            <Link to="/" className="font-bold text-emerald-600 hover:underline">
              Tecnologia CiberCosmos IA
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
