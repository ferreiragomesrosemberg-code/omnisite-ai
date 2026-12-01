import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Layers, Building2, Users, ExternalLink, LogOut,
  Plus, Upload, Camera, Video, Image as ImageIcon, Palette, Trash2
} from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "../services/api";

const EMPTY_COMPANY = {
  name: "",
  slug: "",
  tagline: "",
  primary_color: "blue",
  font_family: "sans",
  section_title: "Nossos Produtos & Serviços",
  logo_url: "",
  banner_url: "",
  video_url: "",
  phone: "",
  email: "",
  hours: "",
  address: "",
  ai_prompt_context: "",
  services: [{ title: "", price: "", image_url: "", description: "" }],
};

export default function Admin() {
  const [auth, setAuth] = useState(() => ({
    token: localStorage.getItem("omnisite_token"),
    role: localStorage.getItem("omnisite_role"),
    email: localStorage.getItem("omnisite_email"),
    companySlug: localStorage.getItem("omnisite_company_slug"),
  }));

  // Login state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");

  // Dashboard state
  const [activeTab, setActiveTab] = useState("companies");
  const [companies, setCompanies] = useState([]);
  const [users, setUsers] = useState([]);
  const [editingSlug, setEditingSlug] = useState(null);
  const [form, setForm] = useState(EMPTY_COMPANY);
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  // Novo usuário state
  const [newUser, setNewUser] = useState({ email: "", password: "", role: "owner", company_id: "" });
  const [userFeedback, setUserFeedback] = useState({ type: "", text: "" });

  useEffect(() => {
    if (!auth.token) return;
    if (auth.role === "admin") {
      loadCompanies();
    } else if (auth.companySlug) {
      loadCompanyIntoForm(auth.companySlug);
    }
  }, [auth.token]);

  async function handleLogin(e) {
    e.preventDefault();
    setLoginError("");
    const body = new URLSearchParams();
    body.append("username", loginEmail.trim());
    body.append("password", loginPassword);

    try {
      const res = await fetch(`${API_BASE_URL}/auth/login`, { method: "POST", body });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Falha no login.");

      localStorage.setItem("omnisite_token", data.access_token);
      localStorage.setItem("omnisite_role", data.role);
      localStorage.setItem("omnisite_email", data.email);
      localStorage.setItem("omnisite_company_slug", data.company_slug || "");

      setAuth({
        token: data.access_token,
        role: data.role,
        email: data.email,
        companySlug: data.company_slug || "",
      });
    } catch (err) {
      setLoginError(err.message);
    }
  }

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

  async function loadUsers() {
    const res = await fetch(`${API_BASE_URL}/users/`, { headers: getAuthHeaders() });
    if (res.ok) setUsers(await res.json());
  }

  async function loadCompanyIntoForm(slug) {
    const res = await fetch(`${API_BASE_URL}/companies/${slug}/admin`, { headers: getAuthHeaders() });
    if (!res.ok) return alert("Erro ao carregar dados da empresa.");
    const c = await res.json();
    setEditingSlug(c.slug);
    setFeedback({ type: "", text: "" });
    setForm({
      name: c.name || "",
      slug: c.slug || "",
      tagline: c.tagline || "",
      primary_color: c.primary_color || "blue",
      font_family: c.font_family || "sans",
      section_title: c.section_title || "Nossos Produtos & Serviços",
      logo_url: c.logo_url || "",
      banner_url: c.banner_url || "",
      video_url: c.video_url || "",
      phone: c.phone || "",
      email: c.email || "",
      hours: c.hours || "",
      address: c.address || "",
      ai_prompt_context: c.ai_prompt_context || "",
      services: c.services?.length
        ? c.services.map((s) => ({
            title: s.title || "",
            price: s.price || "",
            image_url: s.image_url || "",
            description: s.description || "",
          }))
        : [{ title: "", price: "", image_url: "", description: "" }],
    });
  }

  function prepareNewCompany() {
    setEditingSlug(null);
    setForm(EMPTY_COMPANY);
    setFeedback({ type: "", text: "" });
  }

  async function uploadFile(file) {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API_BASE_URL}/upload/`, {
      method: "POST",
      headers: { Authorization: `Bearer ${auth.token}` },
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Erro no upload.");
    return data.url;
  }

  async function handleFieldUpload(e, field) {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const url = await uploadFile(file);
      setForm((prev) => ({ ...prev, [field]: url }));
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleServiceUpload(e, index) {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const url = await uploadFile(file);
      updateService(index, "image_url", url);
    } catch (err) {
      alert(err.message);
    }
  }

  function updateService(index, key, value) {
    setForm((prev) => {
      const updated = [...prev.services];
      updated[index] = { ...updated[index], [key]: value };
      return { ...prev, services: updated };
    });
  }

  async function handleSaveCompany(e) {
    e.preventDefault();
    setFeedback({ type: "", text: "" });

    const payload = {
      ...form,
      services: form.services.filter((s) => s.title.trim() !== ""),
    };

    const url = editingSlug
      ? `${API_BASE_URL}/companies/${editingSlug}`
      : `${API_BASE_URL}/companies/`;
    const method = editingSlug ? "PUT" : "POST";

    if (editingSlug) {
      delete payload.slug;
    } else {
      payload.slug = payload.slug.trim().toLowerCase();
    }

    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (!res.ok) {
      setFeedback({ type: "error", text: `Erro: ${data.detail}` });
      return;
    }

    setFeedback({ type: "ok", text: `✅ ${data.name} salva com sucesso!` });
    if (auth.role === "admin") loadCompanies();
  }

  async function handleDeleteCompany(slug) {
    if (!confirm(`Excluir a empresa '${slug}'?`)) return;
    const res = await fetch(`${API_BASE_URL}/companies/${slug}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      loadCompanies();
      if (editingSlug === slug) prepareNewCompany();
    }
  }

  async function handleCreateUser(e) {
    e.preventDefault();
    setUserFeedback({ type: "", text: "" });
    const payload = {
      email: newUser.email.trim(),
      password: newUser.password,
      role: newUser.role,
      company_id: newUser.company_id ? parseInt(newUser.company_id) : null,
    };

    const res = await fetch(`${API_BASE_URL}/users/`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setUserFeedback({ type: "error", text: data.detail });
      return;
    }
    setUserFeedback({ type: "ok", text: `✅ Usuário ${data.email} criado!` });
    setNewUser({ email: "", password: "", role: "owner", company_id: "" });
    loadUsers();
  }

  async function toggleUserActive(id, isActive) {
    await fetch(`${API_BASE_URL}/users/${id}`, {
      method: "PUT",
      headers: getAuthHeaders(),
      body: JSON.stringify({ is_active: isActive }),
    });
    loadUsers();
  }

  async function handleDeleteUser(id) {
    if (!confirm("Excluir este usuário?")) return;
    const res = await fetch(`${API_BASE_URL}/users/${id}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      const d = await res.json();
      return alert(d.detail);
    }
    loadUsers();
  }

  // ================= TELA DE LOGIN =================
  if (!auth.token) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white w-full max-w-md rounded-2xl shadow-xl border border-slate-200 p-8">
          <div className="flex items-center gap-3 mb-6 justify-center">
            <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow">
              <Layers className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-extrabold text-2xl text-slate-900">OmniSite AI</h1>
              <p className="text-xs text-slate-500">Acesso ao Painel Administrativo</p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">E-mail</label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="admin@omnisite.com"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">Senha</label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>
            {loginError && <p className="text-xs font-semibold text-rose-600">{loginError}</p>}
            <button
              type="submit"
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl shadow transition"
            >
              Entrar no Painel
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ================= PAINEL PRINCIPAL =================
  const publicUrl = auth.companySlug ? `/loja/${auth.companySlug}` : "/";

  return (
    <div className="bg-slate-100 text-slate-800 min-h-screen flex flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="w-full md:w-64 bg-slate-900 text-white flex flex-col justify-between p-6 shadow-xl shrink-0">
        <div>
          <div className="flex items-center gap-3 mb-8">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-extrabold text-lg leading-tight">OmniSite AI</h1>
              <span className="text-[11px] text-emerald-400 font-semibold">
                {auth.role === "admin" ? "● Super Admin" : "● Dono da Empresa"}
              </span>
            </div>
          </div>

          <nav className="space-y-2">
            <button
              onClick={() => setActiveTab("companies")}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm transition ${
                activeTab === "companies" ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-slate-800"
              }`}
            >
              <Building2 className="w-4 h-4" />
              {auth.role === "admin" ? "Empresas" : "Minha Empresa"}
            </button>

            {auth.role === "admin" && (
              <button
                onClick={() => {
                  setActiveTab("users");
                  loadUsers();
                }}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm transition ${
                  activeTab === "users" ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <Users className="w-4 h-4" /> Usuários
              </button>
            )}

            <Link
              to={publicUrl}
              target="_blank"
              className="flex items-center gap-3 px-4 py-3 rounded-xl text-slate-300 hover:bg-slate-800 hover:text-white font-medium text-sm transition"
            >
              <ExternalLink className="w-4 h-4" /> Ver Site Público
            </Link>
          </nav>
        </div>

        <div className="pt-6 border-t border-slate-800 text-xs text-slate-400 space-y-3">
          <p className="truncate text-slate-300 font-medium">{auth.email}</p>
          <button
            onClick={logout}
            className="w-full bg-slate-800 hover:bg-rose-600 text-white py-2 rounded-lg font-semibold transition flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" /> Sair
          </button>
        </div>
      </aside>

      {/* Conteúdo */}
      <main className="flex-1 p-6 md:p-10 max-w-5xl overflow-y-auto">
        {activeTab === "companies" && (
          <div className="space-y-8">
            {auth.role === "admin" && (
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                  <div>
                    <h2 className="text-xl font-extrabold text-slate-900">Empresas Cadastradas</h2>
                    <p className="text-xs text-slate-500">Gerencie todas as empresas da plataforma.</p>
                  </div>
                  <button
                    onClick={prepareNewCompany}
                    className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold px-4 py-2 rounded-xl shadow transition flex items-center gap-2"
                  >
                    <Plus className="w-4 h-4" /> Nova Empresa
                  </button>
                </div>

                <div className="divide-y divide-slate-200">
                  {companies.map((c) => (
                    <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900">{c.name}</p>
                        <p className="text-xs text-slate-500">
                          Slug: <code>{c.slug}</code> • Aba: {c.section_title || "Serviços"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/loja/${c.slug}`}
                          target="_blank"
                          className="text-xs px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold"
                        >
                          Ver Site
                        </Link>
                        <button
                          onClick={() => loadCompanyIntoForm(c.slug)}
                          className="text-xs px-3 py-1.5 rounded-lg bg-amber-100 text-amber-800 hover:bg-amber-200 font-semibold"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => handleDeleteCompany(c.slug)}
                          className="text-xs px-3 py-1.5 rounded-lg bg-rose-100 text-rose-700 hover:bg-rose-200 font-semibold"
                        >
                          Excluir
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Formulário */}
            <form onSubmit={handleSaveCompany} className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-6 md:p-8 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-extrabold text-slate-900">
                    {editingSlug ? `Editando: ${form.name}` : "Cadastrar Nova Empresa"}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Personalize visual, mídias, cardápio/serviços e atendimento com IA.
                  </p>
                </div>
                {editingSlug && (
                  <span className="px-3 py-1 bg-amber-100 text-amber-800 text-xs font-bold rounded-full">
                    Modo Edição
                  </span>
                )}
              </div>

              <div className="p-6 md:p-8 border-b border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Nome Comercial</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Slug / Link do Site</label>
                  <input
                    type="text"
                    required
                    disabled={!!editingSlug}
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none disabled:bg-slate-100"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Slogan</label>
                  <input
                    type="text"
                    value={form.tagline}
                    onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                </div>
              </div>

              {/* Personalização Visual */}
              <div className="p-6 md:p-8 border-b border-slate-200 bg-blue-50/30 space-y-6">
                <h3 className="text-sm font-bold uppercase text-slate-700 flex items-center gap-2">
                  <Palette className="w-4 h-4 text-blue-600" /> Personalização Visual da Página
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Cor Principal</label>
                    <select
                      value={form.primary_color}
                      onChange={(e) => setForm({ ...form, primary_color: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                    >
                      <option value="blue">🔵 Azul Profissional</option>
                      <option value="emerald">🟢 Verde Esmeralda</option>
                      <option value="amber">🟠 Laranja / Âmbar</option>
                      <option value="rose">🔴 Vermelho / Rosa</option>
                      <option value="purple">🟣 Roxo Moderno</option>
                      <option value="slate">⚫ Grafite / Escuro</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Estilo da Fonte</label>
                    <select
                      value={form.font_family}
                      onChange={(e) => setForm({ ...form, font_family: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                    >
                      <option value="sans">Moderna (Sans-serif)</option>
                      <option value="serif">Clássica / Elegante (Serif)</option>
                      <option value="mono">Técnica / Industrial (Mono)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Nome da Aba / Vitrine</label>
                    <input
                      type="text"
                      value={form.section_title}
                      onChange={(e) => setForm({ ...form, section_title: e.target.value })}
                      placeholder="Ex: Cardápio, Produtos & Preços"
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Logo</label>
                    <input
                      type="text"
                      value={form.logo_url}
                      onChange={(e) => setForm({ ...form, logo_url: e.target.value })}
                      placeholder="URL ou envie abaixo"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs outline-none mb-2"
                    />
                    <label className="inline-flex items-center gap-2 text-xs bg-white border border-slate-300 hover:bg-slate-50 px-3 py-1.5 rounded-lg font-semibold cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-blue-600" /> Enviar Logo
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFieldUpload(e, "logo_url")} />
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Banner de Capa</label>
                    <input
                      type="text"
                      value={form.banner_url}
                      onChange={(e) => setForm({ ...form, banner_url: e.target.value })}
                      placeholder="URL ou envie abaixo"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs outline-none mb-2"
                    />
                    <label className="inline-flex items-center gap-2 text-xs bg-white border border-slate-300 hover:bg-slate-50 px-3 py-1.5 rounded-lg font-semibold cursor-pointer">
                      <ImageIcon className="w-3.5 h-3.5 text-emerald-600" /> Enviar Banner
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFieldUpload(e, "banner_url")} />
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Vídeo (MP4 / YouTube)</label>
                    <input
                      type="text"
                      value={form.video_url}
                      onChange={(e) => setForm({ ...form, video_url: e.target.value })}
                      placeholder="Link YouTube ou envie MP4"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs outline-none mb-2"
                    />
                    <label className="inline-flex items-center gap-2 text-xs bg-white border border-slate-300 hover:bg-slate-50 px-3 py-1.5 rounded-lg font-semibold cursor-pointer">
                      <Video className="w-3.5 h-3.5 text-purple-600" /> Enviar Vídeo
                      <input type="file" accept="video/mp4,video/webm" className="hidden" onChange={(e) => handleFieldUpload(e, "video_url")} />
                    </label>
                  </div>
                </div>
              </div>

              {/* Contatos */}
              <div className="p-6 md:p-8 border-b border-slate-200 bg-slate-50/50 grid grid-cols-1 md:grid-cols-3 gap-6">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-2">WhatsApp / Telefone</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-2">E-mail</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Horário</label>
                  <input
                    type="text"
                    value={form.hours}
                    onChange={(e) => setForm({ ...form, hours: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Endereço</label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                </div>
              </div>

              {/* Regras da IA */}
              <div className="p-6 md:p-8 border-b border-slate-200">
                <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Regras & Personalidade da IA</label>
                <textarea
                  rows="4"
                  value={form.ai_prompt_context}
                  onChange={(e) => setForm({ ...form, ai_prompt_context: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 text-sm font-mono outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>

              {/* Itens / Serviços */}
              <div className="p-6 md:p-8 border-b border-slate-200 bg-slate-50/50">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold uppercase text-slate-700">Itens da Vitrine</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        services: [...prev.services, { title: "", price: "", image_url: "", description: "" }],
                      }))
                    }
                    className="text-xs bg-slate-900 text-white px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Adicionar Item
                  </button>
                </div>

                <div className="space-y-4">
                  {form.services.map((srv, idx) => (
                    <div key={idx} className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <input
                          type="text"
                          placeholder="Nome (ex: Espeto de Picanha)"
                          required
                          value={srv.title}
                          onChange={(e) => updateService(idx, "title", e.target.value)}
                          className="px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                        />
                        <input
                          type="text"
                          placeholder="Preço (ex: R$ 50,00)"
                          value={srv.price}
                          onChange={(e) => updateService(idx, "price", e.target.value)}
                          className="px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                        />
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="URL da foto ou envie ->"
                            value={srv.image_url}
                            onChange={(e) => updateService(idx, "image_url", e.target.value)}
                            className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none"
                          />
                          <label className="px-3 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-semibold cursor-pointer flex items-center">
                            <Camera className="w-4 h-4 text-blue-600" />
                            <input type="file" accept="image/*" className="hidden" onChange={(e) => handleServiceUpload(e, idx)} />
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              setForm((prev) => ({
                                ...prev,
                                services: prev.services.filter((_, i) => i !== idx),
                              }))
                            }
                            className="text-rose-500 hover:text-rose-700 px-2"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        placeholder="Descrição detalhada do item"
                        value={srv.description}
                        onChange={(e) => updateService(idx, "description", e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-6 md:p-8 bg-slate-50 flex items-center justify-between gap-4">
                {feedback.text && (
                  <span className={`text-sm font-semibold ${feedback.type === "ok" ? "text-emerald-600" : "text-rose-600"}`}>
                    {feedback.text}
                  </span>
                )}
                <button
                  type="submit"
                  className="ml-auto bg-blue-600 hover:bg-blue-700 text-white font-bold px-8 py-3 rounded-xl shadow transition"
                >
                  Salvar Empresa
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ABA USUÁRIOS */}
        {activeTab === "users" && auth.role === "admin" && (
          <div className="space-y-8">
            <form onSubmit={handleCreateUser} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 md:p-8 space-y-4">
              <h2 className="text-xl font-extrabold text-slate-900">Criar Novo Usuário</h2>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <input
                  type="email"
                  required
                  placeholder="E-mail do cliente"
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                />
                <input
                  type="password"
                  required
                  placeholder="Senha inicial"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                />
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                >
                  <option value="owner">Dono de Empresa (owner)</option>
                  <option value="admin">Super Admin (admin)</option>
                </select>
                <select
                  value={newUser.company_id}
                  onChange={(e) => setNewUser({ ...newUser, company_id: e.target.value })}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                >
                  <option value="">Sem empresa (Admin)</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (ID {c.id})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-between">
                {userFeedback.text && (
                  <span className={`text-sm font-semibold ${userFeedback.type === "ok" ? "text-emerald-600" : "text-rose-600"}`}>
                    {userFeedback.text}
                  </span>
                )}
                <button
                  type="submit"
                  className="ml-auto bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-2.5 rounded-xl text-sm shadow transition"
                >
                  Cadastrar Usuário
                </button>
              </div>
            </form>

            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
              <h3 className="text-lg font-bold text-slate-900 mb-4">Usuários Cadastrados</h3>
              <div className="divide-y divide-slate-200">
                {users.map((u) => (
                  <div key={u.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm text-slate-900">
                        {u.email} <span className="text-xs font-normal px-2 py-0.5 rounded bg-slate-100">{u.role}</span>
                      </p>
                      <p className="text-xs text-slate-500">
                        Empresa ID: {u.company_id ?? "Nenhuma"} • Status: {u.is_active ? "Ativo" : "Inativo"}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => toggleUserActive(u.id, !u.is_active)}
                        className="text-xs px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold"
                      >
                        {u.is_active ? "Desativar" : "Ativar"}
                      </button>
                      <button
                        onClick={() => handleDeleteUser(u.id)}
                        className="text-xs px-3 py-1 rounded-lg bg-rose-100 text-rose-700 hover:bg-rose-200 font-semibold"
                      >
                        Excluir
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}