import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { Layers, Building2, Users, ExternalLink, LogOut, Plus, ShoppingBag, MessageCircle, BarChart3, UserPlus, Moon, Sun, Menu, X, CalendarDays, Tv, ArrowUp, QrCode, FileText, Sparkles } from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "../services/api";
import LoginForm from "../components/admin/LoginForm";
import UsersTab from "../components/admin/UsersTab";
import CompanyForm from "../components/admin/CompanyForm";
import OrdersTab from "../components/admin/OrdersTab";
import AppointmentsTab from "../components/admin/AppointmentsTab";
import WhatsAppTab from "../components/admin/WhatsAppTab";
import ReportsTab from "../components/admin/ReportsTab";
import CustomersTab from "../components/admin/CustomersTab";
import LeadsTab from "../components/admin/LeadsTab";
import ProposalGeneratorTab from "../components/admin/ProposalGeneratorTab";
import QRCodePlaqueModal from "../components/admin/QRCodePlaqueModal";
import AdminAylaTour from "../components/admin/AdminAylaTour";
import AdminAylaBuilder from "../components/admin/AdminAylaBuilder";
import InstallAppButton from "../components/InstallAppButton";
import { useDialog } from "../components/ui/DialogProvider";

const DEFAULT_AUTO_SCHEDULE = {
  mon: { enabled: false, open: "18:00", close: "22:40" },
  tue: { enabled: true, open: "18:00", close: "22:40" },
  wed: { enabled: true, open: "18:00", close: "22:40" },
  thu: { enabled: true, open: "18:00", close: "22:40" },
  fri: { enabled: true, open: "18:00", close: "22:40" },
  sat: { enabled: true, open: "18:00", close: "22:40" },
  sun: { enabled: true, open: "18:00", close: "22:40" },
};

const EMPTY_COMPANY = {
  name: "",
  slug: "",
  tagline: "",
  business_type: "delivery",
  primary_color: "blue",
  font_family: "sans",
  theme_mode: "light",
  layout_style: "classic",
  section_title: "Nossos Produtos & Serviços",
  menu_note: "",
  logo_url: "",
  banner_url: "",
  video_url: "",
  tv_ticker_text: "",
  ai_avatar_name: "",
  ai_avatar_url: "",
  ai_avatar_video_url: "",
  phone: "",
  email: "",
  hours: "",
  address: "",
  instagram_url: "",
  maps_url: "",
  order_channel: "both",
  pix_key: "",
  require_prepaid_pix_web: false,
  web_order_security_mode: "none",
  is_open: true,
  closed_message: "",
  auto_hours_enabled: false,
  auto_hours_timezone: "America/Cuiaba",
  auto_hours_schedule: DEFAULT_AUTO_SCHEDULE,
  delivery_fee_mode: "none",
  delivery_fee_fixed: "",
  delivery_zones: [],
  delivery_time_estimate: "",
  delivery_time_default: "",
  coupons: [],
  promotions: [],
  booking_slot_minutes: 30,
  insurance_plans: "",
  team_members: [],
  ai_prompt_context: "",
  services: [{ title: "", category: "", price: "", options: [], image_url: "", description: "", is_available: true }],
};

export default function Admin() {
  const dialog = useDialog();
  const [auth, setAuth] = useState(() => ({
    token: localStorage.getItem("omnisite_token"),
    role: localStorage.getItem("omnisite_role"),
    email: localStorage.getItem("omnisite_email"),
    companySlug: localStorage.getItem("omnisite_company_slug"),
  }));

  const [activeTab, setActiveTab] = useState("companies");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [adminDark, setAdminDark] = useState(
    () => localStorage.getItem("cibercosmos_admin_theme") === "dark"
  );

  function toggleAdminTheme() {
    setAdminDark((prev) => {
      const next = !prev;
      localStorage.setItem("cibercosmos_admin_theme", next ? "dark" : "light");
      return next;
    });
  }
  const [companies, setCompanies] = useState([]);
  const [editingSlug, setEditingSlug] = useState(null);
  const [form, setForm] = useState(EMPTY_COMPANY);
  const [feedback, setFeedback] = useState({ type: "", text: "" });
  const [ownerSubscription, setOwnerSubscription] = useState(null);
  const [subUpdatingSlug, setSubUpdatingSlug] = useState("");
  const [qrPlaqueCompany, setQrPlaqueCompany] = useState(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourHighlightKey, setTourHighlightKey] = useState(null);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [companySyncTick, setCompanySyncTick] = useState(0);
  const mainRef = useRef(null);
  const bridgeStateRef = useRef({});
  const handleAylaUiActionsRef = useRef(null);

  function handleAylaUiActions(uiActions) {
    if (!uiActions || typeof uiActions !== "object") return;
    if (uiActions.admin_theme === "dark" || uiActions.admin_theme === "light") {
      const nextDark = uiActions.admin_theme === "dark";
      setAdminDark(nextDark);
      localStorage.setItem("cibercosmos_admin_theme", uiActions.admin_theme);
    }
    if (uiActions.edit_company && auth.role === "admin") {
      setActiveTab("companies");
      loadCompanyIntoForm(String(uiActions.edit_company));
    }
    if (uiActions.open_tab) {
      const target = uiActions.open_tab;
      const isClinicOrWorkshop = form.business_type === "clinic" || form.business_type === "workshop" || form.business_type === "salon";
      if (target === "orders" && (auth.role === "admin" || !isClinicOrWorkshop)) {
        setActiveTab("orders");
      } else if (target === "appointments" && (auth.role === "admin" || isClinicOrWorkshop)) {
        setActiveTab("appointments");
      } else if ((target === "customers" || target === "reports") && auth.role !== "admin") {
        setActiveTab(target);
      } else if ((target === "leads" || target === "proposal" || target === "users") && auth.role === "admin") {
        setActiveTab(target);
      } else if (target === "companies" || target === "whatsapp") {
        setActiveTab(target);
      }
    }
    if (typeof uiActions.auto_print === "boolean" || typeof uiActions.sound_alerts === "boolean") {
      window.dispatchEvent(new CustomEvent("cibercosmos:ayla-ui-action", { detail: uiActions }));
    }
  }

  handleAylaUiActionsRef.current = handleAylaUiActions;
  bridgeStateRef.current = {
    role: auth.role || "",
    tab: activeTab || "companies",
    theme: adminDark ? "dark" : "light",
    editing: auth.companySlug || editingSlug || "",
    company: form.name || "",
  };

  // Aplica parâmetros iniciais caso o painel tenha sido aberto pela Ayla Desktop (ex: ?theme=dark&tab=orders)
  useEffect(() => {
    if (!auth.token) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const themeParam = params.get("theme");
      const tabParam = params.get("tab");
      const editParam = params.get("edit");
      if (themeParam || tabParam || editParam) {
        handleAylaUiActionsRef.current?.({
          admin_theme: themeParam === "dark" || themeParam === "light" ? themeParam : undefined,
          open_tab: tabParam || undefined,
          edit_company: editParam || undefined,
        });
        window.history.replaceState({}, "", window.location.pathname);
      }
    } catch {
      // ignore
    }
  }, [auth.token]);

  // Ponte HTTPS silenciosa com a Ayla Desktop (apenas para Super Admin logado — mesma origem, zero bloqueio do Chrome!)
  useEffect(() => {
    if (!auth.token || auth.role !== "admin") return;

    let cancelled = false;
    let timerId = null;

    const pollDesktopBridge = async () => {
      if (cancelled) return;
      try {
        const st = bridgeStateRef.current;
        const qs = new URLSearchParams({
          tab: st.tab || "",
          theme: st.theme || "light",
          editing: st.editing || "",
          company: st.company || "",
        });
        const res = await fetch(`${API_BASE_URL}/auth/desktop-bridge/poll?${qs.toString()}`, {
          method: "GET",
          headers: getAuthHeaders(),
          cache: "no-store",
        });
        if (res.status === 401) {
          logout();
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.commands) && data.commands.length > 0) {
            for (const cmd of data.commands) {
              handleAylaUiActionsRef.current?.(cmd);
            }
          }
        }
      } catch {
        // Silencioso em oscilações momentâneas de rede
      }
      if (!cancelled) {
        const delay = document.visibilityState === "visible" ? 1800 : 7000;
        timerId = setTimeout(pollDesktopBridge, delay);
      }
    };

    pollDesktopBridge();
    const onVisChange = () => {
      if (!cancelled && document.visibilityState === "visible") {
        if (timerId) clearTimeout(timerId);
        pollDesktopBridge();
      }
    };
    document.addEventListener("visibilitychange", onVisChange);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisChange);
      if (timerId) clearTimeout(timerId);
    };
  }, [auth.token, auth.role]);

  // Abre o Tour Guiado com a Ayla automaticamente no 1º acesso de cada dono de empresa
  useEffect(() => {
    if (!auth.token || auth.role === "admin") return;
    const seenKey = `cibercosmos_admin_tour_seen_${auth.companySlug || "owner"}`;
    try {
      if (!localStorage.getItem(seenKey)) {
        const t = setTimeout(() => setTourOpen(true), 600);
        return () => clearTimeout(t);
      }
    } catch {
      // ignore storage errors
    }
  }, [auth.token, auth.role, auth.companySlug]);

  function handleCloseTour() {
    setTourOpen(false);
    setTourHighlightKey(null);
    if (auth.role !== "admin") {
      try {
        localStorage.setItem(
          `cibercosmos_admin_tour_seen_${auth.companySlug || "owner"}`,
          "1"
        );
      } catch {
        // ignore storage errors
      }
    }
  }

  function handleTourStepChange(step) {
    if (!step) {
      setTourHighlightKey(null);
      return;
    }
    setTourHighlightKey(step.key || null);
    if (step.tab) {
      setActiveTab(step.tab);
    }
  }

  useEffect(() => {
    const mainEl = mainRef.current;
    const handleScroll = () => {
      const winY = window.scrollY || document.documentElement.scrollTop || 0;
      const mainY = mainEl ? mainEl.scrollTop : 0;
      setShowScrollTop(winY > 280 || mainY > 280);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    if (mainEl) mainEl.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (mainEl) mainEl.removeEventListener("scroll", handleScroll);
    };
  }, [auth.token, activeTab]);

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (mainRef.current) {
      mainRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  useEffect(() => {
    if (!auth.token) return;
    let active = true;
    // Valida se o crachá JWT ainda está ativo (evita mostrar painel "logado" vazio após expirar!)
    fetch(`${API_BASE_URL}/auth/me`, { headers: getAuthHeaders() })
      .then((res) => {
        if (!active) return;
        if (res.status === 401) {
          logout();
          return;
        }
        if (auth.role === "admin") {
          loadCompanies();
        } else if (auth.companySlug) {
          loadCompanyIntoForm(auth.companySlug);
        }
      })
      .catch(() => {
        if (!active) return;
        if (auth.role === "admin") {
          loadCompanies();
        } else if (auth.companySlug) {
          loadCompanyIntoForm(auth.companySlug);
        }
      });
    return () => {
      active = false;
    };
  }, [auth.token]);

  function logout() {
    localStorage.clear();
    setAuth({ token: null, role: null, email: null, companySlug: null });
    setForm(EMPTY_COMPANY);
    setEditingSlug(null);
  }

  async function loadCompanies() {
    const res = await fetch(`${API_BASE_URL}/companies/`);
    if (res.ok) setCompanies(await res.json());
  }

  async function loadCompanyIntoForm(slug) {
    const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(slug)}/admin`, {
      headers: getAuthHeaders(),
    });
    if (res.status === 401) {
      logout();
      return;
    }
    if (!res.ok) {
      dialog.toast({ title: "Erro ao carregar", message: "Não foi possível carregar os dados da empresa.", tone: "error" });
      return;
    }
    const c = await res.json();
    setEditingSlug(c.slug);
    setOwnerSubscription({
      status: c.subscription_status || "active",
      expiresAt: c.subscription_expires_at || null,
      isBlocked: Boolean(c.is_subscription_blocked),
      daysLeft: c.subscription_days_left ?? null,
    });
    setFeedback({ type: "", text: "" });
    setForm({
      name: c.name || "",
      slug: c.slug || "",
      tagline: c.tagline || "",
      business_type: c.business_type || "delivery",
      primary_color: c.primary_color || "blue",
      font_family: c.font_family || "sans",
      theme_mode: c.theme_mode || "light",
      layout_style: c.layout_style || "classic",
      section_title: c.section_title || "Nossos Produtos & Serviços",
      menu_note: c.menu_note || "",
      logo_url: c.logo_url || "",
      banner_url: c.banner_url || "",
      video_url: c.video_url || "",
      tv_ticker_text: c.tv_ticker_text || "",
      ai_avatar_name: c.ai_avatar_name || "",
      ai_avatar_url: c.ai_avatar_url || "",
      ai_avatar_video_url: c.ai_avatar_video_url || "",
      phone: c.phone || "",
      email: c.email || "",
      hours: c.hours || "",
      address: c.address || "",
      instagram_url: c.instagram_url || "",
      maps_url: c.maps_url || "",
      order_channel: c.order_channel || "both",
      pix_key: c.pix_key || "",
      require_prepaid_pix_web: Boolean(c.require_prepaid_pix_web),
      web_order_security_mode:
        c.web_order_security_mode && c.web_order_security_mode !== "none"
          ? c.web_order_security_mode
          : c.require_prepaid_pix_web
          ? "prepaid_pix"
          : "none",
      is_open: c.is_open !== false,
      closed_message: c.closed_message || "",
      auto_hours_enabled: Boolean(c.auto_hours_enabled),
      auto_hours_timezone: c.auto_hours_timezone || "America/Cuiaba",
      auto_hours_schedule:
        c.auto_hours_schedule && Object.keys(c.auto_hours_schedule).length > 0
          ? { ...DEFAULT_AUTO_SCHEDULE, ...c.auto_hours_schedule }
          : { ...DEFAULT_AUTO_SCHEDULE },
      delivery_fee_mode: c.delivery_fee_mode || "none",
      delivery_fee_fixed: c.delivery_fee_fixed || "",
      delivery_zones: Array.isArray(c.delivery_zones)
        ? c.delivery_zones.map((z) => ({
            name: z.name || "",
            fee: z.fee || "",
          }))
        : [],
      delivery_time_estimate: c.delivery_time_estimate || "",
      delivery_time_default: c.delivery_time_default || "",
      coupons: Array.isArray(c.coupons)
        ? c.coupons.map((cp) => ({
            code: cp.code || "",
            discount_type: cp.discount_type || "percent",
            value: cp.value ?? "",
            min_order: cp.min_order ?? "",
            is_active: cp.is_active !== false,
          }))
        : [],
      promotions: Array.isArray(c.promotions)
        ? c.promotions.map((p) => ({
            badge: p.badge || "Combo da Semana",
            title: p.title || "",
            description: p.description || "",
            original_price: p.original_price || "",
            price: p.price || "",
            image_url: p.image_url || "",
            is_active: p.is_active !== false,
          }))
        : [],
      booking_slot_minutes: c.booking_slot_minutes || 30,
      insurance_plans: c.insurance_plans || "",
      team_members: Array.isArray(c.team_members)
        ? c.team_members.map((m) => ({
            name: m.name || "",
            specialty: m.specialty || "",
            registration: m.registration || "",
            schedule_note: m.schedule_note || "",
            bio: m.bio || "",
            photo_url: m.photo_url || "",
            is_active: m.is_active !== false,
          }))
        : [],
      ai_prompt_context: c.ai_prompt_context || "",
      services: c.services?.length
        ? c.services.map((s) => ({
            title: s.title || "",
            category: s.category || "",
            price: s.price || "",
            options: Array.isArray(s.options)
              ? s.options.map((o) => ({
                  name: o.name || "",
                  price: o.price || "",
                  description: o.description || "",
                }))
              : [],
            image_url: s.image_url || "",
            description: s.description || "",
            is_available: s.is_available !== false,
          }))
        : [{ title: "", category: "", price: "", options: [], image_url: "", description: "", is_available: true }],
    });
  }

  function prepareNewCompany() {
    setEditingSlug(null);
    setForm(EMPTY_COMPANY);
    setFeedback({ type: "", text: "" });
  }

  async function handleSaveCompany(e) {
    e.preventDefault();
    setFeedback({ type: "", text: "" });

    const payload = {
      ...form,
      delivery_zones: (form.delivery_zones || []).filter((z) => (z.name || "").trim() !== ""),
      coupons: (form.coupons || [])
        .filter((cp) => (cp.code || "").trim() !== "")
        .map((cp) => ({
          code: cp.code.trim().toUpperCase().replace(/\s+/g, ""),
          discount_type: cp.discount_type === "fixed" ? "fixed" : "percent",
          value: parseFloat(String(cp.value || 0).replace(",", ".")) || 0,
          min_order: parseFloat(String(cp.min_order || 0).replace(",", ".")) || 0,
          is_active: cp.is_active !== false,
        })),
      promotions: (form.promotions || [])
        .filter((p) => (p.title || "").trim() !== "")
        .map((p) => ({
          badge: (p.badge || "Promoção").trim() || "Promoção",
          title: p.title.trim(),
          description: (p.description || "").trim(),
          original_price: (p.original_price || "").trim(),
          price: (p.price || "").trim(),
          image_url: (p.image_url || "").trim(),
          is_active: p.is_active !== false,
        })),
      booking_slot_minutes: parseInt(form.booking_slot_minutes, 10) || 30,
      insurance_plans: (form.insurance_plans || "").trim(),
      team_members: (form.team_members || [])
        .filter((m) => (m.name || "").trim() !== "")
        .map((m) => ({
          name: m.name.trim(),
          specialty: (m.specialty || "").trim(),
          registration: (m.registration || "").trim(),
          schedule_note: (m.schedule_note || "").trim(),
          bio: (m.bio || "").trim(),
          photo_url: (m.photo_url || "").trim(),
          is_active: m.is_active !== false,
        })),
      services: form.services
        .filter((s) => s.title.trim() !== "")
        .map((s) => ({
          ...s,
          options: (s.options || []).filter((o) => (o.name || "").trim() !== ""),
        })),
    };

    const url = editingSlug
      ? `${API_BASE_URL}/companies/${encodeURIComponent(editingSlug)}`
      : `${API_BASE_URL}/companies/`;
    const method = editingSlug ? "PUT" : "POST";

    if (editingSlug) {
      delete payload.slug;
    } else {
      payload.slug = payload.slug
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, "-");
    }

    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    if (res.status === 401) {
      logout();
      return;
    }
    const data = await res.json();

    if (!res.ok) {
      setFeedback({ type: "error", text: `Erro: ${data.detail}` });
      return;
    }

    setFeedback({ type: "ok", text: `✅ ${data.name} salva com sucesso!` });
    if (auth.role === "admin") loadCompanies();
  }

  async function handleDeleteCompany(slug) {
    const confirmed = await dialog.confirm({
      title: "Excluir empresa permanentemente?",
      message: `Tem certeza que deseja excluir a empresa "${slug}" e o login do dono vinculado?`,
      detail: "Esta ação não pode ser desfeita e remove o cardápio, configurações e acesso do lojista.",
      confirmText: "Sim, excluir empresa",
      cancelText: "Cancelar",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(slug)}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        loadCompanies();
        if (editingSlug === slug) prepareNewCompany();
        dialog.toast({
          title: "Empresa excluída",
          message: `A empresa "${slug}" foi removida com sucesso.`,
          tone: "success",
        });
      } else {
        const err = await res.json().catch(() => ({}));
        dialog.toast({
          title: "Não foi possível excluir",
          message: err.detail || `Falha ao excluir a empresa (HTTP ${res.status}).`,
          tone: "error",
        });
      }
    } catch {
      dialog.toast({
        title: "Erro de conexão",
        message: "Não foi possível conectar ao servidor para excluir a empresa.",
        tone: "error",
      });
    }
  }

  async function handleSubscriptionAction(company, action) {
    if (action === "suspend") {
      const confirmed = await dialog.confirm({
        title: "Suspender loja temporariamente?",
        message: `Deseja pausar a loja "${company.name}" agora?`,
        detail: "A IA e os pedidos online ficam pausados sem apagar o cardápio, produtos ou histórico.",
        confirmText: "Suspender loja",
        cancelText: "Manter ativa",
        tone: "warning",
      });
      if (!confirmed) return;
    }
    setSubUpdatingSlug(company.slug);
    try {
      const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(company.slug)}/subscription`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        await loadCompanies();
        dialog.toast({
          title: "Assinatura atualizada",
          message:
            action === "suspend"
              ? `"${company.name}" foi suspensa temporariamente.`
              : `Assinatura de "${company.name}" atualizada com sucesso!`,
          tone: action === "suspend" ? "warning" : "success",
        });
      } else {
        const err = await res.json().catch(() => ({}));
        dialog.toast({
          title: "Erro na assinatura",
          message: err.detail || "Não foi possível atualizar a assinatura.",
          tone: "error",
        });
      }
    } finally {
      setSubUpdatingSlug("");
    }
  }

  if (!auth.token) {
    return <LoginForm onLoginSuccess={setAuth} />;
  }

  const publicUrl = auth.companySlug ? `/loja/${auth.companySlug}` : "/";
  const selectTab = (tab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };
  const tourRing = (key) =>
    tourOpen && tourHighlightKey === key
      ? "ring-2 ring-emerald-400 shadow-lg shadow-emerald-500/35 bg-emerald-600/30 text-white"
      : "";

  return (
    <div className={`${adminDark ? "bg-[#090d16] text-slate-100" : "bg-slate-100 text-slate-800"} min-h-screen flex flex-col md:flex-row overflow-x-hidden transition-colors`}>
      {/* Sidebar / Header Mobile recolhível */}
      <aside className="w-full md:w-64 bg-slate-900 text-white flex flex-col justify-between p-4 md:p-6 shadow-xl shrink-0">
        <div>
          <div className="flex items-center justify-between gap-3 md:mb-8">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 md:w-10 md:h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="font-extrabold text-base md:text-lg leading-tight truncate">CiberCosmos IA</h1>
                <span className="text-[11px] text-emerald-400 font-semibold block truncate">
                  {auth.role === "admin" ? "● Super Admin" : "● Dono da Empresa"}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 cursor-pointer"
              aria-label="Abrir ou fechar menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>

          <nav className={`${mobileMenuOpen ? "block mt-4 pt-4 border-t border-slate-800" : "hidden"} md:block space-y-2`}>
            <button
              onClick={() => selectTab("companies")}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm transition ${
                activeTab === "companies" ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-slate-800"
              } ${tourRing("companies")}`}
            >
              <Building2 className="w-4 h-4" />
              {auth.role === "admin" ? "Empresas" : "Minha Empresa"}
            </button>

            {(auth.role === "admin" || (form.business_type !== "clinic" && form.business_type !== "workshop" && form.business_type !== "salon")) && (
              <button
                onClick={() => selectTab("orders")}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm transition ${
                  activeTab === "orders" ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-slate-800"
                } ${tourRing("orders")}`}
              >
                <ShoppingBag className="w-4 h-4" /> Pedidos ao Vivo
              </button>
            )}

            {(auth.role === "admin" || form.business_type === "clinic" || form.business_type === "workshop" || form.business_type === "salon") && (
              <button
                onClick={() => selectTab("appointments")}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm transition ${
                  activeTab === "appointments" ? "bg-cyan-600 text-white" : "text-slate-300 hover:bg-slate-800"
                } ${tourRing("appointments")}`}
              >
                <CalendarDays className="w-4 h-4" />{" "}
                {form.business_type === "workshop" ? "Agenda / OS" : form.business_type === "salon" ? "Agenda / Horários" : "Agenda / Consultas"}
              </button>
            )}

            <button
              onClick={() => selectTab("whatsapp")}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm transition ${
                activeTab === "whatsapp" ? "bg-emerald-600 text-white" : "text-slate-300 hover:bg-slate-800"
              } ${tourRing("whatsapp")}`}
            >
              <MessageCircle className="w-4 h-4" /> WhatsApp IA
            </button>

            {auth.role !== "admin" && (
              <>
                <button
                  onClick={() => selectTab("customers")}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm transition ${
                    activeTab === "customers" ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-slate-800"
                  } ${tourRing("customers")}`}
                >
                  <Users className="w-4 h-4" />{" "}
                  {form.business_type === "clinic" ? "Pacientes (CRM)" : "Clientes (CRM)"}
                </button>
                <button
                  onClick={() => selectTab("reports")}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm transition ${
                    activeTab === "reports" ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-slate-800"
                  } ${tourRing("customers")}`}
                >
                  <BarChart3 className="w-4 h-4" /> Relatórios
                </button>
              </>
            )}

            {auth.role === "admin" && (
              <>
                <button
                  onClick={() => selectTab("leads")}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm transition ${
                    activeTab === "leads" ? "bg-emerald-600 text-white" : "text-slate-300 hover:bg-slate-800"
                  } ${tourRing("leads")}`}
                >
                  <UserPlus className="w-4 h-4" /> Interessados (Leads)
                </button>
                <button
                  onClick={() => selectTab("proposal")}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm transition ${
                    activeTab === "proposal" ? "bg-emerald-600 text-white" : "text-slate-300 hover:bg-slate-800"
                  } ${tourRing("proposal")}`}
                >
                  <FileText className="w-4 h-4 text-emerald-400" /> Proposta PDF (Kit)
                </button>
                <button
                  onClick={() => selectTab("users")}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm transition ${
                    activeTab === "users" ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  <Users className="w-4 h-4" /> Usuários
                </button>
              </>
            )}

            <Link
              to={publicUrl}
              target="_blank"
              className="flex items-center gap-3 px-4 py-3 rounded-xl text-slate-300 hover:bg-slate-800 hover:text-white font-medium text-sm transition"
            >
              <ExternalLink className="w-4 h-4" /> Ver Site Público
            </Link>
            <InstallAppButton appName="Painel CiberCosmos IA" variant="sidebar" />
            {(auth.companySlug || editingSlug) && (
              <>
                <Link
                  to={`/tv/${encodeURIComponent(auth.companySlug || editingSlug)}`}
                  target="_blank"
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl text-slate-300 hover:bg-slate-800 hover:text-white font-medium text-sm transition ${tourRing("tv")} ${tourRing("qr")}`}
                >
                  <Tv className="w-4 h-4 text-emerald-400" /> Modo TV (Sala/Salão)
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setQrPlaqueCompany({
                      slug: auth.companySlug || editingSlug,
                      name: form.name || editingSlug,
                      tagline: form.tagline || "",
                      logo_url: form.logo_url || "",
                      primary_color: form.primary_color || "blue",
                      business_type: form.business_type || "delivery",
                      phone: form.phone || "",
                      instagram_url: form.instagram_url || "",
                    });
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-slate-300 hover:bg-slate-800 hover:text-white font-medium text-sm transition cursor-pointer ${tourRing("qr")} ${tourRing("tv")}`}
                >
                  <QrCode className="w-4 h-4 text-sky-400" /> Placa QR Code
                </button>
              </>
            )}
          </nav>
        </div>

        <div className={`${mobileMenuOpen ? "block mt-4" : "hidden"} md:block pt-4 md:pt-6 border-t border-slate-800 text-xs text-slate-400 space-y-3`}>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setTourOpen(true);
            }}
            className="w-full bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-300 py-2.5 px-3 rounded-xl font-extrabold transition flex items-center justify-center gap-2 cursor-pointer"
            title="Abrir tutorial passo a passo com a Ayla"
          >
            <Sparkles className="w-4 h-4 text-emerald-400" /> Guia com a Ayla
          </button>
          <button
            type="button"
            onClick={toggleAdminTheme}
            className="w-full bg-slate-800 hover:bg-slate-700 text-slate-200 py-2 rounded-lg font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
            title="Alternar tema claro/escuro do painel"
          >
            {adminDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-sky-300" />}
            {adminDark ? "Modo Claro" : "Modo Escuro"}
          </button>
          <p className="truncate text-slate-300 font-medium">{auth.email}</p>
          <button
            onClick={logout}
            className="w-full bg-slate-800 hover:bg-rose-600 text-white py-2 rounded-lg font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" /> Sair
          </button>
        </div>
      </aside>

      {/* Conteúdo */}
      <main ref={mainRef} className={`flex-1 min-w-0 p-4 sm:p-6 md:p-10 max-w-5xl overflow-y-auto ${adminDark ? "theme-dark" : ""}`}>
        {/* Banner de Assinatura / Teste Grátis para o Dono da Empresa */}
        {auth.role !== "admin" && ownerSubscription && (ownerSubscription.isBlocked || ownerSubscription.status === "trial" || (ownerSubscription.daysLeft !== null && ownerSubscription.daysLeft <= 3)) && (
          <div
            className={`mb-6 rounded-2xl border px-5 py-3.5 text-xs sm:text-sm font-semibold flex flex-wrap items-center justify-between gap-2 ${
              ownerSubscription.isBlocked
                ? "bg-rose-50 border-rose-300 text-rose-800"
                : ownerSubscription.daysLeft !== null && ownerSubscription.daysLeft <= 3
                ? "bg-amber-50 border-amber-300 text-amber-800"
                : "bg-blue-50 border-blue-200 text-blue-800"
            }`}
          >
            {ownerSubscription.isBlocked ? (
              <span>
                🔒 <strong>Assinatura vencida ou suspensa:</strong> sua IA no WhatsApp e pedidos online foram pausados (seus dados continuam 100% salvos!). Renove via Pix (R$ 100,00/mês) com a CiberCosmos IA para reativar na hora.
              </span>
            ) : ownerSubscription.daysLeft !== null && ownerSubscription.daysLeft <= 3 ? (
              <span>
                ⚠️ <strong>Atenção:</strong> sua assinatura vence em{" "}
                <strong>{ownerSubscription.daysLeft} dia(s)</strong>
                {ownerSubscription.expiresAt
                  ? ` (${new Date(ownerSubscription.expiresAt).toLocaleDateString("pt-BR")})`
                  : ""}
                . Renove via Pix (R$ 100,00/mês) para não interromper a IA no WhatsApp!
              </span>
            ) : (
              <span>
                ⏳ <strong>Período de Teste Grátis (15 dias):</strong> restam{" "}
                <strong>{ownerSubscription.daysLeft} dia(s)</strong>
                {ownerSubscription.expiresAt
                  ? ` (válido até ${new Date(ownerSubscription.expiresAt).toLocaleDateString("pt-BR")})`
                  : ""}
                .
              </span>
            )}
          </div>
        )}

        {activeTab === "companies" && (
          <div className="space-y-8">
            {auth.role === "admin" && (
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                  <div>
                    <h2 className="text-xl font-extrabold text-slate-900">Empresas Cadastradas</h2>
                    <p className="text-xs text-slate-500">
                      Gerencie empresas, períodos de teste de 15 dias e assinaturas mensais (R$ 100,00/mês).
                    </p>
                  </div>
                  <button
                    onClick={prepareNewCompany}
                    className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold px-4 py-2 rounded-xl shadow transition flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> Nova Empresa
                  </button>
                </div>

                <div className="divide-y divide-slate-200">
                  {companies.map((c) => {
                    const expStr = c.subscription_expires_at
                      ? new Date(c.subscription_expires_at).toLocaleDateString("pt-BR")
                      : "";
                    const subBadge = c.is_subscription_blocked
                      ? {
                          cls: "bg-rose-100 text-rose-800 border-rose-200",
                          text:
                            c.subscription_status === "suspended"
                              ? "🔒 Suspenso"
                              : `🔒 Vencido${expStr ? ` (${expStr})` : ""}`,
                        }
                      : c.subscription_status === "trial"
                      ? {
                          cls: "bg-blue-100 text-blue-800 border-blue-200",
                          text: `⏳ Teste Grátis • ${c.subscription_days_left ?? 0}d${expStr ? ` (até ${expStr})` : ""}`,
                        }
                      : c.subscription_expires_at
                      ? {
                          cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
                          text: `✅ Ativo • ${c.subscription_days_left ?? 0}d (até ${expStr})`,
                        }
                      : {
                          cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
                          text: "✅ Ativo (Cortesia / Ilimitado)",
                        };
                    const isUpdating = subUpdatingSlug === c.slug;

                    return (
                      <div key={c.id} className="py-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-bold text-slate-900">{c.name}</p>
                              <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${subBadge.cls}`}>
                                {subBadge.text}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Slug: <code>{c.slug}</code> • Aba: {c.section_title || "Serviços"}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              to={`/loja/${c.slug}`}
                              target="_blank"
                              className="text-xs px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold"
                            >
                              Ver Site
                            </Link>
                            <Link
                              to={`/tv/${encodeURIComponent(c.slug)}`}
                              target="_blank"
                              className="text-xs px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-emerald-300 font-semibold"
                            >
                              📺 TV
                            </Link>
                            <button
                              type="button"
                              onClick={() => setQrPlaqueCompany(c)}
                              className="text-xs px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 font-semibold cursor-pointer"
                              title="Gerar placa QR Code para imprimir"
                            >
                              🖨️ QR
                            </button>
                            <button
                              onClick={() => loadCompanyIntoForm(c.slug)}
                              className="text-xs px-3 py-1.5 rounded-lg bg-amber-100 text-amber-800 hover:bg-amber-200 font-semibold cursor-pointer"
                            >
                              Editar
                            </button>
                            <button
                              onClick={() => handleDeleteCompany(c.slug)}
                              className="text-xs px-3 py-1.5 rounded-lg bg-rose-100 text-rose-700 hover:bg-rose-200 font-semibold cursor-pointer"
                            >
                              Excluir
                            </button>
                          </div>
                        </div>

                        {/* Controles rápidos de Assinatura (1 clique) */}
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-bold text-slate-400 uppercase mr-1">Assinatura:</span>
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => handleSubscriptionAction(c, "trial_15")}
                            className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold cursor-pointer disabled:opacity-50"
                          >
                            +15d Teste Grátis
                          </button>
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => handleSubscriptionAction(c, "add_30")}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold cursor-pointer disabled:opacity-50"
                          >
                            +30d Pago (Pix)
                          </button>
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => handleSubscriptionAction(c, "set_unlimited")}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer disabled:opacity-50"
                          >
                            Cortesia (s/ vencimento)
                          </button>
                          {c.subscription_status !== "suspended" && (
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => handleSubscriptionAction(c, "suspend")}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold cursor-pointer disabled:opacity-50"
                            >
                              Suspender
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <CompanyForm
              form={form}
              setForm={setForm}
              editingSlug={editingSlug}
              role={auth.role}
              token={auth.token}
              feedback={feedback}
              onSubmit={handleSaveCompany}
            />
          </div>
        )}

        {/* Mantém Pedidos ao Vivo sempre montado em segundo plano para Som e Auto-Imprimir (apenas quando não é dono de clínica ou oficina) */}
        {(auth.role === "admin" || (form.business_type !== "clinic" && form.business_type !== "workshop" && form.business_type !== "salon")) && (
          <div className={activeTab === "orders" ? "" : "hidden"}>
            <OrdersTab
              companies={companies}
              defaultSlug={auth.companySlug || editingSlug}
              role={auth.role}
              syncTick={companySyncTick}
            />
          </div>
        )}

        {activeTab === "appointments" && (
          <AppointmentsTab
            companies={companies}
            defaultSlug={auth.companySlug || editingSlug}
            role={auth.role}
          />
        )}

        {activeTab === "whatsapp" && (
          <WhatsAppTab
            companies={companies}
            defaultSlug={auth.companySlug || editingSlug}
            role={auth.role}
            syncTick={companySyncTick}
          />
        )}

        {activeTab === "customers" && auth.role !== "admin" && (
          <CustomersTab defaultSlug={auth.companySlug || editingSlug} />
        )}

        {activeTab === "reports" && auth.role !== "admin" && (
          <ReportsTab
            companies={companies}
            defaultSlug={auth.companySlug || editingSlug}
            role={auth.role}
          />
        )}

        {activeTab === "leads" && auth.role === "admin" && <LeadsTab />}

        {activeTab === "proposal" && auth.role === "admin" && (
          <ProposalGeneratorTab companies={companies} />
        )}

        {activeTab === "users" && auth.role === "admin" && (
          <UsersTab companies={companies} />
        )}
      </main>

      {showScrollTop && (
        <button
          type="button"
          onClick={scrollToTop}
          title="Voltar ao topo"
          aria-label="Voltar ao topo"
          className="fixed bottom-5 left-5 md:left-72 z-40 bg-slate-900 hover:bg-blue-600 text-white px-4 py-2.5 rounded-full shadow-2xl border border-slate-700/70 flex items-center gap-1.5 text-xs font-extrabold transition hover:scale-105 cursor-pointer"
        >
          <ArrowUp className="w-4 h-4" /> Topo
        </button>
      )}

      {!tourOpen && (auth.companySlug || editingSlug) && (
        <AdminAylaBuilder
          slug={auth.companySlug || editingSlug}
          companyName={form.name || editingSlug}
          businessType={form.business_type}
          onCompanyUpdated={(updated) => {
            if (updated?.slug) loadCompanyIntoForm(updated.slug);
            if (auth.role === "admin") loadCompanies();
            setCompanySyncTick((t) => t + 1);
          }}
          onUiActions={handleAylaUiActions}
        />
      )}

      <QRCodePlaqueModal
        isOpen={Boolean(qrPlaqueCompany)}
        onClose={() => setQrPlaqueCompany(null)}
        company={qrPlaqueCompany}
      />

      <AdminAylaTour
        isOpen={tourOpen}
        onClose={handleCloseTour}
        role={auth.role}
        businessType={form.business_type}
        onStepChange={handleTourStepChange}
      />
    </div>
  );
}
