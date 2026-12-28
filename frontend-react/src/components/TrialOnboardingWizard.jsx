import { useState } from "react";
import {
  Camera,
  Check,
  ExternalLink,
  Image as ImageIcon,
  LayoutDashboard,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { API_BASE_URL } from "../services/api";

const COLORS = [
  { id: "emerald", label: "Verde", dot: "bg-emerald-500" },
  { id: "blue", label: "Azul", dot: "bg-blue-500" },
  { id: "rose", label: "Rosa", dot: "bg-rose-500" },
  { id: "amber", label: "Dourado", dot: "bg-amber-500" },
  { id: "purple", label: "Roxo", dot: "bg-purple-500" },
  { id: "slate", label: "Preto", dot: "bg-slate-600" },
];

export default function TrialOnboardingWizard({ trialData, ownerName, onClose }) {
  const [step, setStep] = useState(1); // 1 = Identidade/Visual, 2 = Serviços/Horário, 3 = Prévia Pronta!
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState("");
  const [scanningMenu, setScanningMenu] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const [name, setName] = useState(trialData.company_name || "");
  const [tagline, setTagline] = useState(`${trialData.company_name || ""} — Atendimento com IA 24h`);
  const [primaryColor, setPrimaryColor] = useState(trialData.primary_color || "emerald");
  const [themeMode, setThemeMode] = useState(trialData.theme_mode || "light");
  const [layoutStyle, setLayoutStyle] = useState(trialData.layout_style || "hero_cover");
  const [logoUrl, setLogoUrl] = useState("");
  const [bannerUrl, setBannerUrl] = useState("");
  const [hours, setHours] = useState(trialData.hours || "Seg a Sáb • 08h às 19h");
  const [address, setAddress] = useState(trialData.address || "");
  const [services, setServices] = useState(
    Array.isArray(trialData.services) && trialData.services.length > 0
      ? trialData.services
      : [{ title: "Serviço Principal", category: "Destaques", description: "", price: "R$ 50,00" }]
  );
  const [newTitle, setNewTitle] = useState("");
  const [newPrice, setNewPrice] = useState("");

  const authHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${trialData.access_token}`,
  };

  async function handleUploadImage(file, field) {
    if (!file) return;
    setUploadingField(field);
    setErrorMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`${API_BASE_URL}/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${trialData.access_token}` },
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Não foi possível enviar a imagem.");
      if (field === "logo") setLogoUrl(data.url || "");
      if (field === "banner") setBannerUrl(data.url || "");
    } catch (err) {
      setErrorMsg(err.message || "Erro ao enviar foto.");
    } finally {
      setUploadingField("");
    }
  }

  async function handleScanMenuPhoto(file) {
    if (!file) return;
    setScanningMenu(true);
    setErrorMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("default_category", "Principais");
      const res = await fetch(`${API_BASE_URL}/companies/import-menu-image`, {
        method: "POST",
        headers: { Authorization: `Bearer ${trialData.access_token}` },
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Não foi possível ler os itens dessa foto.");
      if (Array.isArray(data.items) && data.items.length > 0) {
        setServices((prev) => [
          ...prev,
          ...data.items.map((it) => ({
            title: it.title || "Item",
            category: it.category || "Principais",
            description: it.description || "",
            price: it.price || "Sob consulta",
          })),
        ]);
      }
    } catch (err) {
      setErrorMsg(err.message || "Não consegui ler essa imagem — você pode digitar abaixo ou enviar pra nossa equipe!");
    } finally {
      setScanningMenu(false);
    }
  }

  function handleAddService() {
    const t = newTitle.trim();
    if (!t) return;
    setServices((prev) => [
      ...prev,
      {
        title: t,
        category: "Principais",
        description: "Adicionado no assistente de 15 dias grátis.",
        price: newPrice.trim() || "Sob consulta",
      },
    ]);
    setNewTitle("");
    setNewPrice("");
  }

  async function handleSavePreview() {
    setSaving(true);
    setErrorMsg("");
    try {
      const payload = {
        name: name.trim() || trialData.company_name,
        tagline: tagline.trim(),
        primary_color: primaryColor,
        theme_mode: themeMode,
        layout_style: layoutStyle,
        logo_url: logoUrl,
        banner_url: bannerUrl,
        hours: hours.trim(),
        address: address.trim(),
        services: services
          .filter((s) => (s.title || "").trim())
          .map((s) => ({
            title: s.title.trim(),
            category: (s.category || "Principais").trim(),
            description: (s.description || "").trim(),
            price: (s.price || "Sob consulta").trim(),
            options: [],
            image_url: "",
            is_available: true,
          })),
      };
      const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(trialData.company_slug)}`, {
        method: "PUT",
        headers: authHeaders,
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Não foi possível salvar agora.");
      setStep(3);
    } catch (err) {
      setErrorMsg(err.message || "Erro ao salvar seu site. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  function handleOpenOwnerPanel() {
    localStorage.setItem("omnisite_token", trialData.access_token);
    localStorage.setItem("omnisite_role", "owner");
    localStorage.setItem("omnisite_email", trialData.owner_email);
    localStorage.setItem("omnisite_company_slug", trialData.company_slug);
    window.open("/admin", "_blank", "noopener,noreferrer");
  }

  const aylaBubble =
    step === 1
      ? `Oi ${ownerName || ""}! Já criei a base da "${name || trialData.company_name}" com 15 dias grátis! Aqui você confirma o nome, escolhe as cores e o estilo. Logo e banner são opcionais agora — pode deixar pra nossa equipe colocar depois se preferir!`
      : step === 2
      ? `Show! Agora me conta quais serviços ou produtos você vai oferecer pra já aparecerem na prévia do seu site! Você pode editar os itens abaixo, adicionar os seus ou mandar uma foto do cardápio/tabela que eu cadastro automaticamente!`
      : `Prontinho, ${ownerName || ""}! A prévia do site da "${name || trialData.company_name}" já está NO AR com seus 15 dias grátis! Clique abaixo para ver como ficou ou entrar no seu painel (onde eu já abro explicando cada campo)!`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-2xl bg-slate-900 border border-emerald-500/35 rounded-3xl shadow-2xl overflow-hidden my-auto">
        {/* Topo com a Ayla falando */}
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950/50 border-b border-slate-800 p-4 sm:p-5 flex items-start gap-3.5 relative">
          <img
            src="/media/ayla-avatar.jpg"
            alt="Ayla CiberCosmos"
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-cover border-2 border-emerald-400 shadow-lg shrink-0"
          />
          <div className="flex-1 min-w-0 pr-7">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="inline-flex items-center gap-1 text-xs font-black uppercase tracking-wider text-emerald-400">
                <Sparkles className="w-3.5 h-3.5" /> Ayla • Assistente de Criação
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                {step < 3 ? `Passo ${step} de 2` : "Prévia no Ar!"}
              </span>
            </div>
            <div className="bg-slate-800/90 border border-slate-700/80 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs sm:text-sm text-slate-100 leading-relaxed">
              {aylaBubble}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar assistente"
            className="absolute top-3.5 right-3.5 p-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corpo */}
        <div className="p-4 sm:p-6 space-y-4 max-h-[72vh] overflow-y-auto">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-semibold">
              ⚠️ {errorMsg}
            </div>
          )}

          {step === 1 && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1">
                    Nome da Empresa
                    <span className="block text-[11px] font-normal text-slate-400">
                      Como aparece no topo do seu site
                    </span>
                  </label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-400 outline-none text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1">
                    Frase de Destaque (Slogan)
                    <span className="block text-[11px] font-normal text-slate-400">
                      Ex: Beleza, cuidado e hora marcada!
                    </span>
                  </label>
                  <input
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-400 outline-none text-sm text-white"
                  />
                </div>
              </div>

              {/* Cor + Tema + Layout */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-2">🎨 Cor principal da sua marca</label>
                  <div className="flex flex-wrap gap-2">
                    {COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setPrimaryColor(c.id)}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer ${
                          primaryColor === c.id
                            ? "bg-slate-800 border-emerald-400 text-white"
                            : "bg-slate-950 border-slate-800 text-slate-400"
                        }`}
                      >
                        <span className={`w-3 h-3 rounded-full ${c.dot}`} />
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-2">🌗 Tema e Estilo do Site</label>
                  <div className="grid grid-cols-2 gap-2 mb-2">
                    {[
                      { id: "light", label: "☀️ Claro" },
                      { id: "dark", label: "🌙 Escuro" },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setThemeMode(t.id)}
                        className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                          themeMode === t.id
                            ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                            : "bg-slate-950 border-slate-800 text-slate-400"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <select
                    value={layoutStyle}
                    onChange={(e) => setLayoutStyle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                  >
                    <option value="hero_cover">Layout: Capa Impacto (Destaque visual)</option>
                    <option value="classic">Layout: Clássico Central</option>
                    <option value="editorial">Layout: Editorial Sofisticado</option>
                    <option value="compact_menu">Layout: Cardápio / Lista Rápida</option>
                  </select>
                </div>
              </div>

              {/* Logo e Banner opcionais com dica clara */}
              <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-2.5">
                <div className="text-xs text-slate-300">
                  <span className="font-bold text-emerald-400">🖼️ Logo e Banner (opcional):</span> Se tiver uma foto agora
                  pode subir, mas <b>pode pular tranquilamente</b> e enviar depois pra nossa equipe ajustar pra você!
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-dashed border-slate-700 text-xs font-bold text-slate-200 cursor-pointer">
                    <ImageIcon className="w-4 h-4 text-emerald-400" />
                    {uploadingField === "logo" ? "Enviando logo..." : logoUrl ? "✅ Logo enviada!" : "Enviar Logo (opcional)"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUploadImage(e.target.files?.[0], "logo")}
                    />
                  </label>
                  <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-dashed border-slate-700 text-xs font-bold text-slate-200 cursor-pointer">
                    <ImageIcon className="w-4 h-4 text-sky-400" />
                    {uploadingField === "banner" ? "Enviando banner..." : bannerUrl ? "✅ Banner enviado!" : "Enviar Foto de Capa (opcional)"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUploadImage(e.target.files?.[0], "banner")}
                    />
                  </label>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setStep(2)}
                className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm sm:text-base transition cursor-pointer"
              >
                Próximo: Escolher Serviços / Produtos →
              </button>
            </>
          )}

          {step === 2 && (
            <>
              {/* Botão mágico de importar cardápio/tabela por foto */}
              <label className="flex items-center justify-center gap-2.5 p-3 rounded-2xl bg-sky-500/15 hover:bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs sm:text-sm font-bold cursor-pointer transition">
                <Camera className="w-4 h-4 text-sky-300 shrink-0" />
                {scanningMenu
                  ? "✨ Ayla está lendo sua foto com IA..."
                  : "📷 Enviar Foto do Cardápio / Tabela de Preços (IA cadastra sozinha!)"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={scanningMenu}
                  onChange={(e) => handleScanMenuPhoto(e.target.files?.[0])}
                />
              </label>

              {/* Lista de serviços de teste editável */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-200">
                  📋 Serviços / Produtos iniciais na prévia do seu site:
                </label>
                {services.map((svc, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl p-2">
                    <input
                      value={svc.title}
                      onChange={(e) =>
                        setServices((prev) => prev.map((it, i) => (i === idx ? { ...it, title: e.target.value } : it)))
                      }
                      placeholder="Nome do serviço/item"
                      className="flex-1 bg-transparent text-xs sm:text-sm text-white outline-none px-1.5"
                    />
                    <input
                      value={svc.price}
                      onChange={(e) =>
                        setServices((prev) => prev.map((it, i) => (i === idx ? { ...it, price: e.target.value } : it)))
                      }
                      placeholder="R$ 0,00"
                      className="w-24 sm:w-28 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-emerald-300 font-bold outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setServices((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}

                {/* Adicionar novo serviço rapidinho */}
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddService())}
                    placeholder="Adicionar outro serviço (ex: Manicure, Pizza G...)"
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                  />
                  <div className="flex gap-2">
                    <input
                      value={newPrice}
                      onChange={(e) => setNewPrice(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddService())}
                      placeholder="Preço (ex: R$ 40)"
                      className="w-32 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddService}
                      className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" /> Adicionar
                    </button>
                  </div>
                </div>
              </div>

              {/* Horário e Endereço */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">🕒 Horário de atendimento</label>
                  <input
                    value={hours}
                    onChange={(e) => setHours(e.target.value)}
                    placeholder="Ex: Ter a Sáb • 08h às 19h"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">📍 Endereço / Cidade</label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Ex: Centro — Pontes e Lacerda"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm cursor-pointer"
                >
                  ← Voltar
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSavePreview}
                  className="flex-1 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-black text-sm sm:text-base shadow-xl shadow-emerald-500/20 cursor-pointer"
                >
                  {saving ? "Salvando seu site..." : "🚀 Salvar e Ver Prévia do Meu Site Agora!"}
                </button>
              </div>
            </>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0">
                  <Check className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm font-black text-white">
                    Site de 15 Dias Grátis Ativado com Sucesso!
                  </p>
                  <p className="text-xs text-emerald-200">
                    Nossa equipe também já recebeu seu cadastro para te ajudar com banner, fotos ou WhatsApp IA!
                  </p>
                </div>
              </div>

              {/* Cartão com os dados de acesso gerados */}
              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-1.5 text-xs">
                <p className="font-bold text-emerald-400 uppercase tracking-wider text-[11px]">
                  🔐 Guarde seu acesso ao Painel (15 dias grátis):
                </p>
                <p className="text-slate-200">
                  <b>Login:</b> <span className="font-mono text-white">{trialData.owner_email}</span>
                </p>
                <p className="text-slate-200">
                  <b>Senha provisória:</b> <span className="font-mono text-amber-300">{trialData.owner_password}</span>
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <a
                  href={trialData.site_path}
                  target="_blank"
                  rel="noreferrer"
                  className="py-3.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25"
                >
                  <ExternalLink className="w-4 h-4" /> Ver Prévia do Meu Site!
                </a>
                <button
                  type="button"
                  onClick={handleOpenOwnerPanel}
                  className="py-3.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LayoutDashboard className="w-4 h-4" /> Abrir Meu Painel (com a Ayla)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
